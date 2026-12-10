# Adding a language

Adding a language is a catalogue-only change ([ADR 0012](../adr/0012-localisation.md)). No
code, migration, configuration or deployment change is needed. The language appears in
the login picker and in Settings once the server starts with a valid catalogue.

## Steps

1. Choose the language-only tag (BCP 47 primary language subtag, lower case): `fr`, `pl`,
   `ru`. Regional tags such as `de-AT` are not accepted. Right-to-left languages are not
   supported yet.
2. Copy `packages/i18n/catalogues/en.json` to `packages/i18n/catalogues/<tag>.json` and
   set `$meta`:

   ```json
   "$meta": { "locale": "pl", "name": "Polski", "englishName": "Polish", "direction": "ltr" }
   ```

   `name` is the language's own name. The picker shows it with `lang="<tag>"`.

3. Translate every message. Keep each ICU argument (`{name}`), select, plural and tag
   (`<b>…</b>`) exactly as in English, including the argument kind (`{value}` cannot
   become `{value, number}`, a date cannot become a time) and every select case key
   (`yes` stays `yes`, also in nested selects). Translate only the text around them.
4. Give every plural exactly the CLDR categories of the language. For example:

   | Language | Categories                       |
   | -------- | -------------------------------- |
   | `en`     | one, other                       |
   | `de`     | one, other                       |
   | `pl`     | one, few, many, other            |
   | `ru`     | one, few, many, other            |
   | `ar`     | zero, one, two, few, many, other |

   Look the categories up in the
   [CLDR plural rules](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html).
   `=0`-style exact branches may be added in any language.

5. Write `packages/i18n/glossary/<tag>.md`, covering register (form of address), the
   fixed terms (diary, entry, tracker, reading, measurement units) and words to avoid.
   Follow `glossary/de.md` and the
   [copy guidelines](../design-system.md#copy-and-localisation).
6. Check that the bundled font covers the language's letters. Latin, Latin Extended,
   Cyrillic (with Cyrillic Extended) and Greek are bundled. For another script, or a
   letter outside these subsets, add the subset as described in
   [Font](../design-system.md#font) before shipping the language. Text the font does not
   cover falls back to a system font, which works but looks inconsistent.
7. Run the checks:

   ```bash
   pnpm --filter @ownhealth/i18n test:unit
   pnpm check
   ```

   They fail on missing or extra keys, ICU syntax, placeholder differences, missing or
   unused plural categories, a missing glossary, or the tag appearing in source code.
   `pnpm test:integration` also renders the login page and the dashboard in the new
   language (`test/browser/catalogues.spec.ts` loops over every catalogue on disk).

8. Have a native speaker review the catalogue and glossary. Check the main screens at
   320 px; translated text is often longer.

## What happens at run time

- Valid catalogues are offered automatically. Users who never chose a language and
  whose language was never inferred see it as soon as their browser prefers it.
- An invalid or unreadable catalogue is skipped and logged as `i18n.catalogue.skipped`
  with only its file name. The app keeps serving the other languages. Only an invalid or
  unreadable `en.json` stops the server.
- A missing message falls back to English at run time. CI rejects it before that.

## Changing or removing messages

- A new key goes into `en.json` first. Run `pnpm messages:types` to regenerate the key
  types, then add the translation to every other catalogue.
- When an English message changes meaning, update every translation in the same change.
- Removing a language means deleting its catalogue and glossary. Accounts that chose it
  fall back through the browser language to English. Their stored setting stays
  until the user chooses again.
