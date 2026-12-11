import type { SVGProps } from 'react';

/**
 * The OwnHealth brand mark: our own heart outline, drawn in the current text colour. It is
 * the only hand-authored icon; every other icon comes from @ownhealth/icons (Phosphor).
 * Decorative and never a status indicator.
 */
export function BrandMark(props: Omit<SVGProps<SVGSVGElement>, 'children'>) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
    </svg>
  );
}
