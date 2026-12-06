'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useDiary } from '../diary/diary-provider';
import { DashboardIcon, HistoryIcon, PlusIcon, SettingsIcon } from '../ui/icons';

/**
 * Navigation destinations. Only features that exist today are listed; a new
 * destination is added here when its feature ships, never before.
 */
const DESTINATIONS = [
  { href: '/', label: 'Dashboard', Icon: DashboardIcon },
  { href: '/history', label: 'History', Icon: HistoryIcon },
  { href: '/settings', label: 'Settings', Icon: SettingsIcon },
] as const;

/** Sidebar (desktop) and rail (tablet) navigation. */
export function SideNav() {
  const pathname = usePathname();
  return (
    <nav className="side-nav" aria-label="Main">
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
              <span className="nav-label">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Bottom navigation bar for phones: Dashboard, Add reading, History. */
export function BottomNav() {
  const pathname = usePathname();
  const { openSheet } = useDiary();
  const [dashboard, history] = DESTINATIONS;
  return (
    <nav className="bottom-nav" aria-label="Main">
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
            <span>{dashboard.label}</span>
          </Link>
        </li>
        <li>
          <button className="bottom-nav-add" type="button" onClick={openSheet}>
            <span className="bottom-nav-add-icon">
              <PlusIcon />
            </span>
            <span>Add reading</span>
          </button>
        </li>
        <li>
          <Link
            className="bottom-nav-link"
            href={history.href}
            aria-current={pathname === history.href ? 'page' : undefined}
          >
            <history.Icon />
            <span>{history.label}</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}
