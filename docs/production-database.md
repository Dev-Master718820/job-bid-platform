# Initialize or update the production database

The source of truth is the ordered SQL in [supabase/migrations](../supabase/migrations). Deploy the migrations through the CLI so production records an accurate migration history. The existing migration chain creates the schema and provisions application rows for pre-existing Auth accounts with an email. The recovery migration adds two private, database-operator-only functions for exceptional cases.

## What the migrations install

| Version suffix   | Change                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `00100`          | Public tables, constraints, private helpers, initial deny-by-default grants and RLS                                      |
| `00200`          | Query indexes and normalized blacklist uniqueness                                                                        |
| `00300`          | Three roles and eight bid statuses                                                                                       |
| `00400`          | Role and assignment checks, job snapshots, blacklist, and bid/resume lifecycle functions                                 |
| `00500`          | Auth provisioning and email synchronization, backfill of existing email-backed Auth users, update and integrity triggers |
| `00600`          | Public table policies, scoped grants and RPC grants                                                                      |
| `00700`          | Current application permissions, manager bid/profile functions, bootstrap state, and last-admin protection               |
| `00800`          | Referenced status protection and read-only role catalog                                                                  |
| `00900`          | Transactional, service-role-only reservation of the first new admin identity                                             |
| `01000`          | Operator-only account repair and adoption of a verified existing first admin                                             |
| `20261213000100` | Nullable job link and URL, manual bid RPC, and bid owner and timestamp protection                                        |
| `20261215000100` | Optional LinkedIn, GitHub, and website URLs on profiles, with creation and editing permissions                           |
| `20261216000100` | Company and profile bid history and confirmation before saving another bid                                               |

The nine public tables are `roles`, `users`, `profiles`, `user_profiles`, `bid_statuses`, `jobs`, `bids`, `resumes`, and `blacklist_companies`. `job_bid_private.admin_bootstrap` is a private singleton. There are no custom PostgreSQL enum types. Roles and bid statuses are lookup rows. Account status, job work type and employment type are text with check constraints. The [database design](database-design.md) documents the columns, foreign keys, indexes, JSON shapes, and permission matrix. For physical definitions of every function, trigger, policy and index, use the migrations in the order above.

## Enable profile links on an existing installation

If profile saves fail after LinkedIn, GitHub, and website fields appear in the app, verify the database has those fields.

```sql
select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
  and column_name in ('linkedin_url', 'github_url', 'website_url')
order by column_name;
```

Apply [20261215000100_profile_links.sql](../supabase/migrations/20261215000100_profile_links.sql)
if it is pending. Use the linked CLI migration workflow if the project tracks migrations there,
or run the complete file in the production project's SQL Editor if you apply migrations manually.
It adds the three optional fields and updates the profile creation function and editor grants.
After all three columns appear, save the links again and use **Load profile** or regenerate the tailored resume.

## Update an existing installation for manual bids

1. Verify the target project and confirm that migration history matches its schema. If the first ten migrations are already recorded, review the dry run for `20261213000100_manual_bids.sql` and any later pending migrations.
2. In the target project's SQL Editor, check that the existing timestamp is `timestamp with time zone` and that there are zero bids without a timestamp.

   ```sql
   select data_type, is_nullable, column_default
   from information_schema.columns
   where table_schema = 'public' and table_name = 'bids' and column_name = 'datetime';

   select count(*) as bids_missing_datetime from public.bids where datetime is null;
   ```

3. Apply the migration using the commands in step 3 below. Deploy the updated Render API and Vercel frontend together immediately afterward. The bid creation payload changes, so an older frontend may fail to create bids during the rollout.
4. In the updated Job Tracker, create a bid with an empty URL, edit it, and switch timezones. Verify that it displays the generated bid date, and that editing an existing linked bid preserves its original timestamp and job link.

## 1. Verify the target and pause signup

1. Open the intended Supabase project in its dashboard. Compare its **project reference** to `ivmqwponpexpzbejagho`, the reference configured in this workspace. If the intended production project differs, resolve the discrepancy before running commands.
2. In Render, open the deployed backend service and inspect **Environment**. The hostname in `SUPABASE_URL` must match the intended reference. Select the publishable and server-only secret keys from that same Supabase project in their respective settings. Keep the secret in Render's backend environment. After deploying the updated code, the **Job Bid API listening** log includes only the `supabaseOrigin` and port for a runtime cross-check. [Render environment variables](https://render.com/docs/configure-environment-variables)
3. In Vercel's **Production** environment, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the same project. Set `NEXT_PUBLIC_API_URL` to your Render HTTPS URL followed by `/api/v1`. In Render set `FRONTEND_URL` to the exact Vercel production origin or custom domain, without a path. Redeploy services after environment changes. [Vercel environment variables](https://vercel.com/docs/environment-variables)
4. Temporarily disable **Allow new users to sign up** in Supabase Auth while applying the migrations and confirming the first admin. Existing identities remain available. Confirm that your project has an appropriate backup or recovery point before applying the migration chain. [Supabase production checklist](https://supabase.com/docs/guides/deployment/going-into-prod)
5. If replacing a previously shared secret, update the backend and any operator environment with the replacement through their secret settings. [Supabase API key rotation](https://supabase.com/docs/guides/getting-started/api-keys#rotate-a-leaked-or-compromised-api-key)

The local files point both applications to the same project. Checking the local files and public endpoints does not prove which environment is loaded by the deployed Render process. An HTTP 200 from Express `/health` also checks only Express availability. The startup log and authenticated check in step 6 verify the deployed application path.

## 2. Run the read-only SQL preflight

In the target project's **SQL Editor**, inspect table names and Auth counts. This query avoids printing identities or email addresses.

```sql
select table_schema, table_name
from information_schema.tables
where (table_schema = 'public' and table_name in (
  'roles', 'users', 'profiles', 'user_profiles', 'bid_statuses',
  'jobs', 'bids', 'resumes', 'blacklist_companies'
)) or (table_schema = 'job_bid_private' and table_name = 'admin_bootstrap')
order by table_schema, table_name;

select
  count(*) as auth_rows,
  count(*) filter (where nullif(btrim(email), '') is not null) as email_backed,
  count(*) filter (where email_confirmed_at is not null) as email_confirmed
from auth.users;

select count(*) as duplicate_email_groups
from (
  select lower(btrim(email))
  from auth.users
  where nullif(btrim(email), '') is not null
  group by lower(btrim(email))
  having count(*) > 1
) as conflicting_emails;

select to_regclass('supabase_migrations.schema_migrations') as migration_history;
```

For a fresh install the table query should return zero rows and the duplicate email count should be zero. If there are application tables, duplicate emails, or migration history that disagrees with the schema, reconcile that state before applying migrations. A changed migration history alone cannot recreate tables. Leave existing Auth users in place.

## 3. Apply the migrations

Run from the repository root in an interactive terminal. Use the authenticated Supabase CLI session. If prompted for the database password, supply it privately to the CLI.

```bash
npx --yes supabase@3.6.0 login
npx --yes supabase@3.6.0 link --project-ref ivmqwponpexpzbejagho
npx --yes supabase@3.6.0 migration list --remote
npx --yes supabase@3.6.0 db push --remote --dry-run
```

For the empty project, expect all thirteen local migrations from `20261212000100` through `20261216000100` to be pending, with no unexpected remote-only migration. Inspect the dry-run before executing the write.

```bash
npx --yes supabase@3.6.0 db push --remote
npx --yes supabase@3.6.0 migration list --remote
```

Confirm the target and proposed migrations when prompted. Use migration push for this initialization and leave seed flags off. On error, keep signup paused, record the failing migration and database error, then compare schema and history before retrying. Avoid `db reset`, destructive DDL, or marking migrations applied to work around a mismatch. [Deploy database migrations](https://supabase.com/docs/guides/deployment/database-migrations)

## 4. Check and repair existing registrations

The `00500` migration links the Auth UUID to the app automatically as a bidder. An absent app row is therefore an exception after a successful initialization. Run this in SQL Editor only after migration completion.

```sql
select
  count(*) filter (where u.id is not null) as matched_accounts,
  count(*) filter (
    where u.id is null and a.deleted_at is null and not a.is_anonymous
      and nullif(btrim(a.email), '') is not null
  ) as missing_email_backed_app_rows
from auth.users as a
left join public.users as u on u.id = a.id;

-- From Authentication > Users, copy the UUID of the account you are investigating.
select a.id, a.created_at, a.email_confirmed_at is not null as email_confirmed,
       u.id is not null as application_account_present, r.name as application_role,
       u.status as application_status
from auth.users a
left join public.users u on u.id = a.id
left join public.roles r on r.id = u.role_id
where a.id = '<AUTH_USER_UUID>'::uuid;
```

For a verified UUID that still has no application row, run the following as the trusted database operator. This is insert-only and safe to repeat. It returns `false` if the application account already exists. A conflicting email is an error and requires inspecting the two identities.

```sql
select job_bid_private.repair_application_user('<AUTH_USER_UUID>'::uuid);
```

This operation does not change Auth credentials, confirmation state, or any existing application's role, status, or name. The user should continue with the same identity. A confirmed user should sign in. An unconfirmed user should finish email verification or use the Auth confirmation resend flow after mail delivery is configured. For a forgotten password, use your approved identity-verified support or recovery process. The current deployed UI has signup confirmation and sign-in screens. A password reset screen is outside this release. [Supabase password-based Auth](https://supabase.com/docs/guides/auth/passwords)

The earlier email rate-limit error is an Auth email-delivery issue. Supabase's built-in sender allows two Auth emails per hour project-wide. Check the Auth logs for the particular attempt, configure custom SMTP for production, and check the project and recipient limits before resending. The subsequent already-registered message refers to the Auth identity. These responses do not establish which attempt created it or whether the application row exists. [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits) · [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

## 5. Bootstrap the first administrator while signup is paused

If an administrator already exists, preserve that assignment and skip bootstrap. To reuse an already registered account, verify that it is the intended owner and that the owner controls the confirmed email. Use its exact Auth UUID and email in the private SQL Editor.

```sql
select job_bid_private.adopt_existing_first_admin(
  '<CONFIRMED_OWNER_AUTH_UUID>'::uuid,
  '<VERIFIED_OWNER_EMAIL>'
);
```

The procedure checks that the Auth UUID and confirmed email match, ensures the application account is active, and serializes with any reservation using the existing bootstrap row. It provisions a missing application row if necessary, assigns the existing identity the admin role, and marks bootstrap complete in the same transaction. It rejects a live reservation, a completed bootstrap, or an existing admin. For an existing but inactive admin, use the trusted account recovery process to restore the authorized admin. Do not set bootstrap incomplete.

Alternatively use the existing [trusted bootstrap script](../README.md#first-administrator) to reserve and create a **new** Auth identity with an unused email. Later public signups default to bidder. The regular signup form cannot provide an administrator UUID or role. Both bootstrap paths share the singleton lock. Existing role permissions, last-active-admin protection, and RLS continue to apply.

## 6. Verify the deployment and reopen signup

1. In SQL Editor, verify nine RLS-enabled public tables and at least one active admin.

   ```sql
   select c.relname as table_name, c.relrowsecurity as rls_enabled
   from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p')
     and c.relname in ('roles','users','profiles','user_profiles','bid_statuses','jobs','bids','resumes','blacklist_companies')
   order by c.relname;

   select count(*) as active_administrators
   from public.users u join public.roles r on r.id = u.role_id
   where r.name = 'admin' and u.status = 'active';
   ```

2. Make the production Vercel origin the Supabase Auth **Site URL**, and add the exact Vercel origin plus `/auth/callback` to **Redirect URLs**. Confirm email delivery settings. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
3. Check the Render startup log for the expected Supabase origin. From the deployed frontend, sign in as the confirmed admin and use the browser Network panel to confirm Render returns HTTP 200 from `GET /api/v1/auth/me` with the expected role. Do not copy or share the Authorization header. An identified existing user should be able to sign in without registering again.
4. Re-enable public signup if self-service registration is intended. Test one controlled signup and confirm that it creates an Auth account and a corresponding app row with role `bidder`. Confirm a bidder cannot open Admin. Continue to monitor Auth email logs and Render errors.

## Diagnose a sign-in connection error

Open the browser's Network panel and retry sign-in once. The request to Supabase ending in `/auth/v1/token?grant_type=password` verifies the credentials. After that succeeds, the browser sends `GET /api/v1/auth/me` to Render to verify the application account. Use the request URL and HTTP status to distinguish these stages. Keep request headers and bodies private.

- If the account request targets localhost from a Vercel page, correct `NEXT_PUBLIC_API_URL` in the Vercel Production environment and redeploy.
- If Render returns `404 Endpoint not found` for `/auth/me`, set `NEXT_PUBLIC_API_URL` to the Render HTTPS URL followed by `/api/v1` and redeploy Vercel. Current frontend builds also accept a bare Render origin and add the prefix automatically.
- If Render's public `/health` fails, check the service and its deployment logs. If health succeeds but the account request fails with a CORS error, verify the exact browser origin is listed in Render's `FRONTEND_URL` and deploy the setting. The Render URL must use HTTPS.
- If the account request returns an HTTP 403 JSON response after verified credentials, check the account's `public.users` row and status in step 4. A 403 from a browser preflight can indicate CORS instead. In local development the default allowed origin is `http://localhost:3000`.

### Fresh sign-in returns `401 INVALID_SESSION`

If the Supabase password request succeeds and Render immediately returns `INVALID_SESSION`, verify Render's `SUPABASE_URL` against the Supabase URL in the live Vercel build. In Render, `SUPABASE_PUBLISHABLE_KEY` takes precedence over `SUPABASE_ANON_KEY`. Verify the effective key against **Settings → API Keys** in the same project, then save and deploy. Keep all keys and user tokens private. [Render environment settings](https://render.com/docs/configure-environment-variables)

After deploying the diagnostic update, look for **Supabase session verification failed** in Render logs. The log includes the configured Supabase origin, upstream status and error code, and a comparison flag for the token's project issuer. It omits the token, key and raw upstream message. An issuer mismatch directs you to compare the two project URLs. `AUTH_CONFIGURATION_ERROR` signals a rejected backend API key. `AUTH_UNAVAILABLE` signals a temporary upstream failure. A response from `current_account` that denies an inactive or missing app account is a later, separate check. [Supabase session verification](https://supabase.com/docs/reference/javascript/auth-getuser)
