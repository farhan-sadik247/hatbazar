// Core settings. Fees and rule thresholds for each product will also live in this folder,
// in one place, so the API, the fees page and the rules read the same numbers.

export const CITIES = [
  "Dhaka",
  "Chattogram",
  "Sylhet",
  "Khulna",
  "Rajshahi",
  "Barishal",
  "Rangpur",
  "Mymensingh",
] as const;
export type City = (typeof CITIES)[number];

export const AUTH = {
  /** One-time code lifetime. */
  otpTtlSeconds: 180,
  /** Wrong codes allowed per sign-in (kept across resends) before the user must start again. */
  otpMaxTries: 3,
  /** Codes that can be sent per sign-in (first one + resends) before the PIN is needed again. */
  otpMaxSends: 3,
  /**
   * Main cap: wrong PINs per wallet, counted across all devices, after which every device
   * the owner has never signed in from is blocked. The owner's known devices can still try,
   * so a stranger cannot lock the owner out.
   */
  pinWalletMax: 5,
  /** Wrong PINs per wallet from one device. */
  pinDeviceMax: 5,
  /** Absolute ceiling per wallet: blocks every device, including the owner's. */
  pinCeiling: 20,
  pinWindowMinutes: 15,
  /** Signed-in session lifetime. */
  sessionHours: 8,
  /**
   * Test money has no SMS gateway, so the code is returned to the screen (and to Postman).
   * Set HATBAZAR_SHOW_OTP=false to hide it if a real SMS provider is ever added.
   */
  showOtp: process.env.HATBAZAR_SHOW_OTP !== "false",
} as const;
