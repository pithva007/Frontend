'use client';

import { useEffect, useRef } from 'react';
import styles from '@/app/mission-control-27/mission-control.module.scss';

export interface ConfirmDetailRow {
    label: string;
    value: string;
    highlight?: boolean;
}

interface ConfirmDialogProps {
    open: boolean;
    title: string;
    controlName: string;
    previousSummary?: string;
    nextSummary?: string;
    previousSchedule?: string;
    nextSchedule?: string;
    detailRows?: ConfirmDetailRow[];
    impactText: string;
    saving: boolean;
    confirmLabel?: string;
    savingLabel?: string;
    badgeText?: string;
    onConfirm: () => void;
    onCancel: () => void;
}

export default function ConfirmDialog({
    open,
    title,
    controlName,
    previousSummary = '',
    nextSummary = '',
    previousSchedule = '',
    nextSchedule = '',
    detailRows,
    impactText,
    saving,
    confirmLabel = 'Confirm Change',
    savingLabel = 'Saving Changes…',
    badgeText = 'Confirmation Required',
    onConfirm,
    onCancel,
}: ConfirmDialogProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (open) {
            if (!dialog.open) {
                dialog.showModal();
            }
        } else if (dialog.open) {
            dialog.close();
        }
    }, [open]);

    const rows: ConfirmDetailRow[] = detailRows ?? [
        { label: 'Previous Mode & Status', value: previousSummary },
        { label: 'New Mode & Status', value: nextSummary, highlight: true },
        { label: 'Previous Schedule (IST)', value: previousSchedule },
        { label: 'New Schedule (IST)', value: nextSchedule, highlight: true },
    ];

    return (
        <dialog
            ref={dialogRef}
            className={styles.confirmDialog}
            aria-labelledby="mc-confirm-title"
            aria-describedby="mc-confirm-impact"
            onCancel={(event) => {
                if (saving) {
                    event.preventDefault();
                    return;
                }
                onCancel();
            }}
        >
            {open && (
                <div className={styles.dialogBody}>
                    <div className={styles.dialogHeader}>
                        <span className={styles.checkpointBadge}>{badgeText}</span>
                        <h3 id="mc-confirm-title">{title}</h3>
                        <p className={styles.dialogControlName}>{controlName}</p>
                    </div>

                    <div className={styles.diffGrid}>
                        {rows.map((row) => (
                            <div
                                key={row.label}
                                className={row.highlight ? styles.diffBoxNext : styles.diffBox}
                            >
                                <span>{row.label}</span>
                                <strong>{row.value}</strong>
                            </div>
                        ))}
                    </div>

                    <div id="mc-confirm-impact" className={styles.impactBox}>
                        <span>Operational Impact</span>
                        <p>{impactText}</p>
                    </div>

                    <div className={styles.dialogActions}>
                        <button
                            type="button"
                            className={styles.secondaryBtn}
                            onClick={onCancel}
                            disabled={saving}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            className={styles.primaryBtn}
                            onClick={onConfirm}
                            disabled={saving}
                        >
                            {saving ? savingLabel : confirmLabel}
                        </button>
                    </div>
                </div>
            )}
        </dialog>
    );
}
