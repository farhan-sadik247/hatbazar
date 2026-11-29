// Request bodies for the core API, validated on the server with zod.
import { z } from "zod";
import { CITIES } from "./config";

export const walletId = z
  .string({ error: "Enter the wallet id." })
  .trim()
  .regex(/^01[3-9]\d{8}$/, "Enter an 11-digit mobile number that starts with 01.");

export const pin = z.string({ error: "Enter the PIN." }).regex(/^\d{4,5}$/, "The PIN is 4 or 5 digits.");

export const registerBody = z
  .object({
    wallet_id: walletId,
    name: z.string({ error: "Enter a full name." }).trim().min(3, "Enter a full name of at least 3 letters.").max(80),
    city: z.enum(CITIES, { error: "Choose one of: " + CITIES.join(", ") + "." }),
    nid: z.string({ error: "Enter an invented NID." }).trim().min(1, "Enter an invented NID."),
    pin,
    pin_confirm: z.string({ error: "Repeat the PIN." }),
    consent: z.literal(true, { error: "Consent to the mock e-KYC check is required." }),
  })
  .refine((b) => b.pin === b.pin_confirm, { path: ["pin_confirm"], message: "The two PINs do not match." });

export const loginBody = z.object({ wallet_id: walletId, pin });

export const verifyOtpBody = z.object({
  otp: z.string({ error: "Enter the 6-digit code." }).trim().regex(/^\d{6}$/, "The code is 6 digits."),
});

/** Ops desk creates agents, merchants, sellers (and extra customers). Admins only come from the seed. */
export const adminCreateUserBody = z.object({
  wallet_id: walletId,
  name: z.string({ error: "Enter a name." }).trim().min(3, "Enter a name of at least 3 letters.").max(80),
  role: z.enum(["customer", "agent", "merchant", "seller"], {
    error: "Role must be customer, agent, merchant or seller.",
  }),
  city: z.enum(CITIES, { error: "Choose one of: " + CITIES.join(", ") + "." }),
  nid: z.string({ error: "Enter an invented NID." }).trim().min(1, "Enter an invented NID."),
  pin,
});

export const issueFloatBody = z.object({
  agent_wallet_id: walletId,
  amount: z
    .number({ error: "Enter the amount in whole taka." })
    .int("Whole taka only.")
    .min(1, "At least Tk 1.")
    .max(1_000_000, "At most Tk 10,00,000 at a time."),
});

export const quoteBody = z.object({
  type: z.enum(["send", "cash_out", "merchant_pay", "cash_in"], {
    error: "type must be send, cash_out, merchant_pay or cash_in.",
  }),
  to: z.string({ error: "Enter who to pay." }).trim().min(1, "Enter who to pay."),
  amount: z
    .number({ error: "Enter the amount in whole taka." })
    .int("Whole taka only.")
    .min(1, "At least Tk 1.")
    .max(1_000_000, "At most Tk 10,00,000."),
});

export const confirmBody = z.object({
  quote_id: z.uuid({ error: "quote_id must come from POST /api/v1/payments/quote." }),
  pin,
});

export type RegisterBody = z.infer<typeof registerBody>;
export type LoginBody = z.infer<typeof loginBody>;
