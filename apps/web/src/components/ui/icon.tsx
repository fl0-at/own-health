import { iconSize } from '@ownhealth/design-tokens';
import { ICON_VIEW_BOX, type FillIconData, type IconData } from '@ownhealth/icons';
import type { SVGProps } from 'react';

type SvgProps = Omit<SVGProps<SVGSVGElement>, 'children' | 'viewBox' | 'fill'>;

type IconProps = SvgProps & {
  /** sm 16 (with small text), md 20 (with body text), lg 24 (alone), xl 32 (empty states). */
  readonly size?: keyof typeof iconSize;
} & (
    | { readonly icon: IconData; readonly weight?: 'regular' }
    /** Fill marks a selected state only, and never alone (docs/design-system.md). */
    | { readonly icon: FillIconData; readonly weight: 'regular' | 'fill' }
  );

/**
 * A Phosphor icon from @ownhealth/icons, imported by name (`import { sun } from
 * '@ownhealth/icons'`) so that bundles carry only the icons they use. Drawn inline in the
 * current text colour; no context or state, so Server and Client Components render it
 * alike, and no request. Icons are decorative: the control or text around one carries the
 * meaning, and an icon-only control has an accessible name from the catalogue.
 */
export function Icon({ icon, weight = 'regular', size = 'md', ...props }: IconProps) {
  const pixels = iconSize[size];
  return (
    <svg
      width={pixels}
      height={pixels}
      viewBox={ICON_VIEW_BOX}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d={weight === 'fill' && icon.fill !== undefined ? icon.fill : icon.regular} />
    </svg>
  );
}
