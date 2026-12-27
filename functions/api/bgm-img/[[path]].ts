interface PagesFunctionContext {
  request: Request;
  params: {
    path?: string | string[];
  };
}

const UPSTREAM_ORIGIN = 'https://lain.bgm.tv';
const ROUTE_PREFIX = '/api/bgm-img/';
const ALLOWED_RESIZED_PATH_RE = /^r\/(100|200|400|600|800|1200)\/pic\/[a-zA-Z0-9._\-/]+$/;
const ALLOWED_ORIG_PATH_RE = /^pic\/[a-zA-Z0-9._\-/]+$/;
const ALLOWED_IMAGE_CONTENT_TYPE_RE = /^image\/(jpeg|jpg|png|webp|gif|avif)(?:\s*;|$)/i;
const FORBIDDEN_TOKEN_RE = /(\.\.|\\|@|:\/\/|\?|#|%2e|%5c)/i;

function isControlCharPresent(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function errorResponse(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function isWhitelistedPath(candidate: string): boolean {
  return ALLOWED_RESIZED_PATH_RE.test(candidate) || ALLOWED_ORIG_PATH_RE.test(candidate);
}

function validateAndNormalizePath(rawCandidate: string): { ok: true; path: string } | { ok: false; status: number; message: string } {
  if (!rawCandidate || isControlCharPresent(rawCandidate)) {
    return { ok: false, status: 400, message: 'Bad Request' };
  }
  if (FORBIDDEN_TOKEN_RE.test(rawCandidate)) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawCandidate);
  } catch {
    return { ok: false, status: 400, message: 'Bad Request' };
  }

  if (isControlCharPresent(decoded) || FORBIDDEN_TOKEN_RE.test(decoded)) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }

  if (/%2f/i.test(rawCandidate) && decoded.includes('..')) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }

  if (!isWhitelistedPath(rawCandidate) || !isWhitelistedPath(decoded)) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }

  if (decoded.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) {
    return { ok: false, status: 403, message: 'Forbidden' };
  }

  return { ok: true, path: decoded };
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const { request, params } = context;
  const method = request.method.toUpperCase();

  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: {
        Allow: 'GET, HEAD',
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  let reqUrl: URL;
  try {
    reqUrl = new URL(request.url);
  } catch {
    return errorResponse(400, 'Bad Request');
  }

  if (reqUrl.search) {
    return errorResponse(400, 'Query parameters are not allowed');
  }

  const rawFromUrl = reqUrl.pathname.startsWith(ROUTE_PREFIX)
    ? reqUrl.pathname.slice(ROUTE_PREFIX.length)
    : '';
  const rawFromParams = Array.isArray(params.path)
    ? params.path.join('/')
    : (params.path ?? '');

  if (rawFromUrl) {
    const checkUrl = validateAndNormalizePath(rawFromUrl);
    if (!checkUrl.ok) {
      return errorResponse(checkUrl.status, checkUrl.message);
    }
  }

  const candidate = rawFromParams || rawFromUrl;
  const validated = validateAndNormalizePath(candidate);
  if (!validated.ok) {
    return errorResponse(validated.status, validated.message);
  }

  const upstreamUrl = new URL(`/${validated.path}`, `${UPSTREAM_ORIGIN}/`);
  if (
    upstreamUrl.origin !== UPSTREAM_ORIGIN ||
    upstreamUrl.pathname !== `/${validated.path}` ||
    upstreamUrl.search ||
    upstreamUrl.hash
  ) {
    return errorResponse(403, 'Forbidden');
  }

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(upstreamUrl.toString(), {
      method,
      headers: { Accept: 'image/*' },
      redirect: 'error',
    });
  } catch {
    return errorResponse(502, 'Bad Gateway');
  }

  if (!upstreamRes.ok) {
    void upstreamRes.body?.cancel();
    return errorResponse(upstreamRes.status >= 500 ? 502 : upstreamRes.status, 'Upstream Error');
  }

  const contentType = upstreamRes.headers.get('content-type') ?? '';
  if (!ALLOWED_IMAGE_CONTENT_TYPE_RE.test(contentType.trim())) {
    void upstreamRes.body?.cancel();
    return errorResponse(502, 'Upstream did not return an image');
  }

  const responseStatus = upstreamRes.status === 206 ? 206 : 200;
  const headers = new Headers({
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=604800, immutable',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  const contentLength = upstreamRes.headers.get('content-length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }
  const contentRange = upstreamRes.headers.get('content-range');
  if (responseStatus === 206 && contentRange) {
    headers.set('Content-Range', contentRange);
  }

  return new Response(method === 'HEAD' ? null : upstreamRes.body, {
    status: responseStatus,
    headers,
  });
}
