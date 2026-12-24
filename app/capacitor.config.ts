import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.bornfluent.app',
  appName: 'BornFluent',
  webDir: 'dist',
  backgroundColor: '#1c1a17',
  loggingBehavior: 'debug',
  server: {
    // Dev/mock API is plain HTTP on the emulator host; use http://localhost as the app origin
    // so fetch() to the mock API is not blocked as mixed content. Use https for production.
    androidScheme: 'http',
  },
  ios: {
    contentInset: 'never',
    allowsLinkPreview: false,
    scrollEnabled: true,
    backgroundColor: '#1c1a17',
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#1c1a17',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 0,
      backgroundColor: '#1c1a17',
      showSpinner: false,
    },
  },
};

export default config;
