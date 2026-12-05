// Runtime configuration read at use time. No hosted-platform services are used.
export const ENV = {
  get appId() { return process.env.APP_ID ?? "part21-assurance-os"; },
  get cookieSecret() { return process.env.SESSION_SECRET ?? ""; },
  get databaseUrl() { return process.env.DATABASE_URL ?? ""; },
  get ownerOpenId() { return process.env.OWNER_OPEN_ID ?? ""; },
  get isProduction() { return process.env.NODE_ENV === "production"; },
  // OpenAI-compatible chat-completions endpoint. Defaults to Anthropic's
  // OpenAI-compatible API when ANTHROPIC_API_KEY is set, else OpenAI.
  get llmApiUrl() {
    if (process.env.LLM_API_URL) return process.env.LLM_API_URL;
    if (process.env.ANTHROPIC_API_KEY) return "https://api.anthropic.com/v1";
    return "https://api.openai.com/v1";
  },
  get llmApiKey() { return process.env.LLM_API_KEY ?? process.env.ANTHROPIC_API_KEY ?? process.env.OPENAI_API_KEY ?? ""; },
};
