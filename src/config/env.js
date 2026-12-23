const getEnv = (key, fallback = '') => {
  if (typeof import.meta !== 'undefined' && import.meta.env && key in import.meta.env) {
    return import.meta.env[key];
  }
  return fallback;
};

const apiKey = getEnv('VITE_FIREBASE_API_KEY', '');
const projectId = getEnv('VITE_FIREBASE_PROJECT_ID', '');
const explicitDemo = getEnv('VITE_DEMO_MODE', 'true');

export const ENV = {
  DEMO_MODE: explicitDemo !== 'false' || !apiKey || !projectId,
  ALLOWED_EMAIL_DOMAIN: getEnv('VITE_ALLOWED_EMAIL_DOMAIN', 'utexas.edu'),
  USE_EMULATORS: getEnv('VITE_USE_EMULATORS', 'false') === 'true',
  FIREBASE_CONFIG: {
    apiKey,
    authDomain: getEnv('VITE_FIREBASE_AUTH_DOMAIN', ''),
    projectId,
    storageBucket: getEnv('VITE_FIREBASE_STORAGE_BUCKET', ''),
    messagingSenderId: getEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', ''),
    appId: getEnv('VITE_FIREBASE_APP_ID', ''),
  },
};
