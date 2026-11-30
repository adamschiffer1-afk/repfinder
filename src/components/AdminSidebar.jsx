'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faHouse,
  faBoxOpen,
  faChartLine,
  faUsers,
  faUserTie,
  faGear,
  faArrowRightFromBracket,
} from '@fortawesome/free-solid-svg-icons';
import styles from '@/styles/AdminSidebar.module.css';

const NAV = [
  { href: '/admin-99x-hsd',           label: 'Dashboard',   icon: faHouse },
  { href: '/admin-99x-hsd/products',  label: 'Produkty',    icon: faBoxOpen },
  { href: '/admin-99x-hsd/stats',     label: 'Statystyki',  icon: faChartLine },
  { href: '/admin-99x-hsd/users',     label: 'Użytkownicy', icon: faUsers },
  { href: '/admin-99x-hsd/workers',   label: 'Pracownicy',  icon: faUserTie },
  { href: '/admin-99x-hsd/settings',  label: 'Ustawienia',  icon: faGear },
];

export default function AdminSidebar() {
  const pathname = usePathname();

  const isActive = (href) => {
    if (href === '/admin-99x-hsd') return pathname === href;
    return pathname.startsWith(href);
  };

  return (
    <nav className={styles.sidebar}>
      {/* Logo */}
      <div className={styles.logoWrap}>
        <img src="/images/nowelogo.png" alt="RepFinder" className={styles.logoImage} />
        <div className={styles.logoText}>
          <span className={styles.logoMain}>RepFinder</span>
          <span className={styles.logoSub}>Admin</span>
        </div>
      </div>

      {/* Nav label */}
      <span className={styles.navLabel}>Nawigacja</span>

      {/* Links */}
      <ul className={styles.navList}>
        {NAV.map(({ href, label, icon }) => (
          <li key={href}>
            <Link
              href={href}
              className={`${styles.navLink} ${isActive(href) ? styles.active : ''}`}
              aria-current={isActive(href) ? 'page' : undefined}
            >
              <FontAwesomeIcon icon={icon} className={styles.navIcon} fixedWidth />
              <span className={styles.navLinkText}>{label}</span>
            </Link>
          </li>
        ))}
      </ul>

      {/* Bottom: logout */}
      <div className={styles.bottomSection}>
        <form action="/api/auth/signout" method="POST">
          <button type="submit" className={styles.logoutBtn}>
            <FontAwesomeIcon icon={faArrowRightFromBracket} className={styles.navIcon} fixedWidth />
            <span className={styles.navLinkText}>Wyloguj</span>
          </button>
        </form>
      </div>
    </nav>
  );
}
