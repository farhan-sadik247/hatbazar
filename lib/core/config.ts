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
  /** Wrong PINs per wallet from one device inside the window. */
  pinDeviceMax: 5,
  /**
   * Wrong PINs per wallet from all devices the owner has never used. A device the owner
   * has signed in from is not blocked by this cap, so a stranger cannot lock the owner out.
   */
  pinWalletMax: 20,
  pinWindowMinutes: 15,
  /** Signed-in session lifetime. */
  sessionHours: 8,
  /**
   * Test money has no SMS gateway, so the code is returned to the screen (and to Postman).
   * Set HATBAZAR_SHOW_OTP=false to hide it if a real SMS provider is ever added.
   */
  showOtp: process.env.HATBAZAR_SHOW_OTP !== "false",
} as const;
