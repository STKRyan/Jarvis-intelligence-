export interface RepositoryUploadFile {
  path: string;
  contentBase64: string;
}

export interface RepositoryUploadPayload {
  message: string;
  files: RepositoryUploadFile[];
}

const MAX_FILES = 10;
const MAX_TOTAL_BYTES = 1_000_000;

const SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i,
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[A-Za-z0-9-]{20,})\b/,
  /\b(?:GEMINI_API_KEY|OPENAI_API_KEY|DISCORD_BOT_TOKEN|DATABASE_URL|PASSWORD|SECRET_KEY)\s*[:=]\s*["']?(?!YOUR_|MY_|<|process\.env)[A-Za-z0-9/+=_.:-]{12,}/i,
];

function isSafePath(filePath: string): boolean {
  if (
    filePath.length === 0 ||
    filePath.length > 240 ||
    filePath.startsWith('/') ||
    filePath.includes('\\') ||
    filePath.includes('\0')
  ) {
    return false;
  }

  const segments = filePath.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..' || segment.startsWith('.git'))) {
    return false;
  }

  const lowerPath = filePath.toLowerCase();
  const fileName = segments.at(-1)?.toLowerCase() ?? '';
  return !(
    segments.some((segment) => segment.toLowerCase() === '.github') ||
    fileName.startsWith('.env') ||
    /(?:secret|credential)/i.test(fileName) ||
    /\.(?:pem|key|p12|pfx)$/i.test(fileName) ||
    lowerPath.startsWith('.')
  );
}

function decodeFile(contentBase64: string): Buffer | null {
  if (
    contentBase64.length > Math.ceil(MAX_TOTAL_BYTES / 3) * 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(contentBase64)
  ) {
    return null;
  }

  const decoded = Buffer.from(contentBase64, 'base64');
  return decoded.toString('base64') === contentBase64 ? decoded : null;
}

export function parseRepositoryUpload(value: unknown): RepositoryUploadPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Upload request must be a JSON object.');
  }

  const body = value as Record<string, unknown>;
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 120) {
    throw new TypeError('Commit message must contain between 1 and 120 characters.');
  }

  if (!Array.isArray(body.files) || body.files.length === 0 || body.files.length > MAX_FILES) {
    throw new TypeError(`Choose between 1 and ${MAX_FILES} files to upload.`);
  }

  const seenPaths = new Set<string>();
  let totalBytes = 0;
  const files: RepositoryUploadFile[] = body.files.map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new TypeError('Each uploaded file must include a path and base64 content.');
    }

    const file = value as Record<string, unknown>;
    if (typeof file.path !== 'string' || typeof file.contentBase64 !== 'string') {
      throw new TypeError('Each uploaded file must include a path and base64 content.');
    }
    const filePath = file.path;
    const contentBase64 = file.contentBase64;
    if (!isSafePath(filePath)) {
      throw new TypeError(`The destination path is not allowed: ${filePath || '(empty)'}.`);
    }
    if (seenPaths.has(filePath)) {
      throw new TypeError(`The upload contains the same destination path more than once: ${filePath}.`);
    }
    seenPaths.add(filePath);

    const decoded = decodeFile(contentBase64);
    if (!decoded) {
      throw new TypeError(`File content for ${filePath} is not valid base64.`);
    }
    totalBytes += decoded.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new TypeError('The combined upload size cannot exceed 1 MB.');
    }

    const content = decoded.toString('latin1');
    if (SECRET_PATTERNS.some((pattern) => pattern.test(content))) {
      throw new TypeError(`Secret-like content was detected in ${filePath}; remove credentials before uploading.`);
    }

    return { path: filePath, contentBase64 };
  });

  return { message, files };
}

interface GitHubRefResponse {
  object: { sha: string };
}

interface GitHubCommitResponse {
  tree: { sha: string };
}

interface GitHubCreatedResponse {
  sha: string;
  html_url: string;
}

async function githubRequest<T>(
  url: string,
  token: string,
  fetchImpl: typeof fetch,
  init: RequestInit = {}
): Promise<T> {
  const response = await fetchImpl(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'Jarvis-Repository-Uploader',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`GitHub API request failed with status ${response.status}.`);
  }
  return response.json() as Promise<T>;
}

export async function pushFilesToGitHub(
  payload: RepositoryUploadPayload,
  options: {
    owner: string;
    repo: string;
    branch: string;
    token: string;
    fetchImpl?: typeof fetch;
  }
): Promise<{ sha: string; url: string }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const apiRoot = `https://api.github.com/repos/${encodeURIComponent(options.owner)}/${encodeURIComponent(options.repo)}`;
  const branchPath = options.branch.split('/').map(encodeURIComponent).join('/');
  const ref = await githubRequest<GitHubRefResponse>(
    `${apiRoot}/git/ref/heads/${branchPath}`,
    options.token,
    fetchImpl
  );
  const parentSha = ref.object.sha;
  const parent = await githubRequest<GitHubCommitResponse>(
    `${apiRoot}/git/commits/${encodeURIComponent(parentSha)}`,
    options.token,
    fetchImpl
  );

  const treeEntries = await Promise.all(payload.files.map(async (file) => {
    const blob = await githubRequest<{ sha: string }>(
      `${apiRoot}/git/blobs`,
      options.token,
      fetchImpl,
      {
        method: 'POST',
        body: JSON.stringify({ content: file.contentBase64, encoding: 'base64' }),
      }
    );
    return { path: file.path, mode: '100644', type: 'blob', sha: blob.sha };
  }));

  const tree = await githubRequest<{ sha: string }>(
    `${apiRoot}/git/trees`,
    options.token,
    fetchImpl,
    {
      method: 'POST',
      body: JSON.stringify({ base_tree: parent.tree.sha, tree: treeEntries }),
    }
  );
  const commit = await githubRequest<GitHubCreatedResponse>(
    `${apiRoot}/git/commits`,
    options.token,
    fetchImpl,
    {
      method: 'POST',
      body: JSON.stringify({ message: payload.message, tree: tree.sha, parents: [parentSha] }),
    }
  );

  await githubRequest<GitHubCreatedResponse>(
    `${apiRoot}/git/refs/heads/${branchPath}`,
    options.token,
    fetchImpl,
    {
      method: 'PATCH',
      body: JSON.stringify({ sha: commit.sha, force: false }),
    }
  );

  return { sha: commit.sha, url: commit.html_url };
}
