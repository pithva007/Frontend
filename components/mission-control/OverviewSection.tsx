'use client';

import { useCallback } from 'react';
import {
    classifyAdminError,
    getAdminOverview,
    getTrackAnalytics,
    type ClassifiedAdminError,
} from '@/lib/api/admin';
import { CONTROL_DESCRIPTORS, CONTROL_MODE_LABELS, CONTROL_ORDER } from '@/lib/config/controls';
import { useAnalyticsResource } from '@/lib/hooks/useAnalyticsResource';
import { detectOverviewInconsistencies, safePercentage } from '@/lib/utils/analytics';
import { formatIstTimestamp } from '@/lib/utils/timezone';
import type { AdminOverview, TrackAnalyticsSnapshot } from '@/types/admin';
import {
    DonutChart,
    HorizontalBarChart,
    TRACK_CHART_PALETTE,
} from './charts/AnalyticsCharts';
import styles from '@/app/mission-control-27/mission-control.module.scss';

interface OverviewPayload {
    overview: AdminOverview;
    tracksSnapshot: TrackAnalyticsSnapshot | null;
    tracksError: string | null;
}

interface OverviewSectionProps {
    onAccessDenied: (error: ClassifiedAdminError) => void;
    onOpenControls: () => void;
    onOpenTracks: () => void;
}

export default function OverviewSection({
    onAccessDenied,
    onOpenControls,
    onOpenTracks,
}: OverviewSectionProps) {
    const fetchOverviewBundle = useCallback(async (signal: AbortSignal): Promise<OverviewPayload> => {
        const [overviewResult, tracksResult] = await Promise.allSettled([
            getAdminOverview(signal),
            getTrackAnalytics(signal),
        ]);

        if (overviewResult.status === 'rejected') {
            throw overviewResult.reason;
        }

        if (tracksResult.status === 'rejected') {
            const trackErr = classifyAdminError(tracksResult.reason);
            if (trackErr.kind === 'FORBIDDEN' || trackErr.kind === 'UNAUTHENTICATED') {
                throw tracksResult.reason;
            }
            return {
                overview: overviewResult.value,
                tracksSnapshot: null,
                tracksError: trackErr.message,
            };
        }

        return {
            overview: overviewResult.value,
            tracksSnapshot: tracksResult.value,
            tracksError: null,
        };
    }, []);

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
        fetcher: fetchOverviewBundle,
        onAccessDenied,
        initialAutoRefresh: true,
    });

    if (loading) {
        return (
            <section aria-label="Loading overview analytics" className={styles.analyticsStack}>
                <div className={styles.kpiGrid}>
                    {Array.from({ length: 8 }).map((_, idx) => (
                        <div key={idx} className={styles.skeletonCard} role="status" aria-busy="true">
                            <div className={styles.skeletonBar} style={{ width: '55%' }} />
                            <div className={styles.skeletonBar} style={{ width: '40%', height: '28px' }} />
                            <div className={styles.skeletonBar} style={{ width: '75%' }} />
                        </div>
                    ))}
                </div>
            </section>
        );
    }

    if (initialError || !data) {
        return (
            <section className={styles.noticeCard} aria-labelledby="overview-unavailable-title">
                <div className={styles.placeholderHeader}>
                    <h3 id="overview-unavailable-title">Overview Analytics Unavailable</h3>
                    <span className={styles.statusClosedPill}>Unavailable</span>
                </div>
                <div role="alert" className={styles.warningBanner}>
                    {initialError?.message ||
                        'Unable to load overview analytics from the backend. Zero metrics are never shown as a fallback for unavailable data.'}
                </div>
                <div className={styles.authActions} style={{ marginTop: '1rem' }}>
                    <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={refresh}
                        disabled={refreshing}
                    >
                        {refreshing ? 'Retrying…' : 'Retry Loading Overview'}
                    </button>
                </div>
            </section>
        );
    }

    const { overview, tracksSnapshot, tracksError } = data;
    const inconsistencies = detectOverviewInconsistencies(overview, tracksSnapshot);

    const trackAdoption = safePercentage(overview.teamsWithTrack, overview.totalRegisteredTeams);
    const submissionRate = safePercentage(overview.completedSubmissions, overview.teamsWithTrack);
    const sheetsTotal =
        overview.sheetsSummary.synced +
        overview.sheetsSummary.pending +
        overview.sheetsSummary.failed;
    const sheetsSuccessRate = safePercentage(overview.sheetsSummary.synced, sheetsTotal);

    const sortedTrackBars = (tracksSnapshot?.tracks ?? [])
        .slice()
        .sort((a, b) => b.selectedTeams - a.selectedTeams)
        .map((track, idx) => ({
            id: track.trackId,
            label: track.trackName,
            value: track.selectedTeams,
            secondaryText: `${track.registeredParticipants} participants`,
            color: TRACK_CHART_PALETTE[idx % TRACK_CHART_PALETTE.length],
        }));

    return (
        <section className={styles.analyticsStack} aria-label="Overview Analytics">
            <div className={styles.controlsToolbar}>
                <div className={styles.toolbarMeta}>
                    <span className={styles.metaEyebrow}>Last Successful Refresh</span>
                    <strong>{formatIstTimestamp(lastRefreshedAt)}</strong>
                    <small>Backend server time: {formatIstTimestamp(overview.serverTime)}</small>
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
                        {refreshing ? 'Refreshing…' : '↻ Refresh Overview'}
                    </button>
                </div>
            </div>

            {isStale && refreshError && (
                <div role="alert" className={styles.conflictBanner}>
                    <p>
                        <strong>Showing stale analytics</strong> (last refreshed{' '}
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

            {(overview.totalRegisteredParticipants === 0 || overview.totalRegisteredTeams === 0) && (
                <div role="status" className={styles.infoBanner}>
                    {overview.totalRegisteredParticipants === 0
                        ? 'No registered participants recorded yet.'
                        : 'Participants are registered, but no registered teams exist yet.'}
                </div>
            )}

            {/* Eight Backend KPI Cards */}
            <div className={styles.kpiGrid}>
                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Registered Participants</span>
                    <strong className={styles.kpiValue}>{overview.totalRegisteredParticipants}</strong>
                    <small className={styles.kpiHint}>Total individual registrations completed</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Registered Teams</span>
                    <strong className={styles.kpiValue}>{overview.totalRegisteredTeams}</strong>
                    <small className={styles.kpiHint}>Total formed hackathon teams</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Teams With Track</span>
                    <strong className={styles.kpiValue}>{overview.teamsWithTrack}</strong>
                    <small className={styles.kpiHint}>
                        {overview.totalRegisteredTeams > 0
                            ? `${trackAdoption.formatted} of ${overview.totalRegisteredTeams} registered teams`
                            : '0.0% (0 registered teams)'}
                    </small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Teams Without Track</span>
                    <strong className={styles.kpiValue}>{overview.teamsWithoutTrack}</strong>
                    <small className={styles.kpiHint}>Excluded from pending final submissions</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Completed Submissions</span>
                    <strong className={styles.kpiValue}>{overview.completedSubmissions}</strong>
                    <small className={styles.kpiHint}>
                        {overview.teamsWithTrack > 0
                            ? `${submissionRate.formatted} of ${overview.teamsWithTrack} teams with tracks`
                            : 'N/A (0 teams with selected tracks)'}
                    </small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Pending Submissions</span>
                    <strong className={styles.kpiValue}>{overview.pendingSubmissions}</strong>
                    <small className={styles.kpiHint}>
                        Among {overview.teamsWithTrack} teams with selected tracks
                    </small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Total Active Tracks</span>
                    <strong className={styles.kpiValue}>{overview.totalActiveTracks}</strong>
                    <small className={styles.kpiHint}>Configured dynamically on backend</small>
                </article>

                <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Google Sheets Sync</span>
                    <strong className={styles.kpiValue}>
                        {sheetsTotal > 0 ? sheetsSuccessRate.formatted : '0 records'}
                    </strong>
                    <small className={styles.kpiHint}>
                        {overview.sheetsSummary.synced} synced · {overview.sheetsSummary.pending} pending ·{' '}
                        {overview.sheetsSummary.failed} failed
                    </small>
                    <small className={styles.kpiHint}>
                        Last sync: {formatIstTimestamp(overview.sheetsSummary.lastSuccessAt, 'Never')}
                    </small>
                </article>
            </div>

            {/* Charts Row */}
            <div className={styles.chartsTwoCol}>
                <article className={styles.chartCard} aria-labelledby="overview-donut-title">
                    <div className={styles.chartHeader}>
                        <div>
                            <h3 id="overview-donut-title">Project Submission Completion</h3>
                            <p className={styles.chartSubtitle}>
                                Denominator: {overview.teamsWithTrack} teams with selected tracks (excludes{' '}
                                {overview.teamsWithoutTrack} teams without a track)
                            </p>
                        </div>
                    </div>

                    <DonutChart
                        ariaLabel="Project submission completion among teams with selected tracks"
                        centerValue={submissionRate.formatted}
                        centerCaption={
                            overview.teamsWithTrack > 0
                                ? `of ${overview.teamsWithTrack} teams`
                                : '0 teams w/ track'
                        }
                        emptyMessage="No teams have selected a track yet, so no final submissions are pending or completed."
                        segments={[
                            {
                                id: 'completed',
                                label: 'Completed Submissions',
                                value: overview.completedSubmissions,
                                color: '#4ade80',
                            },
                            {
                                id: 'pending',
                                label: 'Pending Submissions (Track Selected)',
                                value: overview.pendingSubmissions,
                                color: '#fbbf24',
                            },
                        ]}
                    />
                </article>

                <article className={styles.chartCard} aria-labelledby="overview-track-bars-title">
                    <div className={styles.chartHeader}>
                        <div>
                            <h3 id="overview-track-bars-title">Track-Wise Team Distribution</h3>
                            <p className={styles.chartSubtitle}>
                                {tracksSnapshot
                                    ? `Across ${tracksSnapshot.totalTeams} teams with selected tracks (${tracksSnapshot.totalParticipantsInTrackTeams} registered participants)`
                                    : 'Dynamic track selection breakdown'}
                            </p>
                        </div>

                        <button
                            type="button"
                            className={styles.secondaryBtn}
                            onClick={onOpenTracks}
                        >
                            Full Track Analytics →
                        </button>
                    </div>

                    {tracksError ? (
                        <div role="alert" className={styles.warningBanner}>
                            Track distribution unavailable: {tracksError}
                        </div>
                    ) : tracksSnapshot && !tracksSnapshot.tracksAnnounced ? (
                        <div role="status" className={styles.infoBanner}>
                            Official tracks have not been announced yet.
                        </div>
                    ) : (
                        <HorizontalBarChart
                            ariaLabel="Track-wise team distribution bar chart"
                            items={sortedTrackBars}
                            unitLabel="teams"
                            emptyMessage="No active tracks or track selections recorded yet."
                        />
                    )}
                </article>
            </div>

            {/* Event Controls Status Strip */}
            <article className={styles.card} aria-labelledby="overview-controls-title">
                <div className={styles.chartHeader}>
                    <div>
                        <h3 id="overview-controls-title">Event Window Controls Status</h3>
                        <p className={styles.chartSubtitle}>
                            Live backend-enforced status across all four hackathon windows
                        </p>
                    </div>

                    <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={onOpenControls}
                    >
                        Manage Form Controls →
                    </button>
                </div>

                <div className={styles.controlsSummaryGrid}>
                    {CONTROL_ORDER.map((key) => {
                        const state = overview.controlsSummary[key];
                        return (
                            <div key={key} className={styles.summaryControlTile}>
                                <span className={styles.summaryControlTitle}>
                                    {CONTROL_DESCRIPTORS[key].title}
                                </span>
                                <div className={styles.statusPillGroup}>
                                    <span
                                        className={
                                            state.effectiveOpen
                                                ? styles.statusOpenPill
                                                : styles.statusClosedPill
                                        }
                                    >
                                        {state.effectiveOpen ? 'Open' : 'Closed'}
                                    </span>
                                    <span
                                        className={
                                            state.mode === 'SCHEDULED'
                                                ? styles.modeScheduledPill
                                                : state.mode === 'MANUAL_OPEN'
                                                ? styles.modeOpenPill
                                                : styles.modeClosedPill
                                        }
                                    >
                                        {CONTROL_MODE_LABELS[state.mode]}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </article>
        </section>
    );
}
