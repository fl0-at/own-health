'use client';

import Link from 'next/link';
import type { GenericTracker } from '@ownhealth/contracts';
import {
  formatExactDecimalMean,
  formatExactMean,
  type TrackerSummary,
  type WeightUnit,
  kilogramsMeanToPounds,
} from '@ownhealth/domain';
import { useTranslations } from 'use-intl';
import { useSettings } from '../settings/settings-provider';
import { SettingsUnavailable } from '../settings/settings-unavailable';
import { displayWeight, displaysPounds, displayUnit } from '../settings/weight-display';

import { useFormatters, type Formatters, type Translator } from '../i18n/formatters';
import { unitLabel } from '../i18n/unit-label';
import { trackerDisplayName } from '../tracker-name';
import { StatePanel } from '../ui/state-panel';
import { TrackerIcon } from '../diary/tracker-icon';
import { KpiCard } from './kpi-card';
import { useTrackerDashboard } from './use-tracker-dashboard';
import styles from './tracker-views.module.css';
import { scalarDataFor, type ScalarDetail, type ScalarDatum } from './scalar-data';
import { NumericChart, CountChart, DurationChart } from './scalar-chart';

function LoadState({ state }: { readonly state: ReturnType<typeof useTrackerDashboard> }) {
  const t = useTranslations();
  return state.error ? (
    <StatePanel
      tone="error"
      testId="tracker-view-error"
      title={state.sessionExpired ? t('common.sessionExpired') : t('trackerViews.unavailable')}
      actions={
        <>
          <button className="button" type="button" onClick={state.retry}>
            {t('trackerViews.retry')}
          </button>
          {state.sessionExpired ? (
            <a className="button button-secondary" href="/login" target="_blank" rel="noreferrer">
              {t('common.openSignIn')}
            </a>
          ) : null}
        </>
      }
    >
      <p>{t(state.error)}</p>
      <p>{t('trackerViews.notLoaded')}</p>
    </StatePanel>
  ) : (
    <StatePanel testId="tracker-view-loading" title={t('trackerViews.loadingTitle')}>
      <p role="status">{t('trackerViews.loadingBody')}</p>
    </StatePanel>
  );
}

function unitFor(tracker: GenericTracker, weightUnit: WeightUnit, t: Translator) {
  const unit = displayUnit(tracker, weightUnit);
  return unit ? unitLabel(unit, tracker, t) : undefined;
}

/** The headline value of a tracker summary, localised; exact digits are kept. */
function valueFor(
  summary: TrackerSummary,
  tracker: GenericTracker,
  weightUnit: WeightUnit,
  t: Translator,
  fmt: Formatters,
): string {
  switch (summary.kind) {
    case 'blood_pressure':
      return summary.latest
        ? t('dashboard.kpi.pair', {
            systolic: fmt.count(summary.latest.values.systolicMmhg),
            diastolic: fmt.count(summary.latest.values.diastolicMmhg),
          })
        : t('trackerViews.noObservations');
    case 'numeric':
      return summary.latest
        ? fmt.decimal(displayWeight(summary.latest.values.value, tracker, weightUnit))
        : t('trackerViews.noObservations');
    case 'duration':
      return summary.count ? fmt.duration(summary.total) : t('trackerViews.noObservations');
    case 'count':
      return summary.count ? fmt.count(summary.total) : t('trackerViews.noObservations');
  }
}

export function TrackerOverview() {
  const t = useTranslations();
  const fmt = useFormatters();
  const state = useTrackerDashboard();
  const { settings } = useSettings();
  if (!settings) return <SettingsUnavailable />;
  if (state.loading || state.error || !state.data) return <LoadState state={state} />;
  if (!('trackers' in state.data)) throw new Error('Expected overview response.');
  if (!state.data.trackers.length)
    return (
      <StatePanel testId="overview-empty" title={t('common.noActiveTrackers')}>
        <p>{t('trackerViews.overview.empty')}</p>
        <Link href="/history">{t('trackerViews.overview.viewHistory')}</Link>
      </StatePanel>
    );
  return (
    <div className={styles.grid} data-testid="tracker-overview">
      {state.data.trackers.map(({ tracker, summary }) => {
        const name = trackerDisplayName(tracker, t);
        return (
          <KpiCard
            key={tracker.id}
            label={name}
            value={valueFor(summary, tracker, settings.weightUnit, t, fmt)}
            unit={summary.count ? unitFor(tracker, settings.weightUnit, t) : undefined}
          >
            <TrackerIcon tracker={tracker} />
            <p>
              {summary.kind === 'count' || summary.kind === 'duration'
                ? t('trackerViews.overview.total')
                : t('trackerViews.overview.latest')}
            </p>
            <p>{t('trackerViews.overview.entries', { count: summary.count })}</p>
            <Link className={styles.link} href={`/trackers/${tracker.id}`}>
              {t('trackerViews.overview.view', { name })}
            </Link>
          </KpiCard>
        );
      })}
    </div>
  );
}

function meanText(summary: TrackerSummary, precision: number, t: Translator, fmt: Formatters) {
  const none = t('trackerViews.noObservations');
  if (summary.kind === 'numeric') {
    const mean = formatExactDecimalMean(summary.mean, precision);
    return mean === null ? none : fmt.decimal(mean);
  }
  if (summary.kind === 'blood_pressure') {
    const mean = formatExactMean(summary.systolicMean, precision);
    return mean === null ? none : fmt.decimal(mean);
  }
  return summary.count
    ? summary.kind === 'duration'
      ? fmt.duration(summary.total)
      : fmt.count(summary.total)
    : none;
}

function ScalarTable({
  detail,
  data,
  weightUnit,
}: {
  readonly detail: ScalarDetail;
  readonly data: readonly ScalarDatum[];
  readonly weightUnit: WeightUnit;
}) {
  const t = useTranslations();
  const { chart, tracker } = detail;
  const name = trackerDisplayName(tracker, t);
  const unit = unitFor(tracker, weightUnit, t);
  const valueKind =
    tracker.kind === 'numeric' && chart.mode === 'daily'
      ? 'mean'
      : tracker.kind === 'duration'
        ? 'duration'
        : 'other';
  const valueHeading =
    valueKind === 'mean'
      ? t('trackerViews.table.valueMean')
      : valueKind === 'duration'
        ? t('trackerViews.table.valueDuration')
        : t('trackerViews.table.valuePlain');
  return (
    <details className={styles.table}>
      <summary>{t('trackerViews.table.summary')}</summary>
      <div
        className="table-scroll"
        role="region"
        aria-label={t('trackerViews.table.region', { name })}
        tabIndex={0}
      >
        <table>
          <caption>
            {t('trackerViews.table.caption', { name, mode: chart.mode, zone: detail.timeZone })}
          </caption>
          <thead>
            <tr>
              <th scope="col">
                {chart.mode === 'raw'
                  ? t('trackerViews.table.measured')
                  : t('trackerViews.table.date')}
              </th>
              <th scope="col">
                {unit ? t('trackerViews.table.valueUnit', { kind: valueKind, unit }) : valueHeading}
              </th>
              <th scope="col">{t('trackerViews.table.samples')}</th>
              {chart.mode === 'daily' ? (
                <th scope="col">{t('trackerViews.table.observation')}</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {data.map((point) => (
              <tr key={point.key} data-exact={point.exact ?? ''} data-samples={point.samples}>
                <td>{point.date}</td>
                <td>
                  {point.text}
                  {point.observed && point.exactText !== null ? (
                    <span className={styles.exact}>
                      {t('trackerViews.table.exact', {
                        kind: displaysPounds(tracker, weightUnit)
                          ? 'storedKg'
                          : tracker.kind === 'duration'
                            ? 'seconds'
                            : 'other',
                        value: point.exactText,
                      })}
                    </span>
                  ) : null}
                </td>
                <td>{point.samples}</td>
                {chart.mode === 'daily' ? (
                  <td>
                    {point.observed
                      ? t('trackerViews.table.observed')
                      : t('chart.scalar.noEntries')}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function TrackerDetail({ trackerId }: { readonly trackerId: string }) {
  const t = useTranslations();
  const fmt = useFormatters();
  const state = useTrackerDashboard(trackerId);
  const { settings } = useSettings();
  if (!settings) return <SettingsUnavailable />;
  if (state.loading || state.error || !state.data) return <LoadState state={state} />;
  if (!('summary' in state.data)) throw new Error('Expected scalar detail response.');
  const detail = state.data;
  const { tracker, summary } = detail;
  const weightUnit = settings.weightUnit;
  const pounds = displaysPounds(tracker, weightUnit);
  const unit = summary.count ? unitFor(tracker, weightUnit, t) : undefined;
  const data = scalarDataFor(detail, fmt, t, weightUnit);
  return (
    <div className={styles.detail} data-testid="tracker-detail">
      {summary.count === 0 ? (
        <StatePanel testId="detail-empty" title={t('trackerViews.detail.emptyTitle')}>
          <p>{t('trackerViews.detail.empty')}</p>
        </StatePanel>
      ) : null}
      <div className={styles.grid}>
        <KpiCard
          label={
            summary.kind === 'numeric'
              ? t('trackerViews.detail.latest')
              : t('trackerViews.detail.total')
          }
          value={valueFor(summary, tracker, weightUnit, t, fmt)}
          unit={unit}
          testId="scalar-value"
        />
        <KpiCard
          label={t('trackerViews.detail.entries')}
          value={fmt.count(summary.count)}
          testId="scalar-count"
        >
          <p>{t('trackerViews.detail.entriesHint')}</p>
        </KpiCard>
        {summary.kind === 'numeric' ? (
          <>
            <KpiCard
              label={t('dashboard.kpi.mean')}
              value={
                pounds && summary.mean
                  ? fmt.decimal(kilogramsMeanToPounds(summary.mean))
                  : meanText(summary, tracker.displayPrecision ?? 1, t, fmt)
              }
              unit={unit}
              testId="scalar-mean"
            >
              {summary.mean ? (
                <>
                  <p>
                    {t('trackerViews.detail.meanOf', {
                      count: summary.mean.sampleCount,
                      places: pounds ? 1 : (tracker.displayPrecision ?? 1),
                    })}
                  </p>
                  <p>
                    {t('trackerViews.detail.exactMean', {
                      pounds: pounds ? 'yes' : 'no',
                      sum: fmt.decimal(summary.mean.sum),
                      count: fmt.count(summary.mean.sampleCount),
                    })}
                  </p>
                </>
              ) : null}
            </KpiCard>
            <KpiCard
              label={t('trackerViews.detail.minMax')}
              value={
                summary.minimum === null || summary.maximum === null
                  ? t('trackerViews.noObservations')
                  : t('trackerViews.detail.range', {
                      min: fmt.decimal(displayWeight(summary.minimum, tracker, weightUnit)),
                      max: fmt.decimal(displayWeight(summary.maximum, tracker, weightUnit)),
                    })
              }
              unit={unit}
            />
          </>
        ) : null}
      </div>
      {summary.count ? (
        tracker.kind === 'numeric' ? (
          <NumericChart detail={detail} data={data} />
        ) : tracker.kind === 'count' ? (
          <CountChart detail={detail} data={data} missingDays="gap" />
        ) : (
          <DurationChart detail={detail} data={data} missingDays="gap" />
        )
      ) : null}
      <ScalarTable detail={detail} data={data} weightUnit={weightUnit} />
    </div>
  );
}
