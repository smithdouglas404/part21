import { describe, expect, it } from "vitest";
import { countryOf, decide, effectivePlan, POLICY_START, summariseDecision } from "./identity";

const approved = { status: "Approved", sessionId: "s", decidedAt: "2026-12-01T00:00:00Z", expiresAt: "2099-01-01T00:00:00Z", documentCountry: "USA", ipCountry: "US", vpnOrTor: false, dataCenter: false, amlStatus: "Approved", warnings: [] };
const on = { ...POLICY_START, enforcement: "on" as const };
const beta = { plan: "beta" as const, betaDaysLeft: 20, betaEnded: false };
const signedAdmin = { orgRole: "admin" as const, agreementCurrent: true };

describe("plans, agreement and identity", () => {
  it("looks up countries locally", () => {
    expect(countryOf("8.8.8.8")).toBe("US");
    expect(countryOf("127.0.0.1")).toBeNull();
    expect(countryOf("not an ip")).toBeNull();
  });
  it("Beta lasts 30 days, then the organization is on Free", () => {
    const now = Date.parse("2026-12-06T00:00:00Z");
    expect(effectivePlan({ plan: "beta", betaStartedAt: "2026-12-01T00:00:00Z", betaEndsAt: "2026-12-31T00:00:00Z", betaTermsVersion: "x", setBy: "self", note: null }, now)).toEqual({ plan: "beta", betaDaysLeft: 25, betaEnded: false });
    expect(effectivePlan({ plan: "beta", betaStartedAt: "2026-10-01T00:00:00Z", betaEndsAt: "2026-10-31T00:00:00Z", betaTermsVersion: "x", setBy: "self", note: null }, now)).toEqual({ plan: "free", betaDaysLeft: 0, betaEnded: true });
  });
  it("no real records without a signed agreement, even with identity enforcement off", () => {
    const outsider = decide({ plan: { plan: "free", betaDaysLeft: null, betaEnded: false }, check: null, policy: POLICY_START, country: "US" });
    expect(outsider.realWork).toBe(false);
    expect(outsider.reasons[0]).toMatch(/sign the Beta agreement/);
    expect(decide({ plan: beta, check: null, policy: POLICY_START, country: "US", ...signedAdmin }).realWork).toBe(true);
    const stale = decide({ plan: beta, check: approved, policy: on, country: "US", orgRole: "member", agreementCurrent: false });
    expect(stale.realWork).toBe(false);
    expect(stale.reasons[0]).toMatch(/new version/);
    expect(decide({ plan: { plan: "free", betaDaysLeft: null, betaEnded: false }, check: null, policy: POLICY_START, country: "US", platformAdmin: true }).realWork).toBe(true);
  });
  it("with enforcement on: a paid plan and a verified identity are needed", () => {
    expect(decide({ plan: { plan: "free", betaDaysLeft: null, betaEnded: false }, check: approved, policy: on, country: "US", ...signedAdmin }).realWork).toBe(false);
    const unverified = decide({ plan: beta, check: null, policy: on, country: "US", ...signedAdmin });
    expect(unverified.realWork).toBe(false);
    expect(unverified.identity.needed).toBe(true);
    expect(unverified.reasons.join(" ")).toMatch(/Verify your identity/);
    expect(decide({ plan: beta, check: approved, policy: on, country: "US", ...signedAdmin }).realWork).toBe(true);
    expect(decide({ plan: beta, check: { ...approved, expiresAt: "2020-01-01T00:00:00Z" }, policy: on, country: "US", ...signedAdmin }).realWork).toBe(false);
    expect(decide({ plan: beta, check: null, policy: POLICY_START, country: "US", ...signedAdmin }).identity.needed).toBe(false);
  });
  it("applies country rules: block or flag", () => {
    const ent = { plan: "enterprise" as const, betaDaysLeft: null, betaEnded: false };
    const blocked = decide({ plan: ent, check: approved, policy: { ...on, allowedCountries: ["US", "CA"] }, country: "RU", ...signedAdmin });
    expect(blocked.blockedEntirely).toBe(true);
    expect(blocked.realWork).toBe(false);
    const flagged = decide({ plan: ent, check: approved, policy: { ...on, blockedCountries: ["RU"], onViolation: "flag" }, country: "RU", ...signedAdmin });
    expect(flagged.blockedEntirely).toBe(false);
    expect(flagged.realWork).toBe(true);
    expect(decide({ plan: ent, check: approved, policy: { ...on, allowedCountries: ["US"] }, country: null, ...signedAdmin }).blockedEntirely).toBe(true);
  });
  it("keeps only the summary of a Didit decision", () => {
    const s = summariseDecision({ status: "Approved", id_verifications: [{ issuing_state: "USA", portrait_image: "https://x", warnings: [] }], ip_analyses: [{ ip_country_code: "US", is_vpn_or_tor: true, is_data_center: false, warnings: [{ risk: "VPN_DETECTED" }] }], aml_screenings: [{ status: "Approved" }] });
    expect(s).toEqual({ status: "Approved", documentCountry: "USA", ipCountry: "US", vpnOrTor: true, dataCenter: false, amlStatus: "Approved", warnings: ["VPN_DETECTED"] });
  });
});
