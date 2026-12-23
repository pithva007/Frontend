import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import { publicApiClient } from './client';
import { ADMIN_API_ENDPOINTS } from '@/lib/config/adminApi';
import {
    clearSessionAndRedirect,
    ensureCurrentSession,
    getToken,
    removeToken,
} from '@/lib/auth/token';
import { MISSION_CONTROL_BASE_PATH } from '@/lib/utils/routes';
import type {
    ActivityLogsSnapshot,
    AdminOverview,
    AdminProfile,
    ControlKey,
    EventControlState,
    EventControlsSnapshot,
    SheetsBulkRetryResult,
    SheetsRetryResult,
    SheetsSyncSnapshot,
    TrackAnalyticsSnapshot,
    UpdateControlPayload,
} from '@/types/admin';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;

if (!API_BASE_URL) {
    throw new Error('NEXT_PUBLIC_API_BASE_URL is not defined in environment variables');
}

export const ADMIN_LOGIN_PATH = `${MISSION_CONTROL_BASE_PATH}/login`;

type ApiSuccessEnvelope<T> = {
    status: 'success';
    data: T;
};

function requestSession(config: InternalAxiosRequestConfig): string | null {
    const authorization = config.headers.get('Authorization');
    return typeof authorization === 'string' && authorization.startsWith('Bearer ')
        ? authorization.slice(7)
        : null;
}

/**
 * Dedicated Axios client for Mission Control.
 * Keeps participant session redirects (`/login`) strictly isolated from admin routes.
 */
export const adminApiClient: AxiosInstance = axios.create({
    baseURL: API_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
    },
    timeout: 30000,
});

adminApiClient.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
        const token = getToken();
        const boundAuthorization = config.headers.get('Authorization');
        if (typeof boundAuthorization === 'string' && boundAuthorization.startsWith('Bearer ')) {
            if (!ensureCurrentSession(boundAuthorization.slice(7))) {
                return Promise.reject(new axios.CanceledError('Session changed before request'));
            }
            return config;
        }
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => Promise.reject(error)
);

adminApiClient.interceptors.response.use(
    (response) => {
        if (!ensureCurrentSession(requestSession(response.config))) {
            return Promise.reject(new axios.CanceledError('Session changed'));
        }
        return response;
    },
    (error: AxiosError) => {
        if (error.config && !ensureCurrentSession(requestSession(error.config))) {
            return Promise.reject(new axios.CanceledError('Session changed'));
        }

        if (error.response?.status === 401) {
            const currentToken = getToken();
            const requestToken = error.config ? requestSession(error.config) : null;
            if (currentToken && requestToken === currentToken) {
                if (typeof window !== 'undefined' && window.location.pathname !== ADMIN_LOGIN_PATH) {
                    clearSessionAndRedirect(`${ADMIN_LOGIN_PATH}?reason=session-expired`);
                } else {
                    removeToken();
                }
            }
        }

        return Promise.reject(error);
    }
);

export type AdminErrorKind =
    | 'UNAUTHENTICATED'
    | 'FORBIDDEN'
    | 'UNAVAILABLE'
    | 'CONFLICT'
    | 'VALIDATION'
    | 'RATE_LIMITED'
    | 'ERROR';

export interface ClassifiedAdminError {
    kind: AdminErrorKind;
    status?: number;
    message: string;
}

export class InvalidAdminPayloadError extends Error {
    constructor(message = 'Invalid administrator verification payload from backend.') {
        super(message);
        this.name = 'InvalidAdminPayloadError';
    }
}

export function classifyAdminError(error: unknown): ClassifiedAdminError {
    if (error instanceof InvalidAdminPayloadError) {
        return {
            kind: 'UNAVAILABLE',
            message: error.message,
        };
    }

    if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const backendMessage = (error.response?.data as { message?: string } | undefined)?.message;

        if (status === 401) {
            return {
                kind: 'UNAUTHENTICATED',
                status,
                message: backendMessage || 'Your administrator session has expired. Please sign in again.',
            };
        }

        if (status === 403) {
            return {
                kind: 'FORBIDDEN',
                status,
                message: backendMessage || 'This Google account is not authorized to access Mission Control.',
            };
        }

        if (status === 404 || (status !== undefined && status >= 500)) {
            return {
                kind: 'UNAVAILABLE',
                status,
                message:
                    status === 404
                        ? 'Mission Control backend endpoint is not available yet. Access fails closed until backend authorization is deployed.'
                        : backendMessage || 'The Mission Control backend service is temporarily unavailable. Please try again shortly.',
            };
        }

        if (!error.response) {
            return {
                kind: 'UNAVAILABLE',
                message:
                    error.code === 'ECONNABORTED'
                        ? 'Verification request timed out. Please check your connection and try again.'
                        : 'Unable to reach the Mission Control backend. Access fails closed until verified.',
            };
        }

        if (status === 409) {
            return {
                kind: 'CONFLICT',
                status,
                message: backendMessage || 'Settings were updated by another administrator. Refresh and review before saving.',
            };
        }

        if (status === 400 || status === 422) {
            return {
                kind: 'VALIDATION',
                status,
                message: backendMessage || 'Please review the submitted inputs and try again.',
            };
        }

        if (status === 429) {
            return {
                kind: 'RATE_LIMITED',
                status,
                message: backendMessage || 'Too many requests. Wait a moment before trying again.',
            };
        }

        return {
            kind: 'ERROR',
            status,
            message: backendMessage || 'An unexpected error occurred while communicating with the backend.',
        };
    }

    if (error instanceof Error) {
        return {
            kind: 'ERROR',
            message: error.message,
        };
    }

    return {
        kind: 'ERROR',
        message: 'An unexpected error occurred.',
    };
}

function isValidAdminProfile(candidate: unknown): candidate is AdminProfile {
    if (!candidate || typeof candidate !== 'object') return false;
    const record = candidate as Partial<AdminProfile>;
    return (
        typeof record.id === 'string' &&
        record.id.length > 0 &&
        typeof record.email === 'string' &&
        record.email.includes('@') &&
        typeof record.fullName === 'string' &&
        (record.role === 'ADMIN' || record.role === 'SUPER_ADMIN')
    );
}

/**
 * Verifies the current JWT against the backend admin allowlist/RBAC endpoint.
 * Fails closed if the payload does not contain a verified admin identity and role.
 */
export async function verifyAdminSession(signal?: AbortSignal): Promise<AdminProfile> {
    const response = await adminApiClient.get<ApiSuccessEnvelope<{ admin?: AdminProfile } & Partial<AdminProfile>>>(
        ADMIN_API_ENDPOINTS.me,
        { signal }
    );
    const payload = response.data?.data;
    const admin = payload && 'admin' in payload && payload.admin ? payload.admin : payload;
    if (response.data?.status !== 'success' || !isValidAdminProfile(admin)) {
        throw new InvalidAdminPayloadError();
    }
    return admin;
}

/**
 * Verifies a freshly issued Google OAuth JWT against `/admin/me` before installing it
 * into the active browser session. Never logs in non-admin accounts on the admin portal.
 */
export async function verifyTokenAsAdmin(token: string, signal?: AbortSignal): Promise<AdminProfile> {
    const response = await publicApiClient.get<ApiSuccessEnvelope<{ admin?: AdminProfile } & Partial<AdminProfile>>>(
        ADMIN_API_ENDPOINTS.me,
        {
            signal,
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );
    const payload = response.data?.data;
    const admin = payload && 'admin' in payload && payload.admin ? payload.admin : payload;
    if (response.data?.status !== 'success' || !isValidAdminProfile(admin)) {
        throw new InvalidAdminPayloadError();
    }
    return admin;
}

function isNonNegativeInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && Number.isFinite(value) && value >= 0;
}

function isValidIsoOrNull(value: unknown): value is string | null {
    if (value === null) return true;
    return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isValidSheetsSummary(candidate: unknown): boolean {
    if (!candidate || typeof candidate !== 'object') return false;
    const item = candidate as Record<string, unknown>;
    return (
        isNonNegativeInt(item.synced) &&
        isNonNegativeInt(item.pending) &&
        isNonNegativeInt(item.failed) &&
        isValidIsoOrNull(item.lastSuccessAt) &&
        (item.configuredSpreadsheets === undefined || isNonNegativeInt(item.configuredSpreadsheets)) &&
        (item.connectedSpreadsheets === undefined || isNonNegativeInt(item.connectedSpreadsheets))
    );
}

export async function getAdminOverview(signal?: AbortSignal): Promise<AdminOverview> {
    const response = await adminApiClient.get<ApiSuccessEnvelope<AdminOverview>>(
        ADMIN_API_ENDPOINTS.overview,
        { signal }
    );
    const payload = response.data?.data as unknown as Record<string, unknown> | undefined;
    const controlKeys: ControlKey[] = ['registration', 'teamFormation', 'trackSelection', 'finalSubmission'];
    const controlsSummary = payload?.controlsSummary as Record<string, unknown> | undefined;

    const validControls =
        Boolean(controlsSummary) &&
        controlKeys.every((key) => {
            const entry = controlsSummary?.[key] as Record<string, unknown> | undefined;
            return (
                Boolean(entry) &&
                typeof entry?.effectiveOpen === 'boolean' &&
                isControlMode(entry?.mode)
            );
        });

    if (
        response.data?.status !== 'success' ||
        !payload ||
        typeof payload.serverTime !== 'string' ||
        !Number.isFinite(Date.parse(payload.serverTime)) ||
        !isNonNegativeInt(payload.totalRegisteredParticipants) ||
        !isNonNegativeInt(payload.totalRegisteredTeams) ||
        !isNonNegativeInt(payload.teamsWithTrack) ||
        !isNonNegativeInt(payload.teamsWithoutTrack) ||
        !isNonNegativeInt(payload.completedSubmissions) ||
        !isNonNegativeInt(payload.pendingSubmissions) ||
        !isNonNegativeInt(payload.totalActiveTracks) ||
        !isValidSheetsSummary(payload.sheetsSummary) ||
        !validControls
    ) {
        throw new InvalidAdminPayloadError('Invalid overview analytics payload from backend.');
    }

    return response.data.data;
}

function isControlMode(value: unknown): value is EventControlState['mode'] {
    return value === 'MANUAL_OPEN' || value === 'MANUAL_CLOSED' || value === 'SCHEDULED';
}

function isValidEventControlState(candidate: unknown, expectedKey?: ControlKey): candidate is EventControlState {
    if (!candidate || typeof candidate !== 'object') return false;
    const item = candidate as Partial<EventControlState>;
    if (expectedKey && item.key && item.key !== expectedKey) return false;
    return (
        typeof item.effectiveOpen === 'boolean' &&
        isControlMode(item.mode) &&
        typeof item.version === 'number' &&
        Number.isFinite(item.version)
    );
}

export async function getAdminControls(signal?: AbortSignal): Promise<EventControlsSnapshot> {
    const response = await adminApiClient.get<ApiSuccessEnvelope<EventControlsSnapshot>>(
        ADMIN_API_ENDPOINTS.controls,
        { signal }
    );
    const payload = response.data?.data;
    const controls = payload?.controls;
    const keys: ControlKey[] = ['registration', 'teamFormation', 'trackSelection', 'finalSubmission'];
    if (
        response.data?.status !== 'success' ||
        !payload ||
        typeof payload.serverTime !== 'string' ||
        !controls ||
        !keys.every((key) => isValidEventControlState(controls[key], key))
    ) {
        throw new InvalidAdminPayloadError('Invalid event controls payload from backend.');
    }
    return payload;
}

export async function updateAdminControl(
    key: ControlKey,
    payload: UpdateControlPayload
): Promise<{ control: EventControlState; serverTime: string }> {
    const response = await adminApiClient.patch<
        ApiSuccessEnvelope<{ control: EventControlState; serverTime: string }>
    >(ADMIN_API_ENDPOINTS.controlByKey(key), payload);
    const data = response.data?.data;
    if (
        response.data?.status !== 'success' ||
        !data ||
        typeof data.serverTime !== 'string' ||
        !isValidEventControlState(data.control, key)
    ) {
        throw new InvalidAdminPayloadError('Invalid updated control payload from backend.');
    }
    return data;
}

const VALID_TRACK_SYNC_STATUSES = new Set(['SYNCED', 'PENDING', 'FAILED', 'NOT_CONFIGURED']);

export async function getTrackAnalytics(signal?: AbortSignal): Promise<TrackAnalyticsSnapshot> {
    const response = await adminApiClient.get<ApiSuccessEnvelope<TrackAnalyticsSnapshot>>(
        ADMIN_API_ENDPOINTS.trackAnalytics,
        { signal }
    );
    const payload = response.data?.data as unknown as Record<string, unknown> | undefined;
    const tracks = payload?.tracks;

    const validTracks =
        Array.isArray(tracks) &&
        tracks.every((raw) => {
            if (!raw || typeof raw !== 'object') return false;
            const item = raw as Record<string, unknown>;
            const sync = item.sheetsSyncStatus as Record<string, unknown> | undefined;
            const validSync =
                Boolean(sync) &&
                typeof sync?.status === 'string' &&
                VALID_TRACK_SYNC_STATUSES.has(sync.status) &&
                isNonNegativeInt(sync.synced) &&
                isNonNegativeInt(sync.pending) &&
                isNonNegativeInt(sync.failed) &&
                isValidIsoOrNull(sync.lastSyncedAt);

            return (
                typeof item.trackId === 'string' &&
                item.trackId.length > 0 &&
                typeof item.trackName === 'string' &&
                item.trackName.length > 0 &&
                isNonNegativeInt(item.selectedTeams) &&
                isNonNegativeInt(item.registeredParticipants) &&
                isNonNegativeInt(item.completedSubmissions) &&
                isNonNegativeInt(item.pendingSubmissions) &&
                typeof item.completionPercentage === 'number' &&
                Number.isFinite(item.completionPercentage) &&
                item.completionPercentage >= 0 &&
                item.completionPercentage <= 100 &&
                validSync
            );
        });

    if (
        response.data?.status !== 'success' ||
        !payload ||
        typeof payload.serverTime !== 'string' ||
        !Number.isFinite(Date.parse(payload.serverTime)) ||
        typeof payload.tracksAnnounced !== 'boolean' ||
        !isNonNegativeInt(payload.totalTeams) ||
        !isNonNegativeInt(payload.totalParticipantsInTrackTeams) ||
        !validTracks
    ) {
        throw new InvalidAdminPayloadError('Invalid track analytics payload from backend.');
    }

    return response.data.data;
}

const VALID_SPREADSHEET_STATUSES = new Set([
    'CONNECTED',
    'SYNCING',
    'PROCESSING',
    'ERROR',
    'NOT_CONFIGURED',
    'UNAVAILABLE',
]);
const VALID_SPREADSHEET_SYNC_STATUSES = new Set([
    'SYNCED',
    'PENDING',
    'PROCESSING',
    'FAILED',
    'NOT_CONFIGURED',
    'UNAVAILABLE',
]);
const VALID_RETRY_RESULT_STATUSES = new Set([
    'SYNCED',
    'PENDING',
    'QUEUED',
    'RETRY_QUEUED',
    'FAILED',
]);

export async function getSheetsSyncStatus(
    params?: { status?: string; trackId?: string },
    signal?: AbortSignal
): Promise<SheetsSyncSnapshot> {
    const response = await adminApiClient.get<ApiSuccessEnvelope<SheetsSyncSnapshot>>(
        ADMIN_API_ENDPOINTS.sheetsSync,
        { params, signal }
    );
    const payload = response.data?.data as unknown as Record<string, unknown> | undefined;
    const spreadsheets = payload?.spreadsheets;
    const failures = payload?.failures;

    const validSpreadsheets =
        Array.isArray(spreadsheets) &&
        spreadsheets.every((raw) => {
            if (!raw || typeof raw !== 'object') return false;
            const item = raw as Record<string, unknown>;
            return (
                typeof item.trackId === 'string' &&
                item.trackId.length > 0 &&
                typeof item.trackName === 'string' &&
                item.trackName.length > 0 &&
                typeof item.spreadsheetTitle === 'string' &&
                typeof item.status === 'string' &&
                VALID_SPREADSHEET_STATUSES.has(item.status) &&
                (item.syncStatus === undefined ||
                    (typeof item.syncStatus === 'string' &&
                        VALID_SPREADSHEET_SYNC_STATUSES.has(item.syncStatus))) &&
                isNonNegativeInt(item.syncedCount) &&
                isNonNegativeInt(item.pendingCount) &&
                isNonNegativeInt(item.failedCount) &&
                isValidIsoOrNull(item.lastSyncedAt)
            );
        });

    const validFailures =
        Array.isArray(failures) &&
        failures.every((raw) => {
            if (!raw || typeof raw !== 'object') return false;
            const item = raw as Record<string, unknown>;
            return (
                typeof item.recordId === 'string' &&
                item.recordId.length > 0 &&
                typeof item.teamCode === 'string' &&
                typeof item.teamName === 'string' &&
                typeof item.trackId === 'string' &&
                typeof item.trackName === 'string' &&
                typeof item.stage === 'string' &&
                typeof item.errorMessage === 'string' &&
                typeof item.retryable === 'boolean' &&
                isNonNegativeInt(item.attempts) &&
                typeof item.updatedAt === 'string' &&
                Number.isFinite(Date.parse(item.updatedAt))
            );
        });

    if (
        response.data?.status !== 'success' ||
        !payload ||
        typeof payload.serverTime !== 'string' ||
        !Number.isFinite(Date.parse(payload.serverTime)) ||
        !isValidSheetsSummary(payload.summary) ||
        !validSpreadsheets ||
        !validFailures
    ) {
        throw new InvalidAdminPayloadError('Invalid Google Sheets sync status payload from backend.');
    }

    return response.data.data;
}

function isValidRetryResult(raw: unknown): raw is SheetsRetryResult {
    if (!raw || typeof raw !== 'object') return false;
    const item = raw as Record<string, unknown>;
    return (
        typeof item.recordId === 'string' &&
        item.recordId.length > 0 &&
        typeof item.status === 'string' &&
        VALID_RETRY_RESULT_STATUSES.has(item.status) &&
        typeof item.message === 'string' &&
        typeof item.retriedAt === 'string' &&
        Number.isFinite(Date.parse(item.retriedAt))
    );
}

export async function retrySheetsRecord(recordId: string): Promise<SheetsRetryResult> {
    const response = await adminApiClient.post<ApiSuccessEnvelope<SheetsRetryResult>>(
        ADMIN_API_ENDPOINTS.sheetsRetry,
        { recordId }
    );
    const data = response.data?.data;
    if (response.data?.status !== 'success' || !isValidRetryResult(data)) {
        throw new InvalidAdminPayloadError('Invalid retry response payload from backend.');
    }
    return data;
}

export async function retrySheetsBulk(recordIds?: string[]): Promise<SheetsBulkRetryResult> {
    const response = await adminApiClient.post<ApiSuccessEnvelope<SheetsBulkRetryResult>>(
        ADMIN_API_ENDPOINTS.sheetsRetryBulk,
        recordIds ? { recordIds } : {}
    );
    const payload = response.data?.data as unknown as Record<string, unknown> | undefined;
    if (
        response.data?.status !== 'success' ||
        !payload ||
        !isNonNegativeInt(payload.requested) ||
        !isNonNegativeInt(payload.succeeded) ||
        !isNonNegativeInt(payload.stillFailed) ||
        (payload.queued !== undefined && !isNonNegativeInt(payload.queued)) ||
        !Array.isArray(payload.results) ||
        !payload.results.every(isValidRetryResult)
    ) {
        throw new InvalidAdminPayloadError('Invalid bulk retry response payload from backend.');
    }
    return response.data.data;
}

export async function getActivityLogs(
    params?: { page?: number; limit?: number; action?: string },
    signal?: AbortSignal
): Promise<ActivityLogsSnapshot> {
    const response = await adminApiClient.get<ApiSuccessEnvelope<ActivityLogsSnapshot>>(
        ADMIN_API_ENDPOINTS.activityLogs,
        { params, signal }
    );
    const payload = response.data?.data as unknown as Record<string, unknown> | undefined;
    const items = payload?.items;
    const pagination = payload?.pagination as Record<string, unknown> | undefined;

    const validItems =
        Array.isArray(items) &&
        items.every((raw) => {
            if (!raw || typeof raw !== 'object') return false;
            const item = raw as Record<string, unknown>;
            return (
                typeof item.id === 'string' &&
                item.id.length > 0 &&
                typeof item.action === 'string' &&
                item.action.length > 0 &&
                typeof item.actorEmail === 'string' &&
                typeof item.resource === 'string' &&
                (item.previousValue === null || typeof item.previousValue === 'string') &&
                (item.newValue === null || typeof item.newValue === 'string') &&
                typeof item.timestamp === 'string' &&
                Number.isFinite(Date.parse(item.timestamp))
            );
        });

    const validPagination =
        Boolean(pagination) &&
        isNonNegativeInt(pagination?.page) &&
        (pagination?.page as number) >= 1 &&
        isNonNegativeInt(pagination?.limit) &&
        (pagination?.limit as number) >= 1 &&
        isNonNegativeInt(pagination?.total) &&
        isNonNegativeInt(pagination?.totalPages);

    if (response.data?.status !== 'success' || !payload || !validItems || !validPagination) {
        throw new InvalidAdminPayloadError('Invalid activity logs payload from backend.');
    }

    return response.data.data;
}
