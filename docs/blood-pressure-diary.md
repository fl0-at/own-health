# Blood-pressure diary

The current OwnHealth release provides blood-pressure entry, history and a dashboard in the
web application. It records the values you enter; it does not interpret measurements,
provide medical advice or replace care from a health professional.

## Entering and managing readings

Enter systolic and diastolic pressure, and optionally pulse, measurement time, arm, posture
and a note. New measurement times are interpreted in this device's time zone, which the
form names ("Time in Europe/London (this device)."). A local time that is ambiguous or did
not occur during a daylight-saving clock change is rejected rather than guessed.

The server stores the resolved instant in UTC and retains the original time zone and offset.
History displays readings in the time zone chosen in **Settings**; a reading recorded in
another zone also shows its original zone and local time. Editing values, pulse, note,
arm or posture leaves the stored instant, original time zone and offset unchanged, even if
Settings or the device use a different time zone or the original local hour occurred twice.

To correct a measurement time, select **Correct measurement date and time** while editing.
The time is shown and read in the reading's original time zone, which the form names; an
explicit correction replaces the stored instant, original time zone and offset. Ambiguous
and nonexistent local times are still rejected. If another session changed the reading
first, the application reports the conflict instead of silently overwriting it.

If a create response is lost, the form keeps its values locked and retries the same
identifier and payload. If that identifier conflicts because the saved reading changed or
was deleted, use **Check saved reading** to compare the saved record with your inputs. You
can edit the saved reading with your retained values, or explicitly start a new reading
only when it represents a different measurement. An unavailable record may have been
deleted or be inaccessible; it does not prove that the earlier save failed. No new reading
is submitted automatically. Unsaved form state is lost if the page is reloaded or closed;
the web diary does not work offline.

Closing the entry panel keeps entered values for later. Editing another reading or choosing
**Cancel edit** while the form has unsaved values asks first; **Keep values** is the default
choice. Deleting a reading asks for confirmation and cannot be undone. A value at the
storage limit (1 or 999) is saved only after you confirm it; this is not a clinical warning.

If history cannot be loaded, the page says so and offers **Retry history**; it never shows a
failed load as an empty diary. If your session has expired, sign in again in a new tab and
retry; values entered in the form remain.

## Dashboard and charts

The Dashboard navigation opens an overview of all active trackers. Select **View Blood
pressure** on its summary card to open the blood-pressure dashboard. History remains the
cross-tracker log; the date range is shared by the overview, detail pages and History.

The dashboard uses inclusive local calendar dates in the time zone chosen in **Settings**
(shown in the top bar; select it to change the setting). Changing it never changes stored
readings. Open the date
range control in the top bar to choose a start and end date or one of the 7-, 14-, 30-, 90- or
365-day presets. A custom range can span at most 365 days. The dashboard, its charts and the
History page share the same range and time zone, which are shown under each page title. The
range resets to the last 14 days when the page is reloaded.

The summary cards report the latest reading in range (with pulse and time), exact
systolic/diastolic/pulse means with their sample counts, the reading count and the days
with readings out of the days in the range. Small trend graphics in the cards are
decorative; each has a text equivalent. Missing readings are not treated as zero. Each
blood-pressure bar reaches from the diastolic to the systolic value of one reading, or of
one day's averages; pulse is charted separately in bpm as a short tick per reading. Both
charts have one slot per local day of the selected range, including days without
readings, using the same daylight-saving-aware boundaries as the filter. A day's readings
stand side by side; when they do not fit, blood pressure shows one bar per day's average
and pulse ticks stand one above the other. Separate readings or days are not connected or
interpolated. The period means are lines that differ by pattern (systolic dashed,
diastolic dotted), as each chart's legend says, so colour is never needed to tell them
apart. Above each chart a line names the latest value exactly; point at, tap or use the
arrow keys on a mark to name that one instead.

For ranges with up to 1,000 readings, charts show individual readings. Larger ranges switch
to local-day, measurement-weighted means to keep the response bounded. Each daily mean stands in
the slot of its local date, which the chart readout and the data table name. The dashboard labels which
mode is shown. Expand the accessible data table to inspect the same raw readings or daily
means used by the chart, including sample counts for aggregated values.

## Privacy

The default deployment is reachable only from the machine running OwnHealth. The server
must read stored data to provide the diary and dashboard; self-hosting is not end-to-end
encryption. See the [threat model](threat-model.md) and [first-run guide](operations/first-run.md)
before deployment.
