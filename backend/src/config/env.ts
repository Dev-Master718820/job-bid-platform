import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  FRONTEND_URL: z.string().default("http://localhost:3000"),
  SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SUPABASE_JWKS_URL: z.url({ protocol: /^https?$/ }).optional(),
  LOG_LEVEL: z
    .enum(["silent", "fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  OPENAI_API_KEY: z.string().min(1).optional(),
  RESUME_AI_MODEL: z.string().min(1).optional(),
  RESUME_AI_MODELS: z.string().min(1).optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});

export function readEnv(input: NodeJS.ProcessEnv) {
  const values = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== ""),
  );
  const result = envSchema.safeParse(values);
  if (!result.success)
    throw new Error(
      `Invalid environment fields: ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}`,
    );
  const env = result.data;
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY;
  const secretKey = env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY;
  if (
    !publishableKey ||
    !secretKey ||
    publishableKey === secretKey ||
    publishableKey.startsWith("sb_secret_")
  ) {
    throw new Error(
      "Configure distinct Supabase publishable and server-only keys.",
    );
  }
  const frontendOrigins = env.FRONTEND_URL.split(",").map((value) => {
    const origin = new URL(value.trim());
    if (
      !["http:", "https:"].includes(origin.protocol) ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash ||
      origin.username ||
      origin.password ||
      (env.NODE_ENV === "production" && origin.protocol !== "https:")
    ) {
      throw new Error(
        "FRONTEND_URL must contain HTTP origins and use HTTPS in production.",
      );
    }
    return origin.origin;
  });
  if (
    env.NODE_ENV === "production" &&
    new URL(env.SUPABASE_URL).protocol !== "https:"
  ) {
    throw new Error("SUPABASE_URL must use HTTPS in production.");
  }
  const resumeModels = [
    ...new Set(
      [
        env.RESUME_AI_MODEL?.trim(),
        ...(env.RESUME_AI_MODELS ?? "").split(",").map((model) => model.trim()),
      ].filter((model): model is string => !!model),
    ),
  ];
  if (resumeModels.some((model) => !/^[-a-z0-9._:]{1,100}$/i.test(model)))
    throw new Error("Invalid resume AI model identifier.");
  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    frontendOrigins,
    url: env.SUPABASE_URL,
    publishableKey,
    secretKey,
    logLevel: env.LOG_LEVEL,
    resumeAi: {
      key: env.OPENAI_API_KEY?.trim() || undefined,
      model: resumeModels[0],
      models: resumeModels,
    },
    trustProxyHops: env.TRUST_PROXY_HOPS,
  };
}

export type Env = ReturnType<typeof readEnv>;
