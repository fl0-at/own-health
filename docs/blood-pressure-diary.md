# Blood-pressure diary

The current OwnHealth release provides blood-pressure entry, history and a dashboard in the
web application. It records the values you enter; it does not interpret measurements,
provide medical advice or replace care from a health professional.

## Entering and managing readings

Enter systolic and diastolic pressure, and optionally pulse, measurement time, arm, posture
and a note. Measurement times are interpreted in the browser's detected time zone. A local
time that is ambiguous or did not occur during a daylight-saving clock change is rejected
rather than guessed.

The server stores the resolved instant in UTC and retains the original time zone and offset.
History displays readings in the browser's current time zone. You can edit or delete a
reading; if another session changed it first, the application reports the conflict instead
of silently overwriting the newer version.

## Dashboard and charts

The dashboard uses inclusive local calendar dates in the browser's time zone. Choose a
start and end date or use the 7-, 30-, 90- or 365-day presets. A custom range can span at
most 365 days. The selected range and time zone are shown with the results.

The summary reports reading count, days with readings, exact systolic/diastolic/pulse means
and the latest reading in range. Missing readings are not treated as zero. Chart points are
not connected or interpolated. Systolic and diastolic pressure share an mmHg chart; pulse,
when present, is charted separately in bpm.

For ranges with up to 1,000 readings, charts show individual readings. Larger ranges switch
to local-day, measurement-weighted means to keep the response bounded. The dashboard labels
which mode is shown. Expand the accessible data table to inspect the same raw readings or
daily means used by the chart, including sample counts for aggregated values.

## Privacy

The default deployment is reachable only from the machine running OwnHealth. The server
must read stored data to provide the diary and dashboard; self-hosting is not end-to-end
encryption. See the [threat model](threat-model.md) and [first-run guide](operations/first-run.md)
before deployment.
