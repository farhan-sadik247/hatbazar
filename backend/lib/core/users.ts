// Creating users and issuing agent float. Takes the Supabase client as a parameter (no "server-only"),
// so the API (register, admin) and the seed script share exactly the same code.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { City } from "./config";
import { hashPin } from "./crypto";
import { ApiError } from "./errors";
import { ekyc } from "./kyc";
import { C, D } from "./ledger-rules";
import { recordTransaction, writeAudit } from "./record";

export type Role = "customer" | "agent" | "merchant" | "seller" | "admin";

export type PublicUser = {
  wallet_id: string;
  name: string;
  role: string;
  city: string;
  tier: string;
  masked_id: string | null;
  /** True only for the super admin (GET /api/v1/me). */
  super_admin?: boolean;
};

export type NewUser = { wallet_id: string; name: string; role: Role; city: City; nid: string; pin: string };

/** Mock e-KYC, then user + ledger accounts + KYC vault record in one database transaction. */
export async function createUser(client: SupabaseClient, u: NewUser, actor: string): Promise<PublicUser> {
  const kyc = ekyc(u.nid);
  if (!kyc.ok) {
    await writeAudit(client, actor, "kyc_refused", {
      detail: `${u.role} ${u.wallet_id}: ${kyc.reason === "sanction" ? "sanction check did not clear" : "NID format not accepted"}`,
    });
    throw new ApiError(422, "kyc_refused", kyc.message, { nid: kyc.message });
  }
  const { salt, hash } = hashPin(u.pin);
  const { error } = await client.rpc("register_user", {
    p_wallet_id: u.wallet_id,
    p_name: u.name,
    p_role: u.role,
    p_city: u.city,
    p_tier: kyc.tier,
    p_masked_id: kyc.maskedId,
    p_consent: true,
    p_pin_salt: salt,
    p_pin_hash: hash,
    p_fingerprint: kyc.fingerprint,
    p_match: kyc.match,
  });
  if (error) {
    if (error.message.includes("wallet_taken")) {
      throw new ApiError(409, "wallet_taken", "A wallet with this number already exists.", {
        wallet_id: "A wallet with this number already exists.",
      });
    }
    throw new Error(error.message);
  }
  await writeAudit(client, actor, "wallet_opened", {
    detail: `${u.role} ${u.wallet_id}, ${u.city}, tier ${kyc.tier}, e-KYC ${kyc.match}`,
  });
  return { wallet_id: u.wallet_id, name: u.name.trim(), role: u.role, city: u.city, tier: kyc.tier, masked_id: kyc.maskedId };
}

/**
 * Issues test e-money float to an agent: debit SYS-ISSUE (may go negative), credit A-<wallet>.
 * Recorded as a float_issue transaction (set-up only; excluded from the export).
 */
export async function issueFloat(
  client: SupabaseClient,
  agentWalletId: string,
  amount: number,
  actor: string,
  at?: string, // seed scripts only: record the float on this date
): Promise<{ txn_id: string; agent: string; amount: number }> {
  const { data: agent, error } = await client
    .from("users")
    .select("id, wallet_id, role, city")
    .eq("wallet_id", agentWalletId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!agent || agent.role !== "agent") {
    throw new ApiError(404, "agent_not_found", `No agent has the wallet id ${agentWalletId}.`, {
      agent_wallet_id: "No agent has this wallet id.",
    });
  }
  const txnId = await recordTransaction(
    client,
    {
      product_line: "wallet",
      txn_type: "float_issue",
      to_user: agent.id,
      amount,
      channel: "agent",
      city: agent.city,
      status: "success",
      provider_ref: "ISSUE",
      ...(at ? { created_at: at } : {}),
    },
    [D("SYS-ISSUE", amount), C(`A-${agent.wallet_id}`, amount)],
    [{ actor, action: "float_issued", detail: `Tk ${amount} test e-money to agent ${agent.wallet_id}` }],
  );
  return { txn_id: txnId, agent: agent.wallet_id, amount };
}
