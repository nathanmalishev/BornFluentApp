import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.bornfluent.app',
  appName: 'BornFluent',
  webDir: 'dist',
  backgroundColor: '#1c1a17',
  loggingBehavior: 'debug',
  server: {
    // Production API is HTTPS (https://bornfluent.fly.dev). Keep the app origin on
    // https://localhost like iOS; debug cleartext config still permits local mock
    // testing over HTTP if needed.
    androidScheme: 'https',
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
