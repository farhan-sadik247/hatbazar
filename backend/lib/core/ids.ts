import { randomInt } from "node:crypto";

// Transaction ids: 8 characters from A-Z and 2-9, without 0, O, 1 and I (easy to read aloud).
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newTxnId(): string {
  let id = "";
  for (let i = 0; i < 8; i++) id += ALPHABET[randomInt(ALPHABET.length)];
  return id;
}
