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
  /** Wrong codes allowed before the code is deleted and the user must start again. */
  otpMaxTries: 3,
  /** Wrong PINs allowed per wallet inside the window before sign-in is paused. */
  pinMaxFailures: 5,
  pinWindowMinutes: 15,
  /** Signed-in session lifetime. */
  sessionHours: 8,
  /**
   * Test money has no SMS gateway, so the code is returned to the screen (and to Postman).
   * Set HATBAZAR_SHOW_OTP=false to hide it if a real SMS provider is ever added.
   */
  showOtp: process.env.HATBAZAR_SHOW_OTP !== "false",
} as const;
