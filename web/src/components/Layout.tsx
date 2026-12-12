import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { useAuth } from '../context/AuthContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useSettings } from '../context/SettingsContext';
import { useLanguage } from '../context/LanguageContext';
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
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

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
  }, [location.pathname]);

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

          <div className="row gap-sm" style={{ flexShrink: 0 }}>
            <select
              value={lang}
              onChange={e => setLang(e.target.value as any)}
              style={{
                height: 34,
                padding: '0 8px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--surface-2)',
                color: 'var(--text)',
                fontWeight: 700,
                fontSize: 12,
              }}
            >
              {languages.map(l => (
                <option key={l.key} value={l.key}>
                  {l.flag} {l.nativeName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => navigate('/upgrade')}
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
              }}
            >
              {status === 'active'
                ? daysLeft === -1
                  ? '✨ Pro'
                  : `✨ ${daysLeft}d`
                : `🎁 ${daysLeft}d`}
            </button>
          </div>
        </header>

        <ExpiryReminder />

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
              <div className="row spread" style={{ marginBottom: 14 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 17 }}>
                    {settings?.shop_name || APP_NAME}
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>{user?.email}</div>
                </div>
                <span className={`badge ${status === 'active' ? 'badge-success' : 'badge-warning'}`}>
                  {status === 'trial'
                    ? `${daysLeft}d Trial`
                    : daysLeft === -1
                    ? 'Permanent'
                    : `${daysLeft}d Active`}
                </span>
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
        padding: '20px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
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
          padding: '4px 10px 18px',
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
            padding: '11px 14px',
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
      <div style={{ flex: 1 }} />
      <div
        style={{
          background: status === 'trial' ? 'var(--warning-soft)' : status === 'active' ? 'var(--success-soft)' : 'var(--danger-soft)',
          border: `1px solid ${status === 'trial' ? 'var(--warning)' : status === 'active' ? 'var(--success)' : 'var(--danger)'}`,
          padding: '10px 12px',
          borderRadius: 'var(--radius-md)',
          marginBottom: 12,
          fontSize: 12,
        }}
      >
        <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: status === 'trial' ? 'var(--warning)' : status === 'active' ? 'var(--success)' : 'var(--danger)' }}>
          <span>{status === 'trial' ? `🎁 ${t('freeTrial')}` : status === 'active' ? '✨ Active Plan' : '⚠️ Trial Expired'}</span>
        </div>
        <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>
          {status === 'trial'
            ? `${daysLeft} ${t('daysRemaining')}`
            : daysLeft === -1
            ? 'Permanent Access'
            : `${daysLeft} ${t('daysRemaining')}`}
        </div>
        <button
          onClick={() => {
            setDrawerOpen(false);
            navigate('/upgrade');
          }}
          style={{
            marginTop: 8,
            width: '100%',
            padding: '6px 10px',
            borderRadius: 6,
            border: 'none',
            background: 'var(--primary)',
            color: '#fff',
            fontWeight: 700,
            fontSize: 12,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
          }}
        >
          ⚡ Upgrade Plan
        </button>
      </div>
      <div
        style={{
          borderTop: '1px solid var(--border)',
          paddingTop: 14,
          fontSize: 13,
        }}
      >
        <div className="muted" style={{ marginBottom: 4 }}>
          {t('signedInAs')}
        </div>
        <div
          style={{
            fontWeight: 600,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {user?.email}
        </div>
        <div style={{ marginTop: 12 }}>
          <Button title={t('logOut')} variant="ghost" small block onClick={signOut} />
        </div>
      </div>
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
            padding: '14px 22px',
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <select
              value={lang}
              onChange={e => setLang(e.target.value as any)}
              style={{
                height: 36,
                padding: '0 10px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text)',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {languages.map(l => (
                <option key={l.key} value={l.key}>
                  {l.flag} {l.nativeName}
                </option>
              ))}
            </select>
            <button
              onClick={() => navigate('/upgrade')}
              className="btn btn-sm"
              style={{
                background: 'var(--warning-soft)',
                color: 'var(--warning)',
                border: '1px solid var(--warning)',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
              }}
            >
              ⚡ Upgrade Plan
            </button>
            <a
              href="/BusinessSathi.apk"
              download="BusinessSathi.apk"
              className="btn btn-secondary btn-sm"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}
            >
              📲 {t('downloadOurApp')}
            </a>
          </div>
        </header>
        <ExpiryReminder />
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
