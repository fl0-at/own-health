'use client';

import {
  API_V1_PATHS,
  DashboardResponseSchema,
  ProblemSchema,
  type DashboardResponse,
} from '@ownhealth/contracts';
import {
  formatExactMean,
  getLocalDateRange,
  getLocalDateTickInstants,
  getPresetDateRange,
  LocalTimeError,
  toChartNumberProjection,
} from '@ownhealth/domain';
import {
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import { useEffect, useState, type FormEvent } from 'react';

interface DateRange {
  readonly fromDate: string;
  readonly throughDate: string;
}

interface ChartDatum {
  readonly x: number;
  readonly systolic: number;
  readonly diastolic: number;
  readonly pulse: number | null;
}

interface BloodPressureDashboardProps {
  readonly timeZone: string | null;
  readonly trackerReady: boolean;
  readonly refreshVersion: number;
}

function problemMessage(value: unknown): string | null {
  const parsed = ProblemSchema.safeParse(value);
  if (!parsed.success) {
    return null;
  }
  switch (parsed.data.code) {
    case 'date_range_too_large':
      return 'Choose a date range of 365 days or fewer.';
    case 'invalid_time_zone':
      return 'The browser time zone could not be used. Retry with a valid time zone.';
    case 'unauthenticated':
      return 'Your session expired. Sign in again to reload the dashboard.';
    default:
      return parsed.data.message;
  }
}

function dateTimeLabel(instant: string, timeZone: string, withTime: boolean): string {
  return new Intl.DateTimeFormat(
    undefined,
    withTime
      ? { dateStyle: 'medium', timeStyle: 'short', timeZone }
      : { dateStyle: 'medium', timeZone },
  ).format(new Date(instant));
}

function dateTickLabel(instant: number, timeZone: string, includeYear: boolean): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: '2-digit' } : {}),
    timeZone,
  }).format(new Date(instant));
}

function chartTooltipFormatter(
  timeZone: string,
  mode: DashboardResponse['chart']['mode'],
): NonNullable<TooltipProps['formatter']> {
  return (value, name, item) => {
    if (item.dataKey === 'x' && typeof value === 'number') {
      return [
        dateTimeLabel(new Date(value).toISOString(), timeZone, mode === 'raw'),
        mode === 'raw' ? 'Measurement time' : `Local date (${timeZone})`,
      ];
    }
    return [value, name];
  };
}

function chartDataFor(dashboard: DashboardResponse, timeZone: string): ChartDatum[] {
  return dashboard.chart.points.map((point) => {
    if (point.kind === 'reading') {
      return {
        x: new Date(point.occurredAt).getTime(),
        systolic: point.systolicMmhg,
        diastolic: point.diastolicMmhg,
        pulse: point.pulseBpm,
      };
    }

    const dayStart = getLocalDateRange(point.localDate, point.localDate, timeZone).startInclusive;
    return {
      x: new Date(dayStart).getTime(),
      systolic: toChartNumberProjection(point.systolicMean),
      diastolic: toChartNumberProjection(point.diastolicMean),
      pulse: point.pulseMean === null ? null : toChartNumberProjection(point.pulseMean),
    };
  });
}

function showMean(
  mean: DashboardResponse['summary']['systolicMean'],
  unit: string,
  emptyText = 'No readings',
): string {
  const value = formatExactMean(mean);
  return value === null ? emptyText : `${value} ${unit}`;
}

export function BloodPressureDashboard({
  timeZone,
  trackerReady,
  refreshVersion,
}: BloodPressureDashboardProps) {
  const [draftRange, setDraftRange] = useState<DateRange>({ fromDate: '', throughDate: '' });
  const [appliedRange, setAppliedRange] = useState<DateRange | null>(null);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!timeZone) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const preset = getPresetDateRange(30, timeZone);
      setDraftRange(preset);
      setAppliedRange(preset);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [timeZone]);

  useEffect(() => {
    if (!timeZone || !trackerReady || !appliedRange) {
      return;
    }

    const controller = new AbortController();
    const frame = window.requestAnimationFrame(() => {
      setLoading(true);
      setDashboard(null);
      setError(null);
      void (async () => {
        const query = new URLSearchParams({ ...appliedRange, timeZone });
        try {
          const response = await fetch(
            `${API_V1_PATHS.bloodPressureDashboard}?${query.toString()}`,
            {
              credentials: 'same-origin',
              cache: 'no-store',
              signal: controller.signal,
            },
          );
          if (!response.ok) {
            const body: unknown = await response.json().catch(() => null);
            setError(
              problemMessage(body) ??
                (response.status === 401
                  ? 'Your session expired. Sign in again to reload the dashboard.'
                  : 'The dashboard could not be loaded. Retry.'),
            );
            return;
          }
          const parsed = DashboardResponseSchema.safeParse(await response.json());
          if (!parsed.success) {
            setError('The dashboard response could not be verified. Retry.');
            return;
          }
          setDashboard(parsed.data);
        } catch {
          if (!controller.signal.aborted) {
            setError('The server could not be reached. Dashboard data is unavailable.');
          }
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        }
      })();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [appliedRange, refreshVersion, timeZone, trackerReady]);

  function applyRange(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!timeZone || !draftRange.fromDate || !draftRange.throughDate) {
      setError('Choose both a start date and an end date.');
      return;
    }

    try {
      getLocalDateRange(draftRange.fromDate, draftRange.throughDate, timeZone);
    } catch (rangeError) {
      if (rangeError instanceof RangeError && rangeError.message === 'date_range_too_large') {
        setError('Choose a date range of 365 days or fewer.');
      } else if (rangeError instanceof LocalTimeError) {
        setError('Choose a valid date range in chronological order.');
      } else {
        throw rangeError;
      }
      return;
    }

    setError(null);
    setDashboard(null);
    setAppliedRange({ ...draftRange });
  }

  function choosePreset(days: number): void {
    if (!timeZone) {
      return;
    }
    const range = getPresetDateRange(days, timeZone);
    setDraftRange(range);
    setError(null);
    setDashboard(null);
    setAppliedRange(range);
  }

  function retry(): void {
    if (appliedRange) {
      setDashboard(null);
      setAppliedRange({ ...appliedRange });
    }
  }

  const chartData = dashboard ? chartDataFor(dashboard, dashboard.timeZone) : [];
  const chartRange = dashboard
    ? getLocalDateRange(dashboard.fromDate, dashboard.throughDate, dashboard.timeZone)
    : null;
  const chartDomain: [number, number] | undefined = chartRange
    ? [Date.parse(chartRange.startInclusive), Date.parse(chartRange.endExclusive)]
    : undefined;
  const chartTicks = dashboard
    ? getLocalDateTickInstants(dashboard.fromDate, dashboard.throughDate, dashboard.timeZone).map(
        Date.parse,
      )
    : [];
  const includeTickYear = dashboard
    ? dashboard.fromDate.slice(0, 4) !== dashboard.throughDate.slice(0, 4)
    : false;
  const hasPulse = chartData.some((point) => point.pulse !== null);
  const pointDescription =
    dashboard?.chart.mode === 'daily_average'
      ? 'Daily averages are placed at the start of each local date. Each day is measurement-weighted; points are not connected.'
      : 'Individual readings. Points are not connected.';

  return (
    <section className="card dashboard-card" aria-labelledby="dashboard-heading">
      <div className="section-heading">
        <div>
          <h2 id="dashboard-heading">Blood-pressure dashboard</h2>
          <p className="muted">
            {timeZone
              ? `Date boundaries use your browser's ${timeZone} time zone. No readings are interpolated.`
              : 'Date boundaries use your browser time zone. No readings are interpolated.'}
          </p>
        </div>
      </div>

      <form className="dashboard-controls" onSubmit={applyRange} noValidate>
        <div className="field">
          <label htmlFor="dashboard-from-date">From</label>
          <input
            id="dashboard-from-date"
            type="date"
            required
            value={draftRange.fromDate}
            disabled={!timeZone || !trackerReady || loading}
            onChange={(event) =>
              setDraftRange((current) => ({ ...current, fromDate: event.target.value }))
            }
          />
        </div>
        <div className="field">
          <label htmlFor="dashboard-through-date">Through</label>
          <input
            id="dashboard-through-date"
            type="date"
            required
            value={draftRange.throughDate}
            disabled={!timeZone || !trackerReady || loading}
            onChange={(event) =>
              setDraftRange((current) => ({ ...current, throughDate: event.target.value }))
            }
          />
        </div>
        <button className="button" type="submit" disabled={!timeZone || !trackerReady || loading}>
          Apply range
        </button>
        <div className="dashboard-presets" role="group" aria-label="Quick date ranges">
          {[7, 30, 90, 365].map((days) => (
            <button
              className="button button-secondary"
              type="button"
              key={days}
              disabled={!timeZone || !trackerReady || loading}
              onClick={() => choosePreset(days)}
            >
              Last {days} days
            </button>
          ))}
        </div>
      </form>

      {timeZone ? (
        <p className="muted">
          Selected range: {appliedRange?.fromDate ?? '—'} through {appliedRange?.throughDate ?? '—'}{' '}
          ({timeZone}, inclusive)
        </p>
      ) : (
        <p role="status">Detecting browser time zone…</p>
      )}
      {!trackerReady && timeZone ? <p role="status">Preparing your tracker…</p> : null}
      {loading ? <p role="status">Loading dashboard…</p> : null}
      {error ? (
        <div className="error-block" role="alert">
          <p className="error">{error}</p>
          {error.includes('session expired') ? (
            <a href="/login" target="_blank" rel="noreferrer">
              Open sign in in a new tab
            </a>
          ) : null}
          <button className="button button-secondary" type="button" onClick={retry}>
            Retry dashboard
          </button>
        </div>
      ) : null}

      {dashboard && timeZone && chartDomain && !loading ? (
        <>
          {dashboard.todayIsIncomplete ? (
            <p className="muted" role="note">
              Today is incomplete. Counts and averages may change as readings are added.
            </p>
          ) : null}

          <dl className="dashboard-summary">
            <div>
              <dt>Readings</dt>
              <dd data-testid="dashboard-reading-count">{dashboard.summary.readingCount}</dd>
            </div>
            <div>
              <dt>Days with readings</dt>
              <dd>{dashboard.summary.daysWithReadings}</dd>
            </div>
            <div>
              <dt>Mean systolic</dt>
              <dd>{showMean(dashboard.summary.systolicMean, 'mmHg')}</dd>
            </div>
            <div>
              <dt>Mean diastolic</dt>
              <dd>{showMean(dashboard.summary.diastolicMean, 'mmHg')}</dd>
            </div>
            <div>
              <dt>Mean pulse</dt>
              <dd>{showMean(dashboard.summary.pulseMean, 'bpm', 'No pulse readings')}</dd>
            </div>
            <div>
              <dt>Latest in range</dt>
              <dd>
                {dashboard.summary.latest
                  ? `${dashboard.summary.latest.systolicMmhg}/${dashboard.summary.latest.diastolicMmhg} mmHg`
                  : 'No readings'}
              </dd>
              {dashboard.summary.latest ? (
                <dd>{dateTimeLabel(dashboard.summary.latest.occurredAt, timeZone, true)}</dd>
              ) : null}
            </div>
          </dl>

          <div className="chart-section">
            <div>
              <h3>Blood pressure (mmHg)</h3>
              <p className="muted">{pointDescription}</p>
            </div>
            {chartData.length === 0 ? (
              <p>No blood-pressure readings in this range.</p>
            ) : (
              <div
                className="chart-container"
                role="img"
                aria-label={`Systolic and diastolic blood-pressure ${dashboard.chart.mode === 'daily_average' ? 'daily averages' : 'readings'} for ${dashboard.fromDate} through ${dashboard.throughDate}.`}
              >
                <ResponsiveContainer width="100%" height={300}>
                  <ScatterChart
                    accessibilityLayer
                    data={chartData}
                    margin={{ left: 12, right: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      type="number"
                      dataKey="x"
                      domain={chartDomain}
                      allowDataOverflow
                      ticks={chartTicks}
                      tickFormatter={(value: number) =>
                        dateTickLabel(value, timeZone, includeTickYear)
                      }
                    />
                    <YAxis domain={['auto', 'auto']} unit=" mmHg" />
                    <Tooltip formatter={chartTooltipFormatter(timeZone, dashboard.chart.mode)} />
                    <Legend />
                    <Scatter
                      dataKey="systolic"
                      name="Systolic"
                      fill="var(--color-series-systolic)"
                    />
                    <Scatter
                      dataKey="diastolic"
                      name="Diastolic"
                      fill="var(--color-series-diastolic)"
                    />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {hasPulse ? (
            <div className="chart-section">
              <div>
                <h3>Pulse (bpm)</h3>
                <p className="muted">{pointDescription}</p>
              </div>
              <div
                className="chart-container"
                role="img"
                aria-label={`Pulse ${dashboard.chart.mode === 'daily_average' ? 'daily averages' : 'readings'} for ${dashboard.fromDate} through ${dashboard.throughDate}.`}
              >
                <ResponsiveContainer width="100%" height={260}>
                  <ScatterChart
                    accessibilityLayer
                    data={chartData}
                    margin={{ left: 12, right: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      type="number"
                      dataKey="x"
                      domain={chartDomain}
                      allowDataOverflow
                      ticks={chartTicks}
                      tickFormatter={(value: number) =>
                        dateTickLabel(value, timeZone, includeTickYear)
                      }
                    />
                    <YAxis domain={['auto', 'auto']} unit=" bpm" />
                    <Tooltip formatter={chartTooltipFormatter(timeZone, dashboard.chart.mode)} />
                    <Scatter dataKey="pulse" name="Pulse" fill="var(--color-series-pulse)" />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : null}

          <details className="dashboard-data">
            <summary>Accessible data table ({dashboard.chart.points.length} points)</summary>
            {dashboard.chart.mode === 'raw' ? (
              <div className="table-scroll">
                <table>
                  <caption>Individual blood-pressure readings in the selected range</caption>
                  <thead>
                    <tr>
                      <th scope="col">Measurement time ({timeZone})</th>
                      <th scope="col">Systolic (mmHg)</th>
                      <th scope="col">Diastolic (mmHg)</th>
                      <th scope="col">Pulse (bpm)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.chart.points.map((point) =>
                      point.kind === 'reading' ? (
                        <tr key={point.id}>
                          <td>{dateTimeLabel(point.occurredAt, timeZone, true)}</td>
                          <td>{point.systolicMmhg}</td>
                          <td>{point.diastolicMmhg}</td>
                          <td>{point.pulseBpm ?? 'Not recorded'}</td>
                        </tr>
                      ) : null,
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="table-scroll">
                <table>
                  <caption>
                    Daily measurement-weighted means in the selected range; sample counts are shown
                    for each value.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Local date ({timeZone})</th>
                      <th scope="col">Systolic mean (mmHg)</th>
                      <th scope="col">Diastolic mean (mmHg)</th>
                      <th scope="col">Pulse mean (bpm)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.chart.points.map((point) =>
                      point.kind === 'daily_average' ? (
                        <tr key={point.localDate}>
                          <td>{point.localDate}</td>
                          <td>
                            {formatExactMean(point.systolicMean)} (n=
                            {point.systolicMean.sampleCount})
                          </td>
                          <td>
                            {formatExactMean(point.diastolicMean)} (n=
                            {point.diastolicMean.sampleCount})
                          </td>
                          <td>
                            {point.pulseMean
                              ? `${formatExactMean(point.pulseMean)} (n=${point.pulseMean.sampleCount})`
                              : 'No pulse readings'}
                          </td>
                        </tr>
                      ) : null,
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </details>
        </>
      ) : null}
    </section>
  );
}
