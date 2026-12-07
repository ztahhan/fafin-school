import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fafin.parents',
  appName: 'مدرسة فافين – أولياء الأمور',
  webDir: 'dist',
  android: { allowMixedContent: false },
  plugins: {
    // طلبات الشبكة عبر الطبقة الأصلية: لا حاجة لتعديل إعدادات CORS في الخادم الحالي
    CapacitorHttp: { enabled: true },
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#048442',
      androidScaleType: 'CENTER_INSIDE',
      showSpinner: false,
    },
    LocalNotifications: { smallIcon: 'ic_stat_notify', iconColor: '#048442' },
  },
};

export default config;
