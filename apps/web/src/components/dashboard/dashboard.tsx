'use client';

import type { DashboardResponse } from '@ownhealth/contracts';
import { formatExactMean } from '@ownhealth/domain';
import { useTranslations } from 'use-intl';

import { useDiary } from '../diary/diary-provider';
import { useFormatters } from '../i18n/formatters';
import { unitLabel } from '../i18n/unit-label';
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
  const t = useTranslations();
  const fmt = useFormatters();
  const mmHg = unitLabel('mmHg', 'application', t);
  const { summary, timeZone } = dashboard;
  const perDay = readingsPerDay(dashboard);
  const totalDays = perDay.length;
  const busiest = perDay.reduce((best, day) => (day.count > best.count ? day : best), perDay[0]!);
  const gap = longestGap(perDay);
  const localMean = (text: string | null) => (text === null ? null : fmt.decimal(text));
  const systolicMean = localMean(formatExactMean(summary.systolicMean));
  const diastolicMean = localMean(formatExactMean(summary.diastolicMean));
  const pulseMean = localMean(formatExactMean(summary.pulseMean));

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

  return (
    <div className={styles.kpis}>
      <KpiCard
        label={t('dashboard.kpi.latest')}
        emphasis
        testId="dashboard-latest"
        value={
          summary.latest ? (
            t('dashboard.kpi.pair', {
              systolic: fmt.count(summary.latest.systolicMmhg),
              diastolic: fmt.count(summary.latest.diastolicMmhg),
            })
          ) : (
            <NoValue />
          )
        }
        unit={summary.latest ? mmHg : undefined}
      >
        {summary.latest ? (
          <>
            <p>
              {summary.latest.pulseBpm === null
                ? t('dashboard.kpi.pulseNotRecorded')
                : t('dashboard.kpi.pulse', { value: fmt.count(summary.latest.pulseBpm) })}
            </p>
            <p>
              <time dateTime={summary.latest.occurredAt}>
                {fmt.instant(summary.latest.occurredAt, timeZone)}
              </time>
            </p>
          </>
        ) : (
          <p>{t('dashboard.kpi.noReadings')}</p>
        )}
      </KpiCard>

      <KpiCard
        label={t('dashboard.kpi.mean')}
        testId="dashboard-mean"
        value={
          systolicMean && diastolicMean ? (
            t('dashboard.kpi.pair', { systolic: systolicMean, diastolic: diastolicMean })
          ) : (
            <NoValue />
          )
        }
        unit={systolicMean && diastolicMean ? mmHg : undefined}
        trend={
          systolicRange && diastolicRange ? (
            <Sparkline
              kind="points"
              series={trend}
              summary={t('dashboard.kpi.trend', {
                mode: dashboard.chart.mode,
                count: data.length,
                systolicLow: fmt.decimal(systolicRange.lowest),
                systolicHigh: fmt.decimal(systolicRange.highest),
                systolicMean: trend[0]!.mean === null ? 'no' : 'yes',
                diastolicLow: fmt.decimal(diastolicRange.lowest),
                diastolicHigh: fmt.decimal(diastolicRange.highest),
                diastolicMean: trend[1]!.mean === null ? 'no' : 'yes',
              })}
            />
          ) : null
        }
      >
        {summary.systolicMean ? (
          <>
            <p>{t('dashboard.kpi.meanOf', { count: summary.systolicMean.sampleCount })}</p>
            <p>
              {pulseMean && summary.pulseMean
                ? t('dashboard.kpi.pulseMean', {
                    value: pulseMean,
                    count: fmt.count(summary.pulseMean.sampleCount),
                  })
                : t('dashboard.kpi.noPulse')}
            </p>
          </>
        ) : (
          <p>{t('dashboard.kpi.noReadings')}</p>
        )}
      </KpiCard>

      <KpiCard
        label={t('dashboard.kpi.readings')}
        testId="dashboard-reading-count"
        value={fmt.count(summary.readingCount)}
        trend={
          <Sparkline
            kind="bars"
            values={perDay.map((day) => day.count)}
            summary={
              busiest && busiest.count > 0
                ? t('dashboard.kpi.perDay', {
                    count: fmt.count(busiest.count),
                    date: fmt.localDate(busiest.localDate),
                  })
                : t('dashboard.kpi.perDayNone')
            }
          />
        }
      >
        <p>{t('dashboard.kpi.readingsInRange', { count: summary.readingCount })}</p>
      </KpiCard>

      <KpiCard
        label={t('dashboard.kpi.daysLogged')}
        testId="dashboard-days-logged"
        value={fmt.count(summary.daysWithReadings)}
        unit={t('dashboard.kpi.daysOf', { count: totalDays })}
        trend={
          <Sparkline
            kind="presence"
            values={perDay.map((day) => day.count > 0)}
            summary={t('dashboard.kpi.days', {
              logged: summary.daysWithReadings,
              missing: totalDays - summary.daysWithReadings,
              gap,
            })}
          />
        }
      >
        <p>{t('dashboard.kpi.daysHint')}</p>
      </KpiCard>
    </div>
  );
}

function Charts({ dashboard }: { readonly dashboard: DashboardResponse }) {
  const t = useTranslations();
  const fmt = useFormatters();
  const data = chartDataFor(dashboard);
  const axis = chartAxisFor(dashboard);
  const mode = dashboard.chart.mode;
  const from = fmt.localDate(dashboard.fromDate);
  const through = fmt.localDate(dashboard.throughDate);
  const raw = mode === 'raw';
  const description = raw
    ? t('dashboard.chart.descriptionRaw')
    : t('dashboard.chart.descriptionDaily');
  const pressureDescription = raw
    ? t('dashboard.chart.pressureDescriptionRaw')
    : t('dashboard.chart.pressureDescriptionDaily');
  const chip = (
    <StatusChip>
      {raw ? t('dashboard.chart.statusRaw') : t('dashboard.chart.statusDaily')}
    </StatusChip>
  );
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
        title={t('dashboard.chart.pressureTitle')}
        status={chip}
        description={data.length > 0 ? pressureDescription : undefined}
        legend={
          data.length > 0 ? (
            <ChartLegend entries={legendEntries(dashboard, ['systolic', 'diastolic'])} />
          ) : undefined
        }
      >
        {data.length === 0 ? (
          <p>{t('dashboard.chart.noPressure')}</p>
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
            label={t('dashboard.chart.pressureLabel', { mode, from, through })}
          />
        )}
      </ChartCard>

      <ChartCard
        className={styles.pulse}
        title={t('dashboard.chart.pulseTitle')}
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
            label={t('dashboard.chart.pulseLabel', { mode, from, through })}
          />
        ) : (
          <p>
            {data.length === 0
              ? t('dashboard.chart.noPulse')
              : t('dashboard.chart.noPulseOptional')}
          </p>
        )}
      </ChartCard>
    </>
  );
}

function LoadingState() {
  const t = useTranslations();
  return (
    <div className={styles.loading}>
      <p role="status" className="visually-hidden">
        {t('dashboard.loading')}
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
  const t = useTranslations();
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
          {t('dashboard.summaryHeading')}
        </h2>
        {error ? (
          <StatePanel
            tone="error"
            testId="dashboard-error"
            icon={sessionExpired ? <LockIcon /> : <AlertIcon />}
            title={sessionExpired ? t('common.sessionExpired') : t('dashboard.unavailable')}
            actions={
              <>
                <button className="button" type="button" onClick={retry}>
                  {t('dashboard.retry')}
                </button>
                {sessionExpired ? (
                  <a
                    className="button button-secondary"
                    href="/login"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('common.openSignIn')}
                  </a>
                ) : null}
              </>
            }
          >
            <p>{t(error)}</p>
            <p>{t('dashboard.notLoaded')}</p>
          </StatePanel>
        ) : null}
        {ready ? (
          <>
            {dashboard.todayIsIncomplete ? (
              <p className={styles.note} role="note">
                {t('dashboard.todayIncomplete')}
              </p>
            ) : null}
            <KpiRow dashboard={dashboard} />
          </>
        ) : null}
        {!error && !ready ? <LoadingState /> : null}
      </section>

      <section className={styles.main} aria-labelledby="dashboard-charts-heading">
        <h2 id="dashboard-charts-heading" className="visually-hidden">
          {t('dashboard.chartsHeading')}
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
