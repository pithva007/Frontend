export const MISSION_CONTROL_BASE_PATH = '/mission-control-27';

/**
 * Matches `/mission-control-27` and its child routes (`/mission-control-27/...`)
 * without matching unrelated prefix neighbors such as `/mission-control-270`.
 */
export function isMissionControlRoute(pathname: string | null | undefined): boolean {
    if (!pathname) return false;
    return (
        pathname === MISSION_CONTROL_BASE_PATH ||
        pathname.startsWith(`${MISSION_CONTROL_BASE_PATH}/`)
    );
}
