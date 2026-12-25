/** What went wrong with a call, in words for the person holding the phone. */
export class ApiError extends Error {
  constructor(
    /** 0 means the server was never reached. */
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
  get offline() {
    return this.status === 0;
  }
}

export async function callApi<T>(
  path: string,
  options: { method?: string; body?: unknown; raw?: BodyInit; timeoutMs?: number } = {},
): Promise<T> {
  const { body, raw, timeoutMs = 30_000 } = options;
  const method = options.method ?? (body !== undefined ? "POST" : "GET");
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(path, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal: stop.signal,
      cache: "no-store",
      // A client's page sends no referrer, and some browsers then hide where the call came from too.
      referrerPolicy: "same-origin",
    });
    data = await response.json().catch(() => null);
  } catch {
    throw new ApiError(0, "offline", "No signal. Try again when you have some.");
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const error = (data as { error?: { code: string; message: string } } | null)?.error;
    throw new ApiError(response.status, error?.code ?? "server", error?.message ?? "Something broke on our side. Try again in a minute.");
  }
  if (data === null) throw new ApiError(0, "offline", "The answer didn't arrive. Try again.");
  return data as T;
}
