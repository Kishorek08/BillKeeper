# BillKeeper Security & Privacy Architecture

## 1. Authentication & Session Isolation

- Managed via `@react-native-firebase/auth` (Email/Password + Google Sign-In via native Credential Manager / Play Services).
- On sign-out or account deletion:
  - In-memory Zustand stores (`useVaultStore`, `useSettingsStore`) are immediately reset.
  - Scheduled local notifications are cancelled and cleared for that UID.
  - Biometric lock flag in `expo-secure-store` is cleared.

## 2. Cloud Firestore Security Rules (`firestore.rules`)

- **Deny by default**: Top-level fallback `match /{document=**} { allow read, write: if false; }`.
- **Owner-only access**: Every path under `users/{uid}` requires `request.auth != null && request.auth.uid == uid`.
- **Schema & field validation**:
  - Enforces allowed field keys (`hasOnly`) and required fields (`hasAll`).
  - Validates `ownerUid == uid`, `id == <docId>`, `schemaVersion is int && >= 1`.
  - Validates `purchaseDate` / `claimDate` format (`YYYY-MM-DD`).
  - Enforces non-negative integer paise bounds (`0 <= val <= 100000000000`).
  - Validates claim status against the exact 8-state enum.

## 3. Local Attachment Security

- Receipt images and PDFs are stored strictly inside `Paths.document/billkeeper_attachments/<sanitized_uid>/` (isolated per user UID) and never uploaded to Firebase Storage or external servers.
- `plugins/withBillKeeperAndroid.js` sets `android:allowBackup="false"` in `AndroidManifest.xml` to prevent automatic unencrypted ADB/cloud backups of app-private data.
- Local `.zip` backup restore validates `manifest.json` (`app === 'BillKeeper'`, `formatVersion`, `schemaVersion`) and rejects any filename containing `..`, `/`, or `\` to prevent Zip-Slip / path traversal attacks.

## 4. Biometric App Lock Scope

- `expo-local-authentication` + `expo-secure-store` gate UI visibility on app launch and foreground resume after the configured inactivity timeout.
- **Important disclosure**: App Lock is a UI access control mechanism; it relies on Android OS app-sandbox protections rather than custom file-level encryption of receipt images.

## 5. Production Logging & Secret Hygiene

- `src/utils/errors.ts` (`logSafeError`) suppresses error logging in release builds (`__DEV__` gated) and never logs bill details, serial numbers, or credentials.
- No service account keys, private signing keystores, or paid AI API keys are present in the repository.
