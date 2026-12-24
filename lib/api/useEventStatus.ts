'use client';

import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { publicApiClient } from './client';

export type EventStatus = {
    registrationsOpen: boolean;
    teamsOpen: boolean;
    trackSelectionOpen?: boolean;
    finalSubmissionsOpen?: boolean;
    submissionsOpen?: boolean;
};

export const EVENT_STATUS_REFRESH_EVENT = 'hm:event-status-refresh';

type Snapshot = { status: EventStatus | null; failed: boolean };
type Listener = (snapshot: Snapshot) => void;

const REFRESH_INTERVAL_MS = 60_000;
const MIN_AUTO_REFRESH_GAP_MS = 10_000;

let snapshot: Snapshot = { status: null, failed: false };
let lastFetchedAt = 0;
let blockedUntil = 0;
let inFlight: Promise<void> | null = null;
let timer: number | null = null;
let listenersAttached = false;
const listeners = new Set<Listener>();

function emit() {
    for (const listener of listeners) listener(snapshot);
}

function parseRetryAfter(error: unknown): number {
    if (!isAxiosError(error) || error.response?.status !== 429) return 0;
    const raw = error.response.headers['retry-after'];
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds > 0) return Date.now() + seconds * 1000;
    const parsed = typeof raw === 'string' ? Date.parse(raw) : NaN;
    if (Number.isFinite(parsed) && parsed > Date.now()) return parsed;
    return Date.now() + REFRESH_INTERVAL_MS;
}

function fetchEventStatus(force = false): Promise<void> {
    if (typeof window === 'undefined') return Promise.resolve();
    const now = Date.now();
    if (!force && (now < blockedUntil || now - lastFetchedAt < MIN_AUTO_REFRESH_GAP_MS)) {
        return Promise.resolve();
    }
    if (inFlight) return inFlight;

    inFlight = (async () => {
        try {
            const { data } = await publicApiClient.get<EventStatus>('/event', { timeout: 8000 });
            if (typeof data?.registrationsOpen !== 'boolean' || typeof data.teamsOpen !== 'boolean') {
                throw new Error('Invalid event status');
            }
            lastFetchedAt = Date.now();
            blockedUntil = 0;
            snapshot = { status: data, failed: false };
        } catch (error) {
            const retryAt = parseRetryAfter(error);
            if (retryAt) blockedUntil = retryAt;
            snapshot = { ...snapshot, failed: true };
        } finally {
            inFlight = null;
            emit();
        }
    })();

    return inFlight;
}

function onFocusOrVisible() {
    if (document.visibilityState === 'visible') void fetchEventStatus(false);
}

function onForceRefresh() {
    void fetchEventStatus(true);
}

function attachSharedListeners() {
    if (listenersAttached || typeof window === 'undefined') return;
    listenersAttached = true;
    timer = window.setInterval(onFocusOrVisible, REFRESH_INTERVAL_MS);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener(EVENT_STATUS_REFRESH_EVENT, onForceRefresh);
}

function detachSharedListeners() {
    if (!listenersAttached || typeof window === 'undefined') return;
    listenersAttached = false;
    if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
    }
    window.removeEventListener('focus', onFocusOrVisible);
    document.removeEventListener('visibilitychange', onFocusOrVisible);
    window.removeEventListener(EVENT_STATUS_REFRESH_EVENT, onForceRefresh);
}

// Share a single poller and in-flight request across all mounted components.
export function useEventStatus(enabled = true) {
    const [state, setState] = useState<Snapshot>(snapshot);

    useEffect(() => {
        if (!enabled) return;
        const listener: Listener = (next) => setState(next);
        listeners.add(listener);
        attachSharedListeners();
        void fetchEventStatus(false);
        return () => {
            listeners.delete(listener);
            if (listeners.size === 0) detachSharedListeners();
        };
    }, [enabled]);

    return state;
}
