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

type PendingAction = Action & { trigger: HTMLButtonElement };

export function useActionConfirmation(readSession: () => string | null) {
  const [action, setAction] = useState<PendingAction | null>(null);
  const dismissConfirmation = () => setAction(null);

  function requestConfirmation(trigger: HTMLButtonElement, next: Action) {
    const session = readSession();
    setAction({
      ...next,
      trigger,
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
  action: PendingAction | null;
  onClose: () => void;
  confirmDisabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const trigger = action?.trigger;

  useEffect(() => {
    const element = dialog.current;
    if (!trigger || !element) return;

    // A pointer click in WebKit can leave focus on the page body.
    element.showModal();
    cancel.current?.focus();

    return () => {
      element.close();
      if (trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [trigger]);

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
