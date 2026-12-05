// Only these public values may reach the browser. Never serialize process.env.
export function publicPlatformConfig(env: NodeJS.ProcessEnv = process.env) {
  return { passwordLogin: true, setupEnabled: Boolean(env.PART21_SETUP_CODE), clerkPublishableKey: env.CLERK_PUBLISHABLE_KEY || null, otherIndustriesDate: env.PART21_OTHER_INDUSTRIES_DATE || null };
}

export function publicPlatformScript(env: NodeJS.ProcessEnv = process.env): string {
  const json = JSON.stringify(publicPlatformConfig(env)).replaceAll("<", "\\u003c");
  return `window.__APP_CONFIG__=${json};`;
}
