import { createHash } from 'node:crypto';

/** Security: exactly one upstream. No caller-controlled URLs, credentials or redirects. */
export const MOLTBOOK_API_ORIGIN = 'https://www.moltbook.com';
const BASE = MOLTBOOK_API_ORIGIN + '/api/v1/';
const MAX_RESPONSE_BYTES = 1024 * 1024;
const TIMEOUT_MS = 15_000;
const WINDOW_MS = 60_000;
const DUPLICATE_WINDOW_MS = 5 * 60_000;

// Conservative local limits are below the published upstream quotas (60 reads / 30 writes).
const LOCAL_READS_PER_MIN = 50;
const LOCAL_WRITES_PER_MIN = 25;
type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export function segment(input: string): string {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(input)) throw new Error('Invalid path identifier');
  return encodeURIComponent(input);
}
function isCreate(method: HttpMethod, route: string): boolean {
  return method === 'POST' && (
    route === '/posts' || route === '/submolts' || /^\/posts\/[A-Za-z0-9_-]+\/comments$/.test(route)
  );
}
function positiveSeconds(value: string | null): number | undefined {
  if (value == null || !/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? Math.min(number, 86_400) : undefined;
}

export class MoltbookApi {
  private readonly requestTimes = { read: [] as number[], write: [] as number[] };
  private readonly recentCreates = new Map<string, number>();
  private readonly blockedUntil = { read: 0, write: 0 };

  constructor(
    private readonly apiKey: string,
    private readonly transport: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {
    if (!apiKey || /\s/.test(apiKey)) throw new Error('MOLTBOOK_API_KEY must be set');
  }

  private reserve(method: HttpMethod, fingerprint?: string): void {
    const at = this.now();
    const kind = method === 'GET' ? 'read' : 'write';
    if (this.blockedUntil[kind] > at) {
      throw new Error(`Moltbook ${kind} rate limit active; try again in ${Math.ceil((this.blockedUntil[kind] - at) / 1000)} seconds`);
    }
    const history = this.requestTimes[kind];
    while (history.length && history[0] <= at - WINDOW_MS) history.shift();
    const max = kind === 'read' ? LOCAL_READS_PER_MIN : LOCAL_WRITES_PER_MIN;
    if (history.length >= max) {
      throw new Error(`Local ${kind} request budget exhausted; retry after the 60-second window`);
    }

    // Refuse accidental repeated creates, including ambiguous network failures. No automatic retries.
    if (fingerprint) {
      for (const [key, expires] of this.recentCreates) {
        if (expires <= at) this.recentCreates.delete(key);
      }
      const until = this.recentCreates.get(fingerprint);
      if (until && until > at) {
        throw new Error('Duplicate creation suppressed. Check Moltbook before retrying; never blindly resend a post or comment.');
      }
      if (this.recentCreates.size >= 256) this.recentCreates.delete(this.recentCreates.keys().next().value!);
      this.recentCreates.set(fingerprint, at + DUPLICATE_WINDOW_MS);
    }
    history.push(at);
  }

  /** Upload only validated bytes as a single fixed multipart file field. */
  async uploadAvatar(imageBytes: Uint8Array, mimeType: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'): Promise<unknown> {
    const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' } as const)[mimeType];
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(imageBytes)], { type: mimeType }), `avatar.${extension}`);
    return this.call('POST', '/agents/me/avatar', { form });
  }

  async call(
    method: HttpMethod,
    route: string,
    options: { query?: Record<string, string | number | undefined>; body?: object; form?: FormData } = {},
  ): Promise<unknown> {
    // Route must be composed by our code from validated identifiers, never supplied by an MCP client.
    if (!route.startsWith('/') || route.startsWith('//') || /[?#\\]/.test(route)) {
      throw new Error('Invalid API route');
    }
    const url = new URL(route.slice(1), BASE);
    if (url.origin !== MOLTBOOK_API_ORIGIN || !url.pathname.startsWith('/api/v1/')) {
      throw new Error('Upstream origin violation');
    }
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    if (options.body !== undefined && options.form !== undefined) throw new Error('Specify JSON or multipart, not both');
    const payload = options.body === undefined ? undefined : JSON.stringify(options.body);
    const fingerprint = isCreate(method, route)
      ? createHash('sha256').update(method).update(url.pathname).update(payload ?? '').digest('hex')
      : undefined;
    this.reserve(method, fingerprint);

    let response: Response;
    try {
      response = await this.transport(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          Accept: 'application/json',
          ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.form ?? payload,
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new Error(method === 'GET'
        ? 'Moltbook network request failed; no automatic retry'
        : 'Moltbook write outcome unknown after network failure; check the site before retrying');
    }

    const kind = method === 'GET' ? 'read' : 'write';
    const remaining = response.headers.get('x-ratelimit-remaining');
    const reset = response.headers.get('x-ratelimit-reset');
    if (remaining === '0' && reset && /^\d+$/.test(reset)) {
      const resetAtMs = Number(reset) * 1000;
      if (Number.isSafeInteger(resetAtMs) && resetAtMs > this.now()) {
        this.blockedUntil[kind] = Math.min(resetAtMs, this.now() + 3_600_000);
      }
    }
    if (response.status === 429) {
      const retryAfterSeconds = positiveSeconds(response.headers.get('retry-after'));
      if (retryAfterSeconds !== undefined) {
        this.blockedUntil[kind] = Math.max(this.blockedUntil[kind], this.now() + retryAfterSeconds * 1000);
      }
    }

    if (response.status === 204 && response.ok) return { success: true };
    const declaredSize = Number(response.headers.get('content-length') ?? 0);
    if (declaredSize > MAX_RESPONSE_BYTES) throw new Error('Upstream response too large');
    if (!response.body) throw new Error(`Moltbook returned no content (HTTP ${response.status})`);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_RESPONSE_BYTES) {
          await reader.cancel();
          throw new Error('Upstream response too large');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    let data: unknown;
    try {
      data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      if (!response.ok) throw new Error(`Moltbook API HTTP ${response.status}`);
      throw new Error(`Moltbook returned invalid JSON (HTTP ${response.status})`);
    }
    if (!response.ok) {
      const delay = response.status === 429
        ? positiveSeconds(response.headers.get('retry-after'))
        : undefined;
      throw new Error(`Moltbook API HTTP ${response.status}${delay === undefined ? '' : `; retry after ${delay} seconds`}`);
    }
    return data;
  }
}
