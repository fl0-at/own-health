import type { DashboardResponse } from '@ownhealth/contracts';
import { formatExactMean } from '@ownhealth/domain';

import { formatInstant } from '../format';
import styles from './data-table.module.css';

/**
 * The full text equivalent of both charts: every plotted point, with exact
 * values (and sample counts for daily means).
 */
export function DataTable({ dashboard }: { readonly dashboard: DashboardResponse }) {
  const { timeZone } = dashboard;
  return (
    <details className={styles.details}>
      <summary className={styles.summary}>
        Accessible data table ({dashboard.chart.points.length} points)
      </summary>
      {/* Focusable so keyboard users can scroll the table horizontally on narrow screens. */}
      <div className="table-scroll" role="region" aria-label="Chart data" tabIndex={0}>
        {dashboard.chart.mode === 'raw' ? (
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
                    <td>{formatInstant(point.occurredAt, timeZone)}</td>
                    <td>{point.systolicMmhg}</td>
                    <td>{point.diastolicMmhg}</td>
                    <td>{point.pulseBpm ?? 'Not recorded'}</td>
                  </tr>
                ) : null,
              )}
            </tbody>
          </table>
        ) : (
          <table>
            <caption>
              Daily measurement-weighted means in the selected range; sample counts are shown for
              each value.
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
                      {formatExactMean(point.systolicMean)} (n={point.systolicMean.sampleCount})
                    </td>
                    <td>
                      {formatExactMean(point.diastolicMean)} (n={point.diastolicMean.sampleCount})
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
        )}
      </div>
    </details>
  );
}
