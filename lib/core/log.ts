// Server logging that never prints request bodies or database row contents.
// A Postgres error's `details` can include "Failing row contains (…)" with every column of the
// row (for a user: the PIN hash and salt), so only the name, code, message and stack frames are kept.

type Loggable = { name?: unknown; code?: unknown; message?: unknown; stack?: unknown };

/** The safe parts of an error, for logs. */
export function safeError(err: unknown): { name: string; code?: string; message: string; at?: string[] } {
  if (typeof err !== "object" || err === null) {
    return { name: "Error", message: String(err).slice(0, 300) };
  }
  const e = err as Loggable;
  const message = String(e.message ?? "unknown error")
    .replace(/Failing row contains[\s\S]*/i, "Failing row contains (…removed…)")
    .slice(0, 300);
  const frames =
    typeof e.stack === "string"
      ? e.stack
          .split("\n")
          .slice(1, 6)
          .map((l) => l.trim())
      : undefined;
  return {
    name: typeof e.name === "string" ? e.name : "Error",
    ...(e.code !== undefined ? { code: String(e.code) } : {}),
    message,
    ...(frames && frames.length ? { at: frames } : {}),
  };
}

export function logError(context: string, err: unknown): void {
  console.error(`[hatbazar] ${context}`, JSON.stringify(safeError(err)));
}
