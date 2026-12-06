'use client';

import Link from 'next/link';
import type { GenericTracker } from '@ownhealth/contracts';
import {
  formatExactDecimalMean,
  formatExactMean,
  formatDurationSeconds,
  type TrackerSummary,
  type WeightUnit,
  kilogramsMeanToPounds,
} from '@ownhealth/domain';
import { useSettings } from '../settings/settings-provider';
import { displayWeight, displaysPounds, displayUnit } from '../settings/weight-display';

import { StatePanel } from '../ui/state-panel';
import { TrackerIcon } from '../diary/tracker-icon';
import { KpiCard } from './kpi-card';
import { useTrackerDashboard } from './use-tracker-dashboard';
import styles from './tracker-views.module.css';
import { scalarDataFor, type ScalarDetail, type ScalarDatum } from './scalar-data';
import { NumericChart, CountChart, DurationChart } from './scalar-chart';

export function trackerValue(summary: TrackerSummary): string {
  switch (summary.kind) {
    case 'blood_pressure':
      return summary.latest
        ? `${String(summary.latest.values.systolicMmhg)}/${String(summary.latest.values.diastolicMmhg)}`
        : 'No observations';
    case 'numeric':
      return summary.latest?.values.value ?? 'No observations';
    case 'duration':
      return summary.count ? formatDurationSeconds(summary.total) : 'No observations';
    case 'count':
      return summary.count ? summary.total : 'No observations';
  }
}

function LoadState({ state }: { readonly state: ReturnType<typeof useTrackerDashboard> }) {
  return state.error ? (
    <StatePanel
      tone="error"
      testId="tracker-view-error"
      title={state.sessionExpired ? 'Session expired' : 'Diary unavailable'}
      actions={
        <>
          <button className="button" type="button" onClick={state.retry}>
            Retry diary
          </button>
          {state.sessionExpired ? (
            <a className="button button-secondary" href="/login" target="_blank" rel="noreferrer">
              Open sign in in a new tab
            </a>
          ) : null}
        </>
      }
    >
      <p>{state.error}</p>
      <p>No figures are shown because loading failed; this does not mean your diary is empty.</p>
    </StatePanel>
  ) : (
    <StatePanel testId="tracker-view-loading" title="Loading diary">
      <p role="status">Loading summaries for the selected range.</p>
    </StatePanel>
  );
}

function unitFor(tracker: GenericTracker, weightUnit: WeightUnit) {
  return displayUnit(tracker, weightUnit);
}

function valueFor(summary: TrackerSummary, tracker: GenericTracker, weightUnit: WeightUnit) {
  return summary.kind === 'numeric' && summary.latest
    ? displayWeight(summary.latest.values.value, tracker, weightUnit)
    : trackerValue(summary);
}

function SettingsUnavailable() {
  const settings = useSettings();
  return (
    <StatePanel
      title={settings.expired ? 'Session expired' : 'Settings unavailable'}
      tone="error"
      actions={
        <>
          <button className="button" type="button" onClick={() => void settings.retry()}>
            Retry settings
          </button>
          {settings.expired ? (
            <a href="/login" target="_blank" rel="noreferrer">
              Open sign in in a new tab
            </a>
          ) : null}
        </>
      }
    >
      <p>Display units could not be loaded. No substitute values are shown.</p>
    </StatePanel>
  );
}

export function TrackerOverview() {
  const state = useTrackerDashboard();
  const { settings } = useSettings();
  if (!settings) return <SettingsUnavailable />;
  if (state.loading || state.error || !state.data) return <LoadState state={state} />;
  if (!('trackers' in state.data)) throw new Error('Expected overview response.');
  if (!state.data.trackers.length)
    return (
      <StatePanel testId="overview-empty" title="No active trackers">
        <p>There are no active trackers to show. Archived entries remain available in History.</p>
        <Link href="/history">View History</Link>
      </StatePanel>
    );
  return (
    <div className={styles.grid} data-testid="tracker-overview">
      {state.data.trackers.map(({ tracker, summary }) => (
        <KpiCard
          key={tracker.id}
          label={tracker.name}
          value={valueFor(summary, tracker, settings.weightUnit)}
          unit={summary.count ? unitFor(tracker, settings.weightUnit) : undefined}
        >
          <TrackerIcon tracker={tracker} />
          <p>
            {summary.kind === 'count' || summary.kind === 'duration'
              ? 'Total in this range'
              : 'Latest in this range'}
          </p>
          <p>
            {String(summary.count)} {summary.count === 1 ? 'entry' : 'entries'}
          </p>
          <Link className={styles.link} href={`/trackers/${tracker.id}`}>
            View {tracker.name}
          </Link>
        </KpiCard>
      ))}
    </div>
  );
}

function meanText(summary: TrackerSummary, precision: number): string {
  if (summary.kind === 'numeric')
    return formatExactDecimalMean(summary.mean, precision) ?? 'No observations';
  if (summary.kind === 'blood_pressure')
    return formatExactMean(summary.systolicMean, precision) ?? 'No observations';
  return summary.count
    ? summary.kind === 'duration'
      ? formatDurationSeconds(summary.total)
      : summary.total
    : 'No observations';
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
  const { chart, tracker } = detail;
  return (
    <details className={styles.table}>
      <summary>View data table</summary>
      <div
        className="table-scroll"
        role="region"
        aria-label={`${tracker.name} data table`}
        tabIndex={0}
      >
        <table>
          <caption>
            {tracker.name}: {chart.mode === 'raw' ? 'Individual observations' : 'Daily aggregates'}{' '}
            in {detail.timeZone}
          </caption>
          <thead>
            <tr>
              <th scope="col">{chart.mode === 'raw' ? 'Measured' : 'Local date'}</th>
              <th scope="col">
                {tracker.kind === 'numeric' && chart.mode === 'daily'
                  ? 'Mean'
                  : tracker.kind === 'duration'
                    ? 'Duration (hours, minutes, seconds)'
                    : 'Value'}
                {unitFor(tracker, weightUnit) ? ` (${unitFor(tracker, weightUnit)})` : ''}
              </th>
              <th scope="col">Samples</th>
              {chart.mode === 'daily' ? <th scope="col">Observation</th> : null}
            </tr>
          </thead>
          <tbody>
            {data.map((point) => (
              <tr key={point.key} data-exact={point.exact ?? ''} data-samples={point.samples}>
                <td>{point.date}</td>
                <td>
                  {point.text}
                  {point.observed && point.exact !== point.text ? (
                    <span className={styles.exact}>
                      {displaysPounds(tracker, weightUnit) ? 'Stored kg:' : 'Exact:'} {point.exact}
                      {tracker.kind === 'duration' ? ' seconds' : ''}
                    </span>
                  ) : null}
                </td>
                <td>{point.samples}</td>
                {chart.mode === 'daily' ? (
                  <td>{point.observed ? 'Observed' : 'No entries'}</td>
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
  const state = useTrackerDashboard(trackerId);
  const { settings } = useSettings();
  if (!settings) return <SettingsUnavailable />;
  if (state.loading || state.error || !state.data) return <LoadState state={state} />;
  if (!('summary' in state.data)) throw new Error('Expected scalar detail response.');
  const detail = state.data;
  const { tracker, summary } = detail;
  const weightUnit = settings.weightUnit;
  const pounds = displaysPounds(tracker, weightUnit);
  const data = scalarDataFor(detail, weightUnit);
  return (
    <div className={styles.detail} data-testid="tracker-detail">
      {summary.count === 0 ? (
        <StatePanel testId="detail-empty" title="No observations in this range">
          <p>Nothing has been recorded for this tracker in the selected range.</p>
        </StatePanel>
      ) : null}
      <div className={styles.grid}>
        <KpiCard
          label={summary.kind === 'numeric' ? 'Latest observation' : 'Total'}
          value={valueFor(summary, tracker, weightUnit)}
          unit={summary.count ? unitFor(tracker, weightUnit) : undefined}
          testId="scalar-value"
        />
        <KpiCard label="Entries" value={summary.count} testId="scalar-count">
          <p>Entries in this range</p>
        </KpiCard>
        {summary.kind === 'numeric' ? (
          <>
            <KpiCard
              label="Period mean"
              value={
                pounds && summary.mean
                  ? kilogramsMeanToPounds(summary.mean)
                  : meanText(summary, tracker.displayPrecision ?? 1)
              }
              unit={summary.count ? unitFor(tracker, weightUnit) : undefined}
              testId="scalar-mean"
            >
              {summary.mean ? (
                <>
                  <p>
                    Mean of {String(summary.mean.sampleCount)}{' '}
                    {summary.mean.sampleCount === 1 ? 'observation' : 'observations'}; rounded to{' '}
                    {String(pounds ? 1 : (tracker.displayPrecision ?? 1))} decimal places.
                  </p>
                  <p>
                    {pounds ? 'Stored kg mean:' : 'Exact mean:'} sum {summary.mean.sum} / count{' '}
                    {String(summary.mean.sampleCount)}
                  </p>
                </>
              ) : null}
            </KpiCard>
            <KpiCard
              label="Minimum / maximum"
              value={
                summary.minimum === null
                  ? 'No observations'
                  : `${displayWeight(summary.minimum, tracker, weightUnit)} / ${displayWeight(summary.maximum!, tracker, weightUnit)}`
              }
              unit={summary.count ? unitFor(tracker, weightUnit) : undefined}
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
