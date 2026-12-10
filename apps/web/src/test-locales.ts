/**
 * The pseudo-locale and the plural test locale exist for automated tests only.
 * `OWNHEALTH_TEST_LOCALES=1` enables them; the container image refuses the flag at
 * build time (next.config.ts) and at start-up (server/i18n/catalogues.ts).
 * Deliberately not `server-only`: next.config.ts imports it.
 */
export class TestLocalesRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TestLocalesRefused';
  }
}

export function testLocalesEnabled(
  value: string | undefined,
  options: { readonly imageBuild: boolean },
): boolean {
  if (value === undefined || value === '') return false;
  if (value !== '1') throw new TestLocalesRefused('OWNHEALTH_TEST_LOCALES must be 1 or unset.');
  if (options.imageBuild) {
    throw new TestLocalesRefused('OWNHEALTH_TEST_LOCALES is not allowed in the container image.');
  }
  return true;
}
