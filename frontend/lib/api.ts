// The one way screens talk to the server: same-origin fetch to the JSON API with the
// session cookie. Every error comes back in one shape (docs/API.md), so screens can show
// `message` at the top and each `fields` entry under its input.

export type ApiErrorBody = { code: string; message: string; fields?: Record<string, string> };

/** A non-2xx answer from the API. `body` is the full JSON (holds and refusals carry extra keys). */
export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string> = {},
    public body: unknown = null,
  ) {
    super(message);
  }
}

export type ApiResult<T> = { status: number; data: T };

type Options = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  /** Query string values; empty, null and undefined are left out. */
  query?: Record<string, string | number | boolean | null | undefined>;
  signal?: AbortSignal;
};

export function withQuery(path: string, query?: Options["query"]): string {
  if (!query) return path;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === "") continue;
    qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `${path}${path.includes("?") ? "&" : "?"}${s}` : path;
}

/**
 * Calls the API. Resolves with `{ status, data }` for any 2xx (201 done, 202 held, …);
 * throws ApiFailure for anything else, including a network failure (status 0).
 */
export async function api<T = unknown>(path: string, opts: Options = {}): Promise<ApiResult<T>> {
  const init: RequestInit = {
    method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal: opts.signal,
  };
  if (opts.body !== undefined) {
    init.headers = { ...init.headers, "Content-Type": "application/json" };
    init.body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(withQuery(path, opts.query), init);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiFailure(0, "network", "Could not reach the server. Check your connection and try again.");
  }

  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }

  if (res.ok) return { status: res.status, data: json as T };

  const e = (json as { error?: ApiErrorBody } | null)?.error;
  throw new ApiFailure(
    res.status,
    e?.code ?? "http_" + res.status,
    e?.message ?? `The server answered ${res.status}.`,
    e?.fields ?? {},
    json,
  );
}

/** Turns anything thrown into an ApiFailure, so screens handle one type. */
export function asFailure(err: unknown): ApiFailure {
  if (err instanceof ApiFailure) return err;
  return new ApiFailure(0, "client", err instanceof Error ? err.message : "Something went wrong.");
}
