# German glossary (`de`)

Register and terms for the German catalogue. Read this before you translate or review
German messages. The rules in [the design-system copy guidelines](../../../docs/design-system.md#copy-and-localisation)
apply to every language.

## Register

- Use neutral wording wherever possible: infinitives ("Bitte erneut versuchen"),
  nouns ("Anmeldung erforderlich") and passive or impersonal forms.
- Where a direct address cannot be avoided, use **du** (lower case), never "Sie".
- No exclamation marks, no humour, no advice or medical judgement.
- "This does not mean your diary is empty" is "das bedeutet nicht, dass das Tagebuch
  leer ist", never "deshalb nicht leer" (which claims the diary is not empty).

## Terms

| English            | German                                  | Notes                                                  |
| ------------------ | --------------------------------------- | ------------------------------------------------------ |
| diary              | Tagebuch                                |                                                        |
| entry              | Eintrag                                 |                                                        |
| reading            | Messwert                                | A blood-pressure reading or other measurement.         |
| measurement        | Messwert                                |                                                        |
| tracker            | Tracker                                 | Kept in English; plural "Tracker".                     |
| built-in tracker   | vordefinierter Tracker                  |                                                        |
| blood pressure     | Blutdruck                               |                                                        |
| systolic/diastolic | systolisch/diastolisch                  |                                                        |
| pulse              | Puls                                    | Unit label "S/min" (Schläge pro Minute) for bpm.       |
| weight             | Gewicht                                 |                                                        |
| sleep duration     | Schlafdauer                             |                                                        |
| settings           | Einstellungen                           |                                                        |
| time zone          | Zeitzone                                |                                                        |
| sign in / sign out | anmelden / abmelden                     | Noun: Anmeldung / Abmeldung.                           |
| session            | Sitzung                                 |                                                        |
| e-mail address     | E-Mail-Adresse                          |                                                        |
| password           | Passwort                                |                                                        |
| export             | Export / exportieren                    |                                                        |
| report             | Bericht                                 |                                                        |
| unusual value      | ungewöhnlicher Wert                     | Never "falsch" or "gefährlich": values are not judged. |
| language           | Sprache                                 |                                                        |
| browser language   | Sprache des Browsers                    |                                                        |
| dashboard          | Übersicht                               | Also in running text ("Übersicht"), never "Dashboard". |
| history            | Verlauf                                 | The page. A chart trend is "Trend", not "Verlauf".     |
| date range         | Zeitraum                                |                                                        |
| observation        | Beobachtung                             | A value of a scalar tracker.                           |
| sample (count)     | Eintrag / Einträge                      | "n" of a mean; "Messwerte" for blood pressure.         |
| retrying…          | Wird wiederholt…                        |                                                        |
| half to even       | halbe Werte zur geraden Ziffer gerundet | Not "kaufmännisch" (that is half away from zero).      |

## Numbers and units

- Decimal comma, no thousands separators in input. Formatting comes from `Intl`, never
  from the catalogue.
- Unit symbols (kg, cm, mmHg, s) are not translated.
