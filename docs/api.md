# REST API

Base URL for application resources is `/api/v1`. All application requests require `Authorization: Bearer <Supabase access token>`. GET `/health` is public. Development Swagger UI is served at `/api-docs` and the machine-readable OpenAPI document at `/api-docs/openapi.json`. The spec is built from the Express endpoint registry and shared validation schemas. Production disables both documentation endpoints.

| Resource           | Methods and paths                                                                                                                   | Access                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Health             | GET `/health`                                                                                                                       | Public                                              |
| Account            | GET `/auth/me`                                                                                                                      | Active account                                      |
| Profiles           | GET `/profiles`, GET `/profiles/:id`                                                                                                | Visible profiles                                    |
| Profiles           | POST `/profiles`, PATCH or DELETE `/profiles/:id`                                                                                   | Admin or assigned manager, with deletion safeguards |
| Bids               | GET `/bids`, GET `/bids/:id`                                                                                                        | Visible bids                                        |
| Bids               | POST `/bids`, PATCH or DELETE `/bids/:id`, PATCH `/bids/:id/status`                                                                 | Admin or assigned manager                           |
| Bid statuses       | GET `/bid-statuses`                                                                                                                 | Active account                                      |
| Jobs               | GET `/jobs`, GET `/jobs/:id`                                                                                                        | Active account                                      |
| Resumes            | GET `/resumes/:id`                                                                                                                  | Access to the associated bid                        |
| Admin users        | GET or POST `/admin/users`, GET, PATCH or DELETE `/admin/users/:id`, PATCH `/admin/users/:id/role`, PATCH `/admin/users/:id/status` | Admin                                               |
| Admin roles        | GET `/admin/roles`, GET `/admin/roles/:id`                                                                                          | Admin                                               |
| Admin assignments  | GET or POST `/admin/user-profiles`, DELETE `/admin/user-profiles/:userId/:profileId`                                                | Admin                                               |
| Admin bid statuses | GET or POST `/admin/bid-statuses`, GET, PATCH or DELETE `/admin/bid-statuses/:id`                                                   | Admin, required and used statuses protected         |
| Admin jobs         | GET or POST `/admin/jobs`, GET, PATCH or DELETE `/admin/jobs/:id`                                                                   | Admin                                               |
| Admin resumes      | GET `/admin/resumes`, GET or PATCH `/admin/resumes/:id`                                                                             | Admin, creation and deletion through bids           |
| Admin blacklist    | GET or POST `/admin/blacklist-companies`, GET, PATCH or DELETE `/admin/blacklist-companies/:id`                                     | Admin                                               |

Lists support `page`, `limit` (1–100), `search`, and resource-specific `sortBy` and `sortOrder`. Profiles support `assignedTo`. Bids support `profileId`, `statusId`, and ISO timestamps `from` and `to`. Bid search matches company, historical role, and job URL. Resume search accepts an exact UUID. Assignment search matches user name, email, or profile name.

A normal success returns `{"success":true,"data":…}`. Paginated results include `pagination` with `page`, `limit`, `total`, and `totalPages`. Creation returns 201 and deletion returns 204 with an empty body. Errors include a stable `error.code`, a `message`, and optionally field-level `details`. Invalid or expired sessions return 401, inactive accounts or forbidden actions return 403, invisible or missing rows return 404, conflicting relationships or duplicate records return 409, and invalid request fields return 422.

Bid creation accepts a `profile_id`, `job_id` and a JSON object as `resume_content`. Optionally pass `datetime`, `status_id` and, for admins, `user_id`. When omitted, status defaults to the database's draft status. The status-specific PATCH accepts `{"status_id":3}`, where the actual ID comes from the status list. Job snapshots and resume links are immutable.

For user updates, send either `{"name":"Updated Name"}` or `{"email":"new@example.com"}` per PATCH. Email changes are managed through Supabase Auth. Role and status updates use their own endpoints. A user cannot change their own role or status.
