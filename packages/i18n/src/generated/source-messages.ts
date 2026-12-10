// Generated from catalogues/en.json by `pnpm messages:types`. Do not edit.

export interface SourceMessages {
  readonly language: {
    readonly label: "Language";
    readonly browser: "Browser language";
    readonly help: "Used for menus, labels and messages. Measurements are always stored unchanged.";
    readonly source: {
      readonly default: "Not chosen yet: the language of your browser is used.";
      readonly inferred: "Taken from your browser at sign-in.";
      readonly user: "Chosen by you.";
    };
    readonly conflict: "Language: {language}";
  };
  readonly common: {
    readonly close: "Close";
    readonly dismiss: "Dismiss";
    readonly openSignIn: "Open sign in in a new tab";
    readonly sessionExpired: "Session expired";
    readonly unavailable: "Unavailable";
    readonly noActiveTrackers: "No active trackers";
    readonly decimalFormat: "Use the decimal separator of your language, without thousands separators.";
  };
  readonly shell: {
    readonly skipToContent: "Skip to content";
    readonly signedInAs: "Signed in as <identity>{email}</identity> ({name})";
    readonly signOut: "Sign out";
    readonly signOutFailed: "Sign-out failed. You are still signed in.";
    readonly addReading: "Add reading";
    readonly timeZoneChip: "<hidden>Display time zone: </hidden><name>{zone}</name><hidden> (change in Settings)</hidden>";
    readonly deviceTimeZone: "This device is in {deviceZone}. Dates and days are shown in {zone}, the zone in Settings; new entries record the device zone.";
    readonly theme: {
      readonly label: "Theme";
      readonly current: "Theme: {theme}";
      readonly system: "System theme";
      readonly light: "Light theme";
      readonly dark: "Dark theme";
    };
  };
  readonly nav: {
    readonly main: "Main";
    readonly dashboard: "Dashboard";
    readonly history: "History";
    readonly settings: "Settings";
  };
  readonly auth: {
    readonly tagline: "Your health. Your data.";
    readonly heading: "Sign in";
    readonly email: "E-mail";
    readonly password: "Password";
    readonly submit: "Sign in";
    readonly submitting: "Signing in…";
    readonly error: {
      readonly rateLimited: "Too many attempts. Please wait a minute and try again.";
      readonly failed: "Sign-in failed. Please try again.";
      readonly unreachable: "The server could not be reached. Nothing was sent or saved.";
    };
  };
  readonly notFound: {
    readonly heading: "Page not found";
    readonly home: "Go to the start page";
  };
  readonly trackerPage: {
    readonly archived: "Archived tracker: entries remain available for viewing.";
  };
  readonly range: {
    readonly active: "{context, select, dashboard {Tracker summaries from {span}, in {zone}.} history {Every reading from {span}, in {zone}.} historyBloodPressure {Every blood-pressure reading from {span}, in {zone}.} bloodPressure {Blood-pressure readings from {span}, in {zone}.} other {Observations from {span}, in {zone}.}}";
    readonly trigger: "<hidden>Date range: </hidden><label>{span}</label>";
    readonly title: "Date range";
    readonly hint: "{hasZone, select, yes {Calendar days in {zone} (from Settings), inclusive.} other {Calendar days in the settings time zone (from Settings), inclusive.}} The dashboard and history use the same range.";
    readonly presets: "Quick date ranges";
    readonly preset: "{days, plural, one {Last # day} other {Last # days}}";
    readonly from: "From";
    readonly through: "Through";
    readonly apply: "Apply range";
    readonly error: {
      readonly missingDates: "Choose both a start date and an end date.";
      readonly tooLarge: "Choose a date range of 365 days or fewer.";
      readonly order: "Choose a valid date range in chronological order.";
      readonly noTimeZone: "Settings could not be loaded, so no time zone is available for dates.";
    };
  };
  readonly setup: {
    readonly preparing: "Preparing your blood-pressure tracker…";
    readonly noActiveTrackers: "Archived entries remain available in History. Restore a tracker through the API before adding readings.";
    readonly notReadyTitle: "Blood-pressure setup is not ready";
    readonly notReady: "Blood-pressure setup is not ready.";
    readonly blocked: "Readings cannot be loaded or saved until setup succeeds.";
    readonly retry: "Retry setup";
  };
  readonly settingsUnavailable: {
    readonly title: "Settings unavailable";
    readonly body: "Display units and the time zone could not be loaded. No substitute values or days are shown.";
    readonly retry: "Retry settings";
  };
  readonly notice: {
    readonly currentValue: "Current saved value: <value>{systolic}/{diastolic}</value> mmHg, version {version}.";
    readonly loadSaved: "Load saved version";
  };
  readonly confirm: {
    readonly boundary: {
      readonly titleTracker: "Save a value outside the input bounds?";
      readonly titleStorage: "Save a value at the storage limit?";
      readonly tracker: "{tracker}: this value is outside the configured input bounds ({unitKind, select, seconds {{min} to {max} seconds} unit {{min} to {max} {unit}} other {{min} to {max}}}). This is not a clinical warning.";
      readonly noMinimum: "no minimum";
      readonly noMaximum: "no maximum";
      readonly storage: "One value is exactly at the database storage boundary (1 or 999). This is not a clinical warning.";
      readonly question: "Save the values exactly as entered?";
      readonly confirm: "Save exactly as entered";
      readonly cancel: "Review values";
    };
    readonly discard: {
      readonly titleEdit: "Discard your unsaved changes?";
      readonly titleNew: "Discard the unsaved reading?";
      readonly body: "{subject, select, edit {Your changes to the reading from {when} have not been saved.} other {The values you entered for a new reading have not been saved.}} {reason, select, edit {Editing this reading replaces them.} cancelEdit {Cancelling the edit discards them.} loadCurrent {Loading the saved version replaces them.} other {Switching tracker replaces them.}}";
      readonly confirm: "Discard values";
      readonly cancel: "Keep values";
    };
    readonly delete: {
      readonly title: "Delete this reading?";
      readonly summary: "<summary></summary>.";
      readonly summaryMeasured: "<summary></summary>, measured {when}.";
      readonly irreversible: "Deleting cannot be undone.";
      readonly confirm: "Delete reading";
      readonly cancel: "Keep reading";
    };
  };
  readonly entry: {
    readonly chooser: {
      readonly title: "Choose a tracker";
      readonly description: "Select the tracker for your reading.";
    };
    readonly sheet: {
      readonly edit: "Edit reading";
      readonly add: "Add {tracker}";
      readonly addBloodPressure: "Add a blood-pressure reading";
      readonly description: "Measurements are saved exactly as entered.";
      readonly changeTracker: "Change tracker";
    };
    readonly reconcile: {
      readonly recorded: "{hasZone, select, yes {{time} in {zone}; recorded} other {Recorded}} in {originalZone} (UTC offset {offset} min).";
      readonly compare: "Check the saved reading and compare it with your entered values before deciding whether they describe the same measurement.";
      readonly checking: "Checking…";
      readonly check: "Check saved reading";
      readonly saved: "Saved reading: {summary}, version {version}.";
      readonly arm: "Arm: {arm}.";
      readonly posture: "Posture: {posture}.";
      readonly note: "{hasNote, select, yes {Saved note: {note}} other {Saved note: none}}";
      readonly edit: "Edit saved reading";
      readonly unavailable: "No active saved reading is available for this identifier. It may have been deleted or may not be accessible, so a previous save cannot be ruled out.";
      readonly startNewHint: "Start a new reading only if these values describe a different measurement; otherwise you could create a duplicate.";
      readonly startNew: "Start a new reading with these values";
    };
    readonly row: {
      readonly pulse: "{value} bpm";
      readonly readingName: "{systolic}/{diastolic} mmHg from {when}";
      readonly entryName: "{tracker}, {summary} from {when}";
      readonly edit: "Edit<hidden> reading {name}</hidden>";
      readonly delete: "Delete<hidden> reading {name}</hidden>";
      readonly tracker: "{tracker}{archived, select, yes { · Archived} other {}}";
      readonly recordedIn: "Recorded in {zone}: {time} (UTC offset {offset} min)";
      readonly armLeft: "left arm";
      readonly armRight: "right arm";
      readonly postureSitting: "sitting";
      readonly postureStanding: "standing";
      readonly postureLying: "lying";
      readonly archived: "Archived tracker: entries remain visible, but cannot be edited or deleted until the tracker is restored.";
      readonly weightUnavailable: "Weight display units unavailable";
    };
    readonly scalar: {
      readonly hours: "Hours";
      readonly minutes: "Minutes (0–59)";
      readonly seconds: "Seconds (0–59)";
      readonly durationHint: "Whole hours and minutes are stored as integer seconds. Existing leftover seconds are preserved.";
      readonly value: "{kind, select, count {Count} other {{tracker}}}{hasUnit, select, yes { ({unit})} other {}}";
      readonly bounds: "Optional input bounds: {unitKind, select, seconds {{min} to {max} seconds} unit {{min} to {max} {unit}} other {{min} to {max}}}. Values outside these bounds need confirmation and are never changed.";
      readonly noMinimum: "no minimum";
      readonly noMaximum: "no maximum";
      readonly precision: "Values are saved exactly, without rounding. Configured display precision: {precision}.";
      readonly poundsEquivalent: "Enter weight in kg. Equivalent: {pounds} lb (one decimal, half to even).";
      readonly poundsInvalid: "Enter weight in kg. Enter a valid kg value to see its lb equivalent.";
    };
    readonly summary: {
      readonly bloodPressure: "{systolic}/{diastolic} mmHg{hasPulse, select, yes {, pulse {pulse} bpm} other {}}";
      readonly value: "{value}{hasUnit, select, yes { {unit}} other {}}";
      readonly count: "{hasUnit, select, yes {{count} {unit}} other {Count: {count}}}";
    };
    readonly form: {
      readonly measurement: "Measurement";
      readonly systolic: "Systolic (mmHg)";
      readonly diastolic: "Diastolic (mmHg)";
      readonly pulse: "Pulse (bpm, optional)";
      readonly correctTime: "Correct measurement date and time";
      readonly time: "Measurement date and time";
      readonly zoneOriginal: "Time in {zone} (original zone of this entry). {editingTime, select, yes {The correction is saved in this zone.} other {The original time and zone are preserved.}}";
      readonly zoneDevice: "Time in {zone} (this device).";
      readonly zoneLoading: "Reading this device's time zone…";
      readonly arm: "Arm (optional)";
      readonly posture: "Posture (optional)";
      readonly notRecorded: "Not recorded";
      readonly armLeft: "Left";
      readonly armRight: "Right";
      readonly postureSitting: "Sitting";
      readonly postureStanding: "Standing";
      readonly postureLying: "Lying";
      readonly note: "Note (optional)";
      readonly currentValue: "Current saved value: <value>{summary}</value>, version {version}.";
      readonly locked: "Inputs are locked so a retry uses the same identifier and unchanged values.";
      readonly saving: "Saving…";
      readonly retry: "Retry save";
      readonly saveChanges: "Save changes";
      readonly save: "Save reading";
      readonly cancelEdit: "Cancel edit";
    };
  };
  readonly dashboard: {
    readonly summaryHeading: "Summary";
    readonly chartsHeading: "Charts and recent readings";
    readonly loading: "Loading dashboard…";
    readonly unavailable: "Dashboard unavailable";
    readonly retry: "Retry dashboard";
    readonly notLoaded: "No figures are shown until the dashboard loads; this does not mean your diary is empty.";
    readonly todayIncomplete: "Today is incomplete. Counts and averages may change as readings are added.";
    readonly error: {
      readonly sessionExpired: "Your session expired. Sign in again to reload the dashboard.";
      readonly tooLarge: "Choose a date range of 365 days or fewer.";
      readonly invalidTimeZone: "The settings time zone could not be used. Choose another time zone in Settings.";
      readonly loadFailed: "The dashboard could not be loaded. Retry.";
      readonly unverified: "The dashboard response could not be verified. Retry.";
      readonly unreachable: "The server could not be reached. Dashboard data is unavailable.";
    };
    readonly kpi: {
      readonly latest: "Latest reading";
      readonly pair: "{systolic}/{diastolic}";
      readonly pulse: "Pulse {value} bpm";
      readonly pulseNotRecorded: "Pulse not recorded";
      readonly noReadings: "No readings in this range";
      readonly mean: "Period mean";
      readonly trend: "Trend of {mode, select, raw {{count, plural, one {# reading} other {# readings}}} other {{count, plural, one {# daily average} other {# daily averages}}}}: systolic from {systolicLow} to {systolicHigh} mmHg (round markers{systolicMean, select, yes {, dashed mean line} other {}}), diastolic from {diastolicLow} to {diastolicHigh} mmHg (square markers{diastolicMean, select, yes {, dotted mean line} other {}}).";
      readonly meanOf: "Mean of {count, plural, one {# reading} other {# readings}}";
      readonly pulseMean: "Pulse mean {value} bpm (n={count})";
      readonly noPulse: "No pulse readings";
      readonly readings: "Readings";
      readonly perDay: "Readings per day: at most {count}, on {date}. Days without readings are shown as baseline ticks.";
      readonly perDayNone: "Readings per day: no readings on any day of the range.";
      readonly readingsInRange: "{count, plural, one {Reading in this range} other {Readings in this range}}";
      readonly daysLogged: "Days logged";
      readonly daysOf: "of {count, plural, one {# day} other {# days}}";
      readonly days: "{logged, plural, one {# day} other {# days}} with readings and {missing, plural, one {# day} other {# days}} without. Longest stretch without readings: {gap, plural, one {# day} other {# days}}.";
      readonly daysHint: "Days with at least one reading";
    };
    readonly chart: {
      readonly statusRaw: "Individual readings";
      readonly statusDaily: "Daily averages";
      readonly pressureTitle: "Blood pressure";
      readonly pulseTitle: "Pulse";
      readonly descriptionRaw: "Individual readings. Points are not connected.";
      readonly descriptionDaily: "Daily averages are placed at the start of each local date. Each day is measurement-weighted; points are not connected.";
      readonly pressureDescriptionRaw: "A day's readings stand side by side, oldest first. Days without readings stay empty.";
      readonly pressureDescriptionDaily: "Each day's average is measurement-weighted. Days without readings stay empty.";
      readonly noPressure: "No blood-pressure readings in this range.";
      readonly pressureLabel: "Systolic and diastolic blood-pressure {mode, select, raw {readings} other {daily averages}} for {from} through {through}.";
      readonly pulseLabel: "Pulse {mode, select, raw {readings} other {daily averages}} for {from} through {through}.";
      readonly noPulse: "No pulse readings in this range.";
      readonly noPulseOptional: "No pulse readings in this range. Pulse is optional when you add a reading.";
    };
    readonly table: {
      readonly summary: "Accessible data table ({count, plural, one {# point} other {# points}})";
      readonly region: "Chart data";
      readonly rawCaption: "Individual blood-pressure readings in the selected range";
      readonly dailyCaption: "Daily measurement-weighted means in the selected range; sample counts are shown for each value.";
      readonly time: "Measurement time ({zone})";
      readonly date: "Local date ({zone})";
      readonly systolic: "Systolic (mmHg)";
      readonly diastolic: "Diastolic (mmHg)";
      readonly pulse: "Pulse (bpm)";
      readonly systolicMean: "Systolic mean (mmHg)";
      readonly diastolicMean: "Diastolic mean (mmHg)";
      readonly pulseMean: "Pulse mean (bpm)";
      readonly notRecorded: "Not recorded";
      readonly meanCell: "{value} (n={count})";
    };
  };
  readonly chart: {
    readonly legend: "Chart legend";
    readonly series: {
      readonly systolic: {
        readonly label: "Systolic";
        readonly marker: "filled triangles";
      };
      readonly diastolic: {
        readonly label: "Diastolic";
        readonly marker: "hollow circles";
      };
      readonly pulse: {
        readonly label: "Pulse";
        readonly marker: "filled diamonds";
      };
    };
    readonly legendSeries: "{series} <muted>({marker})</muted>";
    readonly legendMean: "Mean {value} {unit} <muted>(n={count}, {line, select, dashed {dashed line} other {dotted line}})</muted>";
    readonly measurementTime: "Measurement time";
    readonly valueWithUnit: "{value} {unit}";
    readonly scalar: {
      readonly statusRaw: "Individual observations";
      readonly statusDaily: "Daily means";
      readonly statusTotals: "Daily totals";
      readonly descriptionPoints: "Points are not connected. The axis spans the selected range.";
      readonly descriptionTotals: "Bars show observed daily totals. No entries is not an observed zero.";
      readonly legendSeries: "{name}: {marker, select, numeric {filled diamonds} count {solid bars, hollow circle at observed zero} other {outlined bars, square at observed zero}} ({unit}).";
      readonly legendMean: "Dashed period mean: {value} {unit}; {pounds, select, yes {stored kg sum} other {sum}} {sum} / {count, plural, one {# sample} other {# samples}} (measurement-weighted).";
      readonly legendMissingGap: "No entries: gap. Observed zero: baseline marker.";
      readonly legendMissingZero: "No entries: zero-height placeholder by explicit policy, not an observation. Observed zero: baseline marker.";
      readonly label: "{name} {numeric, select, yes {points} other {daily totals}} in {unit}. View data table for exact values.";
      readonly unitSeconds: "seconds";
      readonly unitCount: "count";
      readonly unitValue: "value";
      readonly noEntries: "No entries";
      readonly tooltip: "{date}: {observed, select, yes {{withUnit, select, yes {{value} {unit}} other {{value}}}} other {No entries}}; {samples, plural, one {# sample} other {# samples}}{exact, select, storedKg {; stored kg {exactValue}} seconds {; exact {exactValue} seconds} yes {; exact {exactValue}} other {}}";
    };
    readonly bars: {
      readonly keyReadings: "Each bar is one reading: top systolic, bottom diastolic.";
      readonly keyDays: "Each bar is one day's average: top systolic, bottom diastolic.";
      readonly meanSystolic: "Systolic mean {value} {unit} <muted>(n={count}, dashed line)</muted>";
      readonly meanDiastolic: "Diastolic mean {value} {unit} <muted>(n={count}, dotted line)</muted>";
      readonly outlinedReading: "Outlined bar: diastolic is equal to or above systolic in this reading.";
      readonly outlinedDay: "Outlined bar: the diastolic average is equal to or above the systolic average on this day.";
      readonly dailyFallback: "This width cannot show every reading side by side, so each bar is one day's average. Every reading is in the data table.";
      readonly latest: "Latest";
      readonly selected: "Selected";
      readonly readoutReading: "{time} · <value>{systolic}/{diastolic}</value> {unit}{hasPulse, select, yes { · pulse {pulse} {pulseUnit}} other {}}";
      readonly readoutDay: "{date} · <value>{systolic}/{diastolic}</value> {unit} · {count, plural, one {# reading} other {# readings}}";
      readonly hint: "Arrow keys move between bars. Every value is in the data table.";
    };
  };
  readonly recent: {
    readonly title: "Recent readings";
    readonly subtitle: "Newest first, in the selected range.";
    readonly viewAll: "View all readings";
    readonly unavailable: "Recent readings unavailable";
    readonly retry: "Retry recent readings";
    readonly retrying: "Retrying…";
    readonly notLoaded: "No readings are shown because loading failed; this does not mean your diary is empty.";
    readonly loading: "Loading recent readings…";
    readonly empty: "Nothing recorded in this range yet.";
  };
  readonly trackerViews: {
    readonly noObservations: "No observations";
    readonly unavailable: "Diary unavailable";
    readonly retry: "Retry diary";
    readonly notLoaded: "No figures are shown because loading failed; this does not mean your diary is empty.";
    readonly loadingTitle: "Loading diary";
    readonly loadingBody: "Loading summaries for the selected range.";
    readonly error: {
      readonly sessionExpired: "Your session expired. Sign in again to reload your diary.";
      readonly tooLarge: "Choose a range of 365 days or fewer.";
      readonly loadFailed: "The diary data could not be loaded. Retry.";
      readonly unreachable: "The server could not be reached or its response could not be verified. Retry.";
    };
    readonly overview: {
      readonly empty: "There are no active trackers to show. Archived entries remain available in History.";
      readonly viewHistory: "View History";
      readonly total: "Total in this range";
      readonly latest: "Latest in this range";
      readonly entries: "{count, plural, one {# entry} other {# entries}}";
      readonly view: "View {name}";
    };
    readonly detail: {
      readonly emptyTitle: "No observations in this range";
      readonly empty: "Nothing has been recorded for this tracker in the selected range.";
      readonly latest: "Latest observation";
      readonly total: "Total";
      readonly entries: "Entries";
      readonly entriesHint: "Entries in this range";
      readonly meanOf: "Mean of {count, plural, one {# observation} other {# observations}}; rounded to {places, plural, one {# decimal place} other {# decimal places}}.";
      readonly exactMean: "{pounds, select, yes {Stored kg mean:} other {Exact mean:}} sum {sum} / count {count}";
      readonly minMax: "Minimum / maximum";
      readonly range: "{min} / {max}";
    };
    readonly table: {
      readonly summary: "View data table";
      readonly region: "{name} data table";
      readonly caption: "{name}: {mode, select, raw {Individual observations} other {Daily aggregates}} in {zone}";
      readonly measured: "Measured";
      readonly date: "Local date";
      readonly valueMean: "Mean";
      readonly valueDuration: "Duration (hours, minutes, seconds)";
      readonly valuePlain: "Value";
      readonly valueUnit: "{kind, select, mean {Mean ({unit})} duration {Duration (hours, minutes, seconds) ({unit})} other {Value ({unit})}}";
      readonly samples: "Samples";
      readonly observation: "Observation";
      readonly observed: "Observed";
      readonly exact: "{kind, select, storedKg {Stored kg: {value}} seconds {Exact: {value} seconds} other {Exact: {value}}}";
    };
  };
  readonly format: {
    readonly duration: "{withSeconds, select, yes {{hours} h {minutes} min {seconds} s} other {{hours} h {minutes} min}}";
  };
  readonly errors: {
    readonly invalid_request: "The request is malformed.";
    readonly unsupported_media_type: "The request body must be application/json.";
    readonly payload_too_large: "The request body is too large.";
    readonly unauthenticated: "Authentication is required.";
    readonly invalid_credentials: "E-mail or password is incorrect.";
    readonly forbidden_origin: "The request origin is not allowed.";
    readonly rate_limited: "Too many attempts. Try again later.";
    readonly not_found: "The requested resource was not found.";
    readonly tracker_not_initialized: "The blood-pressure tracker is not initialized.";
    readonly version_conflict: "This reading changed in another session. Review the current version.";
    readonly entry_id_conflict: "This entry identifier was already used for different data.";
    readonly mutation_id_conflict: "This mutation identifier was already used for different data.";
    readonly tracker_id_conflict: "This tracker identifier or built-in tracker was already used.";
    readonly unusual_value_confirmation_required: "This value is outside the configured bounds. Confirm it to save unchanged.";
    readonly ambiguous_local_time: "This local time occurs twice. Choose an unambiguous time.";
    readonly nonexistent_local_time: "This local time does not exist because of a clock change.";
    readonly invalid_time_zone: "The time zone is invalid or unsupported.";
    readonly unsupported_locale: "This language is not available.";
    readonly date_range_too_large: "The selected date range exceeds the supported limit.";
    readonly internal_error: "An unexpected error occurred.";
    readonly service_unavailable: "The service is temporarily unavailable.";
    readonly unknown: "The request could not be completed. Retry.";
  };
  readonly trackers: {
    readonly blood_pressure: {
      readonly name: "Blood pressure";
    };
    readonly cigarettes: {
      readonly name: "Cigarettes";
    };
    readonly weight: {
      readonly name: "Weight";
    };
    readonly sleep_duration: {
      readonly name: "Sleep duration";
    };
    readonly coffee: {
      readonly name: "Coffee";
    };
  };
  readonly units: {
    readonly kg: {
      readonly short: "kg";
    };
    readonly lb: {
      readonly short: "lb";
    };
    readonly cm: {
      readonly short: "cm";
    };
    readonly ft_in: {
      readonly short: "ft/in";
    };
    readonly mmHg: {
      readonly short: "mmHg";
    };
    readonly bpm: {
      readonly short: "bpm";
    };
    readonly s: {
      readonly short: "s";
    };
  };
  readonly diary: {
    readonly time: {
      readonly ambiguous: "That local time occurs twice when clocks change. Choose a different time.";
      readonly nonexistent: "That local time did not occur when clocks changed. Choose a different time.";
      readonly invalidZone: "The time zone could not be used. Check the time zone in Settings and on this device, then try again.";
    };
    readonly sessionExpired: "Your session expired. The entered values are still here; sign in again and retry.";
    readonly dateRangeTooLarge: "The selected date range is too large.";
    readonly history: {
      readonly sessionExpired: "Your session expired. Sign in again in a new tab, then retry.";
      readonly failed: "History could not be loaded. Retry.";
      readonly invalid: "History could not be read because the server returned an invalid response.";
      readonly unreachable: "The server could not be reached. History is not shown as empty.";
    };
    readonly archivedReadOnly: "Archived tracker entries are read-only. Restore the tracker before editing or deleting its entries.";
    readonly trackerUnavailable: "That tracker is not available. Refresh tracker setup.";
    readonly bloodPressure: {
      readonly notReady: "Blood-pressure setup is still in progress.";
      readonly notInitialized: "The blood-pressure tracker is not ready yet. Retry setup.";
      readonly setupFailed: "Blood-pressure setup failed. Retry.";
      readonly setupUnreachable: "The server could not be reached. Retry blood-pressure setup.";
      readonly invalidValues: "Enter whole-number blood-pressure values within the storage limits.";
    };
    readonly tracker: {
      readonly notReady: "Tracker setup is still in progress.";
      readonly notInitialized: "The tracker is not ready yet. Retry setup.";
      readonly setupFailed: "Tracker setup failed. Retry.";
      readonly setupUnreachable: "The server could not be reached. Retry tracker setup.";
    };
    readonly validation: {
      readonly numeric: "Enter a plain decimal with at most six fractional digits and twelve integer digits.";
      readonly count: "Enter a whole-number count between 0 and 2147483647.";
      readonly duration: "Enter whole hours, minutes from 0 to 59, and seconds from 0 to 59, totalling at most 2147483647 seconds.";
    };
    readonly mutation: {
      readonly locked: "Another mutation for this reading is pending. Resolve it before continuing.";
      readonly versionConflict: "This reading changed in another session. Your proposed edit is preserved below.";
      readonly needsReview: "The save outcome needs review. Check the saved reading before continuing.";
      readonly saved: "Reading saved.";
      readonly createSessionExpired: "Your session expired. The entered values are still here.";
      readonly createFailed: "The reading was not saved. Your entered values are still here.";
      readonly createUncertain: "The save outcome is uncertain. Retry with the unchanged values.";
      readonly createUncertainNetwork: "The save outcome is uncertain. Retry with the unchanged values to avoid duplicates.";
      readonly updated: "Reading updated.";
      readonly updateConflict: "This reading changed in another session. Your proposed edit is preserved.";
      readonly updateSessionExpired: "Your session expired. The proposed edit is still here.";
      readonly updateFailed: "The reading was not updated. Your proposed edit is still here.";
      readonly updateUnverified: "The server response could not be verified. Reload history before continuing.";
      readonly updateUncertain: "The update outcome is uncertain. Your proposed edit is preserved; retry safely.";
      readonly noPendingSave: "There is no pending save to reconcile.";
      readonly checkFailed: "The saved reading could not be checked. Retry.";
      readonly checkUnverified: "The saved reading could not be verified. Retry.";
      readonly checkUnreachable: "The server could not be reached. The pending save is still locked.";
      readonly reconciledEdit: "Saved reading loaded for editing. Your entered values remain; its measurement time is unchanged unless you correct it.";
      readonly reconciledNew: "No new reading has been saved. Review the retained values before saving.";
      readonly deleted: "Reading deleted.";
      readonly deleteConflict: "This reading changed in another session. Load its current version before retrying.";
      readonly deleteFailed: "The reading was not deleted. Retry.";
      readonly deleteUncertain: "The delete outcome is uncertain. Retry the same version; deletion is safe to repeat.";
    };
  };
  readonly history: {
    readonly loading: "Loading readings…";
    readonly moreFailed: "More readings could not be loaded";
    readonly unavailable: "History unavailable";
    readonly retrying: "Retrying…";
    readonly retry: "Retry history";
    readonly partialHint: "The readings below loaded correctly; Retry history loads the next page.";
    readonly failedHint: "No readings are shown because loading failed; this does not mean your diary is empty.";
    readonly empty: "No readings in this range";
    readonly emptyHint: "Choose a longer date range, or use Add reading to record one.";
    readonly title: "Reading history";
    readonly subtitle: "Newest measurement first, within the selected date range. Each reading is kept individually.";
    readonly refresh: "Refresh";
    readonly tracker: "Tracker";
    readonly allTrackers: "All trackers";
    readonly trackerUnavailable: "Tracker unavailable";
    readonly trackerUnavailableHint: "This entry cannot be displayed. Refresh tracker setup.";
    readonly loadingMore: "Loading…";
    readonly loadMore: "Load more";
  };
  readonly settings: {
    readonly subtitle: "Display preferences and optional profile data.";
    readonly appearance: {
      readonly title: "Appearance";
      readonly help: "Applies at once and is stored only on this device.";
    };
    readonly retry: "Retry";
    readonly retrying: "Retrying…";
    readonly conflict: {
      readonly title: "Values changed in another window";
      readonly useCurrent: "Use current values";
      readonly apply: "Apply my changes on top";
      readonly body: "Nothing has been overwritten. Only your changed fields will be applied to the current version.";
      readonly yours: "Your values";
      readonly current: "Current values";
    };
    readonly timeZone: {
      readonly label: "Time zone";
      readonly help: "Dashboards, charts, history and date ranges use this zone for times and calendar days. New entries record this device's zone. Changing it never changes stored entries.";
      readonly useDevice: "Use this device's zone ({zone})";
    };
    readonly units: {
      readonly title: "Display and units";
      readonly weightLabel: "Weight unit";
      readonly weightHelp: "Changes how weight readings are shown. Readings are stored in kilograms.";
      readonly heightLabel: "Height unit";
      readonly heightHelp: "Changes how height is entered and shown on this page.";
      readonly current: "Current units: {source}.";
      readonly sourceUser: "chosen by you";
      readonly sourceInferred: "detected";
      readonly sourceDefault: "default";
      readonly detect: "Detect from this browser";
      readonly detected: "Detected: {weight} and {height}. Review and save to apply.";
      readonly notDetected: "No explicit browser region was found. Units have not changed.";
      readonly summary: "Weight: {weight}; height: {height}; time zone: {zone}; source: {source}";
      readonly notSaved: "Settings not saved";
      readonly save: "Save display and units";
    };
    readonly status: {
      readonly saved: "Saved";
      readonly currentLoaded: "Current values loaded";
      readonly unsaved: "Unsaved changes";
      readonly saving: "Saving…";
    };
    readonly error: {
      readonly sessionExpired: "Your session has expired. Sign in in another tab, then retry.";
      readonly requestFailed: "The request failed. Your typed values have been kept; retry when ready.";
      readonly invalidTimeZone: "The server does not recognise this time zone. Nothing was saved; choose another time zone.";
      readonly conflictUnreadable: "The conflict response could not be read. Retry your save.";
      readonly unconfirmed: "The save could not be confirmed. Your typed values have been kept. Retry to check the current version.";
      readonly loadFailed: "Settings could not be loaded. No default units have been substituted.";
      readonly profileLoadFailed: "Profile could not be loaded. This is not an empty profile.";
      readonly notLoaded: "Settings have not loaded.";
    };
    readonly profile: {
      readonly title: "Profile";
      readonly intro: "Optional health data. No calculations are made from these values.";
      readonly errorsLabel: "Review profile errors";
      readonly reviewHeight: "Review the height";
      readonly heightCm: "Height (cm, optional)";
      readonly heightFeet: "Height (feet, optional)";
      readonly inches: "Inches (0–11.9)";
      readonly heightHelp: "Height is stored in centimetres. Inches are shown with one decimal. Leave height empty for Not specified.";
      readonly sexLabel: "Sex (medical context)";
      readonly sexHelp: "Never used in calculations. It will appear in a report only when you choose to include it.";
      readonly sexUnspecified: "Not specified";
      readonly sexFemale: "Female";
      readonly sexMale: "Male";
      readonly sexDiverse: "Diverse";
      readonly sexPreferNotToSay: "Prefer not to say";
      readonly notSaved: "Profile not saved";
      readonly unavailable: "Profile unavailable";
      readonly save: "Save profile";
      readonly heightInvalidCm: "Enter a positive height in cm with at most three decimal places.";
      readonly heightInvalidFeetInches: "Enter whole feet and inches from 0 to 11.9 with at most one decimal place.";
      readonly heightOutOfRange: "Height must be positive and less than 1000 cm.";
      readonly reviewPrevious: "Review the height in its previous unit before changing its display.";
      readonly summary: "Height: {height}; sex: {sex}";
      readonly heightNone: "Not specified";
      readonly heightCmValue: "{cm} cm";
      readonly heightFeetValue: "{feet} ft {inches} in";
      readonly clearTitle: "Clear profile values?";
      readonly clearBody: "The selected height or sex will be removed from your profile. Earlier backups may still contain them.";
      readonly clearConfirm: "Clear values";
      readonly keepEditing: "Keep editing";
      readonly unusualTitle: "Save a height outside the input bounds?";
      readonly unusualBody: "This height is outside the non-clinical input bounds of {min}–{max} cm. It will not be changed.";
      readonly unusualConfirm: "Save height";
      readonly unusualCancel: "Review height";
    };
    readonly page: {
      readonly unsavedWarning: "Leaving this page with unsaved edits discards them without a warning.";
      readonly unavailable: "Settings unavailable";
    };
  };
}
