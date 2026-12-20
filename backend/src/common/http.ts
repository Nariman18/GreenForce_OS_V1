/** A failed call to an external data source, with a message safe to show to staff. */
export class ExternalServiceError extends Error {
  constructor(
    readonly service: string,
    message: string,
    readonly status: number | null = null,
  ) {
    super(`${service}: ${message}`);
    this.name = 'ExternalServiceError';
  }
}

export interface FetchJsonOptions {
  service: string;
  timeoutMs: number;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  /** JSON body (serialised) or a form body. */
  body?: unknown;
  form?: Record<string, string>;
}

/** fetch + timeout + JSON parsing for external APIs. Returns null on 404 so callers can model "not found". */
export async function fetchJson<T = unknown>(url: string, options: FetchJsonOptions): Promise<T | null> {
  const { service, timeoutMs, method = 'GET', headers = {}, body, form } = options;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        ...headers,
      },
      body: form
        ? new URLSearchParams(form).toString()
        : body !== undefined
          ? JSON.stringify(body)
          : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    throw new ExternalServiceError(service, timedOut ? `no response within ${timeoutMs} ms` : 'unreachable');
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new ExternalServiceError(service, `HTTP ${response.status}`, response.status);
  try {
    return (await response.json()) as T;
  } catch {
    throw new ExternalServiceError(service, 'returned a response that is not JSON', response.status);
  }
}
