'use client';

import type { DashboardResponse } from '@ownhealth/contracts';
import { formatExactMean, type ExactMean } from '@ownhealth/domain';
import { useTranslations } from 'use-intl';

import { useFormatters } from '../i18n/formatters';
import styles from './data-table.module.css';

/**
 * The full text equivalent of both charts: every plotted point, with exact
 * values (and sample counts for daily means).
 */
export function DataTable({ dashboard }: { readonly dashboard: DashboardResponse }) {
  const t = useTranslations();
  const fmt = useFormatters();
  const { timeZone } = dashboard;
  const meanCell = (mean: ExactMean) =>
    t('dashboard.table.meanCell', {
      value: fmt.decimal(formatExactMean(mean) ?? ''),
      count: fmt.count(mean.sampleCount),
    });
  return (
    <details className={styles.details}>
      <summary className={styles.summary}>
        {t('dashboard.table.summary', { count: dashboard.chart.points.length })}
      </summary>
      {/* Focusable so keyboard users can scroll the table horizontally on narrow screens. */}
      <div
        className="table-scroll"
        role="region"
        aria-label={t('dashboard.table.region')}
        tabIndex={0}
      >
        {dashboard.chart.mode === 'raw' ? (
          <table>
            <caption>{t('dashboard.table.rawCaption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('dashboard.table.time', { zone: timeZone })}</th>
                <th scope="col">{t('dashboard.table.systolic')}</th>
                <th scope="col">{t('dashboard.table.diastolic')}</th>
                <th scope="col">{t('dashboard.table.pulse')}</th>
              </tr>
            </thead>
            <tbody>
              {dashboard.chart.points.map((point) =>
                point.kind === 'reading' ? (
                  <tr key={point.id}>
                    <td>{fmt.instant(point.occurredAt, timeZone)}</td>
                    <td>{fmt.count(point.systolicMmhg)}</td>
                    <td>{fmt.count(point.diastolicMmhg)}</td>
                    <td>
                      {point.pulseBpm === null
                        ? t('dashboard.table.notRecorded')
                        : fmt.count(point.pulseBpm)}
                    </td>
                  </tr>
                ) : null,
              )}
            </tbody>
          </table>
        ) : (
          <table>
            <caption>{t('dashboard.table.dailyCaption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('dashboard.table.date', { zone: timeZone })}</th>
                <th scope="col">{t('dashboard.table.systolicMean')}</th>
                <th scope="col">{t('dashboard.table.diastolicMean')}</th>
                <th scope="col">{t('dashboard.table.pulseMean')}</th>
              </tr>
            </thead>
            <tbody>
              {dashboard.chart.points.map((point) =>
                point.kind === 'daily_average' ? (
                  <tr key={point.localDate}>
                    <td>
                      <time dateTime={point.localDate}>{fmt.localDate(point.localDate)}</time>
                    </td>
                    <td>{meanCell(point.systolicMean)}</td>
                    <td>{meanCell(point.diastolicMean)}</td>
                    <td>
                      {point.pulseMean ? meanCell(point.pulseMean) : t('dashboard.kpi.noPulse')}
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
