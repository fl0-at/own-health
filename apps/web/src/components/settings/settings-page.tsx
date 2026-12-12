'use client';

import { ProfileSchema, SettingsSchema, type Profile, type Settings } from '@ownhealth/contracts';
import {
  centimetresToFeetInches,
  feetInchesToCentimetres,
  formatExactDecimal,
  formatFixedDecimal,
  groupTimeZonesByRegion,
  inferRegionalUnits,
  isOutsideInputBounds,
  parseLocalizedDecimal,
  relocalizeDecimalInput,
  sameTimeZone,
  type HeightUnit,
} from '@ownhealth/domain';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import type { Loaded } from '@/settings-data';
import type { ThemePreference } from '@/theme-cookie';
import { useFormatters, useMessageText } from '../i18n/formatters';
import { writeLocaleCookie } from '../i18n/i18n-provider';
import type { LanguageOption } from '../i18n/language-select';
import { unitLabel } from '../i18n/unit-label';
import { uiMessage, type MessageKey, type UiMessage } from '../i18n/ui-message';
import { useDisplay } from '../shell/display-provider';
import { ThemeChoice } from '../theme-control';
import { warningCircle } from '@ownhealth/icons';

import { Icon } from '../ui/icon';
import { StatePanel } from '../ui/state-panel';
import { useConfirm } from '../ui/confirm-dialog';
import { readResource, ResourceFailure } from './resource';
import { useSettings } from './settings-provider';
import { useVersionedResource } from './use-versioned-resource';
import styles from './settings-form.module.css';

function Failure({
  title,
  error,
  expired,
  retry,
  loading = false,
}: {
  readonly title: string;
  readonly error: UiMessage;
  readonly expired: boolean;
  readonly retry: () => void;
  readonly loading?: boolean;
}) {
  const t = useTranslations();
  const message = useMessageText();
  return (
    <StatePanel
      tone="error"
      title={expired ? t('common.sessionExpired') : title}
      actions={
        <>
          <button
            className="button button-secondary"
            type="button"
            disabled={loading}
            onClick={retry}
          >
            {loading ? t('settings.retrying') : t('settings.retry')}
          </button>
          {expired ? (
            <a href="/login" target="_blank" rel="noreferrer">
              {t('common.openSignIn')}
            </a>
          ) : null}
        </>
      }
    >
      <p>{message(error)}</p>
    </StatePanel>
  );
}

function Choices<T extends string>({
  id,
  label,
  value,
  options,
  help,
  disabled,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: T;
  readonly options: readonly { value: T; label: string }[];
  readonly help?: string;
  readonly disabled: boolean;
  readonly onChange: (value: T) => void;
}) {
  return (
    <div>
      <fieldset
        className={styles.choices}
        disabled={disabled}
        aria-describedby={help ? `${id}-help` : undefined}
      >
        <legend>{label}</legend>
        {options.map((option) => (
          <label className={styles.choice} key={option.value}>
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      {help ? (
        <p className="field-hint" id={`${id}-help`}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

function Conflict({
  mine,
  current,
  useCurrent,
  apply,
  saving,
}: {
  readonly mine: ReactNode;
  readonly current: ReactNode;
  readonly useCurrent: () => void;
  readonly apply: () => void;
  readonly saving: boolean;
}) {
  const t = useTranslations();
  return (
    <StatePanel
      title={t('settings.conflict.title')}
      tone="error"
      testId="settings-conflict"
      actions={
        <div className={styles.actions}>
          <button
            className="button button-secondary"
            type="button"
            disabled={saving}
            onClick={useCurrent}
          >
            {t('settings.conflict.useCurrent')}
          </button>
          <button className="button" type="button" disabled={saving} onClick={apply}>
            {t('settings.conflict.apply')}
          </button>
        </div>
      }
    >
      <p>{t('settings.conflict.body')}</p>
      <div className={styles.comparison}>
        <div>
          <h3>{t('settings.conflict.yours')}</h3>
          {mine}
        </div>
        <div>
          <h3>{t('settings.conflict.current')}</h3>
          {current}
        </div>
      </div>
    </StatePanel>
  );
}

const HEIGHT_UNITS = ['cm', 'ft_in'] as const;
const WEIGHT_UNITS = ['kg', 'lb'] as const;
const SEX_OPTIONS = {
  '': 'settings.profile.sexUnspecified',
  female: 'settings.profile.sexFemale',
  male: 'settings.profile.sexMale',
  diverse: 'settings.profile.sexDiverse',
  prefer_not_to_say: 'settings.profile.sexPreferNotToSay',
} as const satisfies Record<string, MessageKey>;
type SexDraft = keyof typeof SEX_OPTIONS;
type UnitsChanges = Partial<Pick<Settings, 'weightUnit' | 'heightUnit' | 'timeZone' | 'locale'>> & {
  localeSource?: 'default';
};
/** The outcome of "Detect from this browser", shown until the next save. */
type Detection =
  | null
  | { readonly found: true; readonly weightUnit: 'kg' | 'lb'; readonly heightUnit: HeightUnit }
  | { readonly found: false };

const UNITS_SOURCE = {
  user: 'settings.units.sourceUser',
  inferred: 'settings.units.sourceInferred',
  default: 'settings.units.sourceDefault',
} as const satisfies Record<Settings['unitsSource'], MessageKey>;
/** The language select's value: a tag chosen by the user, or '' to follow the browser. */
function languageChoice(value: Pick<Settings, 'locale' | 'localeSource'>): string {
  return value.localeSource === 'user' ? value.locale : '';
}

function LanguageField({
  languages,
  value,
  saved,
  disabled,
  onChange,
}: {
  readonly languages: readonly LanguageOption[];
  readonly value: string;
  readonly saved: Settings;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}) {
  const t = useTranslations();
  const offered = languages.some((language) => language.tag === value) || value === '';
  return (
    <div className="field">
      <label htmlFor="settings-language">{t('language.label')}</label>
      <select
        id="settings-language"
        className="select"
        value={value}
        disabled={disabled}
        aria-describedby="settings-language-help settings-language-source"
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t('language.browser')}</option>
        {languages.map((language) => (
          <option key={language.tag} value={language.tag} lang={language.tag}>
            {language.name}
          </option>
        ))}
        {offered ? null : (
          <option value={value} lang={value}>
            {value}
          </option>
        )}
      </select>
      <p className="field-hint" id="settings-language-help">
        {t('language.help')}
      </p>
      <p className="field-hint" id="settings-language-source">
        {saved.localeSource === 'user'
          ? t('language.source.user')
          : saved.localeSource === 'inferred'
            ? t('language.source.inferred')
            : t('language.source.default')}
      </p>
    </div>
  );
}
type ProfileChanges = Partial<Pick<Profile, 'heightCm' | 'sex'>>;

function TimeZoneField({
  zones,
  value,
  saved,
  disabled,
  onChange,
}: {
  readonly zones: readonly string[];
  readonly value: string;
  readonly saved: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}) {
  const t = useTranslations();
  const { deviceTimeZone } = useDisplay();
  const groups = useMemo(() => groupTimeZonesByRegion(zones, saved, value), [zones, saved, value]);
  // Browsers often report an old alias (Asia/Calcutta); offer the listed name of that zone.
  const deviceChoice = useMemo(
    () =>
      deviceTimeZone
        ? (zones.find((zone) => zone === deviceTimeZone) ??
          zones.find((zone) => sameTimeZone(zone, deviceTimeZone)) ??
          null)
        : null,
    [zones, deviceTimeZone],
  );
  return (
    <div className="field">
      <label htmlFor="settings-time-zone">{t('settings.timeZone.label')}</label>
      <select
        id="settings-time-zone"
        className="select"
        value={value}
        disabled={disabled}
        aria-describedby="settings-time-zone-help"
        onChange={(event) => onChange(event.target.value)}
      >
        {groups.map((group) => (
          <optgroup key={group.region} label={group.region}>
            {group.zones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <p className="field-hint" id="settings-time-zone-help">
        {t('settings.timeZone.help')}
      </p>
      {deviceChoice ? (
        <button
          className="button button-secondary"
          type="button"
          disabled={disabled || value === deviceChoice}
          onClick={() => onChange(deviceChoice)}
        >
          {t('settings.timeZone.useDevice', { zone: deviceChoice })}
        </button>
      ) : null}
    </div>
  );
}
function UnitsForm({
  initial,
  zones,
  languages,
}: {
  readonly initial: Settings;
  readonly zones: readonly string[];
  readonly languages: readonly LanguageOption[];
}) {
  const { update } = useSettings();
  const t = useTranslations();
  const message = useMessageText();
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [language, setLanguage] = useState(() => languageChoice(initial));
  const [detection, setDetection] = useState<Detection>(null);
  const appliedLanguage = useRef(languageChoice(initial));
  const resource = useVersionedResource<Settings, UnitsChanges>(
    initial,
    '/api/v1/settings',
    SettingsSchema,
    (baseVersion, changes) => ({ schemaVersion: 2, mode: 'user', baseVersion, changes }),
    (value) => {
      update(value);
      setDraft(value);
      setLanguage(languageChoice(value));
      setDetection(null);
      if (languageChoice(value) !== appliedLanguage.current) {
        appliedLanguage.current = languageChoice(value);
        // A changed account choice also applies to this device's signed-out pages; saving
        // only units or the zone leaves a language picked on the login page alone.
        if (value.localeSource !== 'inferred') writeLocaleCookie(languageChoice(value) || null);
        router.refresh();
      }
    },
    (value, changes) =>
      (!('weightUnit' in changes || 'heightUnit' in changes) || value.unitsSource === 'user') &&
      (!('locale' in changes) || value.localeSource === 'user'),
  );
  const unitChanges = {
    ...(draft.weightUnit !== resource.saved.weightUnit ? { weightUnit: draft.weightUnit } : {}),
    ...(draft.heightUnit !== resource.saved.heightUnit ? { heightUnit: draft.heightUnit } : {}),
  };
  const confirmsDetection = detection?.found === true;
  const saveChanges: UnitsChanges = {
    ...(Object.keys(unitChanges).length || !confirmsDetection
      ? unitChanges
      : { weightUnit: draft.weightUnit, heightUnit: draft.heightUnit }),
    ...(draft.timeZone !== resource.saved.timeZone ? { timeZone: draft.timeZone } : {}),
    ...(language === languageChoice(resource.saved)
      ? {}
      : language === ''
        ? { localeSource: 'default' as const }
        : { locale: language }),
  };
  const dirty = Object.keys(saveChanges).length > 0;
  const languageName = (choice: string) =>
    choice === ''
      ? t('language.browser')
      : (languages.find((option) => option.tag === choice)?.name ?? choice);
  const unitsText = (value: Settings, choice: string) => (
    <>
      <p>
        {t('settings.units.summary', {
          weight: unitLabel(value.weightUnit, 'application', t),
          height: unitLabel(value.heightUnit, 'application', t),
          zone: value.timeZone,
          source: t(UNITS_SOURCE[value.unitsSource]),
        })}
      </p>
      <p>{t('language.conflict', { language: languageName(choice) })}</p>
    </>
  );
  const unitOptions = <U extends string>(values: readonly U[]) =>
    values.map((value) => ({ value, label: unitLabel(value, 'application', t) }));
  return (
    <form
      className={styles.form}
      aria-labelledby="units-title"
      onSubmit={(event) => {
        event.preventDefault();
        void resource.submit(saveChanges);
      }}
    >
      <h2 id="units-title">{t('settings.units.title')}</h2>
      <Choices
        id="weight-unit"
        label={t('settings.units.weightLabel')}
        value={draft.weightUnit}
        options={unitOptions(WEIGHT_UNITS)}
        disabled={resource.saving || resource.conflict !== null}
        help={t('settings.units.weightHelp')}
        onChange={(weightUnit) => {
          setDraft({ ...draft, weightUnit });
          resource.edited();
        }}
      />
      <Choices
        id="height-unit"
        label={t('settings.units.heightLabel')}
        value={draft.heightUnit}
        options={unitOptions(HEIGHT_UNITS)}
        disabled={resource.saving || resource.conflict !== null}
        help={t('settings.units.heightHelp')}
        onChange={(heightUnit) => {
          setDraft({ ...draft, heightUnit });
          resource.edited();
        }}
      />
      <p>{t('settings.units.current', { source: t(UNITS_SOURCE[resource.saved.unitsSource]) })}</p>
      <button
        className="button button-secondary"
        type="button"
        disabled={resource.saving || resource.conflict !== null}
        onClick={() => {
          const units = inferRegionalUnits(navigator.languages);
          setDetection(units ? { found: true, ...units } : { found: false });
          if (units) setDraft({ ...draft, ...units });
          resource.edited();
        }}
      >
        {t('settings.units.detect')}
      </button>
      <p role="status">
        {detection === null
          ? null
          : detection.found
            ? t('settings.units.detected', {
                weight: unitLabel(detection.weightUnit, 'application', t),
                height: unitLabel(detection.heightUnit, 'application', t),
              })
            : t('settings.units.notDetected')}
      </p>
      <LanguageField
        languages={languages}
        value={language}
        saved={resource.saved}
        disabled={resource.saving || resource.conflict !== null}
        onChange={(next) => {
          setLanguage(next);
          resource.edited();
        }}
      />
      <TimeZoneField
        zones={zones}
        value={draft.timeZone}
        saved={resource.saved.timeZone}
        disabled={resource.saving || resource.conflict !== null}
        onChange={(timeZone) => {
          setDraft({ ...draft, timeZone });
          resource.edited();
        }}
      />
      {resource.conflict ? (
        <Conflict
          mine={unitsText(
            {
              ...draft,
              unitsSource:
                'weightUnit' in saveChanges || 'heightUnit' in saveChanges
                  ? 'user'
                  : draft.unitsSource,
            },
            language,
          )}
          current={unitsText(resource.conflict, languageChoice(resource.conflict))}
          useCurrent={resource.useCurrent}
          apply={() => void resource.apply()}
          saving={resource.saving}
        />
      ) : null}
      {resource.error ? (
        <Failure
          title={t('settings.units.notSaved')}
          error={resource.error}
          expired={resource.expired}
          retry={() => void resource.submit(saveChanges)}
          loading={resource.saving}
        />
      ) : null}
      <p role="status">
        {resource.status
          ? message(uiMessage(resource.status))
          : dirty
            ? t('settings.status.unsaved')
            : null}
      </p>
      <button
        className="button"
        type="submit"
        disabled={!dirty || resource.saving || resource.conflict !== null}
      >
        {resource.saving ? t('settings.status.saving') : t('settings.units.save')}
      </button>
    </form>
  );
}

interface HeightDraft {
  unit: HeightUnit;
  cm: string;
  feet: string;
  inches: string;
  preservedCm: string | null | undefined;
  /** The language the text was typed or prefilled in; it is always read in it. */
  locale: string;
}

/** Prefills the height fields in the language's number format. */
function heightDraft(heightCm: string | null, unit: HeightUnit, locale: string): HeightDraft {
  const imperial = heightCm ? centimetresToFeetInches(heightCm) : null;
  return {
    unit,
    cm: heightCm ? formatExactDecimal(heightCm, locale) : '',
    preservedCm: heightCm,
    feet: imperial?.feet ?? '',
    // Inches always carry one decimal ("7.0"), which is fixed-point, not canonical.
    inches: imperial ? formatFixedDecimal(imperial.inches, locale) : '',
    locale,
  };
}

/** Rewrites typed decimals into a new UI language with the same digits (feet are integers). */
function relocalizeHeight(draft: HeightDraft, locale: string): HeightDraft {
  return {
    ...draft,
    cm: relocalizeDecimalInput(draft.cm, draft.locale, locale),
    inches: relocalizeDecimalInput(draft.inches, draft.locale, locale),
    locale,
  };
}

type HeightRead =
  | { readonly ok: true; readonly cm: string | null }
  | { readonly ok: false; readonly error: MessageKey };

/** Reads a typed decimal strictly: the language's separator, no grouping or inner spaces. */
function readDecimal(text: string, locale: string, invalid: MessageKey) {
  const parsed = text !== '' ? parseLocalizedDecimal(text, locale) : null;
  if (parsed?.ok) return { ok: true as const, value: parsed.value };
  return {
    ok: false as const,
    error: parsed?.error === 'not_a_decimal' ? ('common.decimalFormat' as const) : invalid,
  };
}

function readHeight(typed: HeightDraft): HeightRead {
  if (typed.preservedCm !== undefined) return { ok: true, cm: typed.preservedCm };
  const { locale } = typed;
  // Surrounding spaces are ignored; spaces inside a number are still rejected.
  const draft = {
    ...typed,
    cm: typed.cm.trim(),
    feet: typed.feet.trim(),
    inches: typed.inches.trim(),
  };
  const outOfRange = { ok: false, error: 'settings.profile.heightOutOfRange' } as const;
  if (draft.unit === 'cm') {
    if (draft.cm === '') return { ok: true, cm: null };
    const parsed = readDecimal(draft.cm, locale, 'settings.profile.heightInvalidCm');
    if (!parsed.ok) return parsed;
    if (!ProfileSchema.shape.heightCm.safeParse(parsed.value).success)
      return { ok: false, error: 'settings.profile.heightInvalidCm' };
    return { ok: true, cm: parsed.value };
  }
  if (draft.feet === '' && draft.inches === '') return { ok: true, cm: null };
  const inches = readDecimal(draft.inches, locale, 'settings.profile.heightInvalidFeetInches');
  if (!inches.ok) return inches;
  let cm: string;
  try {
    cm = feetInchesToCentimetres(draft.feet, inches.value);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return { ok: false, error: 'settings.profile.heightInvalidFeetInches' };
  }
  return ProfileSchema.shape.heightCm.safeParse(cm).success ? { ok: true, cm } : outOfRange;
}

function ProfileForm({
  initial,
  unit,
  onSaved,
}: {
  readonly initial: Profile;
  readonly unit: HeightUnit;
  readonly onSaved: (value: Profile) => void;
}) {
  const confirm = useConfirm();
  const t = useTranslations();
  const fmt = useFormatters();
  const message = useMessageText();
  const locale = fmt.locale;
  const [height, setHeight] = useState(() => heightDraft(initial.heightCm, unit, locale));
  if (height.locale !== locale) setHeight(relocalizeHeight(height, locale));
  const [sex, setSex] = useState<SexDraft>(initial.sex ?? '');
  const [heightChanged, setHeightChanged] = useState(false);
  const [seenUnit, setSeenUnit] = useState(unit);
  const [fieldError, setFieldError] = useState<MessageKey | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const confirmedUnusual = useRef(false);
  const resource = useVersionedResource<Profile, ProfileChanges>(
    initial,
    '/api/v1/profile',
    ProfileSchema,
    (baseVersion, changes) => ({
      schemaVersion: 1,
      baseVersion,
      changes,
      confirmUnusualValue: confirmedUnusual.current,
    }),
    (value) => {
      setHeight(heightDraft(value.heightCm, unit, locale));
      setSeenUnit(unit);
      setHeightChanged(false);
      setSex(value.sex ?? '');
      setFieldError(null);
      onSaved(value);
    },
  );
  useEffect(() => {
    if (unit === seenUnit) return;
    const read = heightChanged
      ? readHeight(height)
      : ({ ok: true, cm: resource.saved.heightCm } as const);
    if (!read.ok) {
      setFieldError('settings.profile.reviewPrevious');
      return;
    }
    setHeight(heightDraft(read.cm, unit, locale));
    setSeenUnit(unit);
    setFieldError(null);
  }, [height, heightChanged, locale, resource.saved.heightCm, seenUnit, unit]);
  const dirty = heightChanged || sex !== (resource.saved.sex ?? '');
  const submit = async () => {
    let heightCm = resource.saved.heightCm;
    if (heightChanged) {
      const read = readHeight(height);
      if (!read.ok) {
        setFieldError(read.error);
        requestAnimationFrame(() => summaryRef.current?.focus());
        return;
      }
      heightCm = read.cm;
    }
    setFieldError(null);
    const changes: ProfileChanges = {
      ...(heightChanged && heightCm !== resource.saved.heightCm ? { heightCm } : {}),
      ...(sex !== (resource.saved.sex ?? '') ? { sex: sex === '' ? null : sex } : {}),
    };
    if (!Object.keys(changes).length) {
      setHeightChanged(false);
      return;
    }
    if (
      (changes.heightCm === null && resource.saved.heightCm !== null) ||
      (changes.sex === null && resource.saved.sex !== null)
    ) {
      if (
        !(await confirm({
          title: t('settings.profile.clearTitle'),
          body: t('settings.profile.clearBody'),
          confirmLabel: t('settings.profile.clearConfirm'),
          cancelLabel: t('settings.profile.keepEditing'),
          destructive: true,
        }))
      )
        return;
    }
    confirmedUnusual.current = false;
    if (
      heightCm !== null &&
      changes.heightCm !== undefined &&
      isOutsideInputBounds(heightCm, '50', '250')
    ) {
      confirmedUnusual.current = await confirm({
        title: t('settings.profile.unusualTitle'),
        body: t('settings.profile.unusualBody', {
          min: fmt.decimal('50'),
          max: fmt.decimal('250'),
        }),
        confirmLabel: t('settings.profile.unusualConfirm'),
        cancelLabel: t('settings.profile.unusualCancel'),
      });
      if (!confirmedUnusual.current) return;
    }
    await resource.submit(changes);
  };
  const disabled = resource.saving || resource.conflict !== null;
  const editHeight = (field: 'cm' | 'feet' | 'inches', value: string) => {
    setHeight({ ...height, [field]: value, preservedCm: undefined });
    setHeightChanged(true);
    resource.edited();
  };
  const input = (field: 'cm' | 'feet' | 'inches', label: string) => (
    <div className="field">
      <label htmlFor={`height-${field}`}>{label}</label>
      <input
        id={`height-${field}`}
        className="input"
        type="text"
        inputMode={field === 'feet' ? 'numeric' : 'decimal'}
        value={height[field]}
        disabled={disabled}
        aria-invalid={fieldError ? true : undefined}
        aria-describedby={`height-help${fieldError ? ' height-error' : ''}`}
        onChange={(event) => editHeight(field, event.target.value)}
      />
    </div>
  );
  const sexText = (value: SexDraft) => t(SEX_OPTIONS[value]);
  const profileText = (heightCm: string | null, value: SexDraft) => {
    const display = heightCm && unit === 'ft_in' ? centimetresToFeetInches(heightCm) : null;
    const heightText =
      heightCm === null
        ? t('settings.profile.heightNone')
        : display
          ? t('settings.profile.heightFeetValue', {
              feet: fmt.decimal(display.feet),
              inches: fmt.decimal(display.inches),
            })
          : t('settings.profile.heightCmValue', { cm: fmt.decimal(heightCm) });
    return <p>{t('settings.profile.summary', { height: heightText, sex: sexText(value) })}</p>;
  };
  const typedHeight =
    height.unit === 'cm'
      ? height.cm === ''
        ? t('settings.profile.heightNone')
        : t('settings.profile.heightCmValue', { cm: height.cm })
      : height.feet === '' && height.inches === ''
        ? t('settings.profile.heightNone')
        : t('settings.profile.heightFeetValue', {
            feet: height.feet || fmt.decimal('0'),
            inches: height.inches || fmt.decimal('0'),
          });
  const fieldErrorText = fieldError ? message(uiMessage(fieldError)) : null;
  return (
    <form
      className={styles.form}
      aria-labelledby="profile-title"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h2 id="profile-title">{t('settings.profile.title')}</h2>
      <p>{t('settings.profile.intro')}</p>
      {fieldErrorText ? (
        <div
          className={styles.summary}
          tabIndex={-1}
          ref={summaryRef}
          role="alert"
          aria-label={t('settings.profile.errorsLabel')}
        >
          <h3>{t('settings.profile.reviewHeight')}</h3>
          <a
            href={`#height-${height.unit === 'cm' ? 'cm' : 'feet'}`}
            onClick={(event) => {
              event.preventDefault();
              document.getElementById(`height-${height.unit === 'cm' ? 'cm' : 'feet'}`)?.focus();
            }}
          >
            {fieldErrorText}
          </a>
        </div>
      ) : null}
      {height.unit === 'cm' ? (
        input('cm', t('settings.profile.heightCm'))
      ) : (
        <div className="field-row">
          {input('feet', t('settings.profile.heightFeet'))}
          {input('inches', t('settings.profile.inches'))}
        </div>
      )}
      <p id="height-help" className="field-hint">
        {t('settings.profile.heightHelp')}
      </p>
      {fieldErrorText ? (
        <p id="height-error" className="error">
          <Icon icon={warningCircle} size="sm" />
          <span>{fieldErrorText}</span>
        </p>
      ) : null}
      <Choices
        id="profile-sex"
        label={t('settings.profile.sexLabel')}
        value={sex}
        options={(Object.keys(SEX_OPTIONS) as SexDraft[]).map((value) => ({
          value,
          label: sexText(value),
        }))}
        disabled={disabled}
        help={t('settings.profile.sexHelp')}
        onChange={(value) => {
          setSex(value);
          resource.edited();
        }}
      />
      {resource.conflict ? (
        <Conflict
          mine={<p>{t('settings.profile.summary', { height: typedHeight, sex: sexText(sex) })}</p>}
          current={profileText(resource.conflict.heightCm, resource.conflict.sex ?? '')}
          useCurrent={resource.useCurrent}
          apply={() => void resource.apply()}
          saving={resource.saving}
        />
      ) : null}
      {resource.error ? (
        <Failure
          title={t('settings.profile.notSaved')}
          error={resource.error}
          expired={resource.expired}
          retry={() => void submit()}
          loading={resource.saving}
        />
      ) : null}
      <p role="status">
        {resource.status
          ? message(uiMessage(resource.status))
          : dirty
            ? t('settings.status.unsaved')
            : null}
      </p>
      <button className="button" type="submit" disabled={!dirty || disabled}>
        {resource.saving ? t('settings.status.saving') : t('settings.profile.save')}
      </button>
    </form>
  );
}

export function SettingsPage({
  initialProfile,
  timeZones,
  languages,
  theme,
}: {
  readonly initialProfile: Loaded<Profile>;
  readonly timeZones: readonly string[];
  readonly languages: readonly LanguageOption[];
  readonly theme: ThemePreference;
}) {
  const settings = useSettings();
  const t = useTranslations();
  const [profile, setProfile] = useState(initialProfile.value);
  const [profileFailed, setProfileFailed] = useState(initialProfile.failed);
  const [expired, setExpired] = useState(false);
  const [loading, setLoading] = useState(false);
  const retryProfile = async () => {
    setLoading(true);
    try {
      setProfile(await readResource('/api/v1/profile', ProfileSchema));
      setProfileFailed(false);
      setExpired(false);
    } catch (error) {
      setProfileFailed(true);
      setExpired(error instanceof ResourceFailure && error.expired);
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className={styles.page}>
      <p>{t('settings.page.unsavedWarning')}</p>
      <section className={styles.form} aria-labelledby="appearance-title">
        <h2 id="appearance-title">{t('settings.appearance.title')}</h2>
        <p className="field-hint">{t('settings.appearance.help')}</p>
        <ThemeChoice initial={theme} />
      </section>
      {settings.settings ? (
        <UnitsForm
          key={`units-${settings.visit}`}
          initial={settings.settings}
          zones={timeZones}
          languages={languages}
        />
      ) : (
        <Failure
          title={t('settings.page.unavailable')}
          error={settings.error ?? uiMessage('settings.error.notLoaded')}
          expired={settings.expired}
          retry={() => void settings.retry()}
          loading={settings.loading}
        />
      )}
      {profile && settings.settings ? (
        <ProfileForm
          key={`profile-${settings.visit}`}
          initial={profile}
          unit={settings.settings.heightUnit}
          onSaved={setProfile}
        />
      ) : profileFailed ? (
        <Failure
          title={t('settings.profile.unavailable')}
          error={uiMessage('settings.error.profileLoadFailed')}
          expired={expired}
          retry={() => void retryProfile()}
          loading={loading}
        />
      ) : null}
    </div>
  );
}
