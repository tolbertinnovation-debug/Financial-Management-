import type { CapacitorConfig } from '@capacitor/cli';

// Android app: the same web app, bundled inside the APK so it works with no connection.
const config: CapacitorConfig = {
  appId: 'io.github.tolbertinnovation.ledgerly',
  appName: 'Ledgerly',
  webDir: 'dist',
  android: {
    // Keep content clear of the status and navigation bars on Android 15+ (edge-to-edge).
    adjustMarginsForEdgeToEdge: 'auto',
  },
};

export default config;
