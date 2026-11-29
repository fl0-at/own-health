import type { ReactNode } from 'react';

import styles from './state-panel.module.css';

export type StatePanelTone = 'neutral' | 'error';

export interface StatePanelProps {
  /** `error` for failures (role="alert"); `neutral` for empty and informational states. */
  readonly tone?: StatePanelTone | undefined;
  readonly title: string;
  readonly children?: ReactNode;
  /** Buttons or links that resolve the state (Retry, sign in). */
  readonly actions?: ReactNode;
  readonly icon?: ReactNode;
  readonly testId?: string | undefined;
  readonly className?: string | undefined;
}

/**
 * StatePanel: the designed empty, error, expired-session and setup states.
 * The title states what happened in words; the tone only adds an outline
 * style and an icon, so no state depends on colour. An error panel always
 * says that nothing is shown because loading failed, so a failure never
 * reads as an empty diary.
 */
export function StatePanel({
  tone = 'neutral',
  title,
  children,
  actions,
  icon,
  testId,
  className,
}: StatePanelProps) {
  const classes = [styles.panel, tone === 'error' ? styles.error : styles.neutral, className]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} role={tone === 'error' ? 'alert' : undefined} data-testid={testId}>
      {icon ? <div className={styles.icon}>{icon}</div> : null}
      <div className={styles.content}>
        <p className={styles.title}>{title}</p>
        {children ? <div className={styles.body}>{children}</div> : null}
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
    </div>
  );
}
