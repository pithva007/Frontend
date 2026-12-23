'use client';

import styles from '@/app/mission-control-27/mission-control.module.scss';

export interface AdminToast {
    id: string;
    tone: 'success' | 'error';
    message: string;
}

interface ToastRegionProps {
    toasts: AdminToast[];
    onDismiss: (id: string) => void;
}

export default function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
    if (toasts.length === 0) return null;

    return (
        <div className={styles.toastStack} aria-label="Notifications">
            {toasts.map((toast) => (
                <div
                    key={toast.id}
                    role={toast.tone === 'error' ? 'alert' : 'status'}
                    className={
                        toast.tone === 'success' ? styles.toastSuccess : styles.toastError
                    }
                >
                    <span>{toast.message}</span>
                    <button
                        type="button"
                        className={styles.toastClose}
                        aria-label="Dismiss notification"
                        onClick={() => onDismiss(toast.id)}
                    >
                        ✕
                    </button>
                </div>
            ))}
        </div>
    );
}
