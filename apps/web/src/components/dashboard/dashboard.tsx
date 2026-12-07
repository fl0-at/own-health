'use client';

import type { DashboardResponse } from '@ownhealth/contracts';
import { formatExactMean } from '@ownhealth/domain';

import { useDiary } from '../diary/diary-provider';
import { formatInstant, formatLocalDate } from '../format';
import { SettingsUnavailable } from '../settings/settings-unavailable';
import { useDisplay } from '../shell/display-provider';
import { AlertIcon, LockIcon } from '../ui/icons';
import { StatePanel } from '../ui/state-panel';
import { StatusChip } from '../ui/status-chip';
import { ChartCard } from './chart-card';
import { ChartLegend, type LegendEntry } from './chart-legend';
import { SERIES } from './chart-series';
import {
  chartAxisFor,
  chartDataFor,
  meanLineValue,
  readingsPerDay,
  seriesExtremes,
  type SeriesKey,
} from './dashboard-data';
import styles from './dashboard.module.css';
import { DataTable } from './data-table';
import { KpiCard } from './kpi-card';
import { MeasurementChart } from './measurement-chart';
import { RecentReadingsCard } from './recent-readings-card';
import { Sparkline, type SparkSeries } from './sparkline';
import { useDashboard } from './use-dashboard';

function NoValue() {
  return <span aria-hidden="true">—</span>;
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count === 1 ? one : many}`;
}

function longestGap(days: readonly { count: number }[]): number {
  let longest = 0;
  let current = 0;
  for (const day of days) {
    current = day.count === 0 ? current + 1 : 0;
    longest = Math.max(longest, current);
  }
  return longest;
}

function legendEntries(dashboard: DashboardResponse, keys: readonly SeriesKey[]): LegendEntry[] {
  const means = {
    systolic: dashboard.summary.systolicMean,
    diastolic: dashboard.summary.diastolicMean,
    pulse: dashboard.summary.pulseMean,
  };
  return keys.map((key) => {
    const mean = means[key];
    const text = formatExactMean(mean);
    return {
      series: SERIES[key],
      mean:
        mean !== null && text !== null && meanLineValue(mean) !== null
          ? { text, sampleCount: mean.sampleCount }
          : null,
    };
  });
}

function KpiRow({ dashboard }: { readonly dashboard: DashboardResponse }) {
  const { summary, timeZone } = dashboard;
  const perDay = readingsPerDay(dashboard);
  const totalDays = perDay.length;
  const busiest = perDay.reduce((best, day) => (day.count > best.count ? day : best), perDay[0]!);
  const gap = longestGap(perDay);
  const systolicMean = formatExactMean(summary.systolicMean);
  const diastolicMean = formatExactMean(summary.diastolicMean);
  const pulseMean = formatExactMean(summary.pulseMean);

  const [start, end] = chartAxisFor(dashboard).domain;
  const position = (x: number) => (end > start ? (x - start) / (end - start) : 0.5);
  const data = chartDataFor(dashboard);
  const trend: SparkSeries[] = (['systolic', 'diastolic'] as const).map((key) => ({
    tone: key,
    marker: key === 'systolic' ? 'round' : 'square',
    meanLine: SERIES[key].meanLine,
    points: data.map((datum) => ({ x: position(datum.x), y: datum[key] })),
    mean: meanLineValue(key === 'systolic' ? summary.systolicMean : summary.diastolicMean),
  }));
  const systolicRange = seriesExtremes(dashboard, 'systolic');
  const diastolicRange = seriesExtremes(dashboard, 'diastolic');
  const pointsLabel = dashboard.chart.mode === 'raw' ? 'readings' : 'daily averages';

  return (
    <div className={styles.kpis}>
      <KpiCard
        label="Latest reading"
        emphasis
        testId="dashboard-latest"
        value={
          summary.latest ? (
            `${String(summary.latest.systolicMmhg)}/${String(summary.latest.diastolicMmhg)}`
          ) : (
            <NoValue />
          )
        }
        unit={summary.latest ? 'mmHg' : undefined}
      >
        {summary.latest ? (
          <>
            <p>
              {summary.latest.pulseBpm === null
                ? 'Pulse not recorded'
                : `Pulse ${String(summary.latest.pulseBpm)} bpm`}
            </p>
            <p>
              <time dateTime={summary.latest.occurredAt}>
                {formatInstant(summary.latest.occurredAt, timeZone)}
              </time>
            </p>
          </>
        ) : (
          <p>No readings in this range</p>
        )}
      </KpiCard>

      <KpiCard
        label="Period mean"
        testId="dashboard-mean"
        value={systolicMean && diastolicMean ? `${systolicMean}/${diastolicMean}` : <NoValue />}
        unit={systolicMean && diastolicMean ? 'mmHg' : undefined}
        trend={
          systolicRange && diastolicRange ? (
            <Sparkline
              kind="points"
              series={trend}
              summary={`Trend of ${plural(data.length, pointsLabel.slice(0, -1), pointsLabel)}: systolic from ${systolicRange.lowest} to ${systolicRange.highest} mmHg (round markers${trend[0]!.mean === null ? '' : ', dashed mean line'}), diastolic from ${diastolicRange.lowest} to ${diastolicRange.highest} mmHg (square markers${trend[1]!.mean === null ? '' : ', dotted mean line'}).`}
            />
          ) : null
        }
      >
        {summary.systolicMean ? (
          <>
            <p>Mean of {plural(summary.systolicMean.sampleCount, 'reading', 'readings')}</p>
            <p>
              {pulseMean && summary.pulseMean
                ? `Pulse mean ${pulseMean} bpm (n=${String(summary.pulseMean.sampleCount)})`
                : 'No pulse readings'}
            </p>
          </>
        ) : (
          <p>No readings in this range</p>
        )}
      </KpiCard>

      <KpiCard
        label="Readings"
        testId="dashboard-reading-count"
        value={summary.readingCount}
        trend={
          <Sparkline
            kind="bars"
            values={perDay.map((day) => day.count)}
            summary={
              busiest && busiest.count > 0
                ? `Readings per day: at most ${String(busiest.count)}, on ${formatLocalDate(busiest.localDate)}. Days without readings are shown as baseline ticks.`
                : 'Readings per day: no readings on any day of the range.'
            }
          />
        }
      >
        <p>{summary.readingCount === 1 ? 'Reading in this range' : 'Readings in this range'}</p>
      </KpiCard>

      <KpiCard
        label="Days logged"
        testId="dashboard-days-logged"
        value={summary.daysWithReadings}
        unit={`of ${plural(totalDays, 'day', 'days')}`}
        trend={
          <Sparkline
            kind="presence"
            values={perDay.map((day) => day.count > 0)}
            summary={`${plural(summary.daysWithReadings, 'day', 'days')} with readings and ${plural(totalDays - summary.daysWithReadings, 'day', 'days')} without. Longest stretch without readings: ${plural(gap, 'day', 'days')}.`}
          />
        }
      >
        <p>Days with at least one reading</p>
      </KpiCard>
    </div>
  );
}

function Charts({ dashboard }: { readonly dashboard: DashboardResponse }) {
  const data = chartDataFor(dashboard);
  const axis = chartAxisFor(dashboard);
  const daily = dashboard.chart.mode === 'daily_average';
  const pointsText = daily ? 'daily averages' : 'readings';
  const description = daily
    ? 'Daily averages are placed at the start of each local date. Each day is measurement-weighted; points are not connected.'
    : 'Individual readings. Points are not connected.';
  const pressureDescription = daily
    ? 'Each bar connects the daily diastolic and systolic averages at the start of the local date. Daily averages are measurement-weighted; separate days are not connected.'
    : 'Each bar connects the diastolic and systolic values of one reading. Separate readings are not connected.';
  const chip = <StatusChip>{daily ? 'Daily averages' : 'Individual readings'}</StatusChip>;
  const hasPulse = data.some((datum) => datum.pulse !== null);
  const means = {
    systolic: meanLineValue(dashboard.summary.systolicMean),
    diastolic: meanLineValue(dashboard.summary.diastolicMean),
    pulse: meanLineValue(dashboard.summary.pulseMean),
  };

  return (
    <>
      <ChartCard
        className={styles.pressure}
        title="Blood pressure"
        status={chip}
        description={data.length > 0 ? pressureDescription : undefined}
        legend={
          data.length > 0 ? (
            <ChartLegend entries={legendEntries(dashboard, ['systolic', 'diastolic'])} />
          ) : undefined
        }
      >
        {data.length === 0 ? (
          <p>No blood-pressure readings in this range.</p>
        ) : (
          <MeasurementChart
            data={data}
            axis={axis}
            series={['systolic', 'diastolic']}
            means={means}
            mode={dashboard.chart.mode}
            timeZone={dashboard.timeZone}
            unit="mmHg"
            height={300}
            label={`Systolic and diastolic blood-pressure ${pointsText} for ${dashboard.fromDate} through ${dashboard.throughDate}.`}
          />
        )}
      </ChartCard>

      <ChartCard
        className={styles.pulse}
        title="Pulse"
        status={chip}
        description={hasPulse ? description : undefined}
        legend={
          hasPulse ? <ChartLegend entries={legendEntries(dashboard, ['pulse'])} /> : undefined
        }
      >
        {hasPulse ? (
          <MeasurementChart
            data={data}
            axis={axis}
            series={['pulse']}
            means={means}
            mode={dashboard.chart.mode}
            timeZone={dashboard.timeZone}
            unit="bpm"
            height={220}
            label={`Pulse ${pointsText} for ${dashboard.fromDate} through ${dashboard.throughDate}.`}
          />
        ) : (
          <p>
            {data.length === 0
              ? 'No pulse readings in this range.'
              : 'No pulse readings in this range. Pulse is optional when you add a reading.'}
          </p>
        )}
      </ChartCard>
    </>
  );
}

function LoadingState() {
  return (
    <div className={styles.loading}>
      <p role="status" className="visually-hidden">
        Loading dashboard…
      </p>
      <div className={styles.kpis} aria-hidden="true">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={`${styles.skeleton} ${styles.skeletonKpi}`} />
        ))}
      </div>
    </div>
  );
}

/**
 * The blood-pressure dashboard for the shared display range: key figures,
 * charts, recent readings and the accessible data table. A failed load is
 * shown as an error with a retry, never as an empty diary.
 */
export function Dashboard({ trackerId }: { readonly trackerId?: string }) {
  const { timeZone, range } = useDisplay();
  const { trackerReady, directoryReady, dashboardRefreshVersion } = useDiary();
  const { dashboard, loading, error, sessionExpired, retry } = useDashboard(
    timeZone,
    range,
    trackerId ? directoryReady : trackerReady,
    dashboardRefreshVersion,
    trackerId,
  );
  const ready = dashboard !== null && !loading && !error;

  if (!timeZone) return <SettingsUnavailable />;

  return (
    <div className={styles.dashboard}>
      <section aria-labelledby="dashboard-summary-heading">
        <h2 id="dashboard-summary-heading" className="visually-hidden">
          Summary
        </h2>
        {error ? (
          <StatePanel
            tone="error"
            testId="dashboard-error"
            icon={sessionExpired ? <LockIcon /> : <AlertIcon />}
            title={sessionExpired ? 'Session expired' : 'Dashboard unavailable'}
            actions={
              <>
                <button className="button" type="button" onClick={retry}>
                  Retry dashboard
                </button>
                {sessionExpired ? (
                  <a
                    className="button button-secondary"
                    href="/login"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open sign in in a new tab
                  </a>
                ) : null}
              </>
            }
          >
            <p>{error}</p>
            <p>
              No figures are shown until the dashboard loads; this does not mean your diary is
              empty.
            </p>
          </StatePanel>
        ) : null}
        {ready ? (
          <>
            {dashboard.todayIsIncomplete ? (
              <p className={styles.note} role="note">
                Today is incomplete. Counts and averages may change as readings are added.
              </p>
            ) : null}
            <KpiRow dashboard={dashboard} />
          </>
        ) : null}
        {!error && !ready ? <LoadingState /> : null}
      </section>

      <section className={styles.main} aria-labelledby="dashboard-charts-heading">
        <h2 id="dashboard-charts-heading" className="visually-hidden">
          Charts and recent readings
        </h2>
        {ready ? (
          <Charts dashboard={dashboard} />
        ) : error ? null : (
          <div
            className={`${styles.pressure} ${styles.skeleton} ${styles.skeletonChart}`}
            aria-hidden="true"
          />
        )}
        <RecentReadingsCard className={styles.recent} />
      </section>

      {ready ? <DataTable dashboard={dashboard} /> : null}
    </div>
  );
}
