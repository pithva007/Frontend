'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { classifyAdminError, type ClassifiedAdminError } from '@/lib/api/admin';
import { ensureCurrentSession, getToken } from '@/lib/auth/token';

export const AUTO_REFRESH_INTERVAL_MS = 60_000;

interface UseAnalyticsResourceOptions<T> {
    fetcher: (signal: AbortSignal) => Promise<T>;
    onAccessDenied: (error: ClassifiedAdminError) => void;
    initialAutoRefresh?: boolean;
    queryKey?: string;
}

export interface AnalyticsResourceState<T> {
    data: T | null;
    loading: boolean;
    refreshing: boolean;
    initialError: ClassifiedAdminError | null;
    refreshError: ClassifiedAdminError | null;
    isStale: boolean;
    lastRefreshedAt: string | null;
    autoRefresh: boolean;
    setAutoRefresh: (enabled: boolean) => void;
    refresh: () => void;
}

export function useAnalyticsResource<T>({
    fetcher,
    onAccessDenied,
    initialAutoRefresh = true,
    queryKey = 'default',
}: UseAnalyticsResourceOptions<T>): AnalyticsResourceState<T> {
    const [data, setData] = useState<T | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [initialError, setInitialError] = useState<ClassifiedAdminError | null>(null);
    const [refreshError, setRefreshError] = useState<ClassifiedAdminError | null>(null);
    const [isStale, setIsStale] = useState(false);
    const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
    const [autoRefresh, setAutoRefresh] = useState(initialAutoRefresh);

    const dataRef = useRef<T | null>(null);
    const fetcherRef = useRef(fetcher);
    const onAccessDeniedRef = useRef(onAccessDenied);
    const inFlightRef = useRef(false);
    const requestSeqRef = useRef(0);
    const activeControllerRef = useRef<AbortController | null>(null);
    const lastSuccessMsRef = useRef<number>(0);

    useEffect(() => {
        fetcherRef.current = fetcher;
    }, [fetcher]);

    useEffect(() => {
        onAccessDeniedRef.current = onAccessDenied;
    }, [onAccessDenied]);

    const runFetch = useCallback((isInitial: boolean) => {
        if (inFlightRef.current) return;
        const sessionToken = getToken();
        if (!sessionToken) return;

        inFlightRef.current = true;
        const seq = ++requestSeqRef.current;
        const controller = new AbortController();
        activeControllerRef.current = controller;

        if (!isInitial) {
            setRefreshing(true);
        }

        fetcherRef
            .current(controller.signal)
            .then((result) => {
                if (
                    controller.signal.aborted ||
                    seq !== requestSeqRef.current ||
                    !ensureCurrentSession(sessionToken)
                ) {
                    return;
                }
                dataRef.current = result;
                lastSuccessMsRef.current = Date.now();
                setData(result);
                setInitialError(null);
                setRefreshError(null);
                setIsStale(false);
                setLastRefreshedAt(new Date(lastSuccessMsRef.current).toISOString());
            })
            .catch((err) => {
                if (
                    controller.signal.aborted ||
                    seq !== requestSeqRef.current ||
                    !ensureCurrentSession(sessionToken)
                ) {
                    return;
                }
                const classified = classifyAdminError(err);
                if (classified.kind === 'FORBIDDEN') {
                    // Never keep protected data visible after revocation.
                    dataRef.current = null;
                    setData(null);
                    setIsStale(false);
                    onAccessDeniedRef.current(classified);
                    return;
                }
                if (classified.kind === 'UNAUTHENTICATED') {
                    dataRef.current = null;
                    setData(null);
                    return;
                }
                if (dataRef.current !== null) {
                    setIsStale(true);
                    setRefreshError(classified);
                } else {
                    setInitialError(classified);
                }
            })
            .finally(() => {
                if (seq === requestSeqRef.current) {
                    inFlightRef.current = false;
                    setLoading(false);
                    setRefreshing(false);
                }
            });
    }, []);

    useEffect(() => {
        const sessionToken = getToken();
        if (!sessionToken) return;

        activeControllerRef.current?.abort();
        inFlightRef.current = true;
        const seq = ++requestSeqRef.current;
        const controller = new AbortController();
        activeControllerRef.current = controller;

        fetcher(controller.signal)
            .then((result) => {
                if (
                    controller.signal.aborted ||
                    seq !== requestSeqRef.current ||
                    !ensureCurrentSession(sessionToken)
                ) {
                    return;
                }
                dataRef.current = result;
                lastSuccessMsRef.current = Date.now();
                setData(result);
                setInitialError(null);
                setRefreshError(null);
                setIsStale(false);
                setLastRefreshedAt(new Date(lastSuccessMsRef.current).toISOString());
            })
            .catch((err) => {
                if (
                    controller.signal.aborted ||
                    seq !== requestSeqRef.current ||
                    !ensureCurrentSession(sessionToken)
                ) {
                    return;
                }
                const classified = classifyAdminError(err);
                if (classified.kind === 'FORBIDDEN') {
                    dataRef.current = null;
                    setData(null);
                    setIsStale(false);
                    onAccessDeniedRef.current(classified);
                    return;
                }
                if (classified.kind === 'UNAUTHENTICATED') {
                    dataRef.current = null;
                    setData(null);
                    return;
                }
                if (dataRef.current !== null) {
                    setIsStale(true);
                    setRefreshError(classified);
                } else {
                    setInitialError(classified);
                }
            })
            .finally(() => {
                if (seq === requestSeqRef.current) {
                    inFlightRef.current = false;
                    setLoading(false);
                    setRefreshing(false);
                }
            });

        return () => {
            controller.abort();
            inFlightRef.current = false;
        };
    }, [queryKey, fetcher]);

    useEffect(() => {
        if (!autoRefresh) return;

        const intervalId = window.setInterval(() => {
            if (document.hidden) return;
            runFetch(dataRef.current === null);
        }, AUTO_REFRESH_INTERVAL_MS);

        const handleVisibilityChange = () => {
            if (document.hidden) return;
            const elapsed = Date.now() - lastSuccessMsRef.current;
            if (elapsed >= AUTO_REFRESH_INTERVAL_MS || dataRef.current === null) {
                runFetch(dataRef.current === null);
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => {
            window.clearInterval(intervalId);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [autoRefresh, runFetch]);

    const refresh = useCallback(() => {
        runFetch(dataRef.current === null);
    }, [runFetch]);

    return {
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
    };
}
