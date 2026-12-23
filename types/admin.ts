export type AdminRole = 'ADMIN' | 'SUPER_ADMIN';

export interface AdminProfile {
    id: string;
    email: string;
    fullName: string;
    profilePicture?: string;
    role: AdminRole;
}

export type ControlKey =
    | 'registration'
    | 'teamFormation'
    | 'trackSelection'
    | 'finalSubmission';

export type ControlMode = 'MANUAL_OPEN' | 'MANUAL_CLOSED' | 'SCHEDULED';

export interface AdminControlActor {
    id?: string;
    email: string;
    fullName?: string;
}

export interface EventControlState {
    key: ControlKey;
    effectiveOpen: boolean;
    mode: ControlMode;
    openAt: string | null;
    closeAt: string | null;
    updatedAt: string | null;
    updatedBy: AdminControlActor | null;
    version: number;
}

export interface EventControlsSnapshot {
    serverTime: string;
    displayTimezone: string;
    controls: Record<ControlKey, EventControlState>;
}

export interface UpdateControlPayload {
    mode: ControlMode;
    openAt?: string | null;
    closeAt?: string | null;
    expectedVersion: number;
}

export interface SheetsSyncSummary {
    synced: number;
    pending: number;
    failed: number;
    lastSuccessAt: string | null;
    configuredSpreadsheets?: number;
    connectedSpreadsheets?: number;
}

export interface AdminOverview {
    serverTime: string;
    totalRegisteredParticipants: number;
    totalRegisteredTeams: number;
    teamsWithTrack: number;
    teamsWithoutTrack: number;
    completedSubmissions: number;
    pendingSubmissions: number;
    totalActiveTracks: number;
    sheetsSummary: SheetsSyncSummary;
    controlsSummary: Record<
        ControlKey,
        {
            effectiveOpen: boolean;
            mode: ControlMode;
        }
    >;
}

export interface TrackSyncStatus {
    status: 'SYNCED' | 'PENDING' | 'FAILED' | 'NOT_CONFIGURED';
    synced: number;
    pending: number;
    failed: number;
    lastSyncedAt: string | null;
}

export interface TrackAnalyticsItem {
    trackId: string;
    trackName: string;
    selectedTeams: number;
    registeredParticipants: number;
    completedSubmissions: number;
    pendingSubmissions: number;
    completionPercentage: number;
    sheetsSyncStatus: TrackSyncStatus;
}

export interface TrackAnalyticsSnapshot {
    serverTime: string;
    tracksAnnounced: boolean;
    totalTeams: number;
    totalParticipantsInTrackTeams: number;
    tracks: TrackAnalyticsItem[];
}

export type SpreadsheetConnectionStatus =
    | 'CONNECTED'
    | 'SYNCING'
    | 'PROCESSING'
    | 'ERROR'
    | 'NOT_CONFIGURED'
    | 'UNAVAILABLE';

export type SpreadsheetSyncOverallStatus =
    | 'SYNCED'
    | 'PENDING'
    | 'PROCESSING'
    | 'FAILED'
    | 'NOT_CONFIGURED'
    | 'UNAVAILABLE';

export interface SheetsSpreadsheetStatus {
    trackId: string;
    trackName: string;
    spreadsheetTitle: string;
    status: SpreadsheetConnectionStatus;
    syncStatus?: SpreadsheetSyncOverallStatus;
    syncedCount: number;
    pendingCount: number;
    failedCount: number;
    lastSyncedAt: string | null;
}

export interface SheetsFailureRecord {
    recordId: string;
    teamId?: string;
    teamCode: string;
    teamName: string;
    trackId: string;
    trackName: string;
    stage: string;
    errorMessage: string;
    retryable: boolean;
    attempts: number;
    updatedAt: string;
}

export interface SheetsSyncSnapshot {
    serverTime: string;
    summary: SheetsSyncSummary;
    spreadsheets: SheetsSpreadsheetStatus[];
    failures: SheetsFailureRecord[];
}

export interface SheetsRetryResult {
    recordId: string;
    status: 'SYNCED' | 'PENDING' | 'QUEUED' | 'RETRY_QUEUED' | 'FAILED';
    message: string;
    retriedAt: string;
}

export interface SheetsBulkRetryResult {
    requested: number;
    succeeded: number;
    queued?: number;
    stillFailed: number;
    results: SheetsRetryResult[];
}

export type AuditAction =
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

export interface ActivityLogEntry {
    id: string;
    action: AuditAction;
    actorEmail: string;
    actorName?: string;
    resource: string;
    previousValue: string | null;
    newValue: string | null;
    timestamp: string;
    requestId?: string;
}

export interface ActivityLogsSnapshot {
    items: ActivityLogEntry[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export type MissionControlSectionId =
    | 'overview'
    | 'controls'
    | 'tracks'
    | 'sheets'
    | 'activity';
