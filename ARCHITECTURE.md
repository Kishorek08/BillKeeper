# BillKeeper Architecture

## High-Level Design

BillKeeper follows a layered, feature-oriented architecture separating presentation (`app/`), UI components (`src/components/`), domain engines (`src/features/`), state stores (`src/store/`), and infrastructure services (`src/services/`).

```text
app/ (Expo Router Screens)
  ├── (auth) / (tabs) / bills / claims / scanner / warranties / analytics / export / settings / notifications
  ▼
src/store/ (Zustand State)
  ├── authStore.ts       -> Firebase Auth session & user profile sync
  ├── settingsStore.ts   -> Theme, reminders, onboarding, biometric lock state
  └── vaultStore.ts      -> Real-time Firestore collections, NetInfo status, batch writes, claims
  ▼
src/features/ (Pure Domain Logic)
  ├── warranties/warrantyEngine.ts   -> Calendar-date arithmetic (leap years, month-end, return window)
  ├── bills/billFilters.ts           -> Offline search, multi-criteria filtering, sorting, duplicate detection
  ├── claims/complaintGenerator.ts   -> 6 Indian consumer complaint templates & native sharing
  └── analytics/analyticsEngine.ts   -> Date-bounded spending without double-counting, coverage stats
  ▼
src/services/ (Platform & Persistence)
  ├── firebase/          -> RNFB Auth, Firestore offline persistence, batch writes
  ├── ocr/               -> ML Kit wrapper + Indian invoice regex/heuristic parser
  ├── pdf/               -> Digital PDF stream extractor (pako) + HTML->PDF & CSV exporter
  ├── notifications/     -> expo-notifications scheduling, deduplication & reconciliation
  ├── storage/           -> App-controlled document attachment manager, draft persistence, ZIP backup/restore
  └── security/          -> expo-local-authentication biometric prompt wrapper
```

## Firestore Data Model (User-Scoped)

All cloud records are strictly scoped under `users/{uid}`:

- `users/{uid}`: `UserProfile` + embedded `preferences: UserPreferences`
- `users/{uid}/bills/{billId}`: `Bill` (monetary amounts stored as integer `paise`, `attachments` containing `AttachmentMetadata` only—never local absolute paths or binary blobs)
- `users/{uid}/products/{productId}`: `Product` (linked via `billId`, embeds `Warranty` + return window)
- `users/{uid}/claims/{claimId}`: `Claim` (linked via `billId` & `productId`)
- `users/{uid}/claims/{claimId}/timeline/{eventId}`: `ClaimTimelineEvent`
- `users/{uid}/categories/{categoryId}`: Custom `Category` definitions

### Deletion & Cascade Behaviour

- **Soft Delete (Trash)**: Sets `isDeleted: true` and `deletedAt` atomically on the `Bill` and its associated `Product` documents via a Firestore `WriteBatch`. Local attachments are preserved so Restore recovers everything cleanly.
- **Permanent Delete**: Executed via `permanentlyDeleteBillCascade` (`WriteBatch`) which deletes the `Bill`, all linked `Product` documents, all `Claim` documents referencing that `billId`, and their `timeline` subcollections, then deletes the referenced local attachment files from `Paths.document/billkeeper_attachments/{uid}/`.
- **Account Deletion**: Cancels all scheduled local notifications, deletes all Firestore subcollections and user root document, deletes the user's local attachment directory, clears drafts/preferences, and deletes the Firebase Auth user.
