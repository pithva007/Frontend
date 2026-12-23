'use client';

import { useCallback, useState } from 'react';
import { getActivityLogs, type ClassifiedAdminError } from '@/lib/api/admin';
import { useAnalyticsResource } from '@/lib/hooks/useAnalyticsResource';
import { formatAuditValue } from '@/lib/utils/sanitize';
import { formatIstTimestamp } from '@/lib/utils/timezone';
import styles from '@/app/mission-control-27/mission-control.module.scss';

interface ActivityLogsSectionProps {
    onAccessDenied: (error: ClassifiedAdminError) => void;
}

const AUDIT_ACTION_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
    { value: 'ALL', label: 'All Actions' },
    { value: 'REG_OPENED', label: 'Registration Opened' },
    { value: 'REG_CLOSED', label: 'Registration Closed' },
    { value: 'REG_SCHEDULE_UPDATED', label: 'Registration Schedule Updated' },
    { value: 'TEAM_OPENED', label: 'Team Formation Opened' },
    { value: 'TEAM_CLOSED', label: 'Team Formation Closed' },
    { value: 'TEAM_SCHEDULE_UPDATED', label: 'Team Formation Schedule Updated' },
    { value: 'TRACK_SELECTION_OPENED', label: 'Track Selection Opened' },
    { value: 'TRACK_SELECTION_CLOSED', label: 'Track Selection Closed' },
    { value: 'TRACK_SELECTION_SCHEDULE_UPDATED', label: 'Track Selection Schedule Updated' },
    { value: 'FINAL_SUBMISSION_OPENED', label: 'Final Submission Opened' },
    { value: 'FINAL_SUBMISSION_CLOSED', label: 'Final Submission Closed' },
    { value: 'FINAL_SUBMISSION_SCHEDULE_UPDATED', label: 'Final Submission Schedule Updated' },
    { value: 'SHEETS_RETRY', label: 'Sheets Single Retry' },
    { value: 'SHEETS_RETRY_BULK', label: 'Sheets Bulk Retry' },
];

const ACTION_LABELS_MAP = new Map(AUDIT_ACTION_OPTIONS.map((item) => [item.value, item.label]));

function formatActionLabel(action: string): string {
    const known = ACTION_LABELS_MAP.get(action);
    if (known) return known;
    return action
        .toLowerCase()
        .split('_')
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
        .join(' ');
}

function actionBadgeClass(action: string): string {
    if (action.endsWith('_OPENED')) return styles.statusOpenPill;
    if (action.endsWith('_CLOSED')) return styles.statusClosedPill;
    if (action.includes('SCHEDULE') || action.includes('RETRY')) return styles.modeScheduledPill;
    return styles.neutralPill;
}

export default function ActivityLogsSection({ onAccessDenied }: ActivityLogsSectionProps) {
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [actionFilter, setActionFilter] = useState('ALL');

    const fetchLogs = useCallback(
        (signal: AbortSignal) =>
            getActivityLogs(
                {
                    page,
                    limit,
                    ...(actionFilter !== 'ALL' ? { action: actionFilter } : {}),
                },
                signal
            ),
        [page, limit, actionFilter]
    );

    const {
        data,
        loading,
        refreshing,
        initialError,
        refreshError,
        isStale,
        lastRefreshedAt,
        autoRefresh,
        setAutoRefresh,
        refresh,
    } = useAnalyticsResource({
        fetcher: fetchLogs,
        onAccessDenied,
        initialAutoRefresh: true,
        queryKey: `${actionFilter}:${page}:${limit}`,
    });

    if (loading) {
        return (
            <section aria-label="Loading activity logs" className={styles.analyticsStack}>
                <div className={styles.skeletonCard} role="status" aria-busy="true">
                    <div className={styles.skeletonBar} style={{ width: '40%', height: '22px' }} />
                    <div className={styles.skeletonBar} style={{ width: '100%', height: '180px' }} />
                </div>
            </section>
        );
    }

    if (initialError || !data) {
        return (
            <section className={styles.noticeCard} aria-labelledby="activity-unavailable-title">
                <div className={styles.placeholderHeader}>
                    <h3 id="activity-unavailable-title">Activity Logs Unavailable</h3>
                    <span className={styles.statusClosedPill}>Unavailable</span>
                </div>
                <div role="alert" className={styles.warningBanner}>
                    {initialError?.message ||
                        'Unable to load audit logs from the backend. No synthetic or local audit records are shown.'}
                </div>
                <div className={styles.authActions} style={{ marginTop: '1rem' }}>
                    <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={refresh}
                        disabled={refreshing}
                    >
                        {refreshing ? 'Retrying…' : 'Retry Loading Activity Logs'}
                    </button>
                </div>
            </section>
        );
    }

    const { items, pagination } = data;
    const totalPages = Math.max(1, pagination.totalPages);

    return (
        <section className={styles.analyticsStack} aria-label="Administrator Activity Logs">
            <div className={styles.controlsToolbar}>
                <div className={styles.toolbarMeta}>
                    <span className={styles.metaEyebrow}>Last Successful Refresh</span>
                    <strong>{formatIstTimestamp(lastRefreshedAt)}</strong>
                    <small>Read-only audit trail · timestamps formatted in Asia/Kolkata (IST)</small>
                </div>

                <div className={styles.toolbarActions}>
                    <label className={styles.autoRefreshToggle}>
                        <input
                            type="checkbox"
                            checked={autoRefresh}
                            onChange={(e) => setAutoRefresh(e.target.checked)}
                        />
                        <span>Auto-refresh (60s)</span>
                    </label>

                    <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={refresh}
                        disabled={refreshing}
                    >
                        {refreshing ? 'Refreshing…' : '↻ Refresh Logs'}
                    </button>
                </div>
            </div>

            {isStale && refreshError && (
                <div role="alert" className={styles.conflictBanner}>
                    <p>
                        <strong>Showing stale activity logs</strong> (last refreshed{' '}
                        {formatIstTimestamp(lastRefreshedAt)}). Latest refresh failed:{' '}
                        {refreshError.message}
                    </p>
                    <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={refresh}
                        disabled={refreshing}
                    >
                        {refreshing ? 'Retrying…' : 'Retry'}
                    </button>
                </div>
            )}

            <article className={styles.card} aria-labelledby="activity-table-title">
                <div className={styles.tableToolbar}>
                    <div>
                        <h3 id="activity-table-title">Audit Trail</h3>
                        <p className={styles.chartSubtitle}>
                            Immutable backend log of event window changes, schedules, and Google Sheets retries
                        </p>
                    </div>

                    <div className={styles.tableFilters}>
                        <label className={styles.srOnly} htmlFor="activity-action-filter">
                            Filter by administrative action
                        </label>
                        <select
                            id="activity-action-filter"
                            className={styles.tableSelect}
                            value={actionFilter}
                            onChange={(e) => {
                                setActionFilter(e.target.value);
                                setPage(1);
                            }}
                        >
                            {AUDIT_ACTION_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>

                        <label className={styles.srOnly} htmlFor="activity-limit-select">
                            Logs per page
                        </label>
                        <select
                            id="activity-limit-select"
                            className={styles.tableSelect}
                            value={String(limit)}
                            onChange={(e) => {
                                setLimit(Number(e.target.value));
                                setPage(1);
                            }}
                        >
                            <option value="10">10 per page</option>
                            <option value="20">20 per page</option>
                            <option value="50">50 per page</option>
                        </select>
                    </div>
                </div>

                <div className={styles.tableScrollWrap}>
                    <table className={styles.analyticsTable}>
                        <thead>
                            <tr>
                                <th scope="col">Action</th>
                                <th scope="col">Administrator</th>
                                <th scope="col">Affected Resource</th>
                                <th scope="col">Previous Value</th>
                                <th scope="col">New Value</th>
                                <th scope="col">Timestamp (IST)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className={styles.tableEmptyCell}>
                                        {actionFilter === 'ALL'
                                            ? 'No administrative activity logs recorded yet.'
                                            : 'No activity logs match the selected action filter.'}
                                    </td>
                                </tr>
                            ) : (
                                items.map((entry) => (
                                    <tr key={entry.id}>
                                        <td>
                                            <div className={styles.trackCell}>
                                                <span className={actionBadgeClass(entry.action)}>
                                                    {formatActionLabel(entry.action)}
                                                </span>
                                                <small>{entry.action}</small>
                                            </div>
                                        </td>
                                        <td>
                                            <div className={styles.trackCell}>
                                                <strong>{entry.actorName || entry.actorEmail}</strong>
                                                <small>{entry.actorEmail}</small>
                                            </div>
                                        </td>
                                        <td>
                                            <span className={styles.resourceTag}>{entry.resource}</span>
                                        </td>
                                        <td className={styles.auditValueCell}>
                                            {formatAuditValue(entry.previousValue)}
                                        </td>
                                        <td className={styles.auditValueCell}>
                                            {formatAuditValue(entry.newValue)}
                                        </td>
                                        <td className={styles.timestampCell}>
                                            {formatIstTimestamp(entry.timestamp)}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                <div className={styles.paginationBar}>
                    <span className={styles.paginationMeta}>
                        Page {pagination.page} of {totalPages} · {pagination.total} total record(s)
                    </span>

                    <div className={styles.paginationButtons}>
                        <button
                            type="button"
                            className={styles.secondaryBtn}
                            disabled={page <= 1 || refreshing}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                            ← Previous
                        </button>
                        <button
                            type="button"
                            className={styles.secondaryBtn}
                            disabled={page >= totalPages || refreshing}
                            onClick={() => setPage((p) => p + 1)}
                        >
                            Next →
                        </button>
                    </div>
                </div>
            </article>
        </section>
    );
}
