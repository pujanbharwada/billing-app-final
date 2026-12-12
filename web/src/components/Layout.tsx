import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useSettings } from '../context/SettingsContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { APP_NAME } from '../config/constants';
import { Button } from './UI';
import { ExpiryReminder } from './ExpiryReminder';

type NavItem = { to: string; labelKey: string; icon: string; end?: boolean };

const NAV: NavItem[] = [
  { to: '/', labelKey: 'dashboard', icon: '🏠', end: true },
  { to: '/billing', labelKey: 'newBill', icon: '🧾' },
  { to: '/online-orders', labelKey: 'onlineOrders', icon: '🛍️' },
  { to: '/customers', labelKey: 'customers', icon: '👥' },
  { to: '/items', labelKey: 'items', icon: '📦' },
  { to: '/inventory', labelKey: 'inventory', icon: '📊' },
  { to: '/history', labelKey: 'billHistory', icon: '🗂️' },
  { to: '/settings', labelKey: 'settings', icon: '⚙️' },
];

const NATIVE_TABS: NavItem[] = [
  { to: '/', labelKey: 'dashboard', icon: '🏠', end: true },
  { to: '/billing', labelKey: 'newBill', icon: '🧾' },
  { to: '/online-orders', labelKey: 'onlineOrders', icon: '🛍️' },
  { to: '/items', labelKey: 'items', icon: '📦' },
];

const MORE_ITEMS: NavItem[] = [
  { to: '/customers', labelKey: 'customers', icon: '👥' },
  { to: '/inventory', labelKey: 'inventory', icon: '📊' },
  { to: '/history', labelKey: 'billHistory', icon: '🗂️' },
  { to: '/settings', labelKey: 'settings', icon: '⚙️' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const { settings, store } = useSettings();
  const { status, daysLeft } = useSubscription();
  const { lang, setLang, t, languages } = useLanguage();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  const isNative = Capacitor.isNativePlatform();

  useEffect(() => {
    if (!moreOpen) return;
    const onBack = (e: Event) => {
      e.preventDefault();
      setMoreOpen(false);
    };
    window.addEventListener('app:back', onBack);
    return () => window.removeEventListener('app:back', onBack);
  }, [moreOpen]);

  useEffect(() => {
    setMoreOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const activeNav = NAV.find(n =>
    n.end ? location.pathname === n.to : location.pathname.startsWith(n.to),
  );
  const nativeTitle =
    location.pathname === '/upgrade'
      ? 'Upgrade Plan'
      : activeNav
      ? t(activeNav.labelKey)
      : settings?.shop_name || APP_NAME;

  const isMoreRoute = MORE_ITEMS.some(m => location.pathname.startsWith(m.to)) || location.pathname === '/upgrade';
  const showFab = !location.pathname.startsWith('/billing') && !location.pathname.startsWith('/settings') && !location.pathname.startsWith('/upgrade');

  const planBadgeText =
    status === 'trial'
      ? `🎁 ${daysLeft}d Trial`
      : status === 'active'
      ? daysLeft === -1
        ? '✨ Permanent'
        : `✨ ${daysLeft}d Active`
      : '⚠️ Expired';

  if (isNative) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
        <header className="native-topbar">
          <div className="row gap-sm" style={{ minWidth: 0, flex: 1 }}>
            {settings?.logo_url ? (
              <img
                src={settings.logo_url}
                alt=""
                style={{ width: 34, height: 34, borderRadius: 9, objectFit: 'cover', flexShrink: 0 }}
              />
            ) : (
              <img
                src="/icon.png"
                alt={APP_NAME}
                style={{ width: 34, height: 34, borderRadius: 9, objectFit: 'cover', flexShrink: 0 }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 17,
                  fontWeight: 800,
                  lineHeight: 1.2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {nativeTitle}
              </div>
              <div
                className="muted"
                style={{
                  fontSize: 11,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {settings?.shop_name || APP_NAME} · {store.label}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            style={{
              height: 34,
              padding: '0 10px',
              borderRadius: 999,
              border: `1px solid ${status === 'active' ? 'var(--success)' : 'var(--warning)'}`,
              background: status === 'active' ? 'var(--success-soft)' : 'var(--warning-soft)',
              color: status === 'active' ? 'var(--success)' : 'var(--warning)',
              fontSize: 11,
              fontWeight: 800,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {planBadgeText} · ⋮
          </button>
        </header>

        <ExpiryReminder />

        {isOffline ? (
          <div
            style={{
              background: 'var(--warning-soft)',
              color: 'var(--warning)',
              borderBottom: '1px solid var(--warning)',
              padding: '8px 14px',
              fontSize: 12,
              fontWeight: 600,
              textAlign: 'center',
            }}
          >
            📡 Offline mode — changes are saved locally and will auto-sync when online
          </div>
        ) : null}

        <div
          className="page-enter"
          style={{
            flex: 1,
            padding: '14px 14px calc(92px + env(safe-area-inset-bottom, 0px))',
            width: '100%',
          }}
        >
          {children}
        </div>

        {showFab ? (
          <button
            type="button"
            className="native-fab"
            onClick={() => navigate('/billing')}
            aria-label="New Bill"
          >
            +
          </button>
        ) : null}

        <nav className="native-bottom-nav">
          {NATIVE_TABS.map(tab => {
            const active = tab.end
              ? location.pathname === tab.to
              : location.pathname.startsWith(tab.to);
            return (
              <button
                key={tab.to}
                type="button"
                className={`native-tab ${active ? 'active' : ''}`}
                onClick={() => navigate(tab.to)}
              >
                <span className="native-tab-icon">{tab.icon}</span>
                <span>{t(tab.labelKey)}</span>
              </button>
            );
          })}
          <button
            type="button"
            className={`native-tab ${moreOpen || isMoreRoute ? 'active' : ''}`}
            onClick={() => setMoreOpen(true)}
          >
            <span className="native-tab-icon">☰</span>
            <span>More</span>
          </button>
        </nav>

        {moreOpen ? (
          <div className="native-sheet-backdrop" onClick={() => setMoreOpen(false)}>
            <div className="native-sheet" onClick={e => e.stopPropagation()}>
              <div className="native-sheet-handle" />
              <div className="row spread" style={{ marginBottom: 12 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 17 }}>
                    {settings?.shop_name || APP_NAME}
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>{user?.email}</div>
                </div>
                <span className={`badge ${status === 'active' ? 'badge-success' : 'badge-warning'}`}>
                  {planBadgeText}
                </span>
              </div>

              <div style={{ marginBottom: 12 }}>
                <select
                  value={lang}
                  onChange={e => setLang(e.target.value as any)}
                  className="input"
                  style={{ height: 42 }}
                >
                  {languages.map(l => (
                    <option key={l.key} value={l.key}>
                      🌐 {l.flag} {l.nativeName} ({l.label})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
                {(
                  [
                    { key: 'light', label: '☀️ Light' },
                    { key: 'dark', label: '🌙 Dark' },
                    { key: 'auto', label: '🌓 Auto' },
                  ] as { key: ThemeMode; label: string }[]
                ).map(opt => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setTheme(opt.key)}
                    style={{
                      padding: '8px 6px',
                      borderRadius: 10,
                      border: `1.5px solid ${theme === opt.key ? 'var(--primary)' : 'var(--border)'}`,
                      background: theme === opt.key ? 'var(--primary-soft)' : 'var(--surface-2)',
                      color: theme === opt.key ? 'var(--primary)' : 'var(--text)',
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, marginBottom: 14 }}>
                {MORE_ITEMS.map(item => (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      navigate(item.to);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '14px 12px',
                      borderRadius: 12,
                      border: '1px solid var(--border)',
                      background: location.pathname.startsWith(item.to)
                        ? 'var(--primary-soft)'
                        : 'var(--surface-2)',
                      color: location.pathname.startsWith(item.to)
                        ? 'var(--primary)'
                        : 'var(--text)',
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ fontSize: 20 }}>{item.icon}</span>
                    <span>{t(item.labelKey)}</span>
                  </button>
                ))}
              </div>

              <Button
                title="⚡ Upgrade / Extend Plan"
                block
                onClick={() => {
                  setMoreOpen(false);
                  navigate('/upgrade');
                }}
              />
              <div style={{ marginTop: 10 }}>
                <Button title={t('logOut')} variant="danger" block onClick={signOut} />
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  const sidebar = (
    <aside
      style={{
        width: 'var(--sidebar-w)',
        background: 'var(--surface)',
        borderRight: '1px solid var(--border)',
        padding: '16px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        height: '100vh',
        position: 'sticky',
        top: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '4px 10px 14px',
        }}
      >
        {settings?.logo_url ? (
          <img
            src={settings.logo_url}
            alt=""
            style={{ width: 32, height: 32, borderRadius: 7, objectFit: 'cover' }}
          />
        ) : (
          <img
            src="/logo.png"
            alt="BusinessSathi Logo"
            style={{ height: 32, width: 'auto', objectFit: 'contain' }}
          />
        )}
        <div style={{ minWidth: 0 }}>
          <strong
            style={{
              fontSize: 16,
              display: 'block',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {settings?.shop_name || APP_NAME}
          </strong>
          <span className="muted" style={{ fontSize: 11 }}>
            {store.label}
          </span>
        </div>
      </div>
      {NAV.map(n => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          onClick={() => setDrawerOpen(false)}
          style={({ isActive }) => ({
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '10px 14px',
            borderRadius: 'var(--radius-md)',
            fontWeight: 600,
            color: isActive ? 'var(--primary)' : 'var(--text)',
            background: isActive ? 'var(--primary-soft)' : 'transparent',
          })}
        >
          <span style={{ fontSize: 18 }}>{n.icon}</span>
          {t(n.labelKey)}
        </NavLink>
      ))}
    </aside>
  );

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <div className="sidebar-desktop">{sidebar}</div>
      {drawerOpen ? (
        <div
          onClick={() => setDrawerOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            zIndex: 90,
          }}
        >
          <div onClick={e => e.stopPropagation()}>{sidebar}</div>
        </div>
      ) : null}
      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 22px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface)',
            position: 'sticky',
            top: 0,
            zIndex: 40,
          }}
        >
          <div className="row gap-sm" style={{ alignItems: 'center' }}>
            <button
              className="btn btn-ghost btn-sm mobile-only"
              onClick={() => setDrawerOpen(true)}
              style={{ padding: '0 10px' }}
            >
              ☰
            </button>
          </div>
          <div ref={menuRef} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              onClick={() => {
                setMenuOpen(false);
                navigate('/upgrade');
              }}
              className={`badge ${status === 'active' ? 'badge-success' : status === 'trial' ? 'badge-warning' : 'badge-danger'}`}
              style={{ cursor: 'pointer' }}
              title="View subscription plan"
            >
              {planBadgeText}
            </span>
            <button
              type="button"
              onClick={() => setMenuOpen(o => !o)}
              className="btn btn-ghost btn-sm"
              style={{
                borderColor: 'var(--border)',
                color: 'var(--text)',
                background: menuOpen ? 'var(--surface-2)' : 'var(--surface)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontWeight: 700,
              }}
            >
              <span>⋮ More Options</span>
              <span style={{ fontSize: 11, opacity: 0.7 }}>{menuOpen ? '▲' : '▼'}</span>
            </button>

            {menuOpen ? (
              <div
                className="card page-enter"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  right: 0,
                  width: 280,
                  padding: 14,
                  boxShadow: 'var(--shadow-lg)',
                  zIndex: 100,
                }}
              >
                <div
                  style={{
                    paddingBottom: 10,
                    marginBottom: 10,
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <div className="muted" style={{ fontSize: 11 }}>{t('signedInAs')}</div>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: 13,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      marginTop: 2,
                    }}
                  >
                    {user?.email}
                  </div>
                  <div
                    style={{
                      marginTop: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      color: status === 'active' ? 'var(--success)' : status === 'trial' ? 'var(--warning)' : 'var(--danger)',
                    }}
                  >
                    {status === 'trial'
                      ? `🎁 ${t('freeTrial')} · ${daysLeft} ${t('daysRemaining')}`
                      : status === 'active'
                      ? daysLeft === -1
                        ? '✨ Active Plan · Permanent Access'
                        : `✨ Active Plan · ${daysLeft} ${t('daysRemaining')}`
                      : '⚠️ Trial Expired'}
                  </div>
                </div>

                <div style={{ marginBottom: 10 }}>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                    🎨 Appearance
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {(
                      [
                        { key: 'light', label: '☀️ Light' },
                        { key: 'dark', label: '🌙 Dark' },
                        { key: 'auto', label: '🌓 Auto' },
                      ] as { key: ThemeMode; label: string }[]
                    ).map(opt => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setTheme(opt.key)}
                        style={{
                          padding: '6px 4px',
                          borderRadius: 8,
                          border: `1px solid ${theme === opt.key ? 'var(--primary)' : 'var(--border)'}`,
                          background: theme === opt.key ? 'var(--primary-soft)' : 'var(--surface-2)',
                          color: theme === opt.key ? 'var(--primary)' : 'var(--text)',
                          fontWeight: 700,
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ marginBottom: 10 }}>
                  <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                    🌐 {t('language')}
                  </div>
                  <select
                    value={lang}
                    onChange={e => setLang(e.target.value as any)}
                    className="input"
                    style={{ height: 36, fontSize: 13, padding: '0 10px' }}
                  >
                    {languages.map(l => (
                      <option key={l.key} value={l.key}>
                        {l.flag} {l.nativeName}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate('/upgrade');
                    }}
                    className="btn btn-sm btn-block"
                    style={{
                      background: 'var(--warning-soft)',
                      color: 'var(--warning)',
                      border: '1px solid var(--warning)',
                      fontWeight: 700,
                    }}
                  >
                    ⚡ Upgrade Plan
                  </button>
                  <a
                    href="/BusinessSathi.apk"
                    download="BusinessSathi.apk"
                    onClick={() => setMenuOpen(false)}
                    className="btn btn-secondary btn-sm btn-block"
                    style={{ textDecoration: 'none', fontWeight: 700 }}
                  >
                    📲 {t('downloadOurApp')}
                  </a>
                  <Button
                    title={t('logOut')}
                    variant="danger"
                    small
                    block
                    onClick={() => {
                      setMenuOpen(false);
                      signOut();
                    }}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </header>
        <ExpiryReminder />
        {isOffline ? (
          <div
            style={{
              background: 'var(--warning-soft)',
              color: 'var(--warning)',
              borderBottom: '1px solid var(--warning)',
              padding: '8px 16px',
              fontSize: 13,
              fontWeight: 600,
              textAlign: 'center',
            }}
          >
            📡 Offline mode — changes are saved locally and will auto-sync when online
          </div>
        ) : null}
        <div
          className="page-enter"
          style={{ padding: '24px 22px', maxWidth: 1080, width: '100%', margin: '0 auto' }}
        >
          {children}
        </div>
      </main>
      <style>{`
        .sidebar-desktop { display: block; }
        .mobile-only { display: none; }
        @media (max-width: 860px) {
          .sidebar-desktop { display: none; }
          .mobile-only { display: inline-flex; }
        }
      `}</style>
    </div>
  );
}
