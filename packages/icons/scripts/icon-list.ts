/**
 * The Phosphor icons the apps use (docs/design-system.md, "Icons"), by their Phosphor
 * file names. Regular is the base weight; Fill is copied only for icons that mark a
 * selected state (navigation, theme choice). Duotone and the other weights are never
 * used. Add a name here, then run `pnpm --filter @ownhealth/icons icons`.
 */
export const ICON_LIST = {
  archive: ['regular'],
  'arrow-right': ['regular'],
  'arrows-left-right': ['regular'],
  bed: ['regular'],
  'calendar-blank': ['regular'],
  'caret-down': ['regular'],
  'caret-right': ['regular'],
  'caret-up': ['regular'],
  'chart-line': ['regular'],
  'check-circle': ['regular'],
  cigarette: ['regular'],
  'circle-notch': ['regular'],
  coffee: ['regular'],
  'device-mobile': ['regular'],
  'gear-six': ['regular', 'fill'],
  globe: ['regular'],
  hash: ['regular'],
  heartbeat: ['regular'],
  info: ['regular'],
  'list-bullets': ['regular', 'fill'],
  'lock-simple': ['regular'],
  monitor: ['regular', 'fill'],
  moon: ['regular', 'fill'],
  'pencil-simple': ['regular'],
  plus: ['regular'],
  scales: ['regular'],
  'sign-out': ['regular'],
  smiley: ['regular'],
  'squares-four': ['regular', 'fill'],
  sun: ['regular', 'fill'],
  timer: ['regular'],
  translate: ['regular'],
  trash: ['regular'],
  tray: ['regular'],
  'warning-circle': ['regular'],
  x: ['regular'],
} as const satisfies Record<string, readonly ('regular' | 'fill')[]>;
