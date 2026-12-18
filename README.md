# BillKeeper

**Every purchase protected. Every warranty remembered.**

BillKeeper is a production-oriented Android mobile application built with React Native, Expo SDK 58, TypeScript (strict mode), React Native Firebase, and on-device ML Kit OCR, designed primarily for Indian consumers to digitally manage purchase bills, GST invoices, warranties, return windows, and service claims.

---

## Key Features

- **Authentication & Onboarding**: Email/password sign-up & login, Google Sign-In, email verification, forgot/reset password, persistent auth sessions, secure logout, and full account deletion, plus a 3-screen first-launch onboarding experience.
- **Home Dashboard**: Real-time metrics computed from user records (total protected spend in INR, bill count, active/expiring/expired warranties, return deadlines, active service claims), monthly spending chart, upcoming reminders, and recent purchases.
- **Smart Bill Capture**: Camera scanner with flash controls, gallery picker, PDF invoice import, and manual entry; image rotation, margin trimming, and JPEG compression stored in an app-controlled persistent directory.
- **On-Device OCR (Offline)**: `@react-native-ml-kit/text-recognition` + Indian invoice regex/heuristic parser (₹/Rs./INR, Indian digit grouping, GSTIN, DD/MM/YYYY & ISO dates, invoice numbers, CGST/SGST/IGST, brand/model/serial, line items) + on-device digital PDF text-stream extraction. Always opens a confirmation screen before saving.
- **Bill & Product Vault**: Multi-product bills, 11 default categories + custom categories, duplicate detection, duplicate bill, favourites, archive, trash/soft-delete with restore & permanent cascade delete, and local draft auto-save.
- **Calendar-Date Warranty Engine**: Accurate calendar-date math handling leap years, month-end clamping, year boundaries, manufacturer/seller/extended/replacement/custom expiry, lifetime/no-warranty states, return windows, and visual progress bars.
- **Smart Local Reminders**: `expo-notifications` scheduling for 30, 7, and 1 day before warranty expiry, 2 days before return window closes, custom intervals, Android notification channels, duplicate prevention, deep linking to products, and automatic reconciliation on launch/sync.
- **Warranty Claims & Smart Complaint Generator**: Full claim lifecycle (`Drafted` → `Resolved`), timestamped timeline & service visit logs, 6 editable complaint templates, sharing via WhatsApp, Email, Android Share Sheet, or Clipboard.
- **Purchase Analytics & Reports**: Interactive SVG charts (without double-counting bill totals vs unit prices), category & merchant spending, warranty coverage, claim stats, professional offline PDF reports (`expo-print` with ₹ Unicode support and embedded local scans), and CSV export.
- **Security, Offline-First & Local Backup**: Native Firestore persistent offline cache, strict user-scoped Firestore rules, biometric App Lock (`expo-local-authentication`), and validated `.zip` local backup & restore with path-traversal protection.

---

## Technology Stack

- **Frontend**: React Native `0.88.2`, Expo SDK `58`, TypeScript (`strict: true`), Expo Router (`app/`), Expo Development Build (`expo-dev-client`), Zustand, React Hook Form + Zod, React Native Reanimated, `react-native-svg`, `@expo/vector-icons`.
- **Backend & Offline Sync**: `@react-native-firebase/app`, `@react-native-firebase/auth`, `@react-native-firebase/firestore` (native offline cache). No Firebase Storage or paid AI APIs used.
- **Native Integrations**: `expo-camera`, `expo-image-picker`, `expo-image-manipulator`, `expo-document-picker`, `expo-file-system`, `expo-notifications`, `expo-print`, `expo-sharing`, `expo-secure-store`, `expo-local-authentication`, `expo-clipboard`, `@react-native-ml-kit/text-recognition`, `@react-native-google-signin/google-signin`, `@react-native-community/netinfo`.
- **Quality & Testing**: Jest, `jest-expo`, React Native Testing Library, `@firebase/rules-unit-testing`, ESLint, Prettier, TypeScript.

---

## Architecture & Folder Structure

See [ARCHITECTURE.md](./ARCHITECTURE.md) for a full module diagram and data flow explanation.

```text
BillKeeper/
├── app/                     # Expo Router file-based screens (45 screens)
│   ├── (auth)/              # onboarding, login, register, forgot-password, verify-email
│   ├── (tabs)/              # home, bills, scan, claims, profile
│   ├── analytics/           # purchase analytics screen
│   ├── bills/               # new, edit, [billId], product-form, product/[productId], search, categories, favourites, archived, trash
│   ├── claims/              # new, [claimId], timeline/[claimId], complaint
│   ├── export/              # PDF & CSV export hub
│   ├── notifications/       # notification centre
│   ├── scanner/             # camera, preview, processing, confirm
│   ├── settings/            # index, reminders, appearance, security, backup, privacy-policy, terms, support, delete-account
│   ├── warranties/          # [productId], expiring, expired, returns
│   ├── _layout.tsx          # root providers, auth/vault sync, app lock, notification listener
│   └── index.tsx            # splash & initial route gate
├── src/
│   ├── components/          # BillCard, BillEditorForm, WarrantyProgressBar, AnalyticsCharts, BiometricLockOverlay, ui/*
│   ├── constants/           # default categories, config
│   ├── features/            # analyticsEngine, billFilters, complaintGenerator, warrantyEngine
│   ├── services/            # firebase/*, ocr/*, notifications/*, pdf/*, security/*, storage/*
│   ├── store/               # authStore, settingsStore, vaultStore
│   ├── theme/               # tokens, ThemeProvider (light/dark/system)
│   ├── types/               # strongly typed models
│   ├── utils/               # en-IN formatters, centralized error handling
│   └── validation/          # Zod schemas
├── plugins/                 # Expo config plugin (withBillKeeperAndroid.js)
├── tests/                   # unit/, integration/, security/
├── firestore.rules
├── firestore.indexes.json
├── firebase.json
├── app.config.ts
├── eas.json
└── .env.example
```

---

## Prerequisites

- Node.js 20+ (tested with Node `v24.14.1` and npm `11.11.0`)
- Java Development Kit (JDK 17 recommended for Android Gradle builds)
- Android Studio + Android SDK (API 36 / Platform Tools `adb`) or an EAS account (`eas-cli`)
- A Firebase project (Spark free tier is sufficient — Firebase Storage is NOT required)
- Firebase CLI (`npm i -g firebase-tools`) if deploying rules/indexes or running the local Emulator Suite

---

## Setup & Installation

### 1. Install Dependencies

```bash
npm install
```

### 2. Firebase Project & Authentication Configuration

1. Open [Firebase Console](https://console.firebase.google.com/) and create a project (e.g., `billkeeper-app`).
2. Register an **Android app** with package name **`com.billkeeper.app`**.
3. Download **`google-services.json`** and place it in the `BillKeeper/` root directory (git-ignored; never commit private keys or service accounts).
4. In **Authentication → Sign-in method**:
   - Enable **Email/Password**.
   - Enable **Google** and copy the **Web Client ID** (`*.apps.googleusercontent.com`).
5. **Android SHA Fingerprints (Required for Google Sign-In)**:
   - Obtain debug/release SHA-1 and SHA-256 fingerprints:
     ```bash
     cd android && ./gradlew signingReport
     ```
     (or `keytool -list -v -keystore <keystore> -alias <alias>`).
   - Add both **SHA-1** and **SHA-256** fingerprints in Firebase Console → Project Settings → Your Android App → Add fingerprint.
   - Re-download `google-services.json` after adding fingerprints.

### 3. Cloud Firestore Setup & Rules Deployment

1. In Firebase Console → **Firestore Database**, create the database in Production mode (recommended region: `asia-south1` Mumbai for Indian users).
2. Deploy security rules and composite indexes using Firebase CLI:
   ```bash
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,firestore:indexes
   ```

### 4. Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` to your Firebase Google Web Client ID.
*(Note: Firebase client identifiers in `google-services.json` and `.env` are public client configs, NOT secrets. Security is enforced by Firebase Auth and `firestore.rules`.)*

---

## Native Development Build & Running on Android

BillKeeper uses native modules (`@react-native-firebase/*`, `@react-native-ml-kit/text-recognition`, `@react-native-google-signin/google-signin`, `expo-camera`, `expo-local-authentication`) and **requires an Expo Development Build (NOT Expo Go)**.

### Local Android Build (Android Studio / Emulator / Physical Device)

```bash
# Generate native android/ directory from app.config.ts
npx expo prebuild

# Build and install development client on connected Android device or running emulator
npx expo run:android

# Start Metro bundler for dev client
npx expo start --dev-client
```

### Android Emulator Setup

1. Open Android Studio → **Device Manager** → Create Virtual Device (e.g., Pixel 8, API 34+ with Google Play Services).
2. Start the emulator and verify connection via `adb devices`.
3. Run `npx expo run:android`.

### Physical Device Testing

1. Enable **Developer Options** and **USB Debugging** on your Android phone.
2. Connect via USB, accept the RSA fingerprint prompt, confirm via `adb devices`, and run `npx expo run:android`.

---

## Key Platform Behaviours

- **Offline Persistence**: `@react-native-firebase/firestore` enables native SQLite offline caching (`persistence: true, cacheSizeBytes: CACHE_SIZE_UNLIMITED`). Reads, searches, bill additions/edits, OCR, claims, and exports all work offline and automatically synchronize when connectivity returns.
- **Local Attachment Storage**: Scanned images and imported PDFs are saved under the app's private `Paths.document/billkeeper_attachments/<uid>/` directory—never in temporary cache and never uploaded to Firebase Storage.
- **OCR & PDF Handling**:
  - Images run through `@react-native-ml-kit/text-recognition` offline and are parsed by `src/services/ocr/ocrParser.ts`.
  - Digital PDFs with selectable text streams are parsed on-device via `src/services/pdf/pdfTextExtractor.ts` (`pako`). Image-only/scanned or encrypted PDFs are retained locally while prompting manual entry.
- **Notifications**: Local reminders are scheduled via `expo-notifications` across `warranty-reminders` and `return-deadlines` Android channels and reconciled automatically on app startup, auth change, and Firestore sync. Exact-minute delivery is subject to Android Doze and OEM battery optimizations.
- **Backup & Restore**: Users can export and restore a validated `.zip` backup (including `manifest.json`, `data.json`, and local attachments) in **Settings → Backup & Restore**.

---

## Testing & Quality Commands

```bash
npm run typecheck      # TypeScript strict-mode check (tsc --noEmit)
npm run lint           # ESLint check
npm test               # Unit & integration tests (Jest + RNTL)
npm run test:security  # Firestore Security Rules tests (requires Firebase Emulator running)
```

To run the Firestore security tests with Firebase Emulator:

```bash
firebase emulators:exec --only firestore "npm run test:security"
```

---

## Generating APK and AAB Builds (EAS)

```bash
# Preview internal APK
eas build --platform android --profile preview

# Production Google Play AAB
eas build --platform android --profile production
```

Never commit private release keystores (`*.jks`, `*.keystore`) or `google-services.json` to version control.

---

## Troubleshooting & Known Limitations

- **Google Sign-In `DEVELOPER_ERROR` (Code 10)**: Ensure SHA-1 and SHA-256 for the signing keystore (debug or EAS release) are added in Firebase Console and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` matches the Web OAuth client in `google-services.json`.
- **ML Kit OCR error in Expo Go**: ML Kit requires a custom development build (`npx expo run:android` or `eas build --profile development`).
- **Cross-device Receipt Images**: Because attachments stay on-device without cloud storage, switching phones restores structured bill records from Firestore, while original images/PDFs must be transferred via **Settings → Backup & Restore**.
- **Biometric App Lock**: Protects UI access via Android BiometricPrompt; does not perform standalone file-system encryption beyond Android's app sandbox.
