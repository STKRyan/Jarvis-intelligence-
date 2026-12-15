import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import {
  parseRepositoryUpload,
  pushFilesToGitHub,
} from '../src/server/repository-upload.ts';

const encode = (value: string) => Buffer.from(value).toString('base64');

test('accepts a bounded multi-file upload with a valid commit message', () => {
  assert.deepEqual(
    parseRepositoryUpload({
      message: ' Add repository uploader ',
      files: [
        { path: 'src/feature.ts', contentBase64: encode('export {};') },
        { path: 'public/icon.bin', contentBase64: encode('\u0000\u0001') },
      ],
    }),
    {
      message: 'Add repository uploader',
      files: [
        { path: 'src/feature.ts', contentBase64: encode('export {};') },
        { path: 'public/icon.bin', contentBase64: encode('\u0000\u0001') },
      ],
    }
  );
});

test('rejects unsafe paths, duplicate destinations, malformed base64, and credential-like content', () => {
  const invalidCases = [
    { path: '../outside.ts', contentBase64: encode('code') },
    { path: '.github/workflows/release.yml', contentBase64: encode('code') },
    { path: '.env', contentBase64: encode('code') },
    { path: 'src/key.pem', contentBase64: encode('code') },
    { path: 'src/secret.ts', contentBase64: encode('code') },
    { path: 'src/bad.ts', contentBase64: 'not base64' },
    { path: 'src/key.ts', contentBase64: encode('GEMINI_API_KEY=abcdefghijklmnop') },
  ];

  for (const file of invalidCases) {
    assert.throws(
      () => parseRepositoryUpload({ message: 'upload', files: [file] }),
      TypeError
    );
  }
  assert.throws(
    () => parseRepositoryUpload({
      message: 'upload',
      files: [
        { path: 'same.ts', contentBase64: encode('one') },
        { path: 'same.ts', contentBase64: encode('two') },
      ],
    }),
    /same destination path/
  );
});

test('rejects oversized uploads and invalid commit messages', () => {
  assert.throws(
    () => parseRepositoryUpload({
      message: 'upload',
      files: [{ path: 'large.bin', contentBase64: Buffer.alloc(1_000_001).toString('base64') }],
    }),
    /1 MB/
  );
  assert.throws(
    () => parseRepositoryUpload({ message: ' '.repeat(121), files: [{ path: 'a', contentBase64: '' }] }),
    /Commit message/
  );
  assert.throws(
    () => parseRepositoryUpload({ message: 'upload', files: Array(11).fill({ path: 'a', contentBase64: '' }) }),
    /between 1 and 10/
  );
});

test('creates one commit for all files and advances the configured branch without force', async () => {
  const calls: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string'
      ? JSON.parse(init.body) as Record<string, unknown>
      : undefined;
    calls.push({ url, method, body });

    const responseBody = url.endsWith('/git/ref/heads/main')
      ? { object: { sha: 'parent-sha' } }
      : url.endsWith('/git/commits/parent-sha')
      ? { tree: { sha: 'base-tree-sha' } }
      : url.endsWith('/git/blobs')
      ? { sha: 'blob-sha' }
      : url.endsWith('/git/trees')
      ? { sha: 'new-tree-sha' }
      : url.endsWith('/git/commits')
      ? { sha: 'new-commit-sha', html_url: 'https://github.com/STKRyan/Jarvis-intelligence-/commit/new-commit-sha' }
      : { ref: 'refs/heads/main' };
    return new Response(JSON.stringify(responseBody), { status: 200 });
  };

  const result = await pushFilesToGitHub(
    {
      message: 'Upload a module',
      files: [
        { path: 'src/a.ts', contentBase64: encode('export const a = 1;') },
        { path: 'assets/icon.bin', contentBase64: encode('\u0000\u0001') },
      ],
    },
    {
      owner: 'STKRyan',
      repo: 'Jarvis-intelligence-',
      branch: 'main',
      token: 'test-token',
      fetchImpl: mockFetch,
    }
  );

  assert.equal(result.sha, 'new-commit-sha');
  assert.equal(calls.filter((call) => call.url.endsWith('/git/commits') && call.method === 'POST').length, 1);
  const treeCall = calls.find((call) => call.url.endsWith('/git/trees'));
  assert.equal((treeCall?.body?.tree as unknown[]).length, 2);
  const refUpdate = calls.find((call) => call.method === 'PATCH');
  assert.equal(refUpdate?.body?.force, false);
  assert.equal(refUpdate?.body?.sha, 'new-commit-sha');
});
