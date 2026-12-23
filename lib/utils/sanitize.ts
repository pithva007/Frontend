const SECRET_KEY_VALUE_RE =
    /\b(token|secret|password|passwd|private_?key|api_?key|client_?secret|refresh_?token|access_?token|authorization)\b\s*[:=]\s*[^\s,;]+/gi;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const GOOGLE_KEY_RE = /\b(AIza[0-9A-Za-z\-_]{20,}|ya29\.[0-9A-Za-z\-_]{20,})\b/g;
const PEM_BLOCK_RE = /-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----/g;
const STACK_LINE_RE = /^\s*at\s+.+\(.+:\d+:\d+\)\s*$/gm;

const SENSITIVE_OBJECT_KEYS = new Set([
    'token',
    'accesstoken',
    'refreshtoken',
    'privatekey',
    'clientsecret',
    'password',
    'secret',
    'apikey',
    'authorization',
    'credentials',
]);

function redactString(input: string): string {
    return input
        .replace(PEM_BLOCK_RE, '[REDACTED_KEY]')
        .replace(JWT_RE, '[REDACTED_TOKEN]')
        .replace(GOOGLE_KEY_RE, '[REDACTED_CREDENTIAL]')
        .replace(BEARER_RE, 'Bearer [REDACTED]')
        .replace(SECRET_KEY_VALUE_RE, '$1=[REDACTED]')
        .replace(STACK_LINE_RE, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function redactObject(value: unknown, depth = 0): unknown {
    if (depth > 4) return '[Truncated]';
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') return redactString(value);
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (Array.isArray(value)) return value.slice(0, 20).map((item) => redactObject(item, depth + 1));
    if (typeof value === 'object') {
        const out: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
            if (SENSITIVE_OBJECT_KEYS.has(key.toLowerCase())) {
                out[key] = '[REDACTED]';
            } else {
                out[key] = redactObject(val, depth + 1);
            }
        }
        return out;
    }
    return String(value);
}

/**
 * Strips stack traces, tokens, and credential patterns from backend strings before rendering.
 */
export function sanitizeErrorText(
    raw: string | null | undefined,
    fallback = 'Synchronization failed. Check server logs for details.'
): string {
    if (!raw) return fallback;
    const cleaned = redactString(raw);
    if (!cleaned) return fallback;
    return cleaned.length > 260 ? `${cleaned.slice(0, 257)}…` : cleaned;
}

/**
 * Safely formats audit log previous/new values while redacting any sensitive keys or tokens.
 */
export function formatAuditValue(raw: string | null | undefined): string {
    if (raw === null || raw === undefined) return '—';
    const trimmed = raw.trim();
    if (!trimmed) return '—';

    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
            const parsed = JSON.parse(trimmed) as unknown;
            const redacted = redactObject(parsed);
            const serialized = JSON.stringify(redacted);
            return serialized.length > 220 ? `${serialized.slice(0, 217)}…` : serialized;
        } catch {
            // Fall through to plain text sanitization.
        }
    }

    const cleaned = redactString(trimmed);
    if (!cleaned) return '—';
    return cleaned.length > 220 ? `${cleaned.slice(0, 217)}…` : cleaned;
}
