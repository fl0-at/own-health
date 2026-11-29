'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import styles from './confirm-dialog.module.css';

export interface ConfirmOptions {
  readonly title: string;
  readonly body: ReactNode;
  /** Names the action itself ("Delete reading"), never a bare "OK". */
  readonly confirmLabel: string;
  /** The safe choice; it receives the initial focus. */
  readonly cancelLabel: string;
  /** Marks an action that loses data. The label must already say so. */
  readonly destructive?: boolean | undefined;
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

/** Asks the user to confirm an action; resolves `false` on cancel or Escape. */
export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) {
    throw new Error('useConfirm must be used inside <ConfirmProvider>.');
  }
  return confirm;
}

interface ConfirmDialogProps {
  readonly options: ConfirmOptions | null;
  readonly onSettle: (confirmed: boolean) => void;
}

/**
 * ConfirmDialog: an accessible replacement for `window.confirm`, built on a
 * native modal `<dialog role="alertdialog">`. The browser traps focus, makes
 * the page inert, cancels on Escape and returns focus to the control that
 * opened it. The safe choice is focused first, so Enter never confirms a
 * destructive action by accident.
 */
export function ConfirmDialog({ options, onSettle }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (options && !dialog.open) {
      dialog.returnValue = '';
      dialog.showModal();
      cancelRef.current?.focus();
    } else if (!options && dialog.open) {
      dialog.close();
    }
  }, [options]);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onClose={(event) => {
        if (options) {
          onSettle(event.currentTarget.returnValue === 'confirm');
        }
      }}
    >
      {options ? (
        <form method="dialog" className={styles.panel}>
          <h2 id={titleId} className={styles.title}>
            {options.title}
          </h2>
          <div id={bodyId} className={styles.body}>
            {options.body}
          </div>
          <div className={styles.actions}>
            <button ref={cancelRef} className="button button-secondary" value="cancel">
              {options.cancelLabel}
            </button>
            <button
              className={options.destructive ? 'button button-danger' : 'button'}
              value="confirm"
            >
              {options.confirmLabel}
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}

/** Provides `useConfirm()` and renders the single shared ConfirmDialog. */
export function ConfirmProvider({ children }: { readonly children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((confirmed: boolean) => void) | null>(null);

  const confirm = useCallback<Confirm>((next) => {
    // A newer question supersedes an unanswered one, which counts as cancelled.
    resolver.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setOptions(next);
    });
  }, []);

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolver.current;
    resolver.current = null;
    setOptions(null);
    resolve?.(confirmed);
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <ConfirmDialog options={options} onSettle={settle} />
    </ConfirmContext.Provider>
  );
}
