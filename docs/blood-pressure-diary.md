# Blood-pressure diary

The current OwnHealth release provides blood-pressure entry, history and a dashboard in the
web application. It records the values you enter; it does not interpret measurements,
provide medical advice or replace care from a health professional.

## Entering and managing readings

Enter systolic and diastolic pressure, and optionally pulse, measurement time, arm, posture
and a note. New measurement times are interpreted in the browser time zone detected when
the page loads. A local time that is ambiguous or did not occur during a daylight-saving
clock change is rejected rather than guessed.

The server stores the resolved instant in UTC and retains the original time zone and offset.
History displays readings in the detected browser time zone. Editing values, pulse, note,
arm or posture leaves the stored instant, original time zone and offset unchanged, even if
the browser displays a different time zone or the original local hour occurred twice.

To correct a measurement time, select **Correct measurement date and time** while editing.
The displayed browser time zone identifies how the new local time is interpreted; an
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

## Dashboard and charts

The dashboard uses inclusive local calendar dates in the browser's time zone. Choose a
start and end date or use the 7-, 30-, 90- or 365-day presets. A custom range can span at
most 365 days. The selected range and time zone are shown with the results.

The summary reports reading count, days with readings, exact systolic/diastolic/pulse means
and the latest reading in range. Missing readings are not treated as zero. Chart points are
not connected or interpolated. Systolic and diastolic pressure share an mmHg chart; pulse,
when present, is charted separately in bpm. Both horizontal axes cover the entire selected
local-date range, including dates without readings, using the same daylight-saving-aware
boundaries as the filter.

For ranges with up to 1,000 readings, charts show individual readings. Larger ranges switch
to local-day, measurement-weighted means to keep the response bounded. Individual points
retain their actual measurement instants; each daily mean is placed at the start of its local
date, which is identified in the chart tooltip and data table. The dashboard labels which
mode is shown. Expand the accessible data table to inspect the same raw readings or daily
means used by the chart, including sample counts for aggregated values.

## Privacy

The default deployment is reachable only from the machine running OwnHealth. The server
must read stored data to provide the diary and dashboard; self-hosting is not end-to-end
encryption. See the [threat model](threat-model.md) and [first-run guide](operations/first-run.md)
before deployment.
