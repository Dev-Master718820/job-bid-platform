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

Lists support `page`, `limit` (1–100), `search`, and resource-specific `sortBy` and `sortOrder`. Profiles support `assignedTo`. Bids support `profileId`, `statusId`, and ISO timestamps `from` (inclusive) and `to` (exclusive). The tracker converts calendar-day boundaries in its selected display timezone to UTC. Bid search matches company, historical role, and job URL. Resume search accepts an exact UUID. Assignment search matches user name, email, or profile name.

A normal success returns `{"success":true,"data":…}`. Paginated results include `pagination` with `page`, `limit`, `total`, and `totalPages`. Creation returns 201 and deletion returns 204 with an empty body. Errors include a stable `error.code`, a `message`, and optionally field-level `details`. Invalid or expired sessions return 401, inactive accounts or forbidden actions return 403, invisible or missing rows return 404, conflicting relationships or duplicate records return 409, and invalid request fields return 422.

Create a manual bid with `POST /api/v1/bids`. Status defaults to the database's draft status. The API derives the owner from the authenticated account, and PostgreSQL assigns the timestamp and creates the linked resume atomically.

```json
{
  "profile_id": "71000000-0000-4000-8000-000000000011",
  "company": "Example Company",
  "role": "Senior Software Engineer",
  "job_description": "Complete job description",
  "job_url": null,
  "resume_content": {}
}
```

The 201 response includes the bid's ID, owner, resume, selected status, UTC timestamps, and supplied job information. An omitted, null or blank create URL is stored as null. This is an abbreviated response.

```json
{
  "success": true,
  "data": {
    "id": "71000000-0000-4000-8000-000000000012",
    "user_id": "71000000-0000-4000-8000-000000000013",
    "resume_id": "71000000-0000-4000-8000-000000000014",
    "company": "Example Company",
    "role": "Senior Software Engineer",
    "job_id": null,
    "job_url": null,
    "datetime": "2026-12-13T13:30:00.000Z"
  }
}
```

Patch job information, profile or status with `PATCH /api/v1/bids/:id`. An omitted `job_url` preserves the existing value. An explicit `null` or blank clears it. Existing linked bids retain `job_id` on normal edits. Pass `{"unlink_job":true}` explicitly to detach a link while preserving the stored job information. The owner, original timestamp and resume ID are immutable. Status updates via `PATCH /api/v1/bids/:id/status` accept `{"status_id":3}`, where the actual ID comes from the status list.

For user updates, send either `{"name":"Updated Name"}` or `{"email":"new@example.com"}` per PATCH. Email changes are managed through Supabase Auth. Role and status updates use their own endpoints. A user cannot change their own role or status.

## Resume Generator

These endpoints require an active account. A supplied `profile_id` is read through the caller's existing profile permissions.

| Method | Path                                   | Result                                                                                                        |
| ------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/v1/resume-generator/analyze-ats` | Estimated compatibility or general document quality, category scores, requirement groups, and recommendations |
| POST   | `/api/v1/resume-generator/generate`    | A tailored resume and its ATS analysis                                                                        |

Analysis accepts `profile_id`, `resume`, `formatting`, and `job_description`. It returns document quality when job-specific evidence is unavailable. Tailor requires a visible `profile_id` and formatting. It can build a draft from that profile if `resume` is omitted. Optional context includes nullable `job_url` and `job_description`, plus `company`, `target_role`, `job_location`, `employment_type`, `custom_prompt`, and an allowlisted `model`. Extraction accepts `{ "url": "https://…" }` and returns identified posting details or an error that permits manual entry. Resume and formatting JSON downloads from the editor use the same validated data structures. No new API or database permission is required to save an Applied bid. The generator sends its validated resume and formatting as `resume_content` through the existing bid creation endpoint.

Only Tailor calls the AI provider. Set `OPENAI_API_KEY` and `RESUME_AI_MODEL` on the API server to enable it. Set optional `RESUME_AI_MODELS` to a comma-separated allowlist. Use a model that supports structured output in the Responses API. The backend sends numbered resume facts without the personal contact fields and accepts a complete ordering of existing items and validated excerpts from the original bullets. The limit is five attempts per active account per hour per API process. AI results never set the ATS score.
