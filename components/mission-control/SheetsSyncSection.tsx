'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import {
    classifyAdminError,
    getSheetsSyncStatus,
    retrySheetsBulk,
    retrySheetsRecord,
    type ClassifiedAdminError,
} from '@/lib/api/admin';
import { useAnalyticsResource } from '@/lib/hooks/useAnalyticsResource';
import { safePercentage } from '@/lib/utils/analytics';
import { sanitizeErrorText } from '@/lib/utils/sanitize';
import { formatIstTimestamp } from '@/lib/utils/timezone';
import type {
    SheetsFailureRecord,
    SheetsSpreadsheetStatus,
    SpreadsheetConnectionStatus,
    SpreadsheetSyncOverallStatus,
} from '@/types/admin';
import ConfirmDialog from './ConfirmDialog';
import ToastRegion, { type AdminToast } from './ToastRegion';
import styles from '@/app/mission-control-27/mission-control.module.scss';

type SheetSortField = 'trackName' | 'syncedCount' | 'pendingCount' | 'failedCount' | 'lastSyncedAt';
type SortDir = 'asc' | 'desc';
type SheetStatusFilter = 'ALL' | SpreadsheetSyncOverallStatus;
type EligibilityFilter = 'ALL' | 'RETRYABLE' | 'NON_RETRYABLE';

type PendingRetry =
    | { kind: 'single'; records: [SheetsFailureRecord] }
    | { kind: 'selected'; records: SheetsFailureRecord[] }
    | { kind: 'all'; records: SheetsFailureRecord[] };

interface SheetsSyncSectionProps {
    onAccessDenied: (error: ClassifiedAdminError) => void;
}

const CONNECTION_LABELS: Record<SpreadsheetConnectionStatus, string> = {
    CONNECTED: 'Connected',
    SYNCING: 'Syncing',
    PROCESSING: 'Processing',
    ERROR: 'Error',
    NOT_CONFIGURED: 'Not Configured',
    UNAVAILABLE: 'Unavailable',
};

const OVERALL_SYNC_LABELS: Record<SpreadsheetSyncOverallStatus, string> = {
    SYNCED: 'Synced',
    PENDING: 'Pending',
    PROCESSING: 'Processing',
    FAILED: 'Failed',
    NOT_CONFIGURED: 'Not Configured',
    UNAVAILABLE: 'Unavailable',
};

function deriveOverallSyncStatus(sheet: SheetsSpreadsheetStatus): SpreadsheetSyncOverallStatus {
    if (sheet.syncStatus) return sheet.syncStatus;
    if (sheet.status === 'NOT_CONFIGURED') return 'NOT_CONFIGURED';
    if (sheet.status === 'UNAVAILABLE') return 'UNAVAILABLE';
    if (sheet.status === 'ERROR') return 'FAILED';
    if (sheet.status === 'SYNCING' || sheet.status === 'PROCESSING') return 'PROCESSING';
    if (sheet.failedCount > 0) return 'FAILED';
    if (sheet.pendingCount > 0) return 'PENDING';
    if (sheet.syncedCount > 0) return 'SYNCED';
    return 'PENDING';
}

function pillClassForStatus(status: SpreadsheetSyncOverallStatus | SpreadsheetConnectionStatus): string {
    if (status === 'SYNCED' || status === 'CONNECTED') return styles.statusOpenPill;
    if (status === 'FAILED' || status === 'ERROR' || status === 'UNAVAILABLE') {
        return styles.statusClosedPill;
    }
    if (status === 'PENDING' || status === 'SYNCING' || status === 'PROCESSING') {
        return styles.modeScheduledPill;
    }
    return styles.neutralPill;
}

export default function SheetsSyncSection({ onAccessDenied }: SheetsSyncSectionProps) {
    const fetchSheets = useCallback((signal: AbortSignal) => getSheetsSyncStatus(undefined, signal), []);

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
        fetcher: fetchSheets,
        onAccessDenied,
        initialAutoRefresh: true,
    });

    // Spreadsheets table controls
    const [sheetSearch, setSheetSearch] = useState('');
    const [sheetStatusFilter, setSheetStatusFilter] = useState<SheetStatusFilter>('ALL');
    const [sheetSortField, setSheetSortField] = useState<SheetSortField>('failedCount');
    const [sheetSortDir, setSheetSortDir] = useState<SortDir>('desc');

    // Failed records table controls
    const [failSearch, setFailSearch] = useState('');
    const [failTrackFilter, setFailTrackFilter] = useState('ALL');
    const [failStageFilter, setFailStageFilter] = useState('ALL');
    const [eligibilityFilter, setEligibilityFilter] = useState<EligibilityFilter>('ALL');
    const [selectedIds, setSelectedIds] = useState<string[]>([]);

    // Retry confirmation & notifications
    const [pendingRetry, setPendingRetry] = useState<PendingRetry | null>(null);
    const [retrying, setRetrying] = useState(false);
    const [retryNotice, setRetryNotice] = useState<{
        tone: 'success' | 'warning' | 'error';
        message: string;
    } | null>(null);
    const [toasts, setToasts] = useState<AdminToast[]>([]);
    const retryLockRef = useRef(false);

    const pushToast = (tone: AdminToast['tone'], message: string) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    };

    const dismissToast = (id: string) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
    };

    const handleSheetSort = (field: SheetSortField) => {
        if (sheetSortField === field) {
            setSheetSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
        } else {
            setSheetSortField(field);
            setSheetSortDir(field === 'trackName' ? 'asc' : 'desc');
        }
    };

    const filteredSpreadsheets = useMemo(() => {
        if (!data) return [];
        const needle = sheetSearch.trim().toLowerCase();
        const items = data.spreadsheets.filter((sheet) => {
            const overall = deriveOverallSyncStatus(sheet);
            if (sheetStatusFilter !== 'ALL' && overall !== sheetStatusFilter) return false;
            if (!needle) return true;
            return (
                sheet.trackName.toLowerCase().includes(needle) ||
                sheet.trackId.toLowerCase().includes(needle) ||
                sheet.spreadsheetTitle.toLowerCase().includes(needle)
            );
        });

        return items.slice().sort((a, b) => {
            const factor = sheetSortDir === 'asc' ? 1 : -1;
            if (sheetSortField === 'trackName') {
                return a.trackName.localeCompare(b.trackName) * factor;
            }
            if (sheetSortField === 'lastSyncedAt') {
                const aMs = a.lastSyncedAt ? Date.parse(a.lastSyncedAt) : 0;
                const bMs = b.lastSyncedAt ? Date.parse(b.lastSyncedAt) : 0;
                return (aMs - bMs) * factor;
            }
            const diff = (a[sheetSortField] - b[sheetSortField]) * factor;
            return diff !== 0 ? diff : a.trackName.localeCompare(b.trackName);
        });
    }, [data, sheetSearch, sheetStatusFilter, sheetSortField, sheetSortDir]);

    const failureTrackOptions = useMemo(() => {
        if (!data) return [];
        const map = new Map<string, string>();
        for (const f of data.failures) {
            map.set(f.trackId, f.trackName);
        }
        return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
    }, [data]);

    const failureStageOptions = useMemo(() => {
        if (!data) return [];
        return Array.from(new Set(data.failures.map((f) => f.stage))).sort();
    }, [data]);

    const filteredFailures = useMemo(() => {
        if (!data) return [];
        const needle = failSearch.trim().toLowerCase();
        return data.failures.filter((record) => {
            if (failTrackFilter !== 'ALL' && record.trackId !== failTrackFilter) return false;
            if (failStageFilter !== 'ALL' && record.stage !== failStageFilter) return false;
            if (eligibilityFilter === 'RETRYABLE' && !record.retryable) return false;
            if (eligibilityFilter === 'NON_RETRYABLE' && record.retryable) return false;
            if (!needle) return true;
            return (
                record.teamCode.toLowerCase().includes(needle) ||
                (record.teamId?.toLowerCase().includes(needle) ?? false) ||
                record.teamName.toLowerCase().includes(needle) ||
                record.trackName.toLowerCase().includes(needle)
            );
        });
    }, [data, failSearch, failTrackFilter, failStageFilter, eligibilityFilter]);

    const allEligibleFailures = useMemo(
        () => (data ? data.failures.filter((r) => r.retryable) : []),
        [data]
    );

    const visibleEligibleFailures = useMemo(
        () => filteredFailures.filter((r) => r.retryable),
        [filteredFailures]
    );

    const eligibleSelectedRecords = useMemo(() => {
        const selectedSet = new Set(selectedIds);
        return allEligibleFailures.filter((r) => selectedSet.has(r.recordId));
    }, [allEligibleFailures, selectedIds]);

    const toggleSelectRecord = (recordId: string) => {
        setSelectedIds((prev) =>
            prev.includes(recordId) ? prev.filter((id) => id !== recordId) : [...prev, recordId]
        );
    };

    const allVisibleSelected =
        visibleEligibleFailures.length > 0 &&
        visibleEligibleFailures.every((r) => selectedIds.includes(r.recordId));

    const toggleSelectAllVisible = () => {
        const visibleIds = visibleEligibleFailures.map((r) => r.recordId);
        if (allVisibleSelected) {
            const visibleSet = new Set(visibleIds);
            setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
        } else {
            setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
        }
    };

    const handleConfirmRetry = async () => {
        if (!pendingRetry || retryLockRef.current || isStale) return;
        retryLockRef.current = true;
        setRetrying(true);
        setRetryNotice(null);

        try {
            if (pendingRetry.kind === 'single') {
                const target = pendingRetry.records[0];
                const result = await retrySheetsRecord(target.recordId);
                const safeMsg = sanitizeErrorText(result.message, 'Retry request processed.');

                if (result.status === 'SYNCED') {
                    setRetryNotice({
                        tone: 'success',
                        message: `Synced ${target.teamName} (${target.teamCode}): ${safeMsg}`,
                    });
                    pushToast('success', `Synced ${target.teamName} (${target.teamCode}).`);
                } else if (
                    result.status === 'PENDING' ||
                    result.status === 'QUEUED' ||
                    result.status === 'RETRY_QUEUED'
                ) {
                    setRetryNotice({
                        tone: 'warning',
                        message: `Retry Queued (Pending) for ${target.teamName} (${target.teamCode}): ${safeMsg}`,
                    });
                    pushToast('success', `Retry queued (Pending) for ${target.teamName}.`);
                } else {
                    setRetryNotice({
                        tone: 'error',
                        message: `Retry failed for ${target.teamName} (${target.teamCode}): ${safeMsg}`,
                    });
                    pushToast('error', `Retry failed for ${target.teamName}: ${safeMsg}`);
                }

                if (result.status !== 'FAILED') {
                    setSelectedIds((prev) => prev.filter((id) => id !== target.recordId));
                }
            } else {
                const targetIds = pendingRetry.records.map((r) => r.recordId);
                const bulkResult = await retrySheetsBulk(targetIds);
                const queuedCount =
                    bulkResult.queued ??
                    bulkResult.results.filter(
                        (r) =>
                            r.status === 'PENDING' ||
                            r.status === 'QUEUED' ||
                            r.status === 'RETRY_QUEUED'
                    ).length;

                const resolvedIds = new Set(
                    bulkResult.results
                        .filter((r) => r.status !== 'FAILED')
                        .map((r) => r.recordId)
                );
                setSelectedIds((prev) => prev.filter((id) => !resolvedIds.has(id)));

                if (bulkResult.stillFailed === 0 && bulkResult.succeeded > 0 && queuedCount === 0) {
                    const msg = `Bulk retry succeeded for all ${bulkResult.succeeded} record(s).`;
                    setRetryNotice({ tone: 'success', message: msg });
                    pushToast('success', msg);
                } else if (bulkResult.stillFailed === 0 && queuedCount > 0) {
                    const msg = `Bulk retry accepted: ${queuedCount} retry queued (Pending), ${bulkResult.succeeded} synced across ${bulkResult.requested} requested record(s).`;
                    setRetryNotice({ tone: 'warning', message: msg });
                    pushToast('success', msg);
                } else if (bulkResult.succeeded > 0 || queuedCount > 0) {
                    const msg = `Partial bulk retry: ${bulkResult.succeeded} synced, ${queuedCount} retry queued (Pending), ${bulkResult.stillFailed} still failed out of ${bulkResult.requested}.`;
                    setRetryNotice({ tone: 'warning', message: msg });
                    pushToast('error', msg);
                } else {
                    const msg = `Bulk retry failed for all ${bulkResult.stillFailed} record(s).`;
                    setRetryNotice({ tone: 'error', message: msg });
                    pushToast('error', msg);
                }
            }

            setPendingRetry(null);
            refresh();
        } catch (err) {
            const classified = classifyAdminError(err);
            setPendingRetry(null);
            if (classified.kind === 'FORBIDDEN') {
                onAccessDenied(classified);
                return;
            }
            if (classified.kind === 'UNAUTHENTICATED') {
                return;
            }
            const safeMsg = sanitizeErrorText(classified.message, classified.message);
            setRetryNotice({ tone: 'error', message: safeMsg });
            pushToast('error', safeMsg);
        } finally {
            retryLockRef.current = false;
            setRetrying(false);
        }
    };

    if (loading) {
        return (
            <section aria-label="Loading Google Sheets sync status" className={styles.analyticsStack}>
                <div className={styles.kpiGrid}>
                    {Array.from({ length: 6 }).map((_, idx) => (
                        <div key={idx} className={styles.skeletonCard} role="status" aria-busy="true">
                            <div className={styles.skeletonBar} style={{ width: '55%' }} />
                            <div className={styles.skeletonBar} style={{ width: '40%', height: '28px' }} />
                        </div>
                    ))}
                </div>
                <div className={styles.skeletonCard} role="status" aria-busy="true">
                    <div className={styles.skeletonBar} style={{ width: '45%', height: '22px' }} />
                    <div className={styles.skeletonBar} style={{ width: '100%', height: '140px' }} />
                </div>
            </section>
        );
    }

    if (initialError || !data) {
        return (
            <section className={styles.noticeCard} aria-labelledby="sheets-unavailable-title">
                <div className={styles.placeholderHeader}>
                    <h3 id="sheets-unavailable-title">Google Sheets Sync Monitoring Unavailable</h3>
                    <span className={styles.statusClosedPill}>Unavailable</span>
                </div>
                <div role="alert" className={styles.warningBanner}>
                    {initialError?.message ||
                        'Unable to load Google Sheets synchronization status from the backend. Retry mutations remain disabled.'}
                </div>
                <div className={styles.authActions} style={{ marginTop: '1rem' }}>
                    <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={refresh}
                        disabled={refreshing}
                    >
                        {refreshing ? 'Retrying…' : 'Retry Loading Sync Status'}
                    </button>
                </div>
            </section>
        );
    }

    const configuredSpreadsheets =
        data.summary.configuredSpreadsheets ??
        data.spreadsheets.filter((s) => s.status !== 'NOT_CONFIGURED').length;
    const connectedSpreadsheets =
        data.summary.connectedSpreadsheets ??
        data.spreadsheets.filter((s) =>
            ['CONNECTED', 'SYNCING', 'PROCESSING'].includes(s.status)
        ).length;
    const totalJobs = data.summary.synced + data.summary.pending + data.summary.failed;
    const syncRate = safePercentage(data.summary.synced, totalJobs);
    const retryDisabled = retrying || isStale;

    const sheetSortIndicator = (field: SheetSortField) => {
        if (sheetSortField !== field) return '↕';
        return sheetSortDir === 'asc' ? '↑' : '↓';
    };

    const sheetAriaSort = (field: SheetSortField): 'ascending' | 'descending' | 'none' => {
        if (sheetSortField !== field) return 'none';
        return sheetSortDir === 'asc' ? 'ascending' : 'descending';
    };

    const confirmRows = pendingRetry
        ? pendingRetry.kind === 'single'
            ? [
                  {
                      label: 'Operation',
                      value: 'Individual Failed Sync Retry',
                      highlight: true,
                  },
                  { label: 'Records Affected', value: '1 eligible record' },
                  {
                      label: 'Team & Track',
                      value: `${pendingRetry.records[0].teamName} (${pendingRetry.records[0].teamCode}) — ${pendingRetry.records[0].trackName}`,
                  },
                  { label: 'Sync Stage', value: pendingRetry.records[0].stage },
              ]
            : [
                  {
                      label: 'Operation',
                      value:
                          pendingRetry.kind === 'selected'
                              ? 'Retry Selected Failed Records'
                              : 'Retry All Eligible Failed Records',
                      highlight: true,
                  },
                  {
                      label: 'Records Affected',
                      value: `${pendingRetry.records.length} eligible record(s)`,
                      highlight: true,
                  },
                  {
                      label: 'Tracks Covered',
                      value: `${new Set(pendingRetry.records.map((r) => r.trackName)).size} track(s)`,
                  },
                  {
                      label: 'Non-Retryable Exclusion',
                      value: `${data.failures.length - allEligibleFailures.length} non-retryable record(s) excluded`,
                  },
              ]
        : [];

    return (
        <section className={styles.analyticsStack} aria-label="Google Sheets Synchronization Monitoring">
            <ToastRegion toasts={toasts} onDismiss={dismissToast} />

            <div className={styles.controlsToolbar}>
                <div className={styles.toolbarMeta}>
                    <span className={styles.metaEyebrow}>Last Successful Refresh</span>
                    <strong>{formatIstTimestamp(lastRefreshedAt)}</strong>
                    <small>Backend server time: {formatIstTimestamp(data.serverTime)}</small>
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
                        disabled={refreshing || retrying}
                    >
                        {refreshing ? 'Refreshing…' : '↻ Refresh Sync Status'}
                    </button>
                </div>
            </div>

            {isStale && refreshError && (
                <div role="alert" className={styles.conflictBanner}>
                    <p>
                        <strong>Showing stale synchronization status</strong> (last refreshed{' '}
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

            {retryNotice && (
                <div
                    role={retryNotice.tone === 'error' ? 'alert' : 'status'}
                    className={
                        retryNotice.tone === 'success'
                            ? styles.toastSuccess
                            : retryNotice.tone === 'warning'
                            ? styles.warningBanner
                            : styles.errorBanner
                    }
                >
                    <span>{retryNotice.message}</span>
                </div>
            )}

            {/* Summary KPI Cards (Spreadsheets vs Sync Job Records) */}
            <div className={styles.kpiGrid}>
                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Configured Spreadsheets</span>
                    <strong className={styles.kpiValue}>{configuredSpreadsheets}</strong>
                    <small className={styles.kpiHint}>
                        Out of {data.spreadsheets.length} track entries
                    </small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Connected Spreadsheets</span>
                    <strong className={styles.kpiValue}>{connectedSpreadsheets}</strong>
                    <small className={styles.kpiHint}>Active Google Sheets connections</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Synced Records</span>
                    <strong className={styles.kpiValue}>{data.summary.synced}</strong>
                    <small className={styles.kpiHint}>Completed synchronization jobs</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Pending Records</span>
                    <strong className={styles.kpiValue}>{data.summary.pending}</strong>
                    <small className={styles.kpiHint}>Queued or awaiting delivery</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Failed Records</span>
                    <strong className={styles.kpiValue}>{data.summary.failed}</strong>
                    <small className={styles.kpiHint}>
                        {allEligibleFailures.length} eligible for retry
                    </small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Sync Success Rate</span>
                    <strong className={styles.kpiValue}>{syncRate.formatted}</strong>
                    <small className={styles.kpiHint}>
                        {totalJobs > 0
                            ? `${data.summary.synced} / ${totalJobs} sync jobs`
                            : '0 synchronization jobs recorded'}
                    </small>
                    <small className={styles.kpiHint}>
                        Last success: {formatIstTimestamp(data.summary.lastSuccessAt, 'Never')}
                    </small>
                </article>
            </div>

            {/* Track Spreadsheets Table */}
            <article className={styles.card} aria-labelledby="sheets-spreadsheets-title">
                <div className={styles.tableToolbar}>
                    <div>
                        <h3 id="sheets-spreadsheets-title">Track Spreadsheets Status</h3>
                        <p className={styles.chartSubtitle}>
                            Showing {filteredSpreadsheets.length} of {data.spreadsheets.length} track
                            spreadsheets (no credentials or internal sheet tokens exposed)
                        </p>
                    </div>

                    <div className={styles.tableFilters}>
                        <label className={styles.srOnly} htmlFor="sheet-search-input">
                            Search track spreadsheets
                        </label>
                        <input
                            id="sheet-search-input"
                            type="search"
                            className={styles.tableSearchInput}
                            placeholder="Search track or spreadsheet title…"
                            value={sheetSearch}
                            onChange={(e) => setSheetSearch(e.target.value)}
                        />

                        <label className={styles.srOnly} htmlFor="sheet-status-filter">
                            Filter by spreadsheet sync status
                        </label>
                        <select
                            id="sheet-status-filter"
                            className={styles.tableSelect}
                            value={sheetStatusFilter}
                            onChange={(e) => setSheetStatusFilter(e.target.value as SheetStatusFilter)}
                        >
                            <option value="ALL">All Statuses</option>
                            <option value="SYNCED">Synced</option>
                            <option value="PENDING">Pending</option>
                            <option value="PROCESSING">Processing</option>
                            <option value="FAILED">Failed</option>
                            <option value="NOT_CONFIGURED">Not Configured</option>
                            <option value="UNAVAILABLE">Unavailable</option>
                        </select>
                    </div>
                </div>

                <div className={styles.tableScrollWrap}>
                    <table className={styles.analyticsTable}>
                        <thead>
                            <tr>
                                <th scope="col" aria-sort={sheetAriaSort('trackName')}>
                                    <button
                                        type="button"
                                        className={styles.sortHeaderBtn}
                                        onClick={() => handleSheetSort('trackName')}
                                    >
                                        Track Name <span>{sheetSortIndicator('trackName')}</span>
                                    </button>
                                </th>
                                <th scope="col">Spreadsheet Title</th>
                                <th scope="col">Connection</th>
                                <th scope="col" aria-sort={sheetAriaSort('syncedCount')}>
                                    <button
                                        type="button"
                                        className={styles.sortHeaderBtn}
                                        onClick={() => handleSheetSort('syncedCount')}
                                    >
                                        Synced <span>{sheetSortIndicator('syncedCount')}</span>
                                    </button>
                                </th>
                                <th scope="col" aria-sort={sheetAriaSort('pendingCount')}>
                                    <button
                                        type="button"
                                        className={styles.sortHeaderBtn}
                                        onClick={() => handleSheetSort('pendingCount')}
                                    >
                                        Pending <span>{sheetSortIndicator('pendingCount')}</span>
                                    </button>
                                </th>
                                <th scope="col" aria-sort={sheetAriaSort('failedCount')}>
                                    <button
                                        type="button"
                                        className={styles.sortHeaderBtn}
                                        onClick={() => handleSheetSort('failedCount')}
                                    >
                                        Failed <span>{sheetSortIndicator('failedCount')}</span>
                                    </button>
                                </th>
                                <th scope="col" aria-sort={sheetAriaSort('lastSyncedAt')}>
                                    <button
                                        type="button"
                                        className={styles.sortHeaderBtn}
                                        onClick={() => handleSheetSort('lastSyncedAt')}
                                    >
                                        Last Sync (IST) <span>{sheetSortIndicator('lastSyncedAt')}</span>
                                    </button>
                                </th>
                                <th scope="col">Overall Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.spreadsheets.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className={styles.tableEmptyCell}>
                                        No track spreadsheets are configured on the backend yet.
                                    </td>
                                </tr>
                            ) : filteredSpreadsheets.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className={styles.tableEmptyCell}>
                                        No track spreadsheets match the current search or status filter.
                                    </td>
                                </tr>
                            ) : (
                                filteredSpreadsheets.map((sheet) => {
                                    const overall = deriveOverallSyncStatus(sheet);
                                    return (
                                        <tr key={sheet.trackId}>
                                            <td>
                                                <div className={styles.trackCell}>
                                                    <strong>{sheet.trackName}</strong>
                                                    <small>{sheet.trackId}</small>
                                                </div>
                                            </td>
                                            <td>{sheet.spreadsheetTitle || 'Not configured'}</td>
                                            <td>
                                                <span className={pillClassForStatus(sheet.status)}>
                                                    {CONNECTION_LABELS[sheet.status]}
                                                </span>
                                            </td>
                                            <td className={styles.numericCell}>{sheet.syncedCount}</td>
                                            <td className={styles.numericCell}>{sheet.pendingCount}</td>
                                            <td className={styles.numericCell}>{sheet.failedCount}</td>
                                            <td>{formatIstTimestamp(sheet.lastSyncedAt, 'Never')}</td>
                                            <td>
                                                <span className={pillClassForStatus(overall)}>
                                                    {OVERALL_SYNC_LABELS[overall]}
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </article>

            {/* Failed Synchronization Records Table */}
            <article className={styles.card} aria-labelledby="sheets-failures-title">
                <div className={styles.tableToolbar}>
                    <div>
                        <h3 id="sheets-failures-title">Failed Synchronization Records</h3>
                        <p className={styles.chartSubtitle}>
                            Showing {filteredFailures.length} of {data.failures.length} failed records (
                            {allEligibleFailures.length} eligible for retry)
                        </p>
                    </div>

                    <div className={styles.bulkActionsBar}>
                        <button
                            type="button"
                            className={styles.secondaryBtn}
                            disabled={eligibleSelectedRecords.length === 0 || retryDisabled}
                            onClick={() =>
                                setPendingRetry({
                                    kind: 'selected',
                                    records: eligibleSelectedRecords,
                                })
                            }
                        >
                            Retry Selected ({eligibleSelectedRecords.length})
                        </button>

                        <button
                            type="button"
                            className={styles.primaryBtn}
                            disabled={allEligibleFailures.length === 0 || retryDisabled}
                            onClick={() =>
                                setPendingRetry({
                                    kind: 'all',
                                    records: allEligibleFailures,
                                })
                            }
                        >
                            Retry All Eligible ({allEligibleFailures.length})
                        </button>
                    </div>
                </div>

                <div className={styles.failuresFilterBar}>
                    <label className={styles.srOnly} htmlFor="failures-search-input">
                        Search failed records by team ID, team name, or track
                    </label>
                    <input
                        id="failures-search-input"
                        type="search"
                        className={styles.tableSearchInput}
                        placeholder="Search team code, team name, or track…"
                        value={failSearch}
                        onChange={(e) => setFailSearch(e.target.value)}
                    />

                    <label className={styles.srOnly} htmlFor="failures-track-filter">
                        Filter failed records by track
                    </label>
                    <select
                        id="failures-track-filter"
                        className={styles.tableSelect}
                        value={failTrackFilter}
                        onChange={(e) => setFailTrackFilter(e.target.value)}
                    >
                        <option value="ALL">All Tracks</option>
                        {failureTrackOptions.map(([id, name]) => (
                            <option key={id} value={id}>
                                {name}
                            </option>
                        ))}
                    </select>

                    <label className={styles.srOnly} htmlFor="failures-stage-filter">
                        Filter failed records by stage
                    </label>
                    <select
                        id="failures-stage-filter"
                        className={styles.tableSelect}
                        value={failStageFilter}
                        onChange={(e) => setFailStageFilter(e.target.value)}
                    >
                        <option value="ALL">All Stages</option>
                        {failureStageOptions.map((stage) => (
                            <option key={stage} value={stage}>
                                {stage}
                            </option>
                        ))}
                    </select>

                    <label className={styles.srOnly} htmlFor="failures-eligibility-filter">
                        Filter failed records by retry eligibility
                    </label>
                    <select
                        id="failures-eligibility-filter"
                        className={styles.tableSelect}
                        value={eligibilityFilter}
                        onChange={(e) => setEligibilityFilter(e.target.value as EligibilityFilter)}
                    >
                        <option value="ALL">All Eligibility</option>
                        <option value="RETRYABLE">Retryable Only</option>
                        <option value="NON_RETRYABLE">Non-Retryable Only</option>
                    </select>
                </div>

                <div className={styles.tableScrollWrap}>
                    <table className={styles.analyticsTable}>
                        <thead>
                            <tr>
                                <th scope="col">
                                    <input
                                        type="checkbox"
                                        aria-label="Select all visible retryable records"
                                        checked={allVisibleSelected}
                                        disabled={visibleEligibleFailures.length === 0 || retryDisabled}
                                        onChange={toggleSelectAllVisible}
                                    />
                                </th>
                                <th scope="col">Team Code / ID</th>
                                <th scope="col">Team Name</th>
                                <th scope="col">Track</th>
                                <th scope="col">Stage</th>
                                <th scope="col">Sanitized Error</th>
                                <th scope="col">Attempts</th>
                                <th scope="col">Last Attempted (IST)</th>
                                <th scope="col">Eligibility</th>
                                <th scope="col">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.failures.length === 0 ? (
                                <tr>
                                    <td colSpan={10} className={styles.tableEmptyCell}>
                                        No failed synchronization records. All processed records are synchronized or queued.
                                    </td>
                                </tr>
                            ) : filteredFailures.length === 0 ? (
                                <tr>
                                    <td colSpan={10} className={styles.tableEmptyCell}>
                                        No failed records match the current filters.
                                    </td>
                                </tr>
                            ) : (
                                filteredFailures.map((record) => {
                                    const checked = selectedIds.includes(record.recordId);
                                    return (
                                        <tr key={record.recordId}>
                                            <td>
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Select ${record.teamName} (${record.teamCode})`}
                                                    checked={checked}
                                                    disabled={!record.retryable || retryDisabled}
                                                    onChange={() => toggleSelectRecord(record.recordId)}
                                                />
                                            </td>
                                            <td>
                                                <div className={styles.trackCell}>
                                                    <strong>{record.teamCode}</strong>
                                                    {record.teamId && record.teamId !== record.teamCode && (
                                                        <small>{record.teamId}</small>
                                                    )}
                                                </div>
                                            </td>
                                            <td>{record.teamName}</td>
                                            <td>
                                                <div className={styles.trackCell}>
                                                    <strong>{record.trackName}</strong>
                                                    <small>{record.trackId}</small>
                                                </div>
                                            </td>
                                            <td>
                                                <span className={styles.neutralPill}>{record.stage}</span>
                                            </td>
                                            <td className={styles.sanitizedErrorCell}>
                                                {sanitizeErrorText(record.errorMessage)}
                                            </td>
                                            <td className={styles.numericCell}>{record.attempts}</td>
                                            <td>{formatIstTimestamp(record.updatedAt)}</td>
                                            <td>
                                                <span
                                                    className={
                                                        record.retryable
                                                            ? styles.modeScheduledPill
                                                            : styles.statusClosedPill
                                                    }
                                                >
                                                    {record.retryable ? 'Retryable' : 'Non-Retryable'}
                                                </span>
                                            </td>
                                            <td>
                                                {record.retryable ? (
                                                    <button
                                                        type="button"
                                                        className={styles.secondaryBtn}
                                                        disabled={retryDisabled}
                                                        onClick={() =>
                                                            setPendingRetry({
                                                                kind: 'single',
                                                                records: [record],
                                                            })
                                                        }
                                                    >
                                                        Retry
                                                    </button>
                                                ) : (
                                                    <span className={styles.nonRetryableNote}>
                                                        Not eligible
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </article>

            <ConfirmDialog
                open={Boolean(pendingRetry)}
                badgeText="Sync Retry Confirmation"
                title={
                    pendingRetry?.kind === 'single'
                        ? 'Confirm Individual Sync Retry'
                        : 'Confirm Bulk Sync Retry'
                }
                controlName={
                    pendingRetry?.kind === 'single'
                        ? `${pendingRetry.records[0].teamName} (${pendingRetry.records[0].teamCode})`
                        : `${pendingRetry?.records.length ?? 0} Eligible Failed Synchronization Record(s)`
                }
                detailRows={confirmRows}
                impactText="This triggers backend Google Sheets synchronization for the eligible record(s) listed above. Records queued asynchronously will show Pending / Retry Queued until synchronization completes."
                saving={retrying}
                confirmLabel={
                    pendingRetry?.kind === 'single'
                        ? 'Confirm Retry'
                        : `Confirm Bulk Retry (${pendingRetry?.records.length ?? 0})`
                }
                savingLabel="Dispatching Retry…"
                onConfirm={() => void handleConfirmRetry()}
                onCancel={() => {
                    if (!retrying) setPendingRetry(null);
                }}
            />
        </section>
    );
}
