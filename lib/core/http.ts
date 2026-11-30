// One response shape for the whole API.
//   success: the JSON body, HTTP 2xx
//   error:   { "error": { "code": "validation", "message": "…", "fields": { "pin": "…" } } }
import { unstable_rethrow } from "next/navigation";
import type { ZodType } from "zod";

import { ApiError } from "./errors";
import { logError } from "./log";

export { ApiError };

const NO_STORE = { "Cache-Control": "no-store" };

export function ok(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

export function fail(err: unknown): Response {
  if (err instanceof ApiError) {
    const body: { code: string; message: string; fields?: Record<string, string> } = {
      code: err.code,
      message: err.message,
    };
    if (err.fields) body.fields = err.fields;
    return Response.json({ error: body }, { status: err.status, headers: NO_STORE });
  }
  // Unexpected: log the safe parts on the server (never row contents), never leak internals to the client.
  logError("unexpected error", err);
  return Response.json(
    { error: { code: "internal", message: "The server hit an error. Nothing was changed. Try again." } },
    { status: 500, headers: NO_STORE },
  );
}

/** Wraps a route handler so thrown ApiErrors become JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      // Let Next.js internal signals through (e.g. "this route is dynamic" during the build).
      unstable_rethrow(err);
      return fail(err);
    }
  };
}

/**
 * Reads and validates a JSON body. Requiring application/json also means a plain
 * HTML form on another site cannot post to the API with the user's cookie.
 */
export async function readJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Send the body as JSON with Content-Type: application/json.");
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "bad_json", "The request body is not valid JSON.");
  }
  return validate(raw, schema, "Some fields need fixing.");
}

/**
 * Reads and validates the query string (?status=held&limit=50). Empty values count as not given.
 * Same 422 error shape as a body, with one entry per bad filter.
 */
export function readQuery<T>(req: Request, schema: ZodType<T>): T {
  const raw: Record<string, string> = {};
  for (const [k, v] of new URL(req.url).searchParams) if (v.trim() !== "") raw[k] = v.trim();
  return validate(raw, schema, "Some filters need fixing.");
}

function validate<T>(raw: unknown, schema: ZodType<T>, message: string): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.code === "unrecognized_keys" ? String(issue.keys[0]) : String(issue.path[0] ?? "body");
      if (!fields[key]) fields[key] = issue.message;
    }
    throw new ApiError(422, "validation", message, fields);
  }
  return parsed.data;
}
