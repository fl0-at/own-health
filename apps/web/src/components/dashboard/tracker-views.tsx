'use client';

import Link from 'next/link';
import type { GenericTracker, TrackerDetailResponse } from '@ownhealth/contracts';
import {
  formatExactDecimalMean,
  formatExactMean,
  formatDurationSeconds,
  type TrackerSummary,
} from '@ownhealth/domain';

import { formatInstant, formatLocalDate } from '../format';
import { StatePanel } from '../ui/state-panel';
import { KpiCard } from './kpi-card';
import { useTrackerDashboard } from './use-tracker-dashboard';
import styles from './tracker-views.module.css';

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

function unitFor(tracker: GenericTracker) {
  return tracker.kind === 'duration' ? undefined : (tracker.unit ?? undefined);
}

export function TrackerOverview() {
  const state = useTrackerDashboard();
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
          value={trackerValue(summary)}
          unit={summary.count ? unitFor(tracker) : undefined}
        >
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

type ScalarDetail = Extract<TrackerDetailResponse, { summary: unknown }>;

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

function ScalarTable({ detail }: { readonly detail: ScalarDetail }) {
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
                {tracker.kind === 'numeric' && chart.mode === 'daily' ? 'Mean' : 'Value'}
                {unitFor(tracker) ? ` (${unitFor(tracker)})` : ''}
              </th>
              <th scope="col">Samples</th>
              {chart.mode === 'daily' ? <th scope="col">Observation</th> : null}
            </tr>
          </thead>
          <tbody>
            {chart.mode === 'raw'
              ? chart.points.map((point) => (
                  <tr key={point.id}>
                    <td>
                      <time dateTime={point.occurredAt}>
                        {formatInstant(point.occurredAt, detail.timeZone)}
                      </time>
                    </td>
                    <td>{point.data.values.value}</td>
                    <td>1</td>
                  </tr>
                ))
              : chart.points.map((point) => (
                  <tr key={point.localDate}>
                    <td>{formatLocalDate(point.localDate)}</td>
                    <td>
                      {point.observed
                        ? meanText(point.summary, tracker.displayPrecision ?? 1)
                        : 'No observation'}
                    </td>
                    <td>{point.sampleCount}</td>
                    <td>{point.observed ? 'Observed' : 'No observation'}</td>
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
  if (state.loading || state.error || !state.data) return <LoadState state={state} />;
  if (!('summary' in state.data)) throw new Error('Expected scalar detail response.');
  const detail = state.data;
  const { tracker, summary } = detail;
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
          value={trackerValue(summary)}
          unit={summary.count ? unitFor(tracker) : undefined}
        />
        <KpiCard label="Entries" value={summary.count}>
          <p>Entries in this range</p>
        </KpiCard>
        {summary.kind === 'numeric' ? (
          <>
            <KpiCard
              label="Period mean"
              value={meanText(summary, tracker.displayPrecision ?? 1)}
              unit={summary.count ? unitFor(tracker) : undefined}
            >
              {summary.mean ? (
                <>
                  <p>
                    Mean of {String(summary.mean.sampleCount)}{' '}
                    {summary.mean.sampleCount === 1 ? 'observation' : 'observations'}; rounded to{' '}
                    {String(tracker.displayPrecision ?? 1)} decimal places.
                  </p>
                  <p>
                    Exact mean: sum {summary.mean.sum} / count {String(summary.mean.sampleCount)}
                  </p>
                </>
              ) : null}
            </KpiCard>
            <KpiCard
              label="Minimum / maximum"
              value={
                summary.minimum === null
                  ? 'No observations'
                  : `${summary.minimum} / ${summary.maximum}`
              }
              unit={summary.count ? unitFor(tracker) : undefined}
            />
          </>
        ) : null}
      </div>
      <ScalarTable detail={detail} />
    </div>
  );
}
