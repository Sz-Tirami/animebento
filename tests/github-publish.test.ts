import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildGitHubEditUrl,
  decodeUtf8Base64,
  encodeUtf8Base64,
  publishDataToGitHub,
  validateDataFilePath,
  validateRepoSlug,
} from '../src/services/githubPublish';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('githubPublish helpers', () => {
  it('validates GitHub repo slug strictly', () => {
    expect(validateRepoSlug('owner/repo')).toBe(true);
    expect(validateRepoSlug('anime-fan_123/my.bento-site')).toBe(true);

    expect(validateRepoSlug('')).toBe(false);
    expect(validateRepoSlug('owner')).toBe(false);
    expect(validateRepoSlug('owner/repo/extra')).toBe(false);
    expect(validateRepoSlug('/repo')).toBe(false);
    expect(validateRepoSlug('owner/')).toBe(false);
    expect(validateRepoSlug('owner /repo')).toBe(false);
    expect(validateRepoSlug('../repo')).toBe(false);
    expect(validateRepoSlug('owner/..')).toBe(false);
  });

  it('validates repository data file paths strictly', () => {
    expect(validateDataFilePath('public/data.json')).toBe(true);
    expect(validateDataFilePath('data.json')).toBe(true);
    expect(validateDataFilePath('site/assets/data.json')).toBe(true);

    expect(validateDataFilePath('')).toBe(false);
    expect(validateDataFilePath('/public/data.json')).toBe(false);
    expect(validateDataFilePath('../data.json')).toBe(false);
    expect(validateDataFilePath('public/../secret.json')).toBe(false);
    expect(validateDataFilePath('public\\data.json')).toBe(false);
    expect(validateDataFilePath('public/data.json/')).toBe(false);
    expect(validateDataFilePath(' public/data.json')).toBe(false);
  });

  it('encodes and decodes UTF-8 Base64 losslessly (CJK, emoji, multi-chunk)', () => {
    const sample = '葬送的芙莉莲 🌸✨ Bento 痛板 — 「从夯到拉」🔥🎉\n'.repeat(300);
    const encoded = encodeUtf8Base64(sample);
    expect(typeof encoded).toBe('string');
    expect(encoded.length).toBeGreaterThan(0);
    expect(decodeUtf8Base64(encoded)).toBe(sample);
  });

  it('builds GitHub web edit URL', () => {
    expect(
      buildGitHubEditUrl({
        repo: 'alice/anime-bento',
        branch: 'main',
        filePath: 'public/data.json',
      }),
    ).toBe('https://github.com/alice/anime-bento/edit/main/public/data.json');

    expect(() =>
      buildGitHubEditUrl({
        repo: 'invalid-slug',
        branch: 'main',
        filePath: 'public/data.json',
      }),
    ).toThrow(/owner\/repo/);

    expect(() =>
      buildGitHubEditUrl({
        repo: 'alice/anime-bento',
        branch: 'main',
        filePath: '../secret.json',
      }),
    ).toThrow(/\.\./);
  });
});

describe('publishDataToGitHub', () => {
  it('fetches existing sha via GET and submits UTF-8 base64 content via PUT', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ sha: 'abc123sha' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            content: {
              sha: 'def456sha',
              html_url: 'https://github.com/alice/anime-bento/blob/main/public/data.json',
            },
            commit: {
              html_url: 'https://github.com/alice/anime-bento/commit/999',
            },
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );

    const payloadJson = JSON.stringify({ title: '中文标题 🌟' }, null, 2);
    const result = await publishDataToGitHub({
      repo: 'alice/anime-bento',
      branch: 'main',
      filePath: 'public/data.json',
      token: 'github_pat_test_secret',
      jsonContent: payloadJson,
      commitMessage: 'feat: update data',
    });

    expect(result).toEqual({
      created: false,
      sha: 'def456sha',
      htmlUrl: 'https://github.com/alice/anime-bento/blob/main/public/data.json',
      commitUrl: 'https://github.com/alice/anime-bento/commit/999',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [getUrl, getInit] = fetchMock.mock.calls[0];
    expect(getUrl).toBe(
      'https://api.github.com/repos/alice/anime-bento/contents/public/data.json?ref=main',
    );
    expect(getInit?.method).toBe('GET');

    const [putUrl, putInit] = fetchMock.mock.calls[1];
    expect(putUrl).toBe(
      'https://api.github.com/repos/alice/anime-bento/contents/public/data.json',
    );
    expect(putInit?.method).toBe('PUT');
    const parsedBody = JSON.parse(String(putInit?.body)) as Record<string, string>;
    expect(parsedBody.sha).toBe('abc123sha');
    expect(parsedBody.branch).toBe('main');
    expect(parsedBody.message).toBe('feat: update data');
    expect(decodeUtf8Base64(parsedBody.content)).toBe(payloadJson);
  });

  it('treats GET 404 as first-time creation and omits sha in PUT body', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            content: { sha: 'newsha1' },
            commit: { html_url: 'https://github.com/alice/anime-bento/commit/new' },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const result = await publishDataToGitHub({
      repo: 'alice/anime-bento',
      branch: 'main',
      filePath: 'public/data.json',
      token: 'github_pat_new',
      jsonContent: '{"schemaVersion":1}',
    });

    expect(result.created).toBe(true);
    const parsedBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(parsedBody).not.toHaveProperty('sha');
  });

  it('maps 401/403/404/409 to clear Chinese errors without leaking token', async () => {
    const secretToken = 'github_pat_SUPER_SECRET_DO_NOT_LEAK';

    const cases: Array<{ status: number; pattern: RegExp }> = [
      { status: 401, pattern: /鉴权失败|401\/403|Contents: Read and write/ },
      { status: 403, pattern: /鉴权失败|401\/403|Contents: Read and write/ },
      { status: 409, pattern: /冲突|409/ },
    ];

    for (const testCase of cases) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'err' }), { status: testCase.status }),
      );
      let caught = '';
      try {
        await publishDataToGitHub({
          repo: 'alice/anime-bento',
          branch: 'main',
          filePath: 'public/data.json',
          token: secretToken,
          jsonContent: '{}',
        });
      } catch (err) {
        caught = err instanceof Error ? err.message : String(err);
      }
      expect(caught).toMatch(testCase.pattern);
      expect(caught).not.toContain(secretToken);
    }

    // PUT 阶段 404
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    let put404Error = '';
    try {
      await publishDataToGitHub({
        repo: 'alice/anime-bento',
        branch: 'main',
        filePath: 'public/data.json',
        token: secretToken,
        jsonContent: '{}',
      });
    } catch (err) {
      put404Error = err instanceof Error ? err.message : String(err);
    }
    expect(put404Error).toMatch(/404|未找到/);
    expect(put404Error).not.toContain(secretToken);
  });
});
