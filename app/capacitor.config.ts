import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.bornfluent.app',
  appName: 'BornFluent',
  webDir: 'dist',
  backgroundColor: '#fff8fb',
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
    backgroundColor: '#fff8fb',
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#fff8fb',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 0,
      backgroundColor: '#fff8fb',
      showSpinner: false,
    },
  },
};

export default config;
