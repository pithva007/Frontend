# HACKaMINeD 2.0 — Mission Control API Contract

> **Status: Proposed Frontend Contract**
> All `/api/admin/*` endpoints below are derived directly from [`lib/config/adminApi.ts`](../lib/config/adminApi.ts), [`lib/api/admin.ts`](../lib/api/admin.ts), [`types/admin.ts`](../types/admin.ts), and [`lib/utils/analytics.ts`](../lib/utils/analytics.ts). They remain proposed contracts until implemented and confirmed by the backend team. All paths are relative to `NEXT_PUBLIC_API_BASE_URL` (e.g., `https://backend-tan-nine-50.vercel.app/api`).

---

## Global Conventions

### Authentication & Authorization Headers
- Every Mission Control endpoint requires a valid Google-issued app JWT in the HTTP `Authorization` header:
  ```http
  Authorization: Bearer <jwt>
  Content-Type: application/json
  ```
- **Fail-Closed Verification**: The frontend never trusts local role claims or client state. Every protected route/action must be independently authenticated and authorized server-side against a server-managed administrator allowlist or RBAC role (`ADMIN` | `SUPER_ADMIN`).

### Standard Response Envelopes

**Success Envelope (`200 OK`)**
```json
{
  "status": "success",
  "data": {}
}
```

**Error Envelope (`4xx` / `5xx`)**
```json
{
  "status": "fail",
  "message": "Human-readable error description without stack traces or secrets"
}
```

### Standard Error Handling Across Mission Control (`classifyAdminError`)
| HTTP Status | Frontend Behavior |
|---|---|
| `400` / `422` | Surfaces `VALIDATION` error inline/toast without losing form input or showing false success. |
| `401` | Treated as `UNAUTHENTICATED`; clears active token (only if token matches current session) and redirects admin views to `/mission-control-27/login?reason=session-expired` (never `/login`). |
| `403` | Treated as `FORBIDDEN`; clears protected dashboard state immediately (`AdminDashboardGate` renders 403 block screen). |
| `404` | Treated as `UNAVAILABLE` (fail closed); disables mutations until endpoint is deployed. |
| `409` | Treated as `CONFLICT` on optimistic locking / retry state conflicts; offers latest state reload. |
| `429` | Treated as `RATE_LIMITED`; surfaces rate-limit warning without retrying automatically. |
| `5xx` / Network Timeout (`30000ms`) | Treated as `UNAVAILABLE`; preserves previously loaded analytics marked as stale, disables retry mutations while stale, and disables unverified controls. |

---

## Endpoints

### 1. `GET /api/admin/me`

- **Purpose**: Verify that the authenticated Google OAuth user is an authorized Mission Control administrator and return their identity profile.
- **HTTP Method**: `GET`
- **Authentication**: Required (`Authorization: Bearer <jwt>`). Verified both via `adminApiClient` (session checks) and `publicApiClient` (pre-commit verification during login in `verifyTokenAsAdmin` before writing to `localStorage`).
- **Authorization**: Active backend allowlist or RBAC check (`role` in `['ADMIN', 'SUPER_ADMIN']`).
- **Query Parameters**: None.
- **Request Body**: None.
- **Response Schema** (`data` supports `{ admin: AdminProfile }` or flat `AdminProfile`):
  ```ts
  interface AdminProfile {
    id: string;              // Non-empty string
    email: string;           // Must contain '@'
    fullName: string;        // String
    profilePicture?: string; // Optional URL
    role: 'ADMIN' | 'SUPER_ADMIN';
  }
  ```
- **Example Request**:
  ```http
  GET /api/admin/me HTTP/1.1
  Authorization: Bearer eyJ...
  ```
- **Example Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "admin": {
        "id": "adm_01",
        "email": "organizer@csi-nirma.in",
        "fullName": "Lead Organizer",
        "role": "ADMIN"
      }
    }
  }
  ```
- **Error Codes**: `401`, `403`, `404`, `500`, `503`.
- **Frontend Runtime Validation**: Rejects missing/empty `id`, invalid `email` (no `@`), non-string `fullName`, or `role` outside `'ADMIN' | 'SUPER_ADMIN'` via `InvalidAdminPayloadError` (fails closed).
- **Required Backend Security Checks**:
  - Verify JWT signature, issuer, expiration, and active user record.
  - Check email/user ID against server-side admin allowlist/role table (participant users must receive `403`).
  - Never allow client profile fields or JWT self-claims to elevate privileges.

---

### 2. `GET /api/admin/overview`

- **Purpose**: Fetch event-wide KPI metrics, summary status of the four event controls, and Google Sheets sync totals.
- **HTTP Method**: `GET`
- **Authentication / Authorization**: Required; admin-only (`401`/`403`).
- **Query Parameters**: None.
- **Request Body**: None.
- **Response Schema (`AdminOverview`)**:
  ```ts
  interface SheetsSyncSummary {
    synced: number;                  // Integer >= 0
    pending: number;                 // Integer >= 0
    failed: number;                  // Integer >= 0
    lastSuccessAt: string | null;    // ISO 8601 UTC timestamp or null
    configuredSpreadsheets?: number; // Optional Integer >= 0
    connectedSpreadsheets?: number;  // Optional Integer >= 0
  }

  interface AdminOverview {
    serverTime: string;                  // Valid ISO 8601 UTC timestamp
    totalRegisteredParticipants: number; // Integer >= 0
    totalRegisteredTeams: number;        // Integer >= 0
    teamsWithTrack: number;              // Integer >= 0
    teamsWithoutTrack: number;           // Integer >= 0
    completedSubmissions: number;        // Integer >= 0 (among teamsWithTrack)
    pendingSubmissions: number;          // Integer >= 0 (among teamsWithTrack)
    totalActiveTracks: number;           // Integer >= 0
    sheetsSummary: SheetsSyncSummary;
    controlsSummary: Record<
      'registration' | 'teamFormation' | 'trackSelection' | 'finalSubmission',
      {
        effectiveOpen: boolean;
        mode: 'MANUAL_OPEN' | 'MANUAL_CLOSED' | 'SCHEDULED';
      }
    >;
  }
  ```
- **Example Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "serverTime": "2026-12-23T13:30:00.000Z",
      "totalRegisteredParticipants": 248,
      "totalRegisteredTeams": 72,
      "teamsWithTrack": 64,
      "teamsWithoutTrack": 8,
      "completedSubmissions": 41,
      "pendingSubmissions": 23,
      "totalActiveTracks": 15,
      "sheetsSummary": {
        "configuredSpreadsheets": 15,
        "connectedSpreadsheets": 14,
        "synced": 112,
        "pending": 6,
        "failed": 2,
        "lastSuccessAt": "2026-12-23T13:25:00.000Z"
      },
      "controlsSummary": {
        "registration": { "effectiveOpen": false, "mode": "MANUAL_CLOSED" },
        "teamFormation": { "effectiveOpen": true, "mode": "MANUAL_OPEN" },
        "trackSelection": { "effectiveOpen": true, "mode": "SCHEDULED" },
        "finalSubmission": { "effectiveOpen": false, "mode": "SCHEDULED" }
      }
    }
  }
  ```
- **Error Codes**: `401`, `403`, `404`, `429`, `500`, `503`.
- **Validation & Business Rules**:
  - Every numeric field is validated as a non-negative integer; `serverTime` and `lastSuccessAt` must parse cleanly.
  - Expected mathematical invariants checked by `detectOverviewInconsistencies` (surfaced as warnings rather than silently altering numbers):
    - `teamsWithTrack + teamsWithoutTrack === totalRegisteredTeams`
    - `completedSubmissions + pendingSubmissions === teamsWithTrack`
    - `pendingSubmissions` excludes teams without a selected track.
  - **Backend Security Checks**: Use database-level aggregation; never expose individual participant PII, passwords, OAuth tokens, or Google credentials.

---

### 3. `GET /api/admin/controls`

- **Purpose**: Retrieve current server time, default display timezone, and independent configuration/effective state for all four event controls.
- **HTTP Method**: `GET`
- **Authentication / Authorization**: Required; admin-only (`401`/`403`).
- **Query Parameters**: None.
- **Request Body**: None.
- **Response Schema (`EventControlsSnapshot`)**:
  ```ts
  type ControlKey = 'registration' | 'teamFormation' | 'trackSelection' | 'finalSubmission';
  type ControlMode = 'MANUAL_OPEN' | 'MANUAL_CLOSED' | 'SCHEDULED';

  interface AdminControlActor {
    id?: string;
    email: string;
    fullName?: string;
  }

  interface EventControlState {
    key: ControlKey;
    effectiveOpen: boolean;           // Calculated strictly by backend server time + mode
    mode: ControlMode;
    openAt: string | null;            // UTC ISO string or null
    closeAt: string | null;           // UTC ISO string or null
    updatedAt: string | null;         // UTC ISO string or null
    updatedBy: AdminControlActor | null;
    version: number;                  // Optimistic concurrency version number
  }

  interface EventControlsSnapshot {
    serverTime: string;
    displayTimezone: string;          // e.g. "Asia/Kolkata"
    controls: Record<ControlKey, EventControlState>;
  }
  ```
- **Example Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "serverTime": "2026-12-23T13:30:00.000Z",
      "displayTimezone": "Asia/Kolkata",
      "controls": {
        "registration": {
          "key": "registration",
          "effectiveOpen": true,
          "mode": "SCHEDULED",
          "openAt": "2027-01-05T04:30:00.000Z",
          "closeAt": "2027-01-20T18:29:00.000Z",
          "updatedAt": "2026-12-23T10:15:00.000Z",
          "updatedBy": { "email": "lead@csi-nirma.in", "fullName": "Lead Organizer" },
          "version": 4
        },
        "teamFormation": { "...": "..." },
        "trackSelection": { "...": "..." },
        "finalSubmission": { "...": "..." }
      }
    }
  }
  ```
- **Error Codes**: `401`, `403`, `404`, `500`, `503`.
- **Frontend Runtime Validation**: Verifies `serverTime` string and all four `controls[key]` objects have valid `mode`, boolean `effectiveOpen`, finite `version`, and matching `key`.

---

### 4. `PATCH /api/admin/controls/:controlKey`

- **Purpose**: Atomically update one of the four independent controls (`registration`, `teamFormation`, `trackSelection`, `finalSubmission`).
- **HTTP Method**: `PATCH`
- **Path Parameter**: `:controlKey` in `['registration', 'teamFormation', 'trackSelection', 'finalSubmission']`.
- **Authentication / Authorization**: Required; admin-only (`401`/`403`).
- **Request Body (`UpdateControlPayload`)**:
  ```ts
  interface UpdateControlPayload {
    mode: 'MANUAL_OPEN' | 'MANUAL_CLOSED' | 'SCHEDULED';
    openAt?: string | null;  // UTC ISO 8601 timestamp (converted from Asia/Kolkata by frontend)
    closeAt?: string | null; // UTC ISO 8601 timestamp (converted from Asia/Kolkata by frontend)
    expectedVersion: number; // Optimistic lock token from GET /api/admin/controls
  }
  ```
- **Example Request**:
  ```http
  PATCH /api/admin/controls/registration HTTP/1.1
  Authorization: Bearer eyJ...
  Content-Type: application/json

  {
    "mode": "SCHEDULED",
    "openAt": "2027-01-10T04:30:00.000Z",
    "closeAt": "2027-01-25T18:29:00.000Z",
    "expectedVersion": 4
  }
  ```
- **Example Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "serverTime": "2026-12-23T13:35:00.000Z",
      "control": {
        "key": "registration",
        "effectiveOpen": false,
        "mode": "SCHEDULED",
        "openAt": "2027-01-10T04:30:00.000Z",
        "closeAt": "2027-01-25T18:29:00.000Z",
        "updatedAt": "2026-12-23T13:35:00.000Z",
        "updatedBy": { "id": "adm_01", "email": "lead@csi-nirma.in", "fullName": "Lead Organizer" },
        "version": 5
      }
    }
  }
  ```
- **Error Codes**:
  - `400` / `422`: Invalid `:controlKey`, malformed ISO timestamp, missing timestamps in `SCHEDULED` mode, or `closeAt <= openAt`.
  - `401` / `403`: Expired or unauthorized admin session.
  - `409`: `expectedVersion` mismatch (concurrent modification by another admin). Frontend surfaces conflict banner and offers reload without overwriting sibling cards.
  - `404`, `429`, `500`.
- **Business Rules & Security Checks**:
  - Updating one `:controlKey` must never overwrite the other three controls.
  - Backend calculates `effectiveOpen` using trusted server UTC time:
    - `MANUAL_OPEN` → `true` (overrides schedule)
    - `MANUAL_CLOSED` → `false` (overrides schedule)
    - `SCHEDULED` → `serverTime >= openAt && serverTime < closeAt`
  - Persist update transactionally, increment `version`, record `updatedBy` / `updatedAt`, and write an immutable audit entry to Activity Logs.

---

### 5. `GET /api/admin/analytics/tracks`

- **Purpose**: Retrieve dynamic per-track adoption (team counts, exact member counts), project submission completion, and per-track Google Sheets status.
- **HTTP Method**: `GET`
- **Authentication / Authorization**: Required; admin-only (`401`/`403`).
- **Query Parameters**: None.
- **Request Body**: None.
- **Response Schema (`TrackAnalyticsSnapshot`)**:
  ```ts
  interface TrackSyncStatus {
    status: 'SYNCED' | 'PENDING' | 'FAILED' | 'NOT_CONFIGURED';
    synced: number;               // Integer >= 0
    pending: number;              // Integer >= 0
    failed: number;               // Integer >= 0
    lastSyncedAt: string | null;  // ISO 8601 UTC or null
  }

  interface TrackAnalyticsItem {
    trackId: string;                // Non-empty string
    trackName: string;              // Non-empty string (dynamic; not hardcoded)
    selectedTeams: number;          // Integer >= 0
    registeredParticipants: number; // Integer >= 0 (actual member sum, not 4 * teams)
    completedSubmissions: number;   // Integer >= 0
    pendingSubmissions: number;     // Integer >= 0
    completionPercentage: number;   // Finite number in [0, 100]
    sheetsSyncStatus: TrackSyncStatus;
  }

  interface TrackAnalyticsSnapshot {
    serverTime: string;
    tracksAnnounced: boolean;
    totalTeams: number;
    totalParticipantsInTrackTeams: number;
    tracks: TrackAnalyticsItem[];
  }
  ```
- **Example Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "serverTime": "2026-12-23T13:30:00.000Z",
      "tracksAnnounced": true,
      "totalTeams": 12,
      "totalParticipantsInTrackTeams": 41,
      "tracks": [
        {
          "trackId": "TRK-01",
          "trackName": "Agentic AI Systems",
          "selectedTeams": 12,
          "registeredParticipants": 41,
          "completedSubmissions": 9,
          "pendingSubmissions": 3,
          "completionPercentage": 75,
          "sheetsSyncStatus": {
            "status": "SYNCED",
            "synced": 12,
            "pending": 0,
            "failed": 0,
            "lastSyncedAt": "2026-12-23T13:20:00.000Z"
          }
        }
      ]
    }
  }
  ```
- **Error Codes**: `401`, `403`, `404`, `429`, `500`, `503`.
- **Business Rules & Validation**:
  - Frontend validates non-negative integer counts, `completionPercentage` in `0..100`, and valid `sheetsSyncStatus.status`.
  - Frontend checks invariants via `detectTrackInconsistencies` (`sum(selectedTeams) === totalTeams`, `sum(registeredParticipants) === totalParticipantsInTrackTeams`, `completed + pending === selectedTeams`).
  - Must avoid double-counting participants on the backend; do not hardcode track counts or fixed team sizes.

---

### 6. `GET /api/admin/sheets-sync`

- **Purpose**: Retrieve overall Google Sheets sync health, per-track spreadsheet connection/delivery status, and failed sync records with retry eligibility.
- **HTTP Method**: `GET`
- **Authentication / Authorization**: Required; admin-only (`401`/`403`).
- **Query Parameters**: Optional `status?: string`, `trackId?: string`.
- **Request Body**: None.
- **Response Schema (`SheetsSyncSnapshot`)**:
  ```ts
  type SpreadsheetConnectionStatus =
    | 'CONNECTED'
    | 'SYNCING'
    | 'PROCESSING'
    | 'ERROR'
    | 'NOT_CONFIGURED'
    | 'UNAVAILABLE';

  type SpreadsheetSyncOverallStatus =
    | 'SYNCED'
    | 'PENDING'
    | 'PROCESSING'
    | 'FAILED'
    | 'NOT_CONFIGURED'
    | 'UNAVAILABLE';

  interface SheetsSpreadsheetStatus {
    trackId: string;
    trackName: string;
    spreadsheetTitle: string;              // Safe human title only (no sheet secrets/credentials)
    status: SpreadsheetConnectionStatus;
    syncStatus?: SpreadsheetSyncOverallStatus;
    syncedCount: number;                   // Integer >= 0
    pendingCount: number;                  // Integer >= 0
    failedCount: number;                   // Integer >= 0
    lastSyncedAt: string | null;
  }

  interface SheetsFailureRecord {
    recordId: string;
    teamId?: string;
    teamCode: string;
    teamName: string;
    trackId: string;
    trackName: string;
    stage: string;        // e.g. "TRACK_SELECTED", "FINAL_SUBMITTED"
    errorMessage: string; // Sanitized on backend AND sanitized again in frontend UI
    retryable: boolean;
    attempts: number;     // Integer >= 0
    updatedAt: string;    // ISO 8601 UTC timestamp
  }

  interface SheetsSyncSnapshot {
    serverTime: string;
    summary: SheetsSyncSummary;
    spreadsheets: SheetsSpreadsheetStatus[];
    failures: SheetsFailureRecord[];
  }
  ```
- **Error Codes**: `401`, `403`, `404`, `429`, `500`, `503`.
- **Security Rules**: Never return Google service account JSON keys, private keys, access/refresh tokens, webhook secrets, or raw internal stack traces.

---

### 7. `POST /api/admin/sheets-sync/retry`

- **Purpose**: Trigger or enqueue a retry for a single eligible failed synchronization record.
- **HTTP Method**: `POST`
- **Authentication / Authorization**: Required; admin-only (`401`/`403`).
- **Request Body**: `{ "recordId": "rec-1" }`
- **Response Schema (`SheetsRetryResult`)**:
  ```ts
  interface SheetsRetryResult {
    recordId: string;
    status: 'SYNCED' | 'PENDING' | 'QUEUED' | 'RETRY_QUEUED' | 'FAILED';
    message: string;
    retriedAt: string; // ISO 8601 UTC timestamp
  }
  ```
- **Example Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "recordId": "rec-1",
      "status": "QUEUED",
      "message": "Job accepted into background worker queue.",
      "retriedAt": "2026-12-23T13:31:00.000Z"
    }
  }
  ```
- **Error Codes**: `400`/`422` (missing `recordId` or non-retryable record), `401`, `403`, `404` (record or route not found), `409` (sync job already in progress), `429` (rate limited), `500`.
- **Backend Requirements**: Enforce `retryable === true`, maintain idempotency/in-flight lock so concurrent or repeated clicks cannot duplicate spreadsheet rows, rate-limit calls, execute the actual Google Sheets API call server-side, and write `SHEETS_RETRY` audit log entry.

---

### 8. `POST /api/admin/sheets-sync/retry-bulk`

- **Purpose**: Retry multiple selected eligible failed records or all eligible failed records in a single batch.
- **HTTP Method**: `POST`
- **Authentication / Authorization**: Required; admin-only (`401`/`403`).
- **Request Body**: `{ "recordIds"?: string[] }`
- **Response Schema (`SheetsBulkRetryResult`)**:
  ```ts
  interface SheetsBulkRetryResult {
    requested: number;
    succeeded: number;
    queued?: number;
    stillFailed: number;
    results: SheetsRetryResult[];
  }
  ```
- **Example Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "requested": 2,
      "succeeded": 1,
      "queued": 0,
      "stillFailed": 1,
      "results": [
        { "recordId": "rec-1", "status": "SYNCED", "message": "Synced", "retriedAt": "2026-12-23T13:32:00.000Z" },
        { "recordId": "rec-2", "status": "FAILED", "message": "Timeout", "retriedAt": "2026-12-23T13:32:00.000Z" }
      ]
    }
  }
  ```
- **Error Codes**: `400`/`422`, `401`, `403`, `404`, `409`, `429`, `500`.
- **Backend Requirements**: Filter out non-retryable records server-side even if submitted, support partial batch outcomes accurately, prevent row duplication via idempotency keys, and write `SHEETS_RETRY_BULK` audit log entry.

---

### 9. `GET /api/admin/activity`

- **Purpose**: Retrieve immutable, read-only administrator audit log records with server-side pagination and action filtering.
- **HTTP Method**: `GET`
- **Authentication / Authorization**: Required; admin-only (`401`/`403`).
- **Query Parameters**:
  - `page` (optional, positive integer, default `1`)
  - `limit` (optional, positive integer, UI options `10`, `20`, `50`)
  - `action` (optional `AuditAction` string; omitted when filtering all actions)
- **Response Schema (`ActivityLogsSnapshot`)**:
  ```ts
  type AuditAction =
    | 'REG_OPENED'
    | 'REG_CLOSED'
    | 'REG_SCHEDULE_UPDATED'
    | 'TEAM_OPENED'
    | 'TEAM_CLOSED'
    | 'TEAM_SCHEDULE_UPDATED'
    | 'TRACK_SELECTION_OPENED'
    | 'TRACK_SELECTION_CLOSED'
    | 'TRACK_SELECTION_SCHEDULE_UPDATED'
    | 'FINAL_SUBMISSION_OPENED'
    | 'FINAL_SUBMISSION_CLOSED'
    | 'FINAL_SUBMISSION_SCHEDULE_UPDATED'
    | 'SHEETS_RETRY'
    | 'SHEETS_RETRY_BULK'
    | (string & {});

  interface ActivityLogEntry {
    id: string;
    action: AuditAction;
    actorEmail: string;
    actorName?: string;
    resource: string;
    previousValue: string | null;
    newValue: string | null;
    timestamp: string; // Valid ISO 8601 UTC timestamp
    requestId?: string;
  }

  interface ActivityLogsSnapshot {
    items: ActivityLogEntry[];
    pagination: {
      page: number;       // Integer >= 1
      limit: number;      // Integer >= 1
      total: number;      // Integer >= 0
      totalPages: number; // Integer >= 0
    };
  }
  ```
- **Error Codes**: `401`, `403`, `404`, `429`, `500`, `503`.
- **Security & Immutability Rules**: Audit logs must be generated, persisted, and append-only on the backend; no update/delete endpoints should exist. Sensitive values (tokens/secrets) must never be written into `previousValue`/`newValue`.

---

## Effect of Admin Controls on Participant-Facing Backend Endpoints

Mission Control does **not** enforce windows in the browser; the backend must read the effective status (`MANUAL_OPEN`, `MANUAL_CLOSED`, or `SCHEDULED` evaluated against trusted UTC `Date.now()`) before executing participant writes:

| Mission Control Window | Participant Endpoints Governed | Required Backend Enforcement |
|---|---|---|
| **Public Status Read** | `GET /api/event` | Return live computed booleans `{ registrationsOpen, teamsOpen }` (note `useEventStatus.ts` requires both booleans; optionally expose additional fields if participant flows evolve, without breaking `{ registrationsOpen, teamsOpen }`). |
| `registration` | `POST /api/register/individual` | Reject new registrations with `403` when `registration.effectiveOpen === false`. Keep `GET /api/user/me` and `GET /api/user/status` accessible for existing participants. |
| `teamFormation` | `POST /api/team/create`, `PATCH /api/team/:teamId`, `POST /api/team/invite`, `POST /api/team/remove-member`, `DELETE /api/invitations/:id`, `DELETE /api/team/delete`, invitation acceptance | Reject team mutations when `teamFormation.effectiveOpen === false`. Keep read endpoints (`GET /api/team/:teamId`) accessible. Enforce existing team size & eligibility invariants cleanly. |
| `trackSelection` | `PUT /api/submissions/me/track`, `GET /api/submissions/me` | Block track selection/changes when `trackSelection.effectiveOpen === false`; continue returning read-only `SubmissionView` state. Preserve `SUBMISSIONS_DISABLED` semantics if submissions are disabled. |
| `finalSubmission` | `PUT /api/submissions/me/final`, `GET /api/submissions/me` | Block final project link creation/updates when `finalSubmission.effectiveOpen === false`, while leaving previously accepted submission receipts visible on `GET /api/submissions/me`. |
