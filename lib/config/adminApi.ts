import type { ControlKey, MissionControlSectionId } from '@/types/admin';

/**
 * Centralized Mission Control API endpoint registry.
 * Update paths here if the backend exposes different route names.
 */
export const ADMIN_API_ENDPOINTS = {
    me: '/admin/me',
    overview: '/admin/overview',
    controls: '/admin/controls',
    controlByKey: (key: ControlKey) => `/admin/controls/${key}`,
    trackAnalytics: '/admin/analytics/tracks',
    sheetsSync: '/admin/sheets-sync',
    sheetsRetry: '/admin/sheets-sync/retry',
    sheetsRetryBulk: '/admin/sheets-sync/retry-bulk',
    activityLogs: '/admin/activity',
} as const;

export interface MissionControlNavItem {
    id: MissionControlSectionId;
    label: string;
    description: string;
    checkpointLabel: string;
}

export const MISSION_CONTROL_SECTIONS: readonly MissionControlNavItem[] = [
    {
        id: 'overview',
        label: 'Overview',
        description: 'Live registration, team, track, submission, and Google Sheets health summary.',
        checkpointLabel: 'Checkpoint 4',
    },
    {
        id: 'controls',
        label: 'Form Controls',
        description: 'Independent manual overrides and Asia/Kolkata schedules for all four event windows.',
        checkpointLabel: 'Checkpoint 3',
    },
    {
        id: 'tracks',
        label: 'Track Analytics',
        description: 'Dynamic track adoption, team counts, registered participant totals, and completion rates.',
        checkpointLabel: 'Checkpoint 4',
    },
    {
        id: 'sheets',
        label: 'Google Sheets Sync',
        description: 'Connected track spreadsheets, delivery counts, sanitized error details, and retries.',
        checkpointLabel: 'Checkpoint 5',
    },
    {
        id: 'activity',
        label: 'Activity Logs',
        description: 'Immutable server audit trail of window changes, schedules, and synchronization retries.',
        checkpointLabel: 'Checkpoint 5',
    },
] as const;

export function parseMissionControlSection(value: string | null): MissionControlSectionId {
    const match = MISSION_CONTROL_SECTIONS.find((section) => section.id === value);
    return match ? match.id : 'overview';
}
