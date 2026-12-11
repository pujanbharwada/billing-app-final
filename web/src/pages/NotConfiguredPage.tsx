import { Card } from '../components/UI';

export function NotConfiguredPage() {
  return (
    <div style={{ maxWidth: 580, margin: '60px auto', padding: 20 }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div style={{ fontSize: 56 }}>🔌</div>
        <h1>Connect Firebase & Render Backend</h1>
        <p className="muted">
          The web app is ready — it just needs your Firebase project web config
          and Render backend URL.
        </p>
      </div>
      <Card>
        <ol style={{ lineHeight: 2, margin: 0, paddingLeft: 18 }}>
          <li>Create a Firebase project (Authentication + Cloud Firestore).</li>
          <li>
            Deploy the <code>backend/</code> service on Render with your{' '}
            <code>FIREBASE_SERVICE_ACCOUNT_JSON</code>.
          </li>
          <li>
            Add <code>VITE_FIREBASE_*</code> and <code>VITE_API_URL</code> to{' '}
            <code>web/.env</code> (and Vercel Environment Variables).
          </li>
          <li>Reload — the app opens straight into Login.</li>
        </ol>
      </Card>
    </div>
  );
}
