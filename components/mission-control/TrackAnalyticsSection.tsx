'use client';

import { useCallback, useMemo, useState } from 'react';
import { getTrackAnalytics, type ClassifiedAdminError } from '@/lib/api/admin';
import { useAnalyticsResource } from '@/lib/hooks/useAnalyticsResource';
import { detectTrackInconsistencies, safePercentage } from '@/lib/utils/analytics';
import { formatIstTimestamp } from '@/lib/utils/timezone';
import type { TrackSyncStatus } from '@/types/admin';
import {
    DonutChart,
    HorizontalBarChart,
    StackedProgressChart,
    TRACK_CHART_PALETTE,
} from './charts/AnalyticsCharts';
import styles from '@/app/mission-control-27/mission-control.module.scss';

type BarMetric = 'teams' | 'participants';
type SortField =
    | 'trackName'
    | 'selectedTeams'
    | 'registeredParticipants'
    | 'completedSubmissions'
    | 'pendingSubmissions'
    | 'completionPercentage';
type SortDirection = 'asc' | 'desc';
type SyncFilter = 'ALL' | TrackSyncStatus['status'];

interface TrackAnalyticsSectionProps {
    onAccessDenied: (error: ClassifiedAdminError) => void;
}

const SYNC_STATUS_LABELS: Record<TrackSyncStatus['status'], string> = {
    SYNCED: 'Synced',
    PENDING: 'Pending',
    FAILED: 'Failed',
    NOT_CONFIGURED: 'Not Configured',
};

export default function TrackAnalyticsSection({ onAccessDenied }: TrackAnalyticsSectionProps) {
    const fetchTracks = useCallback((signal: AbortSignal) => getTrackAnalytics(signal), []);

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
        fetcher: fetchTracks,
        onAccessDenied,
        initialAutoRefresh: true,
    });

    const [barMetric, setBarMetric] = useState<BarMetric>('teams');
    const [searchQuery, setSearchQuery] = useState('');
    const [syncFilter, setSyncFilter] = useState<SyncFilter>('ALL');
    const [sortField, setSortField] = useState<SortField>('selectedTeams');
    const [sortDir, setSortDir] = useState<SortDirection>('desc');

    const handleSort = (field: SortField) => {
        if (sortField === field) {
            setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
        } else {
            setSortField(field);
            setSortDir(field === 'trackName' ? 'asc' : 'desc');
        }
    };

    const sortedFilteredTracks = useMemo(() => {
        if (!data) return [];
        const needle = searchQuery.trim().toLowerCase();
        const filtered = data.tracks.filter((track) => {
            if (syncFilter !== 'ALL' && track.sheetsSyncStatus.status !== syncFilter) {
                return false;
            }
            if (!needle) return true;
            return (
                track.trackName.toLowerCase().includes(needle) ||
                track.trackId.toLowerCase().includes(needle)
            );
        });

        return filtered.slice().sort((a, b) => {
            const factor = sortDir === 'asc' ? 1 : -1;
            if (sortField === 'trackName') {
                return a.trackName.localeCompare(b.trackName) * factor;
            }
            const diff = (a[sortField] - b[sortField]) * factor;
            if (diff !== 0) return diff;
            return a.trackName.localeCompare(b.trackName);
        });
    }, [data, searchQuery, syncFilter, sortField, sortDir]);

    if (loading) {
        return (
            <section aria-label="Loading track analytics" className={styles.analyticsStack}>
                <div className={styles.kpiGrid}>
                    {Array.from({ length: 4 }).map((_, idx) => (
                        <div key={idx} className={styles.skeletonCard} role="status" aria-busy="true">
                            <div className={styles.skeletonBar} style={{ width: '55%' }} />
                            <div className={styles.skeletonBar} style={{ width: '40%', height: '28px' }} />
                        </div>
                    ))}
                </div>
                <div className={styles.skeletonCard} role="status" aria-busy="true">
                    <div className={styles.skeletonBar} style={{ width: '40%', height: '22px' }} />
                    <div className={styles.skeletonBar} style={{ width: '100%', height: '140px' }} />
                </div>
            </section>
        );
    }

    if (initialError || !data) {
        return (
            <section className={styles.noticeCard} aria-labelledby="tracks-unavailable-title">
                <div className={styles.placeholderHeader}>
                    <h3 id="tracks-unavailable-title">Track Analytics Unavailable</h3>
                    <span className={styles.statusClosedPill}>Unavailable</span>
                </div>
                <div role="alert" className={styles.warningBanner}>
                    {initialError?.message ||
                        'Unable to load track analytics from the backend. Zero metrics are never displayed in place of failed API responses.'}
                </div>
                <div className={styles.authActions} style={{ marginTop: '1rem' }}>
                    <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={refresh}
                        disabled={refreshing}
                    >
                        {refreshing ? 'Retrying…' : 'Retry Loading Tracks'}
                    </button>
                </div>
            </section>
        );
    }

    const inconsistencies = detectTrackInconsistencies(data);
    const totalSubmitted = data.tracks.reduce((sum, t) => sum + t.completedSubmissions, 0);
    const overallCompletion = safePercentage(totalSubmitted, data.totalTeams);

    const barItems = data.tracks
        .slice()
        .sort((a, b) =>
            barMetric === 'teams'
                ? b.selectedTeams - a.selectedTeams
                : b.registeredParticipants - a.registeredParticipants
        )
        .map((track, idx) => ({
            id: track.trackId,
            label: track.trackName,
            value:
                barMetric === 'teams'
                    ? track.selectedTeams
                    : track.registeredParticipants,
            secondaryText:
                barMetric === 'teams'
                    ? `${track.registeredParticipants} participants`
                    : `${track.selectedTeams} teams`,
            color: TRACK_CHART_PALETTE[idx % TRACK_CHART_PALETTE.length],
        }));

    const donutSegments = data.tracks
        .slice()
        .sort((a, b) => b.selectedTeams - a.selectedTeams)
        .map((track, idx) => ({
            id: track.trackId,
            label: track.trackName,
            value: track.selectedTeams,
            color: TRACK_CHART_PALETTE[idx % TRACK_CHART_PALETTE.length],
            detail: `${track.registeredParticipants} participants`,
        }));

    const stackedItems = data.tracks
        .slice()
        .sort((a, b) => b.selectedTeams - a.selectedTeams)
        .map((track) => ({
            id: track.trackId,
            label: track.trackName,
            completed: track.completedSubmissions,
            pending: track.pendingSubmissions,
            total: track.selectedTeams,
            completionPercentage: track.completionPercentage,
        }));

    const summaryTotals = sortedFilteredTracks.reduce(
        (acc, t) => ({
            teams: acc.teams + t.selectedTeams,
            participants: acc.participants + t.registeredParticipants,
            completed: acc.completed + t.completedSubmissions,
            pending: acc.pending + t.pendingSubmissions,
            synced: acc.synced + t.sheetsSyncStatus.synced,
            syncPending: acc.syncPending + t.sheetsSyncStatus.pending,
            syncFailed: acc.syncFailed + t.sheetsSyncStatus.failed,
        }),
        {
            teams: 0,
            participants: 0,
            completed: 0,
            pending: 0,
            synced: 0,
            syncPending: 0,
            syncFailed: 0,
        }
    );
    const summaryCompletion = safePercentage(summaryTotals.completed, summaryTotals.teams);
    const isFiltered = searchQuery.trim().length > 0 || syncFilter !== 'ALL';

    const sortIndicator = (field: SortField) => {
        if (sortField !== field) return '↕';
        return sortDir === 'asc' ? '↑' : '↓';
    };

    const ariaSort = (field: SortField): 'ascending' | 'descending' | 'none' => {
        if (sortField !== field) return 'none';
        return sortDir === 'asc' ? 'ascending' : 'descending';
    };

    return (
        <section className={styles.analyticsStack} aria-label="Track-wise Analytics">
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
                        disabled={refreshing}
                    >
                        {refreshing ? 'Refreshing…' : '↻ Refresh Tracks'}
                    </button>
                </div>
            </div>

            {isStale && refreshError && (
                <div role="alert" className={styles.conflictBanner}>
                    <p>
                        <strong>Showing stale track analytics</strong> (last refreshed{' '}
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

            {inconsistencies.length > 0 && (
                <div role="alert" className={styles.warningBanner}>
                    <strong>Backend Data Consistency Warning:</strong>
                    <ul className={styles.warningList}>
                        {inconsistencies.map((msg) => (
                            <li key={msg}>{msg}</li>
                        ))}
                    </ul>
                </div>
            )}

            {!data.tracksAnnounced && (
                <div role="status" className={styles.infoBanner}>
                    Official hackathon tracks have not been announced yet. Track analytics will populate once tracks are configured on the backend.
                </div>
            )}

            {data.tracksAnnounced && data.tracks.length === 0 && (
                <div role="status" className={styles.infoBanner}>
                    Tracks are marked announced, but no active tracks were returned by the backend.
                </div>
            )}

            {data.tracksAnnounced && data.tracks.length > 0 && data.totalTeams === 0 && (
                <div role="status" className={styles.infoBanner}>
                    No teams have selected a track yet. Zero counts below reflect actual database state.
                </div>
            )}

            <div className={styles.kpiGrid}>
                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Active Tracks</span>
                    <strong className={styles.kpiValue}>{data.tracks.length}</strong>
                    <small className={styles.kpiHint}>Retrieved dynamically from backend</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Teams With Selected Track</span>
                    <strong className={styles.kpiValue}>{data.totalTeams}</strong>
                    <small className={styles.kpiHint}>Unique teams assigned to tracks</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Participants in Track Teams</span>
                    <strong className={styles.kpiValue}>{data.totalParticipantsInTrackTeams}</strong>
                    <small className={styles.kpiHint}>Actual registered team members (variable team size)</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Track Submission Rate</span>
                    <strong className={styles.kpiValue}>{overallCompletion.formatted}</strong>
                    <small className={styles.kpiHint}>
                        {data.totalTeams > 0
                            ? `${totalSubmitted} of ${data.totalTeams} track-selected teams submitted`
                            : 'N/A (0 teams with tracks)'}
                    </small>
                </article>
            </div>

            {data.tracks.length > 0 && (
                <>
                    <div className={styles.chartsTwoCol}>
                        <article className={styles.chartCard} aria-labelledby="track-bar-title">
                            <div className={styles.chartHeader}>
                                <div>
                                    <h3 id="track-bar-title">
                                        {barMetric === 'teams'
                                            ? 'Teams per Track'
                                            : 'Registered Participants per Track'}
                                    </h3>
                                    <p className={styles.chartSubtitle}>
                                        Switch between selected team count and registered participant count
                                    </p>
                                </div>

                                <div className={styles.metricToggleGroup} role="group" aria-label="Bar chart metric">
                                    <button
                                        type="button"
                                        aria-pressed={barMetric === 'teams'}
                                        className={
                                            barMetric === 'teams'
                                                ? styles.metricBtnActive
                                                : styles.metricBtn
                                        }
                                        onClick={() => setBarMetric('teams')}
                                    >
                                        Team Count
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={barMetric === 'participants'}
                                        className={
                                            barMetric === 'participants'
                                                ? styles.metricBtnActive
                                                : styles.metricBtn
                                        }
                                        onClick={() => setBarMetric('participants')}
                                    >
                                        Participant Count
                                    </button>
                                </div>
                            </div>

                            <HorizontalBarChart
                                ariaLabel={
                                    barMetric === 'teams'
                                        ? 'Horizontal bar chart showing team count per track'
                                        : 'Horizontal bar chart showing participant count per track'
                                }
                                items={barItems}
                                unitLabel={barMetric === 'teams' ? 'teams' : 'participants'}
                                emptyMessage="No tracks available."
                            />
                        </article>

                        <article className={styles.chartCard} aria-labelledby="track-donut-title">
                            <div className={styles.chartHeader}>
                                <div>
                                    <h3 id="track-donut-title">Track-Wise Team Distribution</h3>
                                    <p className={styles.chartSubtitle}>
                                        Denominator: {data.totalTeams} teams with selected tracks
                                    </p>
                                </div>
                            </div>

                            <DonutChart
                                ariaLabel="Track-wise team distribution donut chart"
                                centerValue={String(data.totalTeams)}
                                centerCaption="teams w/ track"
                                segments={donutSegments}
                                emptyMessage="No teams have selected a track yet."
                            />
                        </article>
                    </div>

                    <article className={styles.chartCard} aria-labelledby="track-stacked-title">
                        <div className={styles.chartHeader}>
                            <div>
                                <h3 id="track-stacked-title">
                                    Submitted vs. Pending Projects per Track
                                </h3>
                                <p className={styles.chartSubtitle}>
                                    Completion percentage = Completed Submissions ÷ Teams That Selected the Track
                                </p>
                            </div>
                        </div>

                        <StackedProgressChart
                            ariaLabel="Stacked bar chart showing submitted and pending projects per track"
                            items={stackedItems}
                        />
                    </article>

                    {/* Detailed Sortable & Searchable Table */}
                    <article className={styles.card} aria-labelledby="track-table-title">
                        <div className={styles.tableToolbar}>
                            <div>
                                <h3 id="track-table-title">Detailed Track Analytics</h3>
                                <p className={styles.chartSubtitle}>
                                    Showing {sortedFilteredTracks.length} of {data.tracks.length} tracks
                                </p>
                            </div>

                            <div className={styles.tableFilters}>
                                <label className={styles.srOnly} htmlFor="track-search-input">
                                    Search by track name
                                </label>
                                <input
                                    id="track-search-input"
                                    type="search"
                                    className={styles.tableSearchInput}
                                    placeholder="Search track name or ID…"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />

                                <label className={styles.srOnly} htmlFor="track-sync-filter">
                                    Filter by synchronization status
                                </label>
                                <select
                                    id="track-sync-filter"
                                    className={styles.tableSelect}
                                    value={syncFilter}
                                    onChange={(e) => setSyncFilter(e.target.value as SyncFilter)}
                                >
                                    <option value="ALL">All Sync Statuses</option>
                                    <option value="SYNCED">Synced</option>
                                    <option value="PENDING">Pending</option>
                                    <option value="FAILED">Failed</option>
                                    <option value="NOT_CONFIGURED">Not Configured</option>
                                </select>
                            </div>
                        </div>

                        <div className={styles.tableScrollWrap}>
                            <table className={styles.analyticsTable}>
                                <thead>
                                    <tr>
                                        <th scope="col" aria-sort={ariaSort('trackName')}>
                                            <button
                                                type="button"
                                                className={styles.sortHeaderBtn}
                                                onClick={() => handleSort('trackName')}
                                            >
                                                Track Name <span>{sortIndicator('trackName')}</span>
                                            </button>
                                        </th>
                                        <th scope="col" aria-sort={ariaSort('selectedTeams')}>
                                            <button
                                                type="button"
                                                className={styles.sortHeaderBtn}
                                                onClick={() => handleSort('selectedTeams')}
                                            >
                                                Teams <span>{sortIndicator('selectedTeams')}</span>
                                            </button>
                                        </th>
                                        <th scope="col" aria-sort={ariaSort('registeredParticipants')}>
                                            <button
                                                type="button"
                                                className={styles.sortHeaderBtn}
                                                onClick={() => handleSort('registeredParticipants')}
                                            >
                                                Participants{' '}
                                                <span>{sortIndicator('registeredParticipants')}</span>
                                            </button>
                                        </th>
                                        <th scope="col" aria-sort={ariaSort('completedSubmissions')}>
                                            <button
                                                type="button"
                                                className={styles.sortHeaderBtn}
                                                onClick={() => handleSort('completedSubmissions')}
                                            >
                                                Submitted{' '}
                                                <span>{sortIndicator('completedSubmissions')}</span>
                                            </button>
                                        </th>
                                        <th scope="col" aria-sort={ariaSort('pendingSubmissions')}>
                                            <button
                                                type="button"
                                                className={styles.sortHeaderBtn}
                                                onClick={() => handleSort('pendingSubmissions')}
                                            >
                                                Pending{' '}
                                                <span>{sortIndicator('pendingSubmissions')}</span>
                                            </button>
                                        </th>
                                        <th scope="col" aria-sort={ariaSort('completionPercentage')}>
                                            <button
                                                type="button"
                                                className={styles.sortHeaderBtn}
                                                onClick={() => handleSort('completionPercentage')}
                                            >
                                                Completion %{' '}
                                                <span>{sortIndicator('completionPercentage')}</span>
                                            </button>
                                        </th>
                                        <th scope="col">Sheets Sync Status</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {sortedFilteredTracks.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className={styles.tableEmptyCell}>
                                                No tracks match the current search or synchronization filter.
                                            </td>
                                        </tr>
                                    ) : (
                                        sortedFilteredTracks.map((track) => {
                                            const sync = track.sheetsSyncStatus;
                                            const syncPillClass =
                                                sync.status === 'SYNCED'
                                                    ? styles.statusOpenPill
                                                    : sync.status === 'FAILED'
                                                    ? styles.statusClosedPill
                                                    : sync.status === 'PENDING'
                                                    ? styles.modeScheduledPill
                                                    : styles.neutralPill;

                                            return (
                                                <tr key={track.trackId}>
                                                    <td>
                                                        <div className={styles.trackCell}>
                                                            <strong>{track.trackName}</strong>
                                                            <small>{track.trackId}</small>
                                                        </div>
                                                    </td>
                                                    <td className={styles.numericCell}>{track.selectedTeams}</td>
                                                    <td className={styles.numericCell}>
                                                        {track.registeredParticipants}
                                                    </td>
                                                    <td className={styles.numericCell}>
                                                        {track.completedSubmissions}
                                                    </td>
                                                    <td className={styles.numericCell}>
                                                        {track.pendingSubmissions}
                                                    </td>
                                                    <td className={styles.numericCell}>
                                                        {track.completionPercentage.toFixed(1)}%
                                                    </td>
                                                    <td>
                                                        <div className={styles.syncCell}>
                                                            <span className={syncPillClass}>
                                                                {SYNC_STATUS_LABELS[sync.status]}
                                                            </span>
                                                            <small>
                                                                {sync.synced} synced · {sync.pending} pending ·{' '}
                                                                {sync.failed} failed
                                                            </small>
                                                            <small>
                                                                Last sync:{' '}
                                                                {formatIstTimestamp(
                                                                    sync.lastSyncedAt,
                                                                    'Never'
                                                                )}
                                                            </small>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>

                                {sortedFilteredTracks.length > 0 && (
                                    <tfoot>
                                        <tr>
                                            <th scope="row">
                                                {isFiltered ? 'Filtered Total' : 'All Tracks Total'} (
                                                {sortedFilteredTracks.length})
                                            </th>
                                            <td className={styles.numericCell}>{summaryTotals.teams}</td>
                                            <td className={styles.numericCell}>
                                                {summaryTotals.participants}
                                            </td>
                                            <td className={styles.numericCell}>{summaryTotals.completed}</td>
                                            <td className={styles.numericCell}>{summaryTotals.pending}</td>
                                            <td className={styles.numericCell}>
                                                {summaryCompletion.formatted}
                                            </td>
                                            <td>
                                                <small className={styles.tfootSyncSummary}>
                                                    {summaryTotals.synced} synced ·{' '}
                                                    {summaryTotals.syncPending} pending ·{' '}
                                                    {summaryTotals.syncFailed} failed
                                                </small>
                                            </td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    </article>
                </>
            )}
        </section>
    );
}
