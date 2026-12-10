import type { BuiltinTrackerKey } from '@ownhealth/domain';

type BuiltinNameKey = `trackers.${BuiltinTrackerKey}.name`;

/**
 * A tracker's display name: the name the user stored, or for a built-in
 * tracker without one, its name in the UI language. Both server and client
 * components pass their own translator.
 */
export function trackerDisplayName(
  tracker: { readonly name: string | null; readonly builtinKey: BuiltinTrackerKey | null },
  t: (key: BuiltinNameKey) => string,
): string {
  if (tracker.name !== null) return tracker.name;
  if (tracker.builtinKey === null) {
    throw new TypeError('A custom tracker always has a stored name.');
  }
  return t(`trackers.${tracker.builtinKey}.name`);
}
