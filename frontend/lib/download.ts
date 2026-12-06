"use client";

// Saving a file from the browser under a name we choose, so it always keeps its extension
// (the server sends exports as "inline", and some browsers then save them without one).

import { ApiFailure } from "./api";

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Let the browser start the download before the object URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** GET a same-origin file with the session cookie; throws an ApiFailure with the server's message. */
export async function fetchText(path: string): Promise<string> {
  const res = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  const text = await res.text();
  if (!res.ok) {
    let message = `The server answered ${res.status}.`;
    try {
      message = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? message;
    } catch {
      /* not JSON: keep the status message */
    }
    throw new ApiFailure(res.status, `http_${res.status}`, message);
  }
  return text;
}

/** Today in Bangladesh as YYYY-MM-DD, for file names (hatbazar-transactions-2026-12-01.xlsx). */
export function todayStamp(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}
