// Pure helpers for building ledger entries. No database access, so tests and seed scripts can use them.

export type Entry = { account: string; debit: number; credit: number };

export const D = (account: string, amount: number): Entry => ({ account, debit: amount, credit: 0 });
export const C = (account: string, amount: number): Entry => ({ account, debit: 0, credit: amount });

/** Returns a reason the entries cannot post, or null. Mirrors the checks in post_transaction(). */
export function entryError(entries: Entry[]): string | null {
  const lines = entries.filter((e) => e.debit + e.credit > 0);
  if (!lines.length) return "bad entry: no lines to post";
  for (const e of lines) {
    if (!e.account) return "bad entry: line without an account";
    if (!Number.isInteger(e.debit) || !Number.isInteger(e.credit) || e.debit < 0 || e.credit < 0) {
      return `bad entry: ${e.account} needs whole, non-negative taka`;
    }
  }
  const debit = lines.reduce((s, e) => s + e.debit, 0);
  const credit = lines.reduce((s, e) => s + e.credit, 0);
  return debit === credit ? null : `unbalanced: debits ${debit} credits ${credit}`;
}

/** Turns a database error from post_transaction() into a sentence for the screen. */
export function describeLedgerError(message: string): string {
  const m = /insufficient:(\S+)/.exec(message);
  if (m) {
    const code = m[1];
    if (code.startsWith("W-")) return "Not enough balance in the wallet. Nothing was moved.";
    if (code.startsWith("A-")) return "The agent's float is too low for this. Nothing was moved.";
    return `${code} cannot go below zero. Nothing was moved.`;
  }
  if (message.startsWith("unbalanced")) return "The payment did not balance and was refused. Nothing was moved.";
  if (message.startsWith("already posted")) return "This payment has already been posted. Nothing was moved twice.";
  return "The payment could not be posted. Nothing was moved.";
}
