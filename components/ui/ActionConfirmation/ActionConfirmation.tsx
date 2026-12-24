"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./ActionConfirmation.module.scss";

interface Action {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}

export function useActionConfirmation(readSession: () => string | null) {
  const [action, setAction] = useState<Action | null>(null);
  const dismissConfirmation = () => setAction(null);

  function requestConfirmation(next: Action) {
    const session = readSession();
    setAction({
      ...next,
      onConfirm: () => {
        if (session && session === readSession()) next.onConfirm();
      },
    });
  }

  return { requestConfirmation, dismissConfirmation, confirmationProps: { action, onClose: dismissConfirmation } };
}

export default function ActionConfirmation({
  action,
  onClose,
  confirmDisabled = false,
}: {
  action: Action | null;
  onClose: () => void;
  confirmDisabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const isOpen = Boolean(action);

  useEffect(() => {
    const element = dialog.current;
    if (!isOpen || !element) return;

    const previouslyFocused = document.activeElement;
    element.showModal();
    cancel.current?.focus();

    return () => {
      element.close();
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
    >
      {action && (
        <>
          <h2 id={titleId}>{action.title}</h2>
          <p id={descriptionId}>{action.description}</p>
          <div className={styles.actions}>
            <button ref={cancel} type="button" onClick={onClose}>Go back</button>
            <button
              type="button"
              disabled={confirmDisabled}
              className={action.destructive ? styles.destructive : styles.primary}
              onClick={() => {
                onClose();
                action.onConfirm();
              }}
            >
              {action.confirmLabel}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
