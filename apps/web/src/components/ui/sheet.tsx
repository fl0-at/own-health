'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { x } from '@ownhealth/icons';

import { Icon } from './icon';

interface SheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly titleId: string;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string | undefined;
}

/**
 * Sheet: a modal panel built on the native `<dialog>` element. It slides in
 * from the right on wide screens and rises from the bottom on phones (CSS).
 * The browser provides the focus trap, Escape handling, inert background and
 * focus return, so no script injects styles (CSP) and no library is needed.
 *
 * Closing a sheet never discards what it contains; the owner decides that.
 */
export function Sheet({
  open,
  onClose,
  titleId,
  title,
  description,
  children,
  className,
}: SheetProps) {
  const t = useTranslations();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
      // Start at the first field rather than the Close button when one is marked.
      dialog.querySelector<HTMLElement>('[data-autofocus]:not(:disabled)')?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={className ? `sheet ${className}` : 'sheet'}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click on the backdrop targets the dialog element itself.
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="sheet-panel">
        <header className="sheet-header">
          <div>
            <h2 id={titleId} className="sheet-title">
              {title}
            </h2>
            {description ? <p className="sheet-description">{description}</p> : null}
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label={t('common.close')}
            onClick={onClose}
          >
            <Icon icon={x} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </dialog>
  );
}
