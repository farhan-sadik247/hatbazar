import { describe, expect, it } from "vitest";
import { hashPin, newOtp, otpHash, pinMatches, sameHash } from "@/backend/lib/core/crypto";
import { ekyc } from "@/backend/lib/core/kyc";
import { loginBody, registerBody, verifyOtpBody } from "@/backend/lib/core/schemas";
import { ApiError, readJson } from "@/backend/lib/core/http";

describe("PIN hashing", () => {
  it("matches the right PIN and rejects a wrong one", () => {
    const { salt, hash } = hashPin("1234");
    expect(pinMatches("1234", salt, hash)).toBe(true);
    expect(pinMatches("1235", salt, hash)).toBe(false);
  });

  it("never stores the PIN: same PIN, different salt, different hash", () => {
    const a = hashPin("1234");
    const b = hashPin("1234");
    expect(a.hash).not.toBe(b.hash);
    expect(a.hash).not.toContain("1234");
  });

  it("rejects malformed PINs without throwing", () => {
    const { salt, hash } = hashPin("1234");
    expect(pinMatches("12a4", salt, hash)).toBe(false);
    expect(pinMatches("1234", salt, "not-a-hash")).toBe(false);
  });
});

describe("one-time code", () => {
  it("is 6 digits", () => {
    for (let i = 0; i < 50; i++) expect(newOtp()).toMatch(/^\d{6}$/);
  });

  it("hashes per user, so the same code differs between users", () => {
    expect(otpHash("user-a", "123456")).not.toBe(otpHash("user-b", "123456"));
    expect(sameHash(otpHash("u", "111111"), otpHash("u", "111111"))).toBe(true);
    expect(sameHash(otpHash("u", "111111"), otpHash("u", "111112"))).toBe(false);
  });
});

describe("mock e-KYC", () => {
  it("full match gives the full tier and a masked id", () => {
    expect(ekyc("1990123456789")).toMatchObject({ ok: true, match: "match", tier: "full", maskedId: "****-****-6789" });
  });

  it("ending in 00 is a partial match on the basic tier", () => {
    expect(ekyc("1990123456700")).toMatchObject({ ok: true, match: "partial", tier: "basic" });
  });

  it("ending in 13 fails the sanction check", () => {
    expect(ekyc("1990123456713")).toMatchObject({ ok: false, reason: "sanction" });
  });

  it("refuses lengths other than 10, 13 or 17", () => {
    expect(ekyc("12345")).toMatchObject({ ok: false, reason: "format" });
  });

  it("keeps only a fingerprint, never the NID", () => {
    const r = ekyc("1990123456789");
    expect(r.ok && r.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(r)).not.toContain("1990123456789");
  });
});

describe("request validation", () => {
  const good = {
    wallet_id: "01799000001",
    name: "Test Customer",
    city: "Dhaka",
    nid: "1990123456789",
    pin: "1234",
    pin_confirm: "1234",
    consent: true,
  };

  it("accepts a valid registration", () => {
    expect(registerBody.safeParse(good).success).toBe(true);
  });

  it("reports mismatched PINs on pin_confirm", () => {
    // Reported together with other mistakes, not only once everything else is right.
    const both = registerBody.safeParse({ ...good, city: "Paris", consent: false, pin_confirm: "9999" });
    expect(both.success).toBe(false);
    expect(new Set(both.error!.issues.map((i) => String(i.path[0])))).toEqual(new Set(["city", "consent", "pin_confirm"]));
    const r = registerBody.safeParse({ ...good, pin_confirm: "9999" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["pin_confirm"]);
  });

  it("requires consent, a known city and a mobile-style wallet id", () => {
    expect(registerBody.safeParse({ ...good, consent: false }).success).toBe(false);
    expect(registerBody.safeParse({ ...good, city: "Paris" }).success).toBe(false);
    expect(loginBody.safeParse({ wallet_id: "12345", pin: "1234" }).success).toBe(false);
  });

  it("accepts only 6-digit codes", () => {
    expect(verifyOtpBody.safeParse({ otp: "123456" }).success).toBe(true);
    expect(verifyOtpBody.safeParse({ otp: "12345" }).success).toBe(false);
  });
});

describe("readJson", () => {
  const req = (body: string, type = "application/json") =>
    new Request("http://x/api", { method: "POST", headers: { "content-type": type }, body });

  it("refuses non-JSON content types (blocks cross-site form posts)", async () => {
    await expect(readJson(req("a=1", "application/x-www-form-urlencoded"), loginBody)).rejects.toMatchObject({
      status: 415,
    });
  });

  it("returns field errors with status 422", async () => {
    const err = (await readJson(req(JSON.stringify({ wallet_id: "1", pin: "x" })), loginBody).catch(
      (e: unknown) => e,
    )) as ApiError;
    expect(err.status).toBe(422);
    expect(Object.keys(err.fields ?? {})).toEqual(expect.arrayContaining(["wallet_id", "pin"]));
  });
});
