// Mock MFS payment service ("Hatbazar Pay", test money only).
// The server calls it like an outside provider: it returns a reference and the amount it
// approved, and the server checks that amount against the quote before anything posts.
import { randomInt } from "node:crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type TransferResult = { ref: string; amount: number; status: "approved" | "declined" };

export function transfer(req: { amount: number }): TransferResult {
  let ref = "HP";
  for (let i = 0; i < 10; i++) ref += ALPHABET[randomInt(ALPHABET.length)];
  return { ref, amount: req.amount, status: "approved" };
}
