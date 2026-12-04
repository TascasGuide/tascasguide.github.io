/** Why a request failed, in terms the interface can act on. */
export type FailureKind = "offline" | "busy" | "rejected" | "broken";

export class ApiError extends Error {
  readonly kind: FailureKind;

  constructor(kind: FailureKind, message: string) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
  }
}

export function kindOfStatus(status: number): FailureKind {
  if (status === 429) return "busy";
  if (status >= 400 && status < 500) return "rejected";
  return "broken";
}

interface RequestOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * `fetch` with a timeout and one error type. Resolves to the parsed JSON body, or to null when
 * the server answers with no content.
 */
export async function request(url: string, options: RequestOptions = {}): Promise<unknown> {
  const { timeoutMs = 12_000, signal, ...init } = options;
  const timeout = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError("offline", "network request failed");
  }
  if (!response.ok) throw new ApiError(kindOfStatus(response.status), `HTTP ${response.status}`);
  const text = await response.text();
  if (text === "") return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError("broken", "response was not JSON");
  }
}
