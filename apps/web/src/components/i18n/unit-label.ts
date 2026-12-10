const KNOWN_UNITS = ['kg', 'lb', 'cm', 'ft_in', 'mmHg', 'bpm', 's'] as const;
type KnownUnit = (typeof KNOWN_UNITS)[number];

function isKnownUnit(unit: string): unit is KnownUnit {
  return (KNOWN_UNITS as readonly string[]).includes(unit);
}

/**
 * Where a unit comes from: `'application'` for units the application defines (Settings
 * units, the blood-pressure units), or the tracker that stores it.
 */
export type UnitOrigin = 'application' | { readonly builtinKey: string | null };

/**
 * The display label of a unit. Units the application defines, including those of
 * built-in trackers, use the catalogue's label; a custom tracker's unit is shown exactly
 * as the user typed it, even when it matches a known unit ("bpm" stays "bpm").
 */
export function unitLabel(
  unit: string,
  origin: UnitOrigin,
  t: (key: `units.${KnownUnit}.short`) => string,
): string {
  const translated = origin === 'application' || origin.builtinKey !== null;
  return translated && isKnownUnit(unit) ? t(`units.${unit}.short`) : unit;
}
