import type { ControlMode } from '@/types/admin';

export const DISPLAY_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MINUTES = 330; // +05:30 fixed offset (India Standard Time has no DST)
const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60_000;
const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Formats a UTC ISO timestamp in Asia/Kolkata for display.
 */
export function formatIstTimestamp(iso: string | null | undefined, emptyLabel = 'Not set'): string {
    if (!iso) return emptyLabel;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return 'Invalid timestamp';
    return (
        new Intl.DateTimeFormat('en-IN', {
            timeZone: DISPLAY_TIMEZONE,
            dateStyle: 'medium',
            timeStyle: 'short',
        }).format(new Date(ms)) + ' IST'
    );
}

/**
 * Converts a UTC ISO string into `YYYY-MM-DDTHH:mm` in Asia/Kolkata for `<input type="datetime-local">`.
 */
export function utcIsoToIstInput(iso: string | null | undefined): string {
    if (!iso) return '';
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const shifted = new Date(ms + IST_OFFSET_MS);
    const year = shifted.getUTCFullYear();
    const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const day = String(shifted.getUTCDate()).padStart(2, '0');
    const hour = String(shifted.getUTCHours()).padStart(2, '0');
    const minute = String(shifted.getUTCMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hour}:${minute}`;
}

/**
 * Converts an Asia/Kolkata `YYYY-MM-DDTHH:mm` input string to a UTC ISO string.
 * Returns null if the input is empty or invalid (including invalid calendar dates).
 */
export function istInputToUtcIso(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const match = LOCAL_DATETIME_RE.exec(trimmed);
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = match[6] ? Number(match[6]) : 0;

    if (
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > 31 ||
        hour < 0 ||
        hour > 23 ||
        minute < 0 ||
        minute > 59 ||
        second < 0 ||
        second > 59
    ) {
        return null;
    }

    const asIstWallUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, 0);
    const check = new Date(asIstWallUtcMs);
    if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day
    ) {
        return null;
    }

    return new Date(asIstWallUtcMs - IST_OFFSET_MS).toISOString();
}

export interface ScheduleValidationResult {
    valid: boolean;
    openUtc: string | null;
    closeUtc: string | null;
    openError?: string;
    closeError?: string;
    formError?: string;
    pastNotice?: {
        tone: 'warning' | 'info';
        message: string;
    };
}

/**
 * Validates schedule fields for a control card using Asia/Kolkata input values
 * and compares against backend `serverTime` (falling back to current time only for advisory badges).
 */
export function validateControlSchedule(
    mode: ControlMode,
    openLocal: string,
    closeLocal: string,
    serverTimeIso?: string
): ScheduleValidationResult {
    const hasOpen = openLocal.trim().length > 0;
    const hasClose = closeLocal.trim().length > 0;
    const openUtc = hasOpen ? istInputToUtcIso(openLocal) : null;
    const closeUtc = hasClose ? istInputToUtcIso(closeLocal) : null;

    let openError: string | undefined;
    let closeError: string | undefined;
    let formError: string | undefined;

    if (hasOpen && !openUtc) {
        openError = 'Enter a valid opening date and time (IST).';
    }
    if (hasClose && !closeUtc) {
        closeError = 'Enter a valid closing date and time (IST).';
    }

    if (mode === 'SCHEDULED') {
        if (!hasOpen) {
            openError = 'Opening date and time (IST) are required in Scheduled mode.';
        }
        if (!hasClose) {
            closeError = 'Closing date and time (IST) are required in Scheduled mode.';
        }
    } else if (hasOpen !== hasClose) {
        formError = 'Provide both opening and closing timestamps, or clear both.';
    }

    if (openUtc && closeUtc && Date.parse(closeUtc) <= Date.parse(openUtc)) {
        closeError = 'Closing time must be strictly after opening time.';
    }

    const valid = !openError && !closeError && !formError;

    let pastNotice: ScheduleValidationResult['pastNotice'];
    if (valid && mode === 'SCHEDULED' && openUtc && closeUtc) {
        const parsedServerMs = serverTimeIso ? Date.parse(serverTimeIso) : NaN;
        const refNowMs = Number.isFinite(parsedServerMs) ? parsedServerMs : Date.now();
        const openMs = Date.parse(openUtc);
        const closeMs = Date.parse(closeUtc);

        if (closeMs <= refNowMs) {
            pastNotice = {
                tone: 'warning',
                message:
                    'Past schedule: the closing time is already in the past relative to server time. The backend will evaluate this window as closed.',
            };
        } else if (openMs <= refNowMs) {
            pastNotice = {
                tone: 'info',
                message:
                    'Opening time is already in the past while closing time is upcoming. The backend will evaluate this window as currently open until the closing time.',
            };
        }
    }

    return {
        valid,
        openUtc,
        closeUtc,
        openError,
        closeError,
        formError,
        pastNotice,
    };
}
