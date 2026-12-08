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
}
