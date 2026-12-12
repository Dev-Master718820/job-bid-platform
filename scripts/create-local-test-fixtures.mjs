import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const [statusPath, output] = process.argv.slice(2);
if (!statusPath || !output)
  throw new Error(
    "Pass the Supabase CLI JSON status file and a private fixture output path.",
  );
const { env } = JSON.parse(await readFile(statusPath, "utf8"));
const {
  API_URL: url,
  PUBLISHABLE_KEY: publishableKey,
  SECRET_KEY: secretKey,
} = env;
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname))
  throw new Error("Fixtures require a disposable loopback Supabase stack.");
const auth = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
};
const privileged = createClient(url, secretKey, { auth });
const browser = () => createClient(url, publishableKey, { auth });
const nonce = randomBytes(5).toString("hex");
const identity = (name) => ({
  name,
  email: `${name.toLowerCase()}-${nonce}@example.com`,
  password: `Aa1!${randomBytes(18).toString("hex")}`,
});
const unwrap = (operation, result) => {
  if (result.error || result.data == null) {
    throw new Error(
      `${operation} failed (${result.error?.code ?? result.error?.status ?? "no response"}).`,
    );
  }
  return result.data;
};
const requested = [identity("BootstrapA"), identity("BootstrapB")];
const untrusted = await browser().auth.signUp({
  ...identity("Blocked"),
  options: { data: { role: "admin" } },
});
if (!untrusted.error)
  throw new Error("Untrusted signup was accepted before bootstrap.");
const competing = await Promise.all(
  requested.map(({ email }) =>
    privileged.rpc("reserve_first_admin", { email }),
  ),
);
const winners = competing
  .map((result, index) => ({ result, index }))
  .filter(({ result }) => !result.error);
if (winners.length !== 1)
  throw new Error(
    `Expected exactly one bootstrap reservation, got ${winners.length}.`,
  );
const { result, index } = winners[0];
const reserved = requested[index];
const first = {
  id: result.data,
  email: reserved.email,
  password: reserved.password,
  email_confirm: true,
  user_metadata: { name: "Workspace Admin" },
};
const racing = await Promise.all([
  privileged.auth.admin.createUser(first),
  privileged.auth.admin.createUser(first),
]);
const successes = racing.filter(({ error, data }) => !error && data.user);
if (successes.length !== 1)
  throw new Error(
    `Expected exactly one Auth bootstrap account, got ${successes.length}.`,
  );
const admin = { ...reserved, name: "Workspace Admin", id: result.data };
async function scoped(account) {
  const connection = browser();
  unwrap(
    "Sign in",
    await connection.auth.signInWithPassword({
      email: account.email,
      password: account.password,
    }),
  );
  return connection;
}
const administrator = await scoped(admin);
const firstAccount = unwrap(
  "Read first administrator",
  await administrator.rpc("current_account").single(),
);
if (firstAccount.role !== "admin")
  throw new Error("The reserved user was not promoted.");
const closed = await privileged.rpc("reserve_first_admin", {
  email: requested[1 - index].email,
});
if (!closed.error) throw new Error("Bootstrap unexpectedly reopened.");
async function createIdentity(name) {
  const account = identity(name);
  const { user } = unwrap(
    "Create fixture identity",
    await privileged.auth.admin.createUser({
      email: account.email,
      password: account.password,
      email_confirm: true,
      user_metadata: { name, role: "admin" },
    }),
  );
  const userClient = await scoped(account);
  if (
    unwrap(
      "Read later account",
      await userClient.rpc("current_account").single(),
    ).role !== "bidder"
  ) {
    throw new Error("A later account did not default to bidder.");
  }
  return { ...account, id: user.id };
}
const manager = await createIdentity("Manager");
const bidder = await createIdentity("Bidder");
const suspended = await createIdentity("Suspended");
const managerRole = unwrap(
  "Read manager role",
  await administrator.from("roles").select("id").eq("name", "manager").single(),
);
unwrap(
  "Promote manager fixture",
  await administrator
    .from("users")
    .update({ role_id: managerRole.id })
    .eq("id", manager.id)
    .select()
    .single(),
);
unwrap(
  "Suspend fixture",
  await administrator
    .from("users")
    .update({ status: "suspended" })
    .eq("id", suspended.id)
    .select()
    .single(),
);
const managerClient = await scoped(manager);
const profile = unwrap(
  "Create shared fixture",
  await managerClient
    .rpc("create_profile", { profile_data: { name: "Fixture Profile" } })
    .single(),
);
unwrap(
  "Assign bidder fixture",
  await administrator
    .from("user_profiles")
    .insert({ user_id: bidder.id, profile_id: profile.id })
    .select()
    .single(),
);
const job = unwrap(
  "Create fixture job",
  await administrator
    .from("jobs")
    .insert({
      company: "Fixture Company",
      role: "Engineer",
      url: "https://example.com/jobs/engineer",
    })
    .select()
    .single(),
);
const bid = unwrap(
  "Create fixture bid",
  await managerClient
    .rpc("create_bid", {
      profile_id: profile.id,
      job_id: job.id,
      resume_content: { summary: "Integration fixture" },
    })
    .single(),
);
const privateProfile = unwrap(
  "Create private fixture",
  await administrator
    .rpc("create_profile", {
      profile_data: { name: "Private Fixture" },
    })
    .single(),
);
await writeFile(
  output,
  JSON.stringify({
    url,
    publishableKey,
    secretKey,
    admin,
    manager,
    bidder,
    suspended,
    profileId: profile.id,
    jobId: job.id,
    bidId: bid.id,
    resumeId: bid.resume_id,
    privateProfileId: privateProfile.id,
  }),
  { mode: 0o600, flag: "wx" },
);
console.log(
  "Bootstrap reservation, simultaneous Auth creation, signup gate, and default bidder role passed.",
);
