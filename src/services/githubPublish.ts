const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const BASE64_CHUNK_SIZE = 8192;

export interface GitHubFileLocation {
  repo: string;
  branch?: string;
  filePath?: string;
}

export interface PublishDataToGitHubParams extends GitHubFileLocation {
  token: string;
  jsonContent: string;
  commitMessage?: string;
}

export interface PublishDataToGitHubResult {
  created: boolean;
  sha?: string;
  commitUrl?: string;
  htmlUrl?: string;
}

/**
 * 校验 GitHub 仓库标识格式（必须形如 "owner/repo"）。
 */
export function validateRepoSlug(repo: string): boolean {
  if (!REPO_SLUG_REGEX.test(repo)) return false;
  const [owner, name] = repo.split('/');
  if (!owner || !name) return false;
  if (owner === '.' || owner === '..' || name === '.' || name === '..') return false;
  return true;
}

/**
 * 校验仓库内数据文件路径：禁止为空、前导 /、反斜杠、控制字符或包含 ..。
 */
export function validateDataFilePath(filePath: string): boolean {
  if (!filePath || filePath.trim() !== filePath) return false;
  if (filePath.startsWith('/') || filePath.endsWith('/')) return false;
  if (filePath.includes('\\') || filePath.includes('..')) return false;
  for (let i = 0; i < filePath.length; i += 1) {
    const code = filePath.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  const segments = filePath.split('/');
  return segments.every((segment) => segment.length > 0 && segment !== '.');
}

function encodePathSegments(filePath: string): string {
  return filePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * UTF-8 安全的 Base64 编码（使用 TextEncoder 分块 8192 字节，绝不使用废弃的 unescape）。
 */
export function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(offset, offset + BASE64_CHUNK_SIZE);
    let binary = '';
    for (let i = 0; i < slice.length; i += 1) {
      binary += String.fromCharCode(slice[i]);
    }
    chunks.push(binary);
  }
  return btoa(chunks.join(''));
}

/**
 * UTF-8 安全的 Base64 解码（自动忽略空白换行）。
 */
export function decodeUtf8Base64(base64: string): string {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * 生成 GitHub 网页端直达编辑 URL。
 */
export function buildGitHubEditUrl({
  repo,
  branch = 'main',
  filePath = 'public/data.json',
}: GitHubFileLocation): string {
  const trimmedRepo = repo.trim();
  const trimmedBranch = branch.trim() || 'main';
  const trimmedPath = filePath.trim() || 'public/data.json';

  if (!validateRepoSlug(trimmedRepo)) {
    throw new Error('仓库名格式无效，请使用 "owner/repo" 形式');
  }
  if (!validateDataFilePath(trimmedPath)) {
    throw new Error('文件路径无效，不能包含 ".." 或以前导 "/" 开头');
  }

  const [owner, repoName] = trimmedRepo.split('/');
  const encodedBranch = trimmedBranch
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const encodedPath = encodePathSegments(trimmedPath);
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/edit/${encodedBranch}/${encodedPath}`;
}

function mapGitHubHttpError(status: number, stage: 'GET' | 'PUT'): string {
  if (status === 401 || status === 403) {
    return 'GitHub 鉴权失败（401/403）：PAT 无效、已过期，或缺少目标仓库的 Contents: Read and write 权限。';
  }
  if (status === 404) {
    return '未找到目标资源（404）：请检查仓库名、分支名、文件路径是否正确，以及 PAT 是否已授权访问该仓库。';
  }
  if (status === 409) {
    return '提交冲突（409）：远端数据文件已被其他提交更新，请刷新线上版或先导出 JSON 合并后再重试。';
  }
  return stage === 'GET'
    ? `读取远端文件状态失败（HTTP ${status}），请稍后重试。`
    : `推送更新到 GitHub 失败（HTTP ${status}），请稍后重试。`;
}

function extractOptionalString(obj: unknown, key: string): string | undefined {
  if (typeof obj !== 'object' || obj === null) return undefined;
  const value = (obj as Record<string, unknown>)[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * 通过 GitHub Contents API 直推 data.json：
 * 1. 先 GET 获取最新 sha（404 视为首次新建并省略 sha）；
 * 2. 再 PUT 提交 UTF-8 安全 Base64 编码后的内容。
 */
export async function publishDataToGitHub({
  repo,
  branch = 'main',
  filePath = 'public/data.json',
  token,
  jsonContent,
  commitMessage = 'chore: update AnimeBento data.json',
}: PublishDataToGitHubParams): Promise<PublishDataToGitHubResult> {
  const trimmedRepo = repo.trim();
  const trimmedBranch = branch.trim() || 'main';
  const trimmedPath = filePath.trim() || 'public/data.json';
  const trimmedToken = token.trim();
  const trimmedMessage = commitMessage.trim() || 'chore: update AnimeBento data.json';

  if (!validateRepoSlug(trimmedRepo)) {
    throw new Error('仓库名格式无效，请使用 "owner/repo" 形式。');
  }
  if (!validateDataFilePath(trimmedPath)) {
    throw new Error('数据文件路径无效：禁止包含 ".." 或以前导 "/" 开头。');
  }
  if (!trimmedToken) {
    throw new Error('请先填入有效的 GitHub Fine-Grained PAT。');
  }

  const [owner, repoName] = trimmedRepo.split('/');
  const encodedPath = encodePathSegments(trimmedPath);
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/contents/${encodedPath}`;
  const getUrl = `${apiUrl}?ref=${encodeURIComponent(trimmedBranch)}`;

  const authHeaders: Record<string, string> = {
    Authorization: `Bearer ${trimmedToken}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  let existingSha: string | undefined;
  let isNewFile = false;

  const getRes = await fetch(getUrl, {
    method: 'GET',
    headers: authHeaders,
  });

  if (getRes.status === 404) {
    isNewFile = true;
  } else if (!getRes.ok) {
    throw new Error(mapGitHubHttpError(getRes.status, 'GET'));
  } else {
    const metaPayload: unknown = await getRes.json();
    if (Array.isArray(metaPayload)) {
      throw new Error('目标路径是一个目录而不是文件，请填写如 public/data.json 的文件路径。');
    }
    existingSha = extractOptionalString(metaPayload, 'sha');
  }

  const putBody: Record<string, string> = {
    message: trimmedMessage,
    content: encodeUtf8Base64(jsonContent),
    branch: trimmedBranch,
  };
  if (existingSha) {
    putBody.sha = existingSha;
  }

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      ...authHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(putBody),
  });

  if (!putRes.ok) {
    throw new Error(mapGitHubHttpError(putRes.status, 'PUT'));
  }

  const resultPayload: unknown = await putRes.json();
  const contentObj =
    typeof resultPayload === 'object' && resultPayload !== null
      ? (resultPayload as Record<string, unknown>).content
      : undefined;
  const commitObj =
    typeof resultPayload === 'object' && resultPayload !== null
      ? (resultPayload as Record<string, unknown>).commit
      : undefined;

  return {
    created: isNewFile,
    sha: extractOptionalString(contentObj, 'sha'),
    htmlUrl: extractOptionalString(contentObj, 'html_url'),
    commitUrl: extractOptionalString(commitObj, 'html_url'),
  };
}
