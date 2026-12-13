# Job Bid Platform database

The application uses PostgreSQL 17 and Supabase Auth. Nine tables in the `public` schema hold application data. The `job_bid_private` schema holds policy helpers, trigger functions, and the singleton administrator bootstrap record. It stays outside the Data API. Supabase Auth manages credentials and issues tokens. The database reads each caller's UUID from `auth.uid()` and resolves their current application role and account status from `public.users`.

## Entity relationships

```mermaid
erDiagram
    AUTH_USERS ||--o| USERS : provisions
    ROLES ||--o{ USERS : authorizes
    USERS ||--o{ USER_PROFILES : receives
    PROFILES ||--o{ USER_PROFILES : "is assigned through"
    USERS ||--o{ BIDS : owns
    PROFILES ||--o{ BIDS : represents
    JOBS |o--o{ BIDS : "is referenced by"
    BID_STATUSES ||--o{ BIDS : classifies
    BIDS ||--|| RESUMES : owns

    AUTH_USERS {
        uuid id PK
    }
    USERS {
        uuid id PK,FK
        integer role_id FK
        text email UK
        text status
    }
    ROLES {
        integer id PK
        text name UK
    }
    PROFILES {
        uuid id PK
        jsonb experience
        jsonb education
        jsonb certification
    }
    USER_PROFILES {
        uuid user_id PK,FK
        uuid profile_id PK,FK
    }
    BIDS {
        uuid id PK
        uuid user_id FK
        uuid profile_id FK
        uuid job_id FK
        uuid resume_id FK,UK
        integer status_id FK
    }
    RESUMES {
        uuid id PK
        jsonb content
    }
    JOBS {
        uuid id PK
        text company
        text role
        text url
    }
    BID_STATUSES {
        integer id PK
        text type UK
    }
    BLACKLIST_COMPANIES {
        uuid id PK
        text name
    }
```

The blacklist matches company names by normalized text. It has no foreign key to jobs or bids.

## Tables

All listed columns are required unless marked nullable. The entity tables use generated UUIDs except `users`, whose UUID comes from Auth. Lookup IDs are generated integer identities. `users`, `profiles`, `jobs`, `bids`, `resumes`, and `blacklist_companies` have `created_at` and `updated_at` columns of type `timestamptz`. Both default to `now()`, and update triggers refresh `updated_at` with the statement timestamp.

| Table                 | Columns and constraints                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `roles`               | Integer identity `id` (PK), unique text `name`. Seeds are `admin`, `manager`, and `bidder`.                                                                                                                                                                                                                                                                                                                    |
| `users`               | UUID `id` (PK and Auth FK), text `name`, unique text `email`, integer `role_id` (FK), text `status` (`active`, `inactive`, or `suspended`, default `active`), and timestamps.                                                                                                                                                                                                                                  |
| `profiles`            | UUID `id` (PK), text `name`, nullable text `address`, `email_address`, and `phone_number`, JSONB arrays `experience`, `education`, and `certification` (default `[]`), `main_skills` as `text[]` (default empty), and timestamps.                                                                                                                                                                              |
| `user_profiles`       | UUIDs `user_id` and `profile_id` (FKs and composite PK), plus `created_at` (`timestamptz`, default `now()`). Each pair can occur once.                                                                                                                                                                                                                                                                         |
| `bid_statuses`        | Integer identity `id` (PK), unique text `type`. Seeds are `draft`, `pending`, `applied`, `interviewing`, `offered`, `accepted`, `rejected`, and `withdrawn`.                                                                                                                                                                                                                                                   |
| `resumes`             | UUID `id` (PK), JSONB object `content`, and timestamps. Each committed resume belongs to one bid.                                                                                                                                                                                                                                                                                                              |
| `jobs`                | UUID `id` (PK), text `company`, `role`, and `url`, nullable text `job_description`, `work_type`, `employ_type`, and `location`, nullable `timestamptz` `post_datetime`, and timestamps. `work_type` accepts `remote`, `hybrid`, and `onsite`. `employ_type` accepts `full_time`, `part_time`, `contract`, `internship`, and `temporary`.                                                                       |
| `bids`                | UUID `id` (PK), `timestamptz` `datetime` (default `now()`), UUID FKs `user_id`, `profile_id`, nullable `job_id`, unique UUID FK `resume_id`, integer FK `status_id` (defaults to the `draft` lookup via trigger), and timestamps. Job snapshot fields are text `company` and `role`, and nullable text `job_url` and `job_description`. Authorized bid edits can update these fields independently of the job. |
| `blacklist_companies` | UUID `id` (PK), text `name`, and timestamps. A unique expression index enforces normalized name uniqueness. Job company and blacklist names must contain a non-whitespace character.                                                                                                                                                                                                                           |

### Foreign keys and deletion

| Foreign key                              | `ON DELETE` | Effect                                                                                                         |
| ---------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------- |
| `users.id → auth.users.id`               | `CASCADE`   | An Auth hard delete cleans up the matching application account when its bid history allows deletion.           |
| `users.role_id → roles.id`               | `RESTRICT`  | A role in use is retained.                                                                                     |
| `user_profiles.user_id → users.id`       | `CASCADE`   | Removing an account clears its profile assignments.                                                            |
| `user_profiles.profile_id → profiles.id` | `RESTRICT`  | Remove remaining assignments explicitly before deleting a profile.                                             |
| `bids.user_id → users.id`                | `RESTRICT`  | Historical bids block account deletion, including deletion through Auth.                                       |
| `bids.profile_id → profiles.id`          | `RESTRICT`  | A referenced profile is retained. An assignment can be removed independently.                                  |
| `bids.job_id → jobs.id`                  | `RESTRICT`  | A referenced job is retained.                                                                                  |
| `bids.resume_id → resumes.id`            | `RESTRICT`  | A referenced resume is retained. Explicit bid deletion removes its exclusively owned resume through a trigger. |
| `bids.status_id → bid_statuses.id`       | `RESTRICT`  | A referenced status is retained.                                                                               |

The routine account offboarding operation is setting `status` to `inactive` or `suspended`. The next database statement evaluates that status even if a previously issued token is still valid. Hard delete accounts without bids through the server-side Supabase Auth Admin API. Account deletion for users with historical bids requires an explicit retention decision.

### JSONB contracts

Profile fields require arrays of objects. The keys below are required and extra keys are allowed. SQL `NULL`, JSON `null` as the complete value, and scalar array elements are rejected.

| Field           | Required string keys                                              | Date keys       |
| --------------- | ----------------------------------------------------------------- | --------------- |
| `experience`    | `company`, `position`, `location`, `work_type`, `employment_type` | `from` and `to` |
| `education`     | `school`, `degree`, `field`, `location`                           | `from` and `to` |
| `certification` | `certification_name`                                              | `issued_date`   |

`from` is a `YYYY-MM` string. `to` is a `YYYY-MM` string at or after `from`, or JSON `null` for an ongoing entry. `issued_date` is a valid `YYYY-MM-DD` date string. Profile work and employment labels accept text from source resumes. Jobs use the controlled values listed above.

```json
{
  "experience": [
    {
      "company": "Example Co",
      "position": "Software Engineer",
      "from": "2020-01",
      "to": null,
      "location": "New York, USA",
      "work_type": "remote",
      "employment_type": "full_time"
    }
  ],
  "education": [
    {
      "school": "Example University",
      "degree": "Bachelor's Degree",
      "field": "Computer Science",
      "location": "New York, USA",
      "from": "2016-09",
      "to": "2020-06"
    }
  ],
  "certification": [
    {
      "certification_name": "AWS Solutions Architect",
      "issued_date": "2024-01-01"
    }
  ]
}
```

Resume content accepts any JSON object, such as `{"summary":"Software engineer","skills":["PostgreSQL"]}`. The schema leaves the internal shape open for future resume formats.

### Indexes

| Table                 | Index coverage                                                                                                                                                                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `users`               | `role_id` for role membership and the FK, and `status` for account filtering.                                                                                                                                                                                                                                                        |
| `user_profiles`       | The primary key covers user-first access. A separate `profile_id` index covers reverse assignments and the profile FK.                                                                                                                                                                                                               |
| `bids`                | `(user_id, datetime DESC)` and `(profile_id, datetime DESC)` support timelines and their respective FKs. `(user_id, status_id)` supports per-user status filtering. Separate indexes on `job_id`, `status_id`, and `datetime DESC` support job and status lookups and the global timeline. The unique resume key covers `resume_id`. |
| `jobs`                | `company`, `role`, `employ_type`, and `location` support filters. `(work_type, post_datetime DESC)` supports filtered recency queries. `post_datetime DESC` supports unfiltered recency.                                                                                                                                             |
| `blacklist_companies` | Unique normalized-name index for duplicate prevention and matching. Normalization trims, collapses whitespace runs, and lowercases using the database locale.                                                                                                                                                                        |

## Authentication and authorization

1. On a fresh project, the Auth trigger rejects unreserved registration until a trusted administrator is created. The server-only `reserve_first_admin` RPC reserves an Auth UUID and email for ten minutes. The Auth Admin API creates that exact identity. The trigger consumes the reservation and assigns `admin` transactionally. Subsequent registrations create active bidders. The display name comes from Auth metadata `name`, with the email local part as a fallback.
2. Auth synchronizes `public.users.email` when the actual Auth email changes. Email changes use the configured Auth confirmation flow. Existing email-backed Auth accounts are provisioned when the migrations first run.
3. Keep provider signup disabled during trusted setup on hosted projects. Follow [the first-administrator steps](../README.md#first-administrator). The singleton preserves completion and serializes reservations and removal of active administrators. Existing administrators are preserved during upgrade. [Supabase Auth user management](https://supabase.com/docs/guides/auth/managing-user-data)

| Data or operation   | Admin                                                                                     | Manager                                                                                                                     | Bidder                                                              |
| ------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Users               | Read all. Edit names and other users' roles and account statuses.                         | —                                                                                                                           | Read own and edit own name.                                         |
| Roles               | Read the supported roles. The catalog is read-only in the application.                    | —                                                                                                                           | —                                                                   |
| Profiles            | Manage all.                                                                               | Create with automatic assignment, read and update assigned profiles, and delete exclusively assigned profiles without bids. | Read assigned.                                                      |
| Profile assignments | Manage all.                                                                               | Read own.                                                                                                                   | Read own.                                                           |
| Jobs                | Manage all.                                                                               | Read all.                                                                                                                   | Read all.                                                           |
| Bid statuses        | Create statuses and edit or delete unused statuses. The draft entry is protected.         | Read all.                                                                                                                   | Read all.                                                           |
| Bids                | Read and manage all bids. Create as self using any profile.                               | Create as self. Read, update and delete bids on assigned profiles, including bids made by other users.                      | Read bids on assigned profiles, including bids made by other users. |
| Resumes             | Read and edit associated content. Bid creation and deletion control the resume lifecycle. | Read when the related bid is visible.                                                                                       | Read when the related bid is visible.                               |
| Blacklist           | Manage all and run the check.                                                             | Read and run the check.                                                                                                     | Read and run the check.                                             |

All nine tables have RLS. Unauthenticated clients have no application table or RPC grants. Inactive and suspended accounts have no protected access. The shared `authenticated` database role has explicit table and column grants. RLS authorizes row access and operation type, and update triggers protect ownership and authorization fields that share those grants. The public bid RPC manages inserts using an explicit caller check. The resume read policy queries visible bids and therefore inherits their rules. Private helpers read roles and assignments independently of the policies on those tables, avoiding recursive RLS. Sensitive security-definer functions have a fixed empty search path, schema-qualified application references, and explicit execution grants. [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Database functions and triggers

| Function                                                                               | Behavior                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `public.create_manual_bid`, `public.create_bid_details` and `public.create_bid`        | Atomically create the resume and bid, then return the bid row. Creation assigns the calling user and database timestamp. The linked-job RPC accepts an optional status. The manual-bid RPC leaves the job link null.                                                                             |
| `public.create_profile` and `public.delete_profile`                                    | Create a profile and a manager assignment in one transaction. Delete eligible profiles while protecting references and preventing a manager from globally removing a shared profile.                                                                                                             |
| `public.current_account` and `public.bid_owner_names`                                  | Expose the caller's active application context and resolve display names for up to 100 visible bids.                                                                                                                                                                                             |
| `public.reserve_first_admin`, `job_bid_private.protect_last_active_admin`              | Reserve the first administrator through a service-only RPC and prevent concurrent operations from removing the last active administrator.                                                                                                                                                        |
| `public.is_company_blacklisted(company_name)`                                          | Checks a normalized name for active admins, managers, and bidders. A null or empty name has no match.                                                                                                                                                                                            |
| `job_bid_private.active_role`, `assigned_profile_ids`                                  | Resolve the caller's current active application role and their assigned profiles for use by policies.                                                                                                                                                                                            |
| `job_bid_private.valid_profile_entries`, `normalize_company`, `company_is_blacklisted` | Validate JSONB shape and dates, and normalize and match company names.                                                                                                                                                                                                                           |
| `job_bid_private.sync_auth_user`, `set_updated_at`                                     | Provision users, synchronize changed Auth emails, and maintain update timestamps.                                                                                                                                                                                                                |
| `job_bid_private.protect_user_access`, `protect_required_lookup`                       | Guard role or account status changes and protect the required lookup entries.                                                                                                                                                                                                                    |
| `job_bid_private.prepare_bid`, `protect_bid_update`                                    | Validate the owner/profile assignment at creation and association changes. At creation, copy the original job fields, apply the blacklist and default to `draft`. Protect bid identity, ownership, timestamp, and the resume relationship. Existing job links remain unless explicitly detached. |
| `job_bid_private.lock_blacklist_company`                                               | Serialize blacklist additions or renames with bid creation for the same normalized company under the default `READ COMMITTED` isolation level.                                                                                                                                                   |
| `job_bid_private.require_resume_bid`, `remove_bid_resume`                              | A deferred constraint checks that inserted resumes are linked by commit. Deleting a bid removes the associated resume in the same transaction.                                                                                                                                                   |

The bid trigger locks the matching assignment during validation and the referenced job while copying its fields. In higher-isolation transactions, blacklist visibility follows the transaction snapshot. Removing an assignment removes the former assignee’s access to that profile and its bids and resumes. Other assignees and administrators retain their respective access. Blacklisting blocks new bids and leaves existing submissions and their snapshots intact.

## Use and limits

- All stored jobs are available for active bidders and managers to read. The blacklist check provides the eligibility signal for administrators and managers and is enforced at bid creation.
- The same user, profile, and job can have multiple bids. Status changes can use any existing status. Business-defined transitions and duplicate rules are open decisions.
- Admin bid creation can target any assigned user. Application account status controls the caller's permissions. The same assignment rule applies to admins who create a bid for themselves or reassign an existing bid.
- Job URLs and profile contact fields are text. The application can apply format rules when it has explicit requirements for those fields.
- The application requires an email-backed Auth identity. Anonymous and phone-only signup are outside the configured model. Existing Auth identities without email receive an application row once Auth supplies an email.
- Define a retention policy before authorizing explicit historical bid deletion or introducing anonymization.

## Run migrations and tests

Run from the project root with Node.js and a Supabase-supported runtime. The project uses the Supabase CLI 3.6 JSONC configuration and pins local service versions in `supabase/supabase.lock`. Start the local stack, apply pending migrations, and run the transactional pgTAP suites. [Supabase local setup](https://supabase.com/docs/guides/local-development), [Supabase database testing](https://supabase.com/docs/guides/local-development/cli/testing-and-linting)

```bash
npx --yes supabase@3.6.0 start
npx --yes supabase@3.6.0 migration up
npx --yes supabase@3.6.0 test db
```

On supported hosts without Docker or Podman, set `SUPABASE_EXPERIMENTAL_STACK_ENABLED=1` for all three commands and add `--runtime native --preparation on-demand` to `start`. [Supabase Docker and native runtimes](https://supabase.com/docs/guides/local-development/docker-and-native-runtimes)

The SQL files run in filename order. The application-phase migrations update permissions and RPCs, protect status history, and reserve the first administrator without rewriting the original schema migrations. Lookup rows are inserted by a migration. `supabase/seed.sql` is reserved for optional local fixtures. Tests construct their own data, switch to PostgreSQL `authenticated` and `anon` roles with JWT claim settings, and roll back their changes. Generate TypeScript from the migrated database into the shared workspace using the command in the [README](../README.md#checks).

### Manual bids and timezone display

Migration `20261213000100_manual_bids.sql` permits nullable `bids.job_id` and `bids.job_url` and leaves existing values in place. It verifies the existing timestamp type before changing constraints. `public.create_manual_bid` creates a resume and a bid in one transaction, uses the authenticated caller and database clock, and never inserts a job. Managers create on assigned profiles and administrators can choose any profile. The migration removes client update grants on ownership and timestamps. A trigger also protects these fields and the resume relationship.

The tracker formats those instants using a browser-local IANA preference scoped to the signed-in user. UTC is the default. Active calendar filters use the selected zone's start of day and the start of the day after the inclusive calendar end, then send a half-open UTC interval to the API.
