/**
 * Platform-neutral icon data (docs/ui-rework.md, "Icons"). Each icon is one SVG path per
 * weight on a 256 × 256 view box, filled with the current text colour, and its own named
 * export so that bundles carry only the icons they use. Regular is the base weight; Fill
 * exists only for icons that mark a selected state and is never the only sign of it.
 * Icons are decorative: the control or text around them carries the meaning.
 */
export * from './generated/icons';

export const ICON_VIEW_BOX = '0 0 256 256';

export interface IconData {
  readonly regular: string;
  readonly fill?: string;
}

/** An icon that has a Fill weight, for selected states. */
export interface FillIconData extends IconData {
  readonly fill: string;
}
