# HACKaMINeD 2.0 — Mission Control Integration & Deployment Guide

This guide describes the Mission Control frontend architecture, security model, backend integration steps, and production readiness prerequisites for `/mission-control-27`.

---

## 1. Architecture & Frontend File Structure

Mission Control is mounted inside the existing Next.js 16 App Router application under `/mission-control-27` and is isolated from public chrome (`Header`, `ScrollProgress`, `CursorTrail`) via [`isMissionControlRoute`](../lib/utils/routes.ts) without exposing `/mission-control-27` in `Header` navigation or sitemaps. Metadata in [`app/mission-control-27/layout.tsx`](../app/mission-control-27/layout.tsx) enforces `noindex, nofollow, nocache, noimageindex`.

```text
app/mission-control-27/
  layout.tsx                         # noindex/nofollow metadata wrapper
  page.tsx                           # Main dashboard entry (Suspense + AdminDashboardGate)
  login/page.tsx                     # Dedicated Google OAuth admin sign-in flow
  mission-control.module.scss        # Space-theme dark navy UI & responsive styles

components/mission-control/
  AdminDashboardGate.tsx             # Fail-closed session verification & section router
  AdminShell.tsx                     # Desktop sidebar, mobile Escape-capable drawer, logout
  OverviewSection.tsx                # 8 KPI cards, completion donut, bar chart, control badges
  FormControlsSection.tsx            # 4 independent controls, IST<->UTC scheduling, 409 handling
  TrackAnalyticsSection.tsx          # Dynamic tracks, toggleable metric bars, donut, stacked progress, table
  SheetsSyncSection.tsx              # Spreadsheets table, sanitized errors, confirmed single/bulk retries
  ActivityLogsSection.tsx            # Read-only audit trail, action filter, server-side pagination
  ConfirmDialog.tsx                  # Native <dialog> modal confirmation with focus trap & Esc support
  ToastRegion.tsx                    # Accessible live status notifications
  SectionPlaceholder.tsx             # Legacy fallback placeholder component
  charts/AnalyticsCharts.tsx         # Zero-dependency accessible SVG/CSS Donut, Bar, Stacked charts

lib/
  config/adminApi.ts                 # Centralized ADMIN_API_ENDPOINTS & section registry
  config/controls.ts                 # Metadata & operational impact copy for the 4 controls
  api/admin.ts                       # Dedicated adminApiClient + runtime payload validators
  hooks/useAnalyticsResource.ts      # Abortable fetching, 60s visibility-aware polling, stale-data guard
  utils/analytics.ts                 # Zero-safe percentage helper & backend invariant checks
  utils/routes.ts                    # Exact `/mission-control-27` route matcher
  utils/sanitize.ts                  # Error stack-trace stripping & credential redaction
  utils/timezone.ts                  # Asia/Kolkata (IST) display formatting & IST->UTC validation

types/
  admin.ts                           # Shared TypeScript interfaces for Mission Control
```

**Minimal Shared Layout Modifications**:
- [`components/layout/Header/Header.tsx`](../components/layout/Header/Header.tsx)
- [`components/layout/ScrollProgress/ScrollProgress.tsx`](../components/layout/ScrollProgress/ScrollProgress.tsx)
- [`components/ui/CursorTrail/CursorTrail.tsx`](../components/ui/CursorTrail/CursorTrail.tsx)

These three files only suppress public chrome and custom canvas cursor effects inside `/mission-control-27` while keeping all React hook calls unconditional and public/participant behavior unchanged.

---

## 2. Authentication & Security Model

### Admin Authentication Flow
1. Unauthenticated visits to `/mission-control-27` redirect immediately to `/mission-control-27/login`.
2. On `/mission-control-27/login`, the organizer signs in via existing [`GoogleSignIn`](../components/auth/GoogleSignIn.tsx) -> `POST /api/auth/google` (`loginWithGoogle`).
3. Before persisting the returned JWT, the admin login page calls `verifyTokenAsAdmin(issuedToken)` (`GET /api/admin/me`) using `publicApiClient`. Non-admin accounts receive `403` and are rejected cleanly **without** saving an admin session or redirecting to participant `/login`.
4. Only after `GET /api/admin/me` returns `{ status: 'success', data: { admin: { id, email, fullName, role: 'ADMIN' | 'SUPER_ADMIN' } } }` does Mission Control store the JWT and route to `/mission-control-27`.
5. Every mount of `AdminDashboardGate` re-verifies against `GET /api/admin/me`, and every subsequent request through `adminApiClient` attaches `Authorization: Bearer <token>`.
6. On `401`, `adminApiClient` clears `hackamined_2_0_token` (only if the response matches the currently active token) and redirects to `/mission-control-27/login?reason=session-expired`. On `403`, any active section calls `onAccessDenied`, immediately clearing rendered data and displaying the blocked `403` state.
7. When backend `/api/admin/*` endpoints return `404`, `5xx`, malformed JSON, or network errors, Mission Control **fails closed**.

### Known Token Storage Limitations (Preserved Scope Constraint)
- Existing frontend auth ([`lib/auth/token.ts`](../lib/auth/token.ts)) stores `hackamined_2_0_token` in `localStorage`.
- Because `localStorage` is readable by JavaScript in the same origin, any future XSS vulnerability in either the public site or Mission Control would expose the bearer JWT.
- For this frontend scope, Mission Control mitigates XSS exposure via React auto-escaping (zero `dangerouslySetInnerHTML`, zero `eval`), error stack/credential redaction (`lib/utils/sanitize.ts`), fail-closed payload validation, and no third-party analytics/charting scripts.
- **Recommended Post-Launch Hardening**: Move admin sessions to `HttpOnly; Secure; SameSite=Lax` (or `Strict`) cookies with CSRF double-submit or `Origin`/`Referer` validation on state-changing routes.

### Route Obscurity Disclaimer
- `/mission-control-27` is excluded from nav links, sitemaps, and indexing (`noindex, nofollow`), which prevents casual discovery only. Security relies strictly on **backend JWT validation and server-side RBAC/allowlist enforcement on every `/api/admin/*` endpoint**.

---

## 3. Environment Variables

Mission Control reuses the existing frontend environment variables in `.env.local` (never commit actual `.env*` files):

| Variable | Side | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Frontend | Base URL of the HackAMined backend API (e.g., `https://backend-tan-nine-50.vercel.app/api`). |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Frontend | Google OAuth 2.0 Client ID used by `GoogleSignIn`. |
| `ADMIN_ALLOWED_EMAILS` *(or DB role table)* | **Backend Only** | Authoritative server-side allowlist / role store checked on every `/api/admin/*` route. Never prefix with `NEXT_PUBLIC_`. |
| Google Service Account credentials | **Backend Only** | Used exclusively by backend Sheets sync workers/endpoints; never exposed to the browser. |

---

## 4. Backend Dependencies & Required Setup

Before enabling Mission Control in production, the backend repository must implement all nine endpoints documented in [MISSION_CONTROL_API_CONTRACT.md](./MISSION_CONTROL_API_CONTRACT.md):

1. **Server-Side Admin Authorization Middleware**:
   - Configure the authorized administrator Google email addresses (provided separately by the project lead — never hardcoded in frontend code) in a database admin table or server env allowlist (`ADMIN` / `SUPER_ADMIN`).
   - Enforce `requireAdmin` middleware independently on every `/api/admin/*` route (`401` if unauthenticated, `403` if authenticated participant is not an admin).
2. **Event Controls Storage & Participant Enforcement**:
   - Persist `registration`, `teamFormation`, `trackSelection`, and `finalSubmission` records with `mode`, `openAt` (UTC), `closeAt` (UTC), `updatedAt`, `updatedBy`, and integer `version`.
   - Use optimistic concurrency checks (`expectedVersion === current.version`, returning `409 Conflict` on mismatch).
   - Compute `effectiveOpen` using trusted server UTC time and enforce those effective states on `GET /api/event`, `POST /api/register/individual`, `/api/team/*`, `/api/invitations/*`, and `/api/submissions/me/*`.
3. **Database Aggregation for Overview & Track Analytics**:
   - Aggregate participant counts from actual team rosters (never assume fixed team sizes or fixed track counts).
   - Exclude `teamsWithoutTrack` from pending submission counts.
4. **Google Sheets Sync Persistence, Idempotency & Rate Limiting**:
   - Persist per-team sync states (`SYNCED`, `PENDING`, `QUEUED`, `FAILED`) and explicit `retryable` flags.
   - Guard `/api/admin/sheets-sync/retry` and `/retry-bulk` with row/job locking and idempotency keys so retries never duplicate spreadsheet rows.
   - Enforce rate limiting (`429`) and sanitize all errors before returning `errorMessage` (never return service account keys, OAuth tokens, or stack traces).
5. **Append-Only Audit Logs**:
   - Record every control toggle, schedule update, and Sheets single/bulk retry in an immutable database collection/table served via `GET /api/admin/activity`.

### Connecting the Real Backend
- No frontend code changes are required if the backend implements the paths in [`lib/config/adminApi.ts`](../lib/config/adminApi.ts).
- If the backend mounts paths under a different prefix (e.g., `/v1/admin/...`), update only `ADMIN_API_ENDPOINTS` in [`lib/config/adminApi.ts`](../lib/config/adminApi.ts) without altering components.

---

## 5. Production Deployment Prerequisites & Integration Checklist

Do **not** deploy Mission Control to production until every item below is verified against staging/production backend:

- [ ] Authorized administrator email list configured server-side (empty/unauthorized accounts verified to receive `403`).
- [ ] All 9 endpoints in `MISSION_CONTROL_API_CONTRACT.md` live and returning expected envelopes (currently returning `404` on `https://backend-tan-nine-50.vercel.app/api`).
- [ ] Non-admin participant JWT verified to receive `403` on `/api/admin/me`, `/overview`, `/controls`, `PATCH /controls/:key`, `/analytics/tracks`, `/sheets-sync`, `/retry`, `/retry-bulk`, and `/activity`.
- [ ] Direct API test confirms `POST /api/register/individual`, `/api/team/create`, `/api/submissions/me/track`, and `/api/submissions/me/final` are rejected server-side when their respective admin control is `MANUAL_CLOSED` or outside its scheduled UTC window.
- [ ] End-to-end test in staging confirms `409 Conflict` handling when two admins edit the same control concurrently.
- [ ] End-to-end test confirms Sheets retry idempotency (retrying a queued/completed record does not create duplicate rows) and audit log creation on `GET /api/admin/activity`.
- [ ] Public regression smoke check confirms `/`, `/register`, `/login`, `/dashboard`, `/dashboard/submission`, `/team/create`, `/tracks`, `/faq`, `/organizers`, and `/contact` work normally.

---

## 6. Rollback Considerations & Known Limitations

- **Frontend Rollback**: Mission Control touches only three shared layout files (`Header.tsx`, `ScrollProgress.tsx`, `CursorTrail.tsx`, each guarded by `isMissionControlRoute`). Reverting the Mission Control PR or removing `/mission-control-27` restores prior frontend state cleanly without touching participant routes or data.
- **Control Lockout Safety**: If an admin accidentally closes registrations or submissions in production, `MANUAL_OPEN` takes immediate precedence once confirmed; additionally, a backend DB rollback/toggle on the control document restores open access immediately without frontend redeployment.
- **Known Limitations**:
  - Frontend tests (`tests/mission-control*.spec.ts`, 46 tests) exercise full UI, validation, state isolation, fail-closed gating, and concurrency handling using isolated Playwright route mocks because live backend `/api/admin/*` routes currently return `404`.
  - Real backend rate limiting, server-side IST/UTC cron/scheduled enforcement, database index performance, and actual Google Sheets API synchronization cannot be verified until backend implementation is deployed.
  - Activity Logs filter only by `action` + server-side pagination (`page`, `limit`) per the current API contract.
