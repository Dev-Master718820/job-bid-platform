import "dotenv/config";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { userCreateSchema } from "@job-bid/shared";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
  },
  allowPositionals: false,
});
const result = userCreateSchema.safeParse({
  ...values,
  password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
});
const key =
  process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const url = process.env.SUPABASE_URL;
if (!result.success || !url || !key) {
  console.error(
    "Set the backend Supabase environment and BOOTSTRAP_ADMIN_PASSWORD. Supply --email and --name.",
  );
  process.exitCode = 1;
} else {
  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const reservation = await client.rpc("reserve_first_admin", {
    email: result.data.email,
  });
  if (reservation.error || !reservation.data) {
    console.error(
      "Could not reserve the first administrator. Another reservation may be active or bootstrap may be complete.",
    );
    process.exit(1);
  }
  const { data, error } = await client.auth.admin.createUser({
    id: reservation.data,
    email: result.data.email,
    password: result.data.password,
    email_confirm: true,
    user_metadata: { name: result.data.name },
  });
  if (error) {
    console.error(
      `Auth could not create the trusted account (${error.code ?? "unknown"}).`,
    );
    process.exitCode = 1;
  } else {
    console.log(
      `Trusted Auth account created (${data.user.id}). Sign in and verify its application role before enabling public signup.`,
    );
  }
}
