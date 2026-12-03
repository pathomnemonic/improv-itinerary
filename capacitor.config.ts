import type { CapacitorConfig } from '@capacitor/cli';

// Capacitor wraps the Vite build output. All product logic stays in the web layer.
// Native code is limited to the official plugin bridges.
const config: CapacitorConfig = {
  appId: 'com.improvitinerary.app',
  appName: 'Improv Itinerary',
  webDir: 'dist',
};

export default config;
