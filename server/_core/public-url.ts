/**
 * The app's own public address. Never a hard-coded production address.
 *
 * 1. PART21_PUBLIC_URL, when an administrator has set it (needed for a custom domain).
 * 2. Otherwise Railway's own RAILWAY_PUBLIC_DOMAIN, which Railway sets for every environment,
 *    so a fork or test environment always resolves to itself, never to production.
 * 3. Otherwise null, and callers that need it raise SetupError, which says exactly what to do.
 */
export function publicBaseUrl(): string | null {
  const explicit = (process.env.PART21_PUBLIC_URL ?? "").trim().replace(/\/$/, "");
  if (explicit) return explicit;
  const railway = (process.env.RAILWAY_PUBLIC_DOMAIN ?? "").trim();
  if (railway) return `https://${railway}`;
  return null;
}

export function publicBaseUrlSource(): "PART21_PUBLIC_URL" | "RAILWAY_PUBLIC_DOMAIN" | "missing" {
  if ((process.env.PART21_PUBLIC_URL ?? "").trim()) return "PART21_PUBLIC_URL";
  if ((process.env.RAILWAY_PUBLIC_DOMAIN ?? "").trim()) return "RAILWAY_PUBLIC_DOMAIN";
  return "missing";
}

/** A missing or wrong setting. The message says what is wrong; `fix` says what to do next, step by step. */
export class SetupError extends Error {
  readonly code = "SETUP_REQUIRED";
  readonly status = 503;
  constructor(readonly setting: string, message: string, readonly fix: string[]) {
    super(`${message} To fix: ${fix.join(" ")}`);
  }
  toJSON() { return { ok: false, code: this.code, setting: this.setting, error: this.message, fix: this.fix }; }
}

export function requirePublicBaseUrl(purpose: string): string {
  const url = publicBaseUrl();
  if (url) return url;
  throw new SetupError("PART21_PUBLIC_URL", `The app doesn't know its own web address, which it needs ${purpose}.`, [
    "1. Open the Railway project, select the part21-app service and go to Variables.",
    "2. Add PART21_PUBLIC_URL with the address people use to open the app, for example https://part21.yourcompany.com (no trailing slash).",
    "3. Redeploy the service. On Railway this is only needed for a custom domain: the app uses Railway's own domain automatically.",
  ]);
}
