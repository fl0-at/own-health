'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';

import { useDiary } from '../diary/diary-provider';
import { DashboardIcon, HistoryIcon, PlusIcon, SettingsIcon } from '../ui/icons';

/**
 * Navigation destinations. Only features that exist today are listed; a new
 * destination is added here when its feature ships, never before.
 */
const DESTINATIONS = [
  { href: '/', label: 'nav.dashboard', Icon: DashboardIcon },
  { href: '/history', label: 'nav.history', Icon: HistoryIcon },
  { href: '/settings', label: 'nav.settings', Icon: SettingsIcon },
] as const;

/** Sidebar (desktop) and rail (tablet) navigation. */
export function SideNav() {
  const t = useTranslations();
  const pathname = usePathname();
  return (
    <nav className="side-nav" aria-label={t('nav.main')}>
      <ul className="nav-list">
        {DESTINATIONS.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link
              className="nav-link"
              href={href}
              aria-current={
                pathname === href || (href === '/' && pathname.startsWith('/trackers/'))
                  ? 'page'
                  : undefined
              }
            >
              <Icon />
              <span className="nav-label">{t(label)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Bottom navigation bar for phones: Dashboard, Add reading, History. */
export function BottomNav() {
  const t = useTranslations();
  const pathname = usePathname();
  const { openSheet } = useDiary();
  const [dashboard, history] = DESTINATIONS;
  return (
    <nav className="bottom-nav" aria-label={t('nav.main')}>
      <ul className="bottom-nav-list">
        <li>
          <Link
            className="bottom-nav-link"
            href={dashboard.href}
            aria-current={
              pathname === dashboard.href || pathname.startsWith('/trackers/') ? 'page' : undefined
            }
          >
            <dashboard.Icon />
            <span>{t(dashboard.label)}</span>
          </Link>
        </li>
        <li>
          <button className="bottom-nav-add" type="button" onClick={openSheet}>
            <span className="bottom-nav-add-icon">
              <PlusIcon />
            </span>
            <span>{t('shell.addReading')}</span>
          </button>
        </li>
        <li>
          <Link
            className="bottom-nav-link"
            href={history.href}
            aria-current={pathname === history.href ? 'page' : undefined}
          >
            <history.Icon />
            <span>{t(history.label)}</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}
