import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useAuth } from './context/AuthContext';
import {
  SubscriptionProvider,
  useSubscription,
} from './context/SubscriptionContext';
import { SettingsProvider } from './context/SettingsContext';
import { isFirebaseConfigured } from './config/firebase';
import { Spinner } from './components/UI';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { NotConfiguredPage } from './pages/NotConfiguredPage';

const MobileAuthPage = lazy(() =>
  import('./pages/MobileAuthPage').then(m => ({ default: m.MobileAuthPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })),
);
const CustomersPage = lazy(() =>
  import('./pages/CustomersPage').then(m => ({ default: m.CustomersPage })),
);
const ItemsPage = lazy(() =>
  import('./pages/ItemsPage').then(m => ({ default: m.ItemsPage })),
);
const InventoryPage = lazy(() =>
  import('./pages/InventoryPage').then(m => ({ default: m.InventoryPage })),
);
const BillingPage = lazy(() =>
  import('./pages/BillingPage').then(m => ({ default: m.BillingPage })),
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then(m => ({ default: m.HistoryPage })),
);
const AdminPage = lazy(() =>
  import('./pages/AdminPage').then(m => ({ default: m.AdminPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })),
);
const OnlineOrdersPage = lazy(() =>
  import('./pages/OnlineOrdersPage').then(m => ({ default: m.OnlineOrdersPage })),
);
const PublicStorePage = lazy(() =>
  import('./pages/PublicStorePage').then(m => ({ default: m.PublicStorePage })),
);
const PendingApprovalPage = lazy(() =>
  import('./pages/PendingApprovalPage').then(m => ({ default: m.PendingApprovalPage })),
);

function UserApp() {
  const { status, loading } = useSubscription();
  if (loading) return <Spinner text="Loading…" />;
  if (status === 'frozen' || status === 'expired') {
    return (
      <Suspense fallback={<Spinner text="Loading…" />}>
        <PendingApprovalPage />
      </Suspense>
    );
  }
  return (
    <SettingsProvider>
      <Layout>
        <Suspense fallback={<Spinner text="Loading…" />}>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/online-orders" element={<OnlineOrdersPage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/items" element={<ItemsPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/billing" element={<BillingPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/upgrade" element={<PendingApprovalPage forceShow />} />
            <Route path="/store/:userId" element={<PublicStorePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
    </SettingsProvider>
  );
}

export function App() {
  const { user, isAdmin, initializing, profileLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = CapacitorApp.addListener('backButton', () => {
      const ev = new CustomEvent('app:back', { cancelable: true });
      const handled = !window.dispatchEvent(ev);
      if (handled) return;

      if (location.pathname === '/' || location.pathname === '/login') {
        CapacitorApp.exitApp();
      } else {
        navigate(-1);
      }
    });
    return () => {
      listener.then(h => h.remove()).catch(() => {});
    };
  }, [location.pathname, navigate]);

  if (!isFirebaseConfigured) return <NotConfiguredPage />;
  if (initializing) return <Spinner text="Starting…" />;
  if (location.pathname === '/mobile-auth') {
    return (
      <Suspense fallback={<Spinner text="Loading…" />}>
        <MobileAuthPage />
      </Suspense>
    );
  }
  if (location.pathname.startsWith('/store/')) {
    return (
      <Suspense fallback={<Spinner text="Loading store…" />}>
        <Routes>
          <Route path="/store/:userId" element={<PublicStorePage />} />
        </Routes>
      </Suspense>
    );
  }
  if (!user) {
    return (
      <Suspense fallback={<Spinner text="Loading…" />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/store/:userId" element={<PublicStorePage />} />
          <Route
            path="*"
            element={<Navigate to="/login" replace state={{ from: location }} />}
          />
        </Routes>
      </Suspense>
    );
  }
  if (profileLoading) return <Spinner text="Loading your account…" />;
  if (isAdmin) {
    return (
      <Suspense fallback={<Spinner text="Loading admin…" />}>
        <AdminPage />
      </Suspense>
    );
  }
  return (
    <SubscriptionProvider>
      <UserApp />
    </SubscriptionProvider>
  );
}
