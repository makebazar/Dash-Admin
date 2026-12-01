import type { CapacitorConfig } from '@capacitor/cli';

const serverOrigin = (process.env.DASHADMIN_SERVER_URL || 'https://mydashadmin.ru').replace(/\/+$/, '');
const flavor = process.env.DASHADMIN_APP_FLAVOR === 'employee' ? 'employee' : 'owner';

const flavorMeta = {
  owner: {
    appId: 'ru.mydashadmin.owner',
    appName: 'DashAdmin Владелец',
    startPath: '/login?app=owner',
    userAgentSuffix: 'DashAdminApp/owner',
  },
  employee: {
    appId: 'ru.mydashadmin.employee',
    appName: 'DashAdmin Сотрудник',
    startPath: '/login?app=employee',
    userAgentSuffix: 'DashAdminApp/employee',
  },
}[flavor];

const config: CapacitorConfig = {
  appId: flavorMeta.appId,
  appName: flavorMeta.appName,
  webDir: 'www',
  appendUserAgent: flavorMeta.userAgentSuffix,
  server: {
    url: `${serverOrigin}${flavorMeta.startPath}`,
    errorPath: 'offline.html',
    cleartext: serverOrigin.startsWith('http://'),
    allowNavigation: [
      'mydashadmin.ru',
      '*.mydashadmin.ru',
    ],
  },
  android: {
    backgroundColor: '#050816',
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: process.env.NODE_ENV !== 'production',
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#050816',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#050816',
      overlaysWebView: false,
    },
    Keyboard: {
      resize: 'none',
      resizeOnFullScreen: false,
    },
  },
};

export default config;
