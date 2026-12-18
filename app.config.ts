import fs from 'node:fs';
import path from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

const googleServicesPath =
  process.env.GOOGLE_SERVICES_JSON ?? path.resolve(__dirname, 'google-services.json');
const hasGoogleServices = fs.existsSync(googleServicesPath);

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'BillKeeper',
  slug: 'billkeeper',
  owner: 'kishan_0811',
  scheme: 'billkeeper',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: '#191816',
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'com.billkeeper.app',
  },
  android: {
    package: 'com.billkeeper.app',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
      backgroundColor: '#D97757',
    },
    ...(hasGoogleServices ? { googleServicesFile: googleServicesPath } : {}),
    permissions: [
      'android.permission.CAMERA',
      'android.permission.USE_BIOMETRIC',
      'android.permission.USE_FINGERPRINT',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.VIBRATE',
    ],
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_COARSE_LOCATION',
    ],
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: false,
        data: [
          {
            scheme: 'billkeeper',
          },
        ],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 180,
        resizeMode: 'contain',
        backgroundColor: '#D97757',
        dark: {
          image: './assets/splash-icon.png',
          backgroundColor: '#191816',
        },
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission:
          'BillKeeper uses the camera only when you choose to scan paper bills and receipts.',
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          'BillKeeper accesses selected photos only when you import an existing bill image.',
      },
    ],
    [
      'expo-document-picker',
      {
        iCloudContainerEnvironment: 'Production',
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: '#D97757',
        defaultChannel: 'warranty-reminders',
      },
    ],
    [
      'expo-local-authentication',
      {
        faceIDPermission:
          'Allow BillKeeper to use biometric authentication to protect your bills.',
      },
    ],
    'expo-secure-store',
    'expo-sharing',
    'expo-font',
    'expo-asset',
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-google-signin/google-signin',
    [
      'expo-build-properties',
      {
        android: {
          minSdkVersion: 24,
          compileSdkVersion: 37,
          targetSdkVersion: 36,
          kotlinVersion: '2.4.0',
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
        },
      },
    ],
    './plugins/withBillKeeperAndroid',
  ],
  extra: {
    router: {
      origin: false,
    },
    eas: {
      projectId:
        process.env.EXPO_PUBLIC_EAS_PROJECT_ID || '9ab84ba4-ee2a-4503-b4dd-e63a8ffab355',
    },
    googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
    useFirebaseEmulator: process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR === 'true',
    firebaseEmulatorHost: process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST ?? '10.0.2.2',
  },
  experiments: {
    typedRoutes: true,
  },
});
