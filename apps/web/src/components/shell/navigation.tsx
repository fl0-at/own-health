'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef } from 'react';
import { useTranslations } from 'use-intl';

import { useDiary } from '../diary/diary-provider';
import { gearSix, listBullets, plus, squaresFour } from '@ownhealth/icons';

import { Icon } from '../ui/icon';

/**
 * Navigation destinations. Only features that exist today are listed; a new
 * destination is added here when its feature ships, never before.
 */
const DESTINATIONS = [
  { href: '/', label: 'nav.dashboard', icon: squaresFour },
  { href: '/history', label: 'nav.history', icon: listBullets },
  { href: '/settings', label: 'nav.settings', icon: gearSix },
] as const;

/** Sidebar (desktop) and rail (tablet) navigation. */
export function SideNav() {
  const t = useTranslations();
  const pathname = usePathname();
  return (
    <nav className="side-nav" aria-label={t('nav.main')}>
      <ul className="nav-list">
        {DESTINATIONS.map(({ href, label, icon }) => {
          const current = pathname === href || (href === '/' && pathname.startsWith('/trackers/'));
          return (
            <li key={href}>
              <Link className="nav-link" href={href} aria-current={current ? 'page' : undefined}>
                <Icon icon={icon} weight={current ? 'fill' : 'regular'} />
                <span className="nav-label">{t(label)}</span>
              </Link>
            </li>
          );
        })}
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
  const onDashboard = pathname === dashboard.href || pathname.startsWith('/trackers/');
  const onHistory = pathname === history.href;
  const navRef = useRef<HTMLElement>(null);
  // Long labels, text spacing and the safe area make the bar taller than its minimum, so
  // the space reserved below the content follows its rendered height. The CSSOM write is
  // permitted by the CSP, unlike a `style` attribute. Hidden (desktop) it measures 0.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const root = document.documentElement;
    const write = () =>
      root.style.setProperty(
        '--bottom-nav-space',
        `${Math.ceil(nav.getBoundingClientRect().height)}px`,
      );
    write();
    const observer = new ResizeObserver(write);
    observer.observe(nav, { box: 'border-box' });
    return () => {
      observer.disconnect();
      root.style.removeProperty('--bottom-nav-space');
    };
  }, []);
  return (
    <nav ref={navRef} className="bottom-nav" aria-label={t('nav.main')}>
      <ul className="bottom-nav-list">
        <li>
          <Link
            className="bottom-nav-link"
            href={dashboard.href}
            aria-current={onDashboard ? 'page' : undefined}
          >
            <Icon icon={dashboard.icon} weight={onDashboard ? 'fill' : 'regular'} />
            <span>{t(dashboard.label)}</span>
          </Link>
        </li>
        <li>
          <button className="bottom-nav-add" type="button" onClick={openSheet}>
            <span className="bottom-nav-add-icon">
              <Icon icon={plus} />
            </span>
            <span>{t('shell.addReading')}</span>
          </button>
        </li>
        <li>
          <Link
            className="bottom-nav-link"
            href={history.href}
            aria-current={onHistory ? 'page' : undefined}
          >
            <Icon icon={history.icon} weight={onHistory ? 'fill' : 'regular'} />
            <span>{t(history.label)}</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}
