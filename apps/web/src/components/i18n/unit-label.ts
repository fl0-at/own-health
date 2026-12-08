const KNOWN_UNITS = ['kg', 'lb', 'cm', 'ft_in', 'mmHg', 'bpm', 's'] as const;
type KnownUnit = (typeof KNOWN_UNITS)[number];

function isKnownUnit(unit: string): unit is KnownUnit {
  return (KNOWN_UNITS as readonly string[]).includes(unit);
}

/**
 * The display label of a unit: the catalogue's label for canonical and display
 * units, and a unit the user typed for a custom tracker exactly as typed.
 */
export function unitLabel(unit: string, t: (key: `units.${KnownUnit}.short`) => string): string {
  return isKnownUnit(unit) ? t(`units.${unit}.short`) : unit;
}
