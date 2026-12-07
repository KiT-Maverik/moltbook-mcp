/** Single-origin Moltbook client. Never accept URLs or API keys from tool calls. */
export const MOLTBOOK_API_ORIGIN = 'https://www.moltbook.com';
const BASE = MOLTBOOK_API_ORIGIN + '/api/v1/';
const MAX_RESPONSE_BYTES = 1024 * 1024;
const TIMEOUT_MS = 15_000;

export function segment(input: string): string {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(input)) {
    throw new Error('Invalid path identifier');
  }
  return encodeURIComponent(input);
}

export class MoltbookApi {
  constructor(
    private readonly apiKey: string,
    private readonly transport: typeof fetch = fetch,
  ) {
    if (!apiKey || /\s/.test(apiKey)) throw new Error('MOLTBOOK_API_KEY must be set');
  }

  async call(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    route: string,
    options: { query?: Record<string, string | number | undefined>; body?: object } = {},
  ): Promise<unknown> {
    // Route must be assembled by our code, never accepted from MCP tool arguments.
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

    const response = await this.transport(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    // DELETE-style endpoints may succeed with HTTP 204 and no JSON body.
    if (response.status === 204 && response.ok) return { success: true };
    const declaredSize = Number(response.headers.get('content-length') ?? 0);
    if (declaredSize > MAX_RESPONSE_BYTES) throw new Error('Upstream response too large');
    if (!response.body) throw new Error('Upstream returned an empty response');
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
    const body = Buffer.concat(chunks).toString('utf8');
    let data: unknown;
    try {
      data = JSON.parse(body);
    } catch {
      throw new Error(`Moltbook returned invalid JSON (HTTP ${response.status})`);
    }
    if (!response.ok) {
      const retry = response.status === 429
        ? `; retry after ${Number(response.headers.get('retry-after') ?? 0) || 'unspecified'} seconds`
        : '';
      // Deliberately do not echo arbitrary upstream error text, which can include untrusted data.
      throw new Error(`Moltbook API HTTP ${response.status}${retry}`);
    }
    return data;
  }
}
