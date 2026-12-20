import type { CapacitorConfig } from '@capacitor/cli';

// Capacitor wraps the Vite build output. All product logic stays in the web layer.
// Native code is limited to the official plugin bridges.
const config: CapacitorConfig = {
  appId: 'com.improvitinerary.app',
  appName: 'Improv Itinerary',
  webDir: 'dist',
  plugins: {
    LocalNotifications: {
      // The drawable name without extension or path prefix, as Android
      // resource lookup expects. The file lives at
      // android/app/src/main/res/drawable/ic_notification.xml.
      smallIcon: 'ic_notification',
      // Brand teal, used by Android to tint the monochrome icon in the
      // status bar and on the notification shade.
      iconColor: '#0E5566',
    },
  },
};

export default config;
