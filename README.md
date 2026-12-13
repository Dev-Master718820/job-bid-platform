# Job Bid Platform

Job Bid combines a Next.js workspace with an independent Express API and the existing Supabase PostgreSQL database. Administrators manage application data. Managers maintain assigned profiles and bids. Bidders can review the profiles and bids assigned to them.

## Run the application

Use Node.js 22.13 or later and npm workspaces.

```bash
npm ci
test -f frontend/.env.local || cp frontend/.env.example frontend/.env.local
test -f backend/.env || cp backend/.env.example backend/.env
npm run dev
```

Fill the two environment files before running the applications. The frontend opens at `http://localhost:3000`, the API listens on `http://localhost:4000`, and development Swagger UI is at `http://localhost:4000/api-docs`.

| Frontend environment variable          | Value                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase project URL                                                         |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key, or set `NEXT_PUBLIC_SUPABASE_ANON_KEY` for a legacy project |
| `NEXT_PUBLIC_API_URL`                  | Express URL with the `/api/v1` suffix                                        |

| Backend environment variable            | Value                                                           |
| --------------------------------------- | --------------------------------------------------------------- |
| `SUPABASE_URL`                          | Same Supabase project URL                                       |
| `SUPABASE_PUBLISHABLE_KEY`              | Publishable key, or `SUPABASE_ANON_KEY`                         |
| `SUPABASE_SECRET_KEY`                   | Server-only Supabase secret key, or `SUPABASE_SERVICE_ROLE_KEY` |
| `FRONTEND_URL`                          | Comma-separated exact frontend origins                          |
| `PORT`, `LOG_LEVEL`, `TRUST_PROXY_HOPS` | Optional server settings, defaulting to `4000`, `info`, and `0` |

The backend verifies tokens using Supabase Auth `getUser`. A JWKS URL is optional and unused by that strategy. Production requires HTTPS frontend origins and Supabase URL. Configure trusted proxy hops to match the actual deployment topology. Keep real environment files and test fixture files private.

### Local Supabase

Use Supabase CLI 3.6.0. A fresh stack applies the migration files on first start. Apply outstanding migrations on a running local project with `migration up`.

```bash
export SUPABASE_EXPERIMENTAL_STACK_ENABLED=1
npx --yes supabase@3.6.0 start --runtime native --preparation on-demand
npx --yes supabase@3.6.0 migration up
```

For Docker or Podman use the standard Supabase start command. Use the API URL and application keys shown by local status for the two environment files. Review [the database design](docs/database-design.md) and apply the forward migrations through your normal release process before connecting a hosted environment to the app.

For an empty hosted schema or an Auth-only registration, follow the [production database runbook](docs/production-database.md).

### First administrator

Keep public registration disabled in the Auth provider on a new hosted project during setup. The database also rejects ordinary registrations until a reserved account is created.

1. Apply the migrations to the intended project and double-check the backend Supabase URL.
2. Build the shared package. Set `BOOTSTRAP_ADMIN_PASSWORD` in the environment through a secret store or a no-echo terminal prompt.
3. Reserve and create the initial identity through the trusted script.

```bash
npm run build -w @job-bid/shared
read -rs BOOTSTRAP_ADMIN_PASSWORD
export BOOTSTRAP_ADMIN_PASSWORD
npm run bootstrap:admin -w backend -- --email admin@example.com --name "Workspace Admin"
unset BOOTSTRAP_ADMIN_PASSWORD
```

4. Sign in and verify the application role is admin. Enable public signup if you want self-service registration. Later accounts start as bidders.
5. Set the intended frontend origin as the Auth Site URL and allow that origin's `/auth/callback` in the project's redirect allowlist. With email confirmation enabled, the callback supports both PKCE codes and email token hashes.

The script uses a service-role-only function to reserve a specific Auth UUID and email for ten minutes, then creates that exact identity with Auth Admin. Retrying with the same email reuses an active reservation. The database consumes it in the same transaction that creates the application user. Existing admin assignments are preserved. A project that already has users but has never had an admin can create a new trusted identity using this procedure. The database protects the last active admin from demotion, suspension, deactivation and deletion.

## Permissions

| Resource                         | Admin                                               | Manager                                                                                                                | Bidder                                              |
| -------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Profiles                         | Create, read, update and delete across all profiles | Create with automatic assignment, read and update assigned profiles, delete exclusively assigned profiles without bids | Read assigned profiles                              |
| Bids                             | Create, read, update and delete across all bids     | Create under own account, read, update and delete bids on assigned profiles, update their statuses                     | Read bids on assigned profiles, regardless of owner |
| Jobs and status catalog          | Read and administer                                 | Read                                                                                                                   | Read                                                |
| Resumes                          | Read and edit through Admin                         | Read resumes of visible bids                                                                                           | Read resumes of visible bids                        |
| Accounts, assignments, blacklist | Administer                                          | No admin endpoints                                                                                                     | No admin endpoints                                  |

Managers can move bids between profiles they can access if the bid owner is assigned to the destination profile. Administrators can change another user's role or status. Role IDs and bid status IDs come from the database. A resume is created and removed with its bid. The Job Board and Dashboard are titled placeholders for later phases. The Resume Generator supports profile drafts, template editing, PDF and DOCX export, and saving an Applied bid. See the [Resume Generator implementation notes](docs/resume-generator-progress.md).

## Project structure

```text
frontend/           Next.js App Router, authentication, workspace UI and browser tests
backend/            Express routes, schemas, services, repositories and API tests
packages/shared/    Generated Supabase types, Zod contracts and shared API types
supabase/           Supabase service configuration, additive migrations and pgTAP tests
scripts/            Disposable local integration-fixture setup
docs/               Database design, architecture and REST API reference
```

## Checks

```bash
npm run lint
npm run typecheck
npm run build
npm test
npx --yes supabase@3.6.0 test db
```

Run pgTAP against a fresh disposable project before creating browser fixtures. The integration fixture script expects bootstrap to be unused and refuses non-loopback Supabase URLs. It tests concurrent reservation and Auth creation and generates credentials into a private temporary directory.

```bash
check_dir=$(mktemp -d)
npx --yes supabase@3.6.0 status --output-format json > "$check_dir/supabase.json"
node scripts/create-local-test-fixtures.mjs "$check_dir/supabase.json" "$check_dir/fixtures.json"
export JOB_BID_TEST_FIXTURES="$check_dir/fixtures.json"
npm test
npx playwright install chromium
npm run test:e2e
```

Run the browser tests with ports 3000 and 4000 free so Playwright can start the local web and API processes. Generate types from an updated local stack using `npm run db:types` with the CLI on `PATH`.

See [REST endpoints](docs/api.md) and [application architecture](docs/architecture.md) for deployment and implementation details.
