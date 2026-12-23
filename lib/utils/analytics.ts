import type { AdminOverview, TrackAnalyticsSnapshot } from '@/types/admin';

export interface RatioMetric {
    numerator: number;
    denominator: number;
    percentage: number | null;
    formatted: string;
}

export function safePercentage(numerator: number, denominator: number): RatioMetric {
    if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
        return {
            numerator: Number.isFinite(numerator) ? numerator : 0,
            denominator: Number.isFinite(denominator) ? denominator : 0,
            percentage: null,
            formatted: 'N/A',
        };
    }
    const pct = (numerator / denominator) * 100;
    return {
        numerator,
        denominator,
        percentage: pct,
        formatted: `${pct.toFixed(1)}%`,
    };
}

/**
 * Checks mathematical invariants in backend-provided overview data without modifying values.
 */
export function detectOverviewInconsistencies(
    overview: AdminOverview,
    tracksSnapshot?: TrackAnalyticsSnapshot | null
): string[] {
    const warnings: string[] = [];

    if (overview.teamsWithTrack + overview.teamsWithoutTrack !== overview.totalRegisteredTeams) {
        warnings.push(
            `Team track-selection totals mismatch: ${overview.teamsWithTrack} with track + ${overview.teamsWithoutTrack} without track ≠ ${overview.totalRegisteredTeams} total registered teams.`
        );
    }

    if (overview.completedSubmissions + overview.pendingSubmissions !== overview.teamsWithTrack) {
        warnings.push(
            `Submission totals mismatch: ${overview.completedSubmissions} completed + ${overview.pendingSubmissions} pending ≠ ${overview.teamsWithTrack} teams with selected tracks.`
        );
    }

    if (tracksSnapshot) {
        if (tracksSnapshot.tracksAnnounced && tracksSnapshot.tracks.length !== overview.totalActiveTracks) {
            warnings.push(
                `Active track count mismatch: overview reports ${overview.totalActiveTracks}, while track analytics returned ${tracksSnapshot.tracks.length} tracks.`
            );
        }
        if (tracksSnapshot.totalTeams !== overview.teamsWithTrack) {
            warnings.push(
                `Track-assigned team count mismatch: overview reports ${overview.teamsWithTrack}, while track analytics reports ${tracksSnapshot.totalTeams}.`
            );
        }
    }

    return warnings;
}

/**
 * Checks mathematical invariants in backend-provided track analytics without altering values.
 */
export function detectTrackInconsistencies(snapshot: TrackAnalyticsSnapshot): string[] {
    const warnings: string[] = [];

    const sumTeams = snapshot.tracks.reduce((acc, t) => acc + t.selectedTeams, 0);
    const sumParticipants = snapshot.tracks.reduce((acc, t) => acc + t.registeredParticipants, 0);

    if (sumTeams !== snapshot.totalTeams) {
        warnings.push(
            `Sum of track team counts (${sumTeams}) does not equal reported totalTeams (${snapshot.totalTeams}).`
        );
    }

    if (sumParticipants !== snapshot.totalParticipantsInTrackTeams) {
        warnings.push(
            `Sum of track participant counts (${sumParticipants}) does not equal reported totalParticipantsInTrackTeams (${snapshot.totalParticipantsInTrackTeams}).`
        );
    }

    for (const track of snapshot.tracks) {
        if (track.completedSubmissions + track.pendingSubmissions !== track.selectedTeams) {
            warnings.push(
                `Track "${track.trackName}": ${track.completedSubmissions} completed + ${track.pendingSubmissions} pending ≠ ${track.selectedTeams} selected teams.`
            );
        }

        const expectedPct =
            track.selectedTeams > 0
                ? (track.completedSubmissions / track.selectedTeams) * 100
                : 0;
        if (Math.abs(track.completionPercentage - expectedPct) > 0.5) {
            warnings.push(
                `Track "${track.trackName}": reported completionPercentage (${track.completionPercentage.toFixed(1)}%) differs from ${expectedPct.toFixed(1)}%.`
            );
        }
    }

    return warnings;
}
