import { afterEach, describe, expect, it } from "vitest";
import { publicBaseUrl, requirePublicBaseUrl, SetupError } from "./_core/public-url";

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

describe("public address", () => {
  it("prefers the administrator's setting", () => {
    process.env.PART21_PUBLIC_URL = "https://part21.example.com/"; process.env.RAILWAY_PUBLIC_DOMAIN = "x.up.railway.app";
    expect(publicBaseUrl()).toBe("https://part21.example.com");
  });
  it("uses this environment's own Railway domain, never production", () => {
    delete process.env.PART21_PUBLIC_URL; process.env.RAILWAY_PUBLIC_DOMAIN = "part21-app-fork.up.railway.app";
    expect(publicBaseUrl()).toBe("https://part21-app-fork.up.railway.app");
  });
  it("says what to do next when nothing is set", () => {
    delete process.env.PART21_PUBLIC_URL; delete process.env.RAILWAY_PUBLIC_DOMAIN;
    expect(publicBaseUrl()).toBeNull();
    try { requirePublicBaseUrl("for a test"); throw new Error("expected SetupError"); }
    catch (e) {
      expect(e).toBeInstanceOf(SetupError);
      const body = (e as SetupError).toJSON();
      expect(body.setting).toBe("PART21_PUBLIC_URL");
      expect(body.fix.join(" ")).toMatch(/Railway.*Variables.*PART21_PUBLIC_URL.*Redeploy/s);
    }
  });
});
