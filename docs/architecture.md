# Application architecture

```mermaid
flowchart LR
    Browser -->|App Router pages| Next
    Browser -->|Supabase Auth and SSR cookies| Auth
    Next -->|Authenticated account lookup| API
    Browser -->|Bearer token and REST JSON| API
    API -->|Verify access token| Auth
    API -->|Request-scoped SDK and RLS| DataAPI[Supabase Data API]
    API -->|Admin-only identity operations| Auth
    DataAPI --> PostgreSQL
```

The frontend and backend are independent npm workspaces. Both consume the shared workspace, which compiles to ESM and declaration files. The backend compiles with `tsc` and starts with `npm run start -w backend`. The frontend builds with Next.js and starts with `npm run start -w frontend`. Build the shared workspace first when deploying an individual application.

## Sessions and access

- Supabase SSR manages cookie-backed authentication and token refresh. The route proxy checks Supabase claims, and the protected layout calls the API to verify the corresponding active account. Admin routing independently checks the returned application role.
- The browser's centralized API client sends the current access token and tries one refresh on a 401. Account changes and sign-out clear React Query's user-scoped cache.
- Express calls Supabase Auth to verify the bearer token. It then resolves the account with a request-scoped publishable client. PostgreSQL reads current role and status from the database on each protected request. JWT role or account IDs provided by clients cannot grant application privileges.
- The Express privileged client is reserved for authorized Auth identity creation, email changes and deletion. The separate bootstrap script reserves an initial UUID using a service-only RPC.
- CORS covers browser origins. Authentication, role checks, schema validation, and RLS apply to direct requests as well. The database policies remain active even if a client calls Supabase directly.
- PostgreSQL controls multi-record changes. Manager profile creation automatically assigns the new profile. Bid creation inserts the resume and bid together. The delete trigger removes a bid's resume. RLS and foreign keys protect historical snapshots and relationships.
- The bid list gets profile and status labels in one scoped query and owner names in one batched RPC. The owner name lookup does not expose owner emails.

## Operational limits

The in-memory rate limiter is per Express process. Multi-instance deployment can use a shared rate-limit store or edge rate limiting. The role catalog is read-only in the application. The default and referenced status entries are protected by PostgreSQL. Account hard deletion is blocked for users with bid history. Admin identity creation and role assignment are separate operations, so a newly created identity always starts as a bidder. Deployment, hosted migrations, email templates and account retention are environment-specific operations.
