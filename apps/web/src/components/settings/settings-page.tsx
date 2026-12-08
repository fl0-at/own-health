'use client';

import { ProfileSchema, SettingsSchema, type Profile, type Settings } from '@ownhealth/contracts';
import {
  centimetresToFeetInches,
  feetInchesToCentimetres,
  groupTimeZonesByRegion,
  inferRegionalUnits,
  isOutsideInputBounds,
  parseDecimal,
  sameTimeZone,
  type HeightUnit,
} from '@ownhealth/domain';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import type { Loaded } from '@/settings-data';
import { writeLocaleCookie } from '../i18n/i18n-provider';
import type { LanguageOption } from '../i18n/language-select';
import { useDisplay } from '../shell/display-provider';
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
  readonly error: string;
  readonly expired: boolean;
  readonly retry: () => void;
  readonly loading?: boolean;
}) {
  return (
    <StatePanel
      tone="error"
      title={expired ? 'Session expired' : title}
      actions={
        <>
          <button
            className="button button-secondary"
            type="button"
            disabled={loading}
            onClick={retry}
          >
            {loading ? 'Retrying…' : 'Retry'}
          </button>
          {expired ? (
            <a href="/login" target="_blank" rel="noreferrer">
              Open sign in in a new tab
            </a>
          ) : null}
        </>
      }
    >
      <p>{error}</p>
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
  return (
    <StatePanel
      title="Values changed in another window"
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
            Use current values
          </button>
          <button className="button" type="button" disabled={saving} onClick={apply}>
            Apply my changes on top
          </button>
        </div>
      }
    >
      <p>
        Nothing has been overwritten. Only your changed fields will be applied to the current
        version.
      </p>
      <div className={styles.comparison}>
        <div>
          <h3>Your values</h3>
          {mine}
        </div>
        <div>
          <h3>Current values</h3>
          {current}
        </div>
      </div>
    </StatePanel>
  );
}

const HEIGHT_OPTIONS = [
  { value: 'cm', label: 'cm' },
  { value: 'ft_in', label: 'ft/in' },
] as const;
const WEIGHT_OPTIONS = [
  { value: 'kg', label: 'kg' },
  { value: 'lb', label: 'lb' },
] as const;
const SEX_OPTIONS = [
  { value: '', label: 'Not specified' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'diverse', label: 'Diverse' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
] as const;
type SexDraft = (typeof SEX_OPTIONS)[number]['value'];
type UnitsChanges = Partial<Pick<Settings, 'weightUnit' | 'heightUnit' | 'timeZone' | 'locale'>> & {
  localeSource?: 'default';
};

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
      <label htmlFor="settings-time-zone">Time zone</label>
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
        Dashboards, charts, history and date ranges use this zone for times and calendar days. New
        entries record this device&apos;s zone. Changing it never changes stored entries.
      </p>
      {deviceChoice ? (
        <button
          className="button button-secondary"
          type="button"
          disabled={disabled || value === deviceChoice}
          onClick={() => onChange(deviceChoice)}
        >
          Use this device&apos;s zone ({deviceChoice})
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
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [language, setLanguage] = useState(() => languageChoice(initial));
  const [detection, setDetection] = useState('');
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
      setDetection('');
      // The account choice also applies to this device's signed-out pages.
      if (value.localeSource !== 'inferred') writeLocaleCookie(languageChoice(value) || null);
      if (languageChoice(value) !== appliedLanguage.current) {
        appliedLanguage.current = languageChoice(value);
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
  const confirmsDetection = detection.startsWith('Detected:');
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
        Weight: {value.weightUnit}; height: {value.heightUnit === 'cm' ? 'cm' : 'ft/in'}; time zone:{' '}
        {value.timeZone}; source:{' '}
        {value.unitsSource === 'user'
          ? 'chosen by you'
          : value.unitsSource === 'inferred'
            ? 'detected'
            : 'default'}
      </p>
      <p>{t('language.conflict', { language: languageName(choice) })}</p>
    </>
  );
  return (
    <form
      className={styles.form}
      aria-labelledby="units-title"
      onSubmit={(event) => {
        event.preventDefault();
        void resource.submit(saveChanges);
      }}
    >
      <h2 id="units-title">Display and units</h2>
      <Choices
        id="weight-unit"
        label="Weight unit"
        value={draft.weightUnit}
        options={WEIGHT_OPTIONS}
        disabled={resource.saving || resource.conflict !== null}
        help="Changes how weight readings are shown. Readings are stored in kilograms."
        onChange={(weightUnit) => {
          setDraft({ ...draft, weightUnit });
          resource.edited();
        }}
      />
      <Choices
        id="height-unit"
        label="Height unit"
        value={draft.heightUnit}
        options={HEIGHT_OPTIONS}
        disabled={resource.saving || resource.conflict !== null}
        help="Changes how height is entered and shown on this page."
        onChange={(heightUnit) => {
          setDraft({ ...draft, heightUnit });
          resource.edited();
        }}
      />
      <p>
        Current units:{' '}
        {resource.saved.unitsSource === 'user'
          ? 'chosen by you'
          : resource.saved.unitsSource === 'inferred'
            ? 'detected'
            : 'default'}
        .
      </p>
      <button
        className="button button-secondary"
        type="button"
        disabled={resource.saving || resource.conflict !== null}
        onClick={() => {
          const units = inferRegionalUnits(navigator.languages);
          setDetection(
            units
              ? `Detected: ${units.weightUnit} and ${units.heightUnit === 'cm' ? 'cm' : 'ft/in'}. Review and save to apply.`
              : 'No explicit browser region was found. Units have not changed.',
          );
          if (units) setDraft({ ...draft, ...units });
          resource.edited();
        }}
      >
        Detect from this browser
      </button>
      <p role="status">{detection}</p>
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
          title="Settings not saved"
          error={resource.error}
          expired={resource.expired}
          retry={() => void resource.submit(saveChanges)}
          loading={resource.saving}
        />
      ) : null}
      <p role="status">{resource.status || (dirty ? 'Unsaved changes' : '')}</p>
      <button
        className="button"
        type="submit"
        disabled={!dirty || resource.saving || resource.conflict !== null}
      >
        {resource.saving ? 'Saving…' : 'Save display and units'}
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
}

function heightDraft(heightCm: string | null, unit: HeightUnit): HeightDraft {
  return {
    unit,
    cm: heightCm ?? '',
    preservedCm: heightCm,
    ...(heightCm ? centimetresToFeetInches(heightCm) : { feet: '', inches: '' }),
  };
}

function readHeight(draft: HeightDraft): string | null {
  if (draft.preservedCm !== undefined) return draft.preservedCm;
  if (draft.unit === 'cm') {
    if (draft.cm === '') return null;
    const parsed = parseDecimal(draft.cm);
    if (!parsed.ok || !ProfileSchema.shape.heightCm.safeParse(parsed.value).success)
      throw new TypeError('Enter a positive height in cm with at most three decimal places.');
    return parsed.value;
  }
  if (draft.feet === '' && draft.inches === '') return null;
  const cm = feetInchesToCentimetres(draft.feet, draft.inches);
  if (!ProfileSchema.shape.heightCm.safeParse(cm).success)
    throw new TypeError('Height must be positive and less than 1000 cm.');
  return cm;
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
  const [height, setHeight] = useState(() => heightDraft(initial.heightCm, unit));
  const [sex, setSex] = useState<SexDraft>(initial.sex ?? '');
  const [heightChanged, setHeightChanged] = useState(false);
  const [seenUnit, setSeenUnit] = useState(unit);
  const [fieldError, setFieldError] = useState('');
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
      setHeight(heightDraft(value.heightCm, unit));
      setSeenUnit(unit);
      setHeightChanged(false);
      setSex(value.sex ?? '');
      setFieldError('');
      onSaved(value);
    },
  );
  useEffect(() => {
    if (unit === seenUnit) return;
    try {
      setHeight(heightDraft(heightChanged ? readHeight(height) : resource.saved.heightCm, unit));
      setSeenUnit(unit);
      setFieldError('');
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      setFieldError('Review the height in its previous unit before changing its display.');
    }
  }, [height, heightChanged, resource.saved.heightCm, seenUnit, unit]);
  const dirty = heightChanged || sex !== (resource.saved.sex ?? '');
  const submit = async () => {
    let heightCm = resource.saved.heightCm;
    if (heightChanged) {
      try {
        heightCm = readHeight(height);
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        setFieldError(error.message);
        requestAnimationFrame(() => summaryRef.current?.focus());
        return;
      }
    }
    setFieldError('');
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
          title: 'Clear profile values?',
          body: 'The selected height or sex will be removed from your profile. Earlier backups may still contain them.',
          confirmLabel: 'Clear values',
          cancelLabel: 'Keep editing',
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
        title: 'Save a height outside the input bounds?',
        body: 'This height is outside the non-clinical input bounds of 50–250 cm. It will not be changed.',
        confirmLabel: 'Save height',
        cancelLabel: 'Review height',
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
  const profileText = (heightCm: string | null, value: SexDraft) => {
    const display = heightCm && unit === 'ft_in' ? centimetresToFeetInches(heightCm) : null;
    return (
      <p>
        Height:{' '}
        {heightCm === null
          ? 'Not specified'
          : display
            ? `${display.feet} ft ${display.inches} in`
            : `${heightCm} cm`}
        ; sex: {SEX_OPTIONS.find((option) => option.value === value)?.label}
      </p>
    );
  };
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
      <h2 id="profile-title">Profile</h2>
      <p>Optional health data. No calculations are made from these values.</p>
      {fieldError ? (
        <div
          className={styles.summary}
          tabIndex={-1}
          ref={summaryRef}
          role="alert"
          aria-label="Review profile errors"
        >
          <h3>Review the height</h3>
          <a
            href={`#height-${height.unit === 'cm' ? 'cm' : 'feet'}`}
            onClick={(event) => {
              event.preventDefault();
              document.getElementById(`height-${height.unit === 'cm' ? 'cm' : 'feet'}`)?.focus();
            }}
          >
            {fieldError}
          </a>
        </div>
      ) : null}
      {height.unit === 'cm' ? (
        input('cm', 'Height (cm, optional)')
      ) : (
        <div className="field-row">
          {input('feet', 'Height (feet, optional)')}
          {input('inches', 'Inches (0–11.9)')}
        </div>
      )}
      <p id="height-help" className="field-hint">
        Height is stored in centimetres. Inches are shown with one decimal. Leave height empty for
        Not specified.
      </p>
      {fieldError ? <p id="height-error">{fieldError}</p> : null}
      <Choices
        id="profile-sex"
        label="Sex (medical context)"
        value={sex}
        options={SEX_OPTIONS}
        disabled={disabled}
        help="Never used in calculations. It will appear in a report only when you choose to include it."
        onChange={(value) => {
          setSex(value);
          resource.edited();
        }}
      />
      {resource.conflict ? (
        <Conflict
          mine={
            <p>
              Height:{' '}
              {height.unit === 'cm'
                ? height.cm === ''
                  ? 'Not specified'
                  : `${height.cm} cm`
                : height.feet === '' && height.inches === ''
                  ? 'Not specified'
                  : `${height.feet || '0'} ft ${height.inches || '0'} in`}
              ; sex: {SEX_OPTIONS.find((option) => option.value === sex)?.label}
            </p>
          }
          current={profileText(resource.conflict.heightCm, resource.conflict.sex ?? '')}
          useCurrent={resource.useCurrent}
          apply={() => void resource.apply()}
          saving={resource.saving}
        />
      ) : null}
      {resource.error ? (
        <Failure
          title="Profile not saved"
          error={resource.error}
          expired={resource.expired}
          retry={() => void submit()}
          loading={resource.saving}
        />
      ) : null}
      <p role="status">{resource.status || (dirty ? 'Unsaved changes' : '')}</p>
      <button className="button" type="submit" disabled={!dirty || disabled}>
        {resource.saving ? 'Saving…' : 'Save profile'}
      </button>
    </form>
  );
}

export function SettingsPage({
  initialProfile,
  timeZones,
  languages,
}: {
  readonly initialProfile: Loaded<Profile>;
  readonly timeZones: readonly string[];
  readonly languages: readonly LanguageOption[];
}) {
  const settings = useSettings();
  const [profile, setProfile] = useState(initialProfile.value);
  const [profileError, setProfileError] = useState(initialProfile.error);
  const [expired, setExpired] = useState(false);
  const [loading, setLoading] = useState(false);
  const retryProfile = async () => {
    setLoading(true);
    try {
      setProfile(await readResource('/api/v1/profile', ProfileSchema));
      setProfileError(null);
      setExpired(false);
    } catch (error) {
      setProfileError('Profile could not be loaded. This is not an empty profile.');
      setExpired(error instanceof ResourceFailure && error.expired);
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className={styles.page}>
      <p>Leaving this page with unsaved edits discards them without a warning.</p>
      {settings.settings ? (
        <UnitsForm
          key={`units-${settings.visit}`}
          initial={settings.settings}
          zones={timeZones}
          languages={languages}
        />
      ) : (
        <Failure
          title="Settings unavailable"
          error={settings.error ?? 'Settings have not loaded.'}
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
      ) : profileError ? (
        <Failure
          title="Profile unavailable"
          error={profileError}
          expired={expired}
          retry={() => void retryProfile()}
          loading={loading}
        />
      ) : null}
    </div>
  );
}
