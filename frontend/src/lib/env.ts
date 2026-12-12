import { z } from "zod";

const publicEnv = z.object({
  supabaseUrl: z.url({ protocol: /^https?$/ }),
  publishableKey: z
    .string()
    .min(1)
    .refine((key) => !key.startsWith("sb_secret_")),
  apiUrl: z.url({ protocol: /^https?$/ }).transform((value) => {
    const url = new URL(value);
    return url.pathname === "/" ? `${url.origin}/api/v1` : value;
  }),
});

export function clientEnv() {
  return publicEnv.parse({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    apiUrl: process.env.NEXT_PUBLIC_API_URL,
  });
}
