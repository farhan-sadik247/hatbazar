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
  .refine((b) => b.pin === b.pin_confirm, {
    path: ["pin_confirm"],
    message: "The two PINs do not match.",
    // Check it even when other fields are wrong, so every mistake is reported in one go.
    when: (p) => {
      const v = p.value as { pin?: unknown; pin_confirm?: unknown } | undefined;
      return typeof v?.pin === "string" && typeof v?.pin_confirm === "string";
    },
  });

export const loginBody = z.object({ wallet_id: walletId, pin });

export const verifyOtpBody = z.object({
  otp: z.string({ error: "Enter the 6-digit code." }).trim().regex(/^\d{6}$/, "The code is 6 digits."),
});

const otp = z.string({ error: "Enter the 6-digit code." }).trim().regex(/^\d{6}$/, "The code is 6 digits.");

/** Forgot PIN, step 1: prove who you are with the NID given when the wallet was opened. */
export const forgotPinBody = z.object({
  wallet_id: walletId,
  nid: z.string({ error: "Enter the NID." }).trim().regex(/^\d{10}$|^\d{13}$|^\d{17}$/, "The NID is 10, 13 or 17 digits."),
});

/** Forgot PIN, step 2: the one-time code and the new PIN, twice. */
export const resetPinBody = z
  .object({ otp, pin, pin_confirm: z.string({ error: "Repeat the new PIN." }) })
  .refine((b) => b.pin === b.pin_confirm, {
    path: ["pin_confirm"],
    message: "The two PINs do not match.",
    when: (p) => {
      const v = p.value as { pin?: unknown; pin_confirm?: unknown } | undefined;
      return typeof v?.pin === "string" && typeof v?.pin_confirm === "string";
    },
  });

/** Change PIN while signed in: the current PIN, then the new one twice. */
export const changePinBody = z
  .object({ pin, new_pin: pin, new_pin_confirm: z.string({ error: "Repeat the new PIN." }) })
  .refine((b) => b.new_pin === b.new_pin_confirm, {
    path: ["new_pin_confirm"],
    message: "The two PINs do not match.",
    when: (p) => {
      const v = p.value as { new_pin?: unknown; new_pin_confirm?: unknown } | undefined;
      return typeof v?.new_pin === "string" && typeof v?.new_pin_confirm === "string";
    },
  })
  .refine((b) => b.new_pin !== b.pin, {
    path: ["new_pin"],
    message: "Choose a PIN different from the current one.",
    when: (p) => {
      const v = p.value as { pin?: unknown; new_pin?: unknown } | undefined;
      return typeof v?.pin === "string" && typeof v?.new_pin === "string";
    },
  });

/** Ops desk creates agents, merchants, sellers (and extra customers). Admins only come from the seed. */
export const adminCreateUserBody = z.object({
  wallet_id: walletId,
  name: z.string({ error: "Enter a name." }).trim().min(3, "Enter a name of at least 3 letters.").max(80),
  // "admin" = a new ops desk account; the route allows it only for the super admin.
  role: z.enum(["customer", "agent", "merchant", "seller", "admin"], {
    error: "Role must be customer, agent, merchant, seller or admin.",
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

// ---------- Group 2: merchant desk ----------

/** Settle now, step 2: the amount shown on the preview, and the PIN. */
export const settleBody = z.object({
  amount: z
    .number({ error: "Send the amount shown by GET /api/v1/merchant/settle." })
    .int("Whole taka only.")
    .min(1, "At least Tk 1."),
  pin,
});

/** The shop's QR: optional fixed amount, JSON (default) or the SVG image. */
export const merchantQrQuery = z.strictObject(
  {
    amount: z.coerce.number().int("Whole taka only.").min(1, "At least Tk 1.").max(1_000_000, "At most Tk 10,00,000.").optional(),
    format: z.enum(["json", "svg"], { error: "format is json or svg." }).optional(),
  },
  { error: "Unknown option." },
);

// ---------- Groups 3 + 4: catalogue and bag ----------

const storeEnum = z.enum(["shop", "market"], { error: "store is shop (Hatbazar Store) or market (Bazar)." });

export const catalogueQuery = z.strictObject(
  {
    store: storeEnum.optional(),
    q: z
      .string()
      .regex(/^[\p{L}\p{M}\p{N} -]{1,40}$/u, "Search with letters, numbers and spaces (up to 40).")
      .optional(),
    category: z.string().regex(/^[A-Za-z ]{2,30}$/, "Use a category name from the list, e.g. Grocery.").optional(),
    seller: z
      .string()
      .transform((s) => s.trim().toUpperCase().replace(/^S-/, ""))
      .pipe(z.string().regex(/^01[3-9]\d{8}$/, "seller is a seller code like S-01611000001."))
      .optional(),
    in_stock: z.enum(["0", "1"], { error: "in_stock is 0 or 1." }).optional(),
    limit: z.coerce.number().int("Whole number.").min(1, "At least 1.").max(100, "At most 100.").default(50),
    offset: z.coerce.number().int("Whole number.").min(0, "At least 0.").max(100_000).default(0),
  },
  { error: "Unknown filter." },
);

export const productIdParam = z.coerce
  .number({ error: "A product id is a number." })
  .int("A product id is a whole number.")
  .min(1, "A product id is 1 or more.")
  .max(2_147_483_647, "No such product.");

export const bagAddBody = z.object({
  product_id: productIdParam,
  qty: z.number({ error: "qty is a whole number." }).int("Whole number.").min(1, "At least 1.").max(20, "At most 20.").default(1),
});

export const bagSetBody = z.object({
  qty: z.number({ error: "qty is a whole number (0 removes the line)." }).int("Whole number.").min(0, "0 removes the line.").max(20, "At most 20."),
});

export const bagQuery = z.strictObject({ store: storeEnum.optional() }, { error: "Unknown option." });

export type CatalogueQuery = z.infer<typeof catalogueQuery>;

// ---------- Groups 3 + 4: checkout, orders, Test MFS ----------

const methodEnum = z.enum(["mfs", "cod", "hatpay"], {
  error: "method is mfs (pay now on Test MFS), hatpay (pay now from your HatPay wallet) or cod (cash on delivery).",
});
const cityEnum = z.enum(CITIES, { error: "Choose one of: " + CITIES.join(", ") + "." });

export const checkoutQuery = z.strictObject(
  { store: storeEnum, method: methodEnum.default("mfs"), city: cityEnum.optional() },
  { error: "Unknown option." },
);

export const placeOrderBody = z.object({
  store: storeEnum,
  method: methodEnum,
  city: cityEnum.optional(),
  address: z
    .string({ error: "Enter the delivery address." })
    .trim()
    .min(10, "Enter the full delivery address (house, road, area).")
    .max(200, "At most 200 characters."),
});

export const orderIdParam = z.coerce
  .number({ error: "An order number is a number." })
  .int("An order number is a whole number.")
  .min(50001, "Order numbers start at 50001.")
  .max(2_147_483_647, "No such order.");

export const paymentId = z
  .string({ error: "Send the payment_id from Test MFS." })
  .trim()
  .toUpperCase()
  .regex(/^PAY[A-HJ-NP-Z2-9]{5}$/, "A payment id looks like PAY7KX2A.");

export const captureBody = z.object({ payment_id: paymentId });

export const mockPayBody = z.object({
  msisdn: z.string({ error: "Enter the test MFS number." }).trim(),
  pin: z.string({ error: "Enter the test MFS PIN." }),
  mode: z.enum(["normal", "short", "decline"], { error: "mode is normal, short (Tk 100 less) or decline." }).default("normal"),
});

// ---------- Group 4: seller listings ----------

const listingFields = {
  name: z.string({ error: "Enter the item name." }).trim().min(3, "At least 3 letters.").max(80, "At most 80 characters."),
  bn: z.string({ error: "Enter one Bangla word for the tile, e.g. শাড়ি." }).trim().min(1, "Enter one Bangla word.").max(20, "At most 20 characters."),
  blurb: z.string().trim().max(200, "At most 200 characters."),
  category: z.string({ error: "Enter a category, e.g. Textiles." }).trim().regex(/^[A-Za-z ]{2,30}$/, "Letters and spaces, 2-30, e.g. Textiles."),
  price: z.number({ error: "Price in whole taka." }).int("Whole taka only.").min(1, "At least Tk 1.").max(1_000_000, "At most Tk 10,00,000."),
  unit: z.string({ error: "Enter the unit, e.g. each, 5 kg." }).trim().min(1, "Enter the unit.").max(20, "At most 20 characters."),
};

export const listingCreateBody = z.object({
  ...listingFields,
  blurb: listingFields.blurb.default(""),
  stock: z.number({ error: "Stock is a whole number." }).int("Whole number.").min(0, "At least 0.").max(10_000, "At most 10,000."),
});

export const listingUpdateBody = z
  .strictObject(
    {
    name: listingFields.name.optional(),
    bn: listingFields.bn.optional(),
    blurb: listingFields.blurb.optional(),
    category: listingFields.category.optional(),
    price: listingFields.price.optional(),
    unit: listingFields.unit.optional(),
    active: z.boolean({ error: "active is true (on sale) or false (taken down)." }).optional(),
    add_stock: z.number({ error: "add_stock is a whole number (negative to remove)." }).int("Whole number.").min(-10_000).max(10_000, "At most 10,000 at a time.").optional(),
    },
    { error: "Not a field you can change (stock changes with add_stock)." },
  )
  .refine((b) => Object.keys(b).length > 0, { message: "Send at least one field to change.", path: ["body"] })
  .refine((b) => b.add_stock !== 0, { message: "add_stock 0 changes nothing.", path: ["add_stock"] });

export const sellerOrdersQuery = z.strictObject(
  {
    status: z
      .enum(["pending_payment", "paid", "placed", "held", "packed", "out_for_delivery", "delivered", "refunded", "cancelled"], { error: "Not an order status." })
      .optional(),
    limit: z.coerce.number().int("Whole number.").min(1, "At least 1.").max(100, "At most 100.").default(50),
  },
  { error: "Unknown filter." },
);

export const advanceBody = z.object({
  to: z.enum(["packed", "out_for_delivery", "delivered"], { error: "to is packed, out_for_delivery or delivered (the next step)." }),
});

export const cancelBody = z.object({
  reason: z.string().trim().max(200, "At most 200 characters.").optional(),
});

export const refundBody = z.object({
  reason: z.string({ error: "Say why the order is refunded (for the audit log)." }).trim().min(5, "Say why, in a few words.").max(200, "At most 200 characters."),
});

export const opsOrdersQuery = z.strictObject(
  {
    store: storeEnum.optional(),
    status: z
      .enum(["pending_payment", "paid", "placed", "held", "packed", "out_for_delivery", "delivered", "refunded", "cancelled"], { error: "Not an order status." })
      .optional(),
    method: methodEnum.optional(),
    limit: z.coerce.number().int("Whole number.").min(1, "At least 1.").max(200, "At most 200.").default(50),
    offset: z.coerce.number().int("Whole number.").min(0, "At least 0.").max(100_000).default(0),
  },
  { error: "Unknown filter." },
);

/** POST /api/v1/orders/:id/hatpay — the buyer's own HatPay PIN. */
export const hatpayPayBody = z.object({ pin });

export const ordersQuery = z.strictObject(
  {
    store: storeEnum.optional(),
    limit: z.coerce.number().int("Whole number.").min(1, "At least 1.").max(100, "At most 100.").default(50),
  },
  { error: "Unknown option." },
);

// ---------- Ops desk filters (query strings) ----------

/** A Bangladesh calendar day, YYYY-MM-DD. */
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-29.")
  .refine((s) => !Number.isNaN(Date.parse(s + "T00:00:00+06:00")) && new Date(s + "T00:00:00Z").toISOString().startsWith(s), "Not a real date.");
const word = (what: string) => z.string().regex(/^[a-z_]{2,40}$/, `${what} is lower-case letters and _ only.`);
const page = {
  limit: z.coerce.number().int("Whole number.").min(1, "At least 1.").max(200, "At most 200.").default(50),
  offset: z.coerce.number().int("Whole number.").min(0, "At least 0.").max(100_000).default(0),
};
const txnIdFilter = z
  .string()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/, "A transaction id is 8 characters, e.g. 9KX2A7QP."));
const fromTo = (o: { from?: string; to?: string }) => !o.from || !o.to || o.from <= o.to;

export const opsTransactionsQuery = z
  .strictObject(
    {
      status: z.enum(["success", "failed", "held"], { error: "status is success, failed or held." }).optional(),
      product_line: z.enum(["wallet", "merchant", "shop", "market"], { error: "product_line is wallet, merchant, shop or market." }).optional(),
      txn_type: word("txn_type").optional(),
      rule: word("rule").optional(),
      city: z.enum(CITIES, { error: "Choose one of: " + CITIES.join(", ") + "." }).optional(),
      channel: z.enum(["app", "web", "agent", "qr"], { error: "channel is app, web, agent or qr." }).optional(),
      method: z.enum(["mfs", "cod", "hatpay"], { error: "method is mfs, cod or hatpay." }).optional(),
      wallet: walletId.optional(),
      from: day.optional(),
      to: day.optional(),
      ...page,
    },
    { error: "Unknown filter." },
  )
  .refine(fromTo, { path: ["to"], message: "to must be on or after from." });

export const opsAuditQuery = z
  .strictObject(
    {
      actor: z.string().regex(/^[A-Za-z0-9_-]{2,30}$/, "actor is a wallet id or a name like seed or system.").optional(),
      action: word("action").optional(),
      txn_id: txnIdFilter.optional(),
      order_id: z.coerce.number().int("Whole number.").min(1).optional(),
      rule: word("rule").optional(),
      q: z.string().max(60, "Search at most 60 characters.").optional(),
      from: day.optional(),
      to: day.optional(),
      ...page,
    },
    { error: "Unknown filter." },
  )
  .refine(fromTo, { path: ["to"], message: "to must be on or after from." });

export const opsKycQuery = z.strictObject(
  {
    match: z.enum(["match", "partial", "missing"], { error: "match is match, partial or missing." }).optional(),
    role: z.enum(["customer", "agent", "merchant", "seller", "admin"], { error: "role is customer, agent, merchant, seller or admin." }).optional(),
    tier: z.enum(["full", "basic"], { error: "tier is full or basic." }).optional(),
    wallet: walletId.optional(),
  },
  { error: "Unknown filter." },
);

export const opsTrialBalanceQuery = z.strictObject(
  { all: z.enum(["0", "1"], { error: "all is 0 or 1." }).optional() },
  { error: "Unknown filter." },
);

export type OpsTransactionsQuery = z.infer<typeof opsTransactionsQuery>;
export type OpsAuditQuery = z.infer<typeof opsAuditQuery>;
export type OpsKycQuery = z.infer<typeof opsKycQuery>;

export type RegisterBody = z.infer<typeof registerBody>;
export type LoginBody = z.infer<typeof loginBody>;
export type ForgotPinBody = z.infer<typeof forgotPinBody>;
export type ResetPinBody = z.infer<typeof resetPinBody>;
export type ChangePinBody = z.infer<typeof changePinBody>;
