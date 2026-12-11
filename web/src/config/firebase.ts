export const FIREBASE_CONFIG = {
  apiKey: (
    import.meta.env.VITE_FIREBASE_API_KEY ||
    'AIzaSyAmavH7rKPmBEyMpByYppUJK48-3eMAekA'
  ).trim(),
  authDomain: (
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    'businesssathi-8ddfd.firebaseapp.com'
  ).trim(),
  projectId: (
    import.meta.env.VITE_FIREBASE_PROJECT_ID || 'businesssathi-8ddfd'
  ).trim(),
  storageBucket: (
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    'businesssathi-8ddfd.firebasestorage.app'
  ).trim(),
  messagingSenderId: (
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '564983462001'
  ).trim(),
  appId: (
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:564983462001:web:ccba373bd46cda688ec3d0'
  ).trim(),
};

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'https://businesssathi-backend.onrender.com'
)
  .trim()
  .replace(/\/+$/, '');

export const WEB_APP_URL = (
  import.meta.env.VITE_WEB_APP_URL || 'https://businesssathi.vercel.app'
)
  .trim()
  .replace(/\/+$/, '');

export const isFirebaseConfigured =
  FIREBASE_CONFIG.apiKey.length > 10 &&
  FIREBASE_CONFIG.projectId.length > 0 &&
  FIREBASE_CONFIG.appId.length > 10;
