'use client';

import { useEffect, useRef, useState } from 'react';
import {
    classifyAdminError,
    getAdminControls,
    updateAdminControl,
    type ClassifiedAdminError,
} from '@/lib/api/admin';
import {
    CONTROL_DESCRIPTORS,
    CONTROL_MODE_LABELS,
    CONTROL_ORDER,
} from '@/lib/config/controls';
import {
    DISPLAY_TIMEZONE,
    formatIstTimestamp,
    utcIsoToIstInput,
    validateControlSchedule,
    type ScheduleValidationResult,
} from '@/lib/utils/timezone';
import type {
    ControlKey,
    ControlMode,
    EventControlState,
    EventControlsSnapshot,
} from '@/types/admin';
import ConfirmDialog from './ConfirmDialog';
import ToastRegion, { type AdminToast } from './ToastRegion';
import styles from '@/app/mission-control-27/mission-control.module.scss';

interface ControlDraft {
    mode: ControlMode;
    openLocal: string;
    closeLocal: string;
    conflictMessage?: string;
    requestError?: string;
}

type ControlsDraftMap = Record<ControlKey, ControlDraft>;

interface PendingSave {
    key: ControlKey;
    draft: ControlDraft;
    validation: ScheduleValidationResult;
    previousControl: EventControlState;
}

interface FormControlsSectionProps {
    onAccessDenied: (error: ClassifiedAdminError) => void;
}

function draftFromControl(control: EventControlState): ControlDraft {
    return {
        mode: control.mode,
        openLocal: utcIsoToIstInput(control.openAt),
        closeLocal: utcIsoToIstInput(control.closeAt),
    };
}

function buildDraftMap(snapshot: EventControlsSnapshot): ControlsDraftMap {
    return {
        registration: draftFromControl(snapshot.controls.registration),
        teamFormation: draftFromControl(snapshot.controls.teamFormation),
        trackSelection: draftFromControl(snapshot.controls.trackSelection),
        finalSubmission: draftFromControl(snapshot.controls.finalSubmission),
    };
}

function isCardDirty(control: EventControlState, draft: ControlDraft): boolean {
    return (
        draft.mode !== control.mode ||
        draft.openLocal !== utcIsoToIstInput(control.openAt) ||
        draft.closeLocal !== utcIsoToIstInput(control.closeAt)
    );
}

function formatScheduleSummary(openUtc: string | null, closeUtc: string | null): string {
    if (!openUtc && !closeUtc) return 'No schedule configured';
    return `${formatIstTimestamp(openUtc, 'Unset')} → ${formatIstTimestamp(closeUtc, 'Unset')}`;
}

function formatStatusLabel(control: EventControlState): string {
    return `${CONTROL_MODE_LABELS[control.mode]} · ${control.effectiveOpen ? 'Open' : 'Closed'}`;
}

function formatNextStatusLabel(mode: ControlMode): string {
    if (mode === 'MANUAL_OPEN') return 'Manual Open · Open (Override)';
    if (mode === 'MANUAL_CLOSED') return 'Manual Closed · Closed (Override)';
    return 'Scheduled · Backend Time Evaluated';
}

export default function FormControlsSection({ onAccessDenied }: FormControlsSectionProps) {
    const [snapshot, setSnapshot] = useState<EventControlsSnapshot | null>(null);
    const [drafts, setDrafts] = useState<ControlsDraftMap | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState<ClassifiedAdminError | null>(null);
    const [pendingSave, setPendingSave] = useState<PendingSave | null>(null);
    const [savingKey, setSavingKey] = useState<ControlKey | null>(null);
    const [reloadingKey, setReloadingKey] = useState<ControlKey | null>(null);
    const [toasts, setToasts] = useState<AdminToast[]>([]);
    const savingLockRef = useRef(false);

    const pushToast = (tone: AdminToast['tone'], message: string) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    };

    const dismissToast = (id: string) => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
    };

    useEffect(() => {
        const controller = new AbortController();
        getAdminControls(controller.signal)
            .then((data) => {
                if (controller.signal.aborted) return;
                setSnapshot(data);
                setDrafts(buildDraftMap(data));
                setLoadError(null);
            })
            .catch((err) => {
                if (controller.signal.aborted) return;
                const classified = classifyAdminError(err);
                if (classified.kind === 'FORBIDDEN') {
                    onAccessDenied(classified);
                    return;
                }
                if (classified.kind !== 'UNAUTHENTICATED') {
                    setLoadError(classified);
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, [onAccessDenied]);

    const handleRefreshAll = async (forceReloadKey?: ControlKey) => {
        if (forceReloadKey) setReloadingKey(forceReloadKey);
        else setRefreshing(true);

        try {
            const latest = await getAdminControls();
            setSnapshot((previous) => {
                setDrafts((prevDrafts) => {
                    if (!prevDrafts || !previous) return buildDraftMap(latest);
                    const nextDrafts: ControlsDraftMap = { ...prevDrafts };
                    for (const key of CONTROL_ORDER) {
                        const dirty = isCardDirty(previous.controls[key], prevDrafts[key]);
                        if (key === forceReloadKey || !dirty) {
                            nextDrafts[key] = draftFromControl(latest.controls[key]);
                        }
                    }
                    return nextDrafts;
                });
                return latest;
            });
            setLoadError(null);
            if (forceReloadKey) {
                pushToast(
                    'success',
                    `Reloaded latest server settings for ${CONTROL_DESCRIPTORS[forceReloadKey].title}.`
                );
            }
        } catch (err) {
            const classified = classifyAdminError(err);
            if (classified.kind === 'FORBIDDEN') {
                onAccessDenied(classified);
                return;
            }
            if (classified.kind !== 'UNAUTHENTICATED') {
                if (!snapshot) setLoadError(classified);
                else pushToast('error', classified.message);
            }
        } finally {
            setRefreshing(false);
            setReloadingKey(null);
        }
    };

    const updateDraft = (key: ControlKey, patch: Partial<ControlDraft>) => {
        setDrafts((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                [key]: {
                    ...prev[key],
                    ...patch,
                    requestError: undefined,
                },
            };
        });
    };

    const handleResetCard = (key: ControlKey) => {
        if (!snapshot) return;
        setDrafts((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                [key]: draftFromControl(snapshot.controls[key]),
            };
        });
    };

    const handleRequestSave = (key: ControlKey) => {
        if (!snapshot || !drafts || savingLockRef.current) return;
        const control = snapshot.controls[key];
        const draft = drafts[key];
        const validation = validateControlSchedule(
            draft.mode,
            draft.openLocal,
            draft.closeLocal,
            snapshot.serverTime
        );
        if (!validation.valid) {
            pushToast('error', 'Fix the validation errors before saving changes.');
            return;
        }
        setPendingSave({
            key,
            draft,
            validation,
            previousControl: control,
        });
    };

    const handleConfirmSave = async () => {
        if (!pendingSave || !snapshot || savingLockRef.current) return;
        const { key, draft, validation, previousControl } = pendingSave;
        const descriptor = CONTROL_DESCRIPTORS[key];

        savingLockRef.current = true;
        setSavingKey(key);

        try {
            const result = await updateAdminControl(key, {
                mode: draft.mode,
                openAt: validation.openUtc,
                closeAt: validation.closeUtc,
                expectedVersion: previousControl.version,
            });

            setSnapshot((prev) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    serverTime: result.serverTime,
                    controls: {
                        ...prev.controls,
                        [key]: result.control,
                    },
                };
            });

            setDrafts((prev) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    [key]: draftFromControl(result.control),
                };
            });

            setPendingSave(null);
            pushToast(
                'success',
                `${descriptor.title} updated: ${CONTROL_MODE_LABELS[result.control.mode]} (${
                    result.control.effectiveOpen ? 'Open' : 'Closed'
                }).`
            );
        } catch (err) {
            const classified = classifyAdminError(err);
            setPendingSave(null);

            if (classified.kind === 'FORBIDDEN') {
                onAccessDenied(classified);
                return;
            }
            if (classified.kind === 'UNAUTHENTICATED') {
                return;
            }

            if (classified.kind === 'CONFLICT') {
                setDrafts((prev) => {
                    if (!prev) return prev;
                    return {
                        ...prev,
                        [key]: {
                            ...prev[key],
                            conflictMessage: classified.message,
                        },
                    };
                });
            } else {
                setDrafts((prev) => {
                    if (!prev) return prev;
                    return {
                        ...prev,
                        [key]: {
                            ...prev[key],
                            requestError: classified.message,
                        },
                    };
                });
            }

            pushToast('error', classified.message);
        } finally {
            savingLockRef.current = false;
            setSavingKey(null);
        }
    };

    if (loading) {
        return (
            <section aria-label="Loading form controls">
                <div className={styles.controlsGrid}>
                    {CONTROL_ORDER.map((key) => (
                        <div key={key} className={styles.skeletonCard} role="status" aria-busy="true">
                            <div className={styles.skeletonBar} style={{ width: '48%', height: '22px' }} />
                            <div className={styles.skeletonBar} style={{ width: '85%' }} />
                            <div className={styles.skeletonBar} style={{ width: '100%', height: '42px' }} />
                            <div className={styles.skeletonBar} style={{ width: '70%' }} />
                        </div>
                    ))}
                </div>
            </section>
        );
    }

    if (loadError || !snapshot || !drafts) {
        return (
            <section className={styles.noticeCard} aria-labelledby="controls-unavailable-title">
                <div className={styles.placeholderHeader}>
                    <h3 id="controls-unavailable-title">Form Controls Unavailable</h3>
                    <span className={styles.statusClosedPill}>Fail-Closed</span>
                </div>
                <div role="alert" className={styles.warningBanner}>
                    {loadError?.message ||
                        'Backend event controls are unavailable. Administrative mutations are disabled until live settings are loaded.'}
                </div>
                <p className={styles.placeholderCopy} style={{ marginTop: '0.9rem' }}>
                    Controls remain disabled without valid server state so stale browser data is never used as the source of truth.
                </p>
                <div className={styles.authActions}>
                    <button
                        type="button"
                        className={styles.primaryBtn}
                        onClick={() => {
                            setLoading(true);
                            void handleRefreshAll().finally(() => setLoading(false));
                        }}
                        disabled={refreshing}
                    >
                        {refreshing ? 'Retrying…' : 'Retry Loading Controls'}
                    </button>
                </div>
            </section>
        );
    }

    return (
        <section className={styles.controlsSection} aria-label="Event Form Controls">
            <ToastRegion toasts={toasts} onDismiss={dismissToast} />

            <div className={styles.controlsToolbar}>
                <div className={styles.toolbarMeta}>
                    <span className={styles.metaEyebrow}>Backend Authoritative Time</span>
                    <strong>{formatIstTimestamp(snapshot.serverTime)}</strong>
                    <small>Display timezone: {snapshot.displayTimezone || DISPLAY_TIMEZONE} (saved in UTC)</small>
                </div>

                <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => void handleRefreshAll()}
                    disabled={refreshing || savingKey !== null}
                >
                    {refreshing ? 'Refreshing…' : '↻ Refresh Controls'}
                </button>
            </div>

            <div className={styles.controlsGrid}>
                {CONTROL_ORDER.map((key) => {
                    const descriptor = CONTROL_DESCRIPTORS[key];
                    const control = snapshot.controls[key];
                    const draft = drafts[key];
                    const dirty = isCardDirty(control, draft);
                    const validation = validateControlSchedule(
                        draft.mode,
                        draft.openLocal,
                        draft.closeLocal,
                        snapshot.serverTime
                    );
                    const isSaving = savingKey === key;
                    const isReloading = reloadingKey === key;
                    const canClearSchedule = draft.openLocal.length > 0 || draft.closeLocal.length > 0;

                    return (
                        <article
                            key={key}
                            className={styles.controlCard}
                            aria-labelledby={`control-title-${key}`}
                        >
                            <div className={styles.controlCardHeader}>
                                <div>
                                    <h3 id={`control-title-${key}`}>{descriptor.title}</h3>
                                    <p className={styles.controlSubtitle}>{descriptor.subtitle}</p>
                                </div>

                                <div className={styles.statusPillGroup}>
                                    <span
                                        className={
                                            control.effectiveOpen
                                                ? styles.statusOpenPill
                                                : styles.statusClosedPill
                                        }
                                    >
                                        {control.effectiveOpen ? 'Effective: Open' : 'Effective: Closed'}
                                    </span>
                                    <span
                                        className={
                                            control.mode === 'SCHEDULED'
                                                ? styles.modeScheduledPill
                                                : control.mode === 'MANUAL_OPEN'
                                                ? styles.modeOpenPill
                                                : styles.modeClosedPill
                                        }
                                    >
                                        {CONTROL_MODE_LABELS[control.mode]}
                                    </span>
                                </div>
                            </div>

                            {draft.conflictMessage && (
                                <div role="alert" className={styles.conflictBanner}>
                                    <p>{draft.conflictMessage}</p>
                                    <button
                                        type="button"
                                        className={styles.secondaryBtn}
                                        onClick={() => void handleRefreshAll(key)}
                                        disabled={isReloading || isSaving}
                                    >
                                        {isReloading ? 'Reloading…' : 'Reload Latest Settings'}
                                    </button>
                                </div>
                            )}

                            {draft.requestError && (
                                <div role="alert" className={styles.errorBanner}>
                                    {draft.requestError}
                                </div>
                            )}

                            <fieldset className={styles.modeFieldset} disabled={isSaving || isReloading}>
                                <legend className={styles.fieldLegend}>Operating Mode</legend>
                                <div className={styles.modeGrid}>
                                    {(['MANUAL_OPEN', 'MANUAL_CLOSED', 'SCHEDULED'] as const).map(
                                        (modeOption) => {
                                            const active = draft.mode === modeOption;
                                            const activeClass =
                                                modeOption === 'MANUAL_OPEN'
                                                    ? styles.modeBtnOpen
                                                    : modeOption === 'MANUAL_CLOSED'
                                                    ? styles.modeBtnClosed
                                                    : styles.modeBtnScheduled;
                                            return (
                                                <label
                                                    key={modeOption}
                                                    className={`${styles.modeChoice} ${
                                                        active ? activeClass : ''
                                                    }`}
                                                >
                                                    <input
                                                        type="radio"
                                                        name={`mode-${key}`}
                                                        value={modeOption}
                                                        checked={active}
                                                        onChange={() =>
                                                            updateDraft(key, { mode: modeOption })
                                                        }
                                                    />
                                                    <span>{CONTROL_MODE_LABELS[modeOption]}</span>
                                                </label>
                                            );
                                        }
                                    )}
                                </div>
                                <p className={styles.precedenceNote}>
                                    {draft.mode === 'SCHEDULED'
                                        ? 'Scheduled mode: backend server time opens and closes this window using the UTC timestamps below.'
                                        : 'Manual override active: Manual Open and Manual Closed take precedence over any configured schedule.'}
                                </p>
                            </fieldset>

                            <div className={styles.scheduleBlock}>
                                <div className={styles.scheduleHeader}>
                                    <span className={styles.fieldLegend}>
                                        Schedule Window (Asia/Kolkata · IST)
                                    </span>
                                    {canClearSchedule && (
                                        <button
                                            type="button"
                                            className={styles.clearLinkBtn}
                                            onClick={() =>
                                                updateDraft(key, { openLocal: '', closeLocal: '' })
                                            }
                                            disabled={isSaving || isReloading}
                                        >
                                            Clear schedule
                                        </button>
                                    )}
                                </div>

                                <div className={styles.dateGrid}>
                                    <div className={styles.inputFieldGroup}>
                                        <label htmlFor={`open-${key}`}>
                                            Opening Date &amp; Time (IST)
                                            {draft.mode === 'SCHEDULED' && (
                                                <span className={styles.requiredMark}> *</span>
                                            )}
                                        </label>
                                        <input
                                            id={`open-${key}`}
                                            type="datetime-local"
                                            value={draft.openLocal}
                                            disabled={isSaving || isReloading}
                                            aria-invalid={Boolean(validation.openError)}
                                            aria-describedby={
                                                validation.openError ? `open-err-${key}` : undefined
                                            }
                                            onChange={(e) =>
                                                updateDraft(key, { openLocal: e.target.value })
                                            }
                                        />
                                        {validation.openError && (
                                            <p
                                                id={`open-err-${key}`}
                                                role="alert"
                                                className={styles.inlineError}
                                            >
                                                {validation.openError}
                                            </p>
                                        )}
                                    </div>

                                    <div className={styles.inputFieldGroup}>
                                        <label htmlFor={`close-${key}`}>
                                            Closing Date &amp; Time (IST)
                                            {draft.mode === 'SCHEDULED' && (
                                                <span className={styles.requiredMark}> *</span>
                                            )}
                                        </label>
                                        <input
                                            id={`close-${key}`}
                                            type="datetime-local"
                                            value={draft.closeLocal}
                                            disabled={isSaving || isReloading}
                                            aria-invalid={Boolean(validation.closeError)}
                                            aria-describedby={
                                                validation.closeError ? `close-err-${key}` : undefined
                                            }
                                            onChange={(e) =>
                                                updateDraft(key, { closeLocal: e.target.value })
                                            }
                                        />
                                        {validation.closeError && (
                                            <p
                                                id={`close-err-${key}`}
                                                role="alert"
                                                className={styles.inlineError}
                                            >
                                                {validation.closeError}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {validation.formError && (
                                    <p role="alert" className={styles.inlineError}>
                                        {validation.formError}
                                    </p>
                                )}

                                {validation.valid && (validation.openUtc || validation.closeUtc) && (
                                    <p className={styles.utcPreview}>
                                        UTC ISO: {validation.openUtc} → {validation.closeUtc}
                                    </p>
                                )}

                                {validation.pastNotice && (
                                    <div
                                        role="status"
                                        className={
                                            validation.pastNotice.tone === 'warning'
                                                ? styles.warningBanner
                                                : styles.infoBanner
                                        }
                                    >
                                        {validation.pastNotice.message}
                                    </div>
                                )}
                            </div>

                            <div className={styles.auditMetaBox}>
                                <div>
                                    <span>Last Updated</span>
                                    <strong>{formatIstTimestamp(control.updatedAt, 'Never updated')}</strong>
                                </div>
                                <div>
                                    <span>Changed By</span>
                                    <strong>
                                        {control.updatedBy
                                            ? control.updatedBy.fullName
                                                ? `${control.updatedBy.fullName} (${control.updatedBy.email})`
                                                : control.updatedBy.email
                                            : 'System default'}
                                    </strong>
                                </div>
                                <div>
                                    <span>Revision</span>
                                    <strong>v{control.version}</strong>
                                </div>
                            </div>

                            <div className={styles.controlCardFooter}>
                                <div className={styles.dirtyWrap}>
                                    {dirty && (
                                        <span className={styles.unsavedPill}>Unsaved changes</span>
                                    )}
                                </div>

                                <div className={styles.cardActionButtons}>
                                    <button
                                        type="button"
                                        className={styles.secondaryBtn}
                                        disabled={!dirty || isSaving || isReloading}
                                        onClick={() => handleResetCard(key)}
                                    >
                                        Reset Unsaved Changes
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.primaryBtn}
                                        disabled={
                                            !dirty ||
                                            !validation.valid ||
                                            isSaving ||
                                            isReloading ||
                                            savingKey !== null
                                        }
                                        onClick={() => handleRequestSave(key)}
                                    >
                                        {isSaving ? 'Saving…' : 'Save Changes'}
                                    </button>
                                </div>
                            </div>
                        </article>
                    );
                })}
            </div>

            <ConfirmDialog
                open={Boolean(pendingSave)}
                title="Confirm Event Control Update"
                controlName={pendingSave ? CONTROL_DESCRIPTORS[pendingSave.key].title : ''}
                previousSummary={
                    pendingSave ? formatStatusLabel(pendingSave.previousControl) : ''
                }
                nextSummary={
                    pendingSave ? formatNextStatusLabel(pendingSave.draft.mode) : ''
                }
                previousSchedule={
                    pendingSave
                        ? formatScheduleSummary(
                              pendingSave.previousControl.openAt,
                              pendingSave.previousControl.closeAt
                          )
                        : ''
                }
                nextSchedule={
                    pendingSave
                        ? formatScheduleSummary(
                              pendingSave.validation.openUtc,
                              pendingSave.validation.closeUtc
                          )
                        : ''
                }
                impactText={
                    pendingSave
                        ? CONTROL_DESCRIPTORS[pendingSave.key].impactByMode[pendingSave.draft.mode]
                        : ''
                }
                saving={savingKey !== null}
                onConfirm={() => void handleConfirmSave()}
                onCancel={() => {
                    if (savingKey === null) setPendingSave(null);
                }}
            />
        </section>
    );
}
