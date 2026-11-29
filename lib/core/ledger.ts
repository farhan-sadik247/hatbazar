import "server-only";
import { db } from "./db";
import { entryError, type Entry } from "./ledger-rules";

export { D, C, describeLedgerError, type Entry } from "./ledger-rules";

/** Balance = SUM(credit) - SUM(debit). There is no balance column. */
export async function balance(account: string): Promise<number> {
  const { data, error } = await db().from("balances").select("balance").eq("code", account).maybeSingle();
  if (error) throw error;
  return Number(data?.balance ?? 0);
}

/**
 * Posts entries for a transaction row that already exists.
 * The database checks again (balanced, known accounts, no overspend) and is the final word.
 */
export async function post(txnId: string, entries: Entry[]): Promise<void> {
  const problem = entryError(entries);
  if (problem) throw new Error(problem);
  const lines = entries.filter((e) => e.debit + e.credit > 0);
  const { error } = await db().rpc("post_transaction", { p_txn_id: txnId, p_entries: lines });
  if (error) throw new Error(error.message);
}
