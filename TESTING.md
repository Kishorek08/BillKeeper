# BillKeeper Testing Strategy & Verification

## Test Suites

1. **Unit Tests (`tests/unit/`)**:
   - `warrantyEngine.test.ts`: Leap years (`2024-02-29` + 1 year = `2025-02-28`, `2024-01-31` + 1 month = `2024-02-29`), non-leap month ends, year transitions, `diffCalendarDays` without DST drift, status transitions (`active`, `expiring_soon`, `expired`, `lifetime`, `none`), extended warranty stacking, custom dates, return deadlines.
   - `reminderPlanner.test.ts`: 30/7/1 warranty reminders, 2-day return reminder, past trigger filtering, deduplication, exclusion of archived/deleted/disabled products.
   - `ocrParser.test.ts`: Indian GSTIN extraction, invoice numbers, `DD/MM/YYYY` / `DD-MM-YYYY` / `YYYY-MM-DD` / text dates, `₹`/`Rs.`/`INR` grouped amounts, CGST+SGST summation, brand/model/serial/line-item extraction, graceful empty-text fallback.
   - `formattersAndFilters.test.ts`: `en-IN` currency formatting (`₹1,25,000`), `DD/MM/YYYY` date formatting, multi-field search (serial, brand, merchant, invoice), sorting, duplicate detection.
   - `analyticsAndComplaint.test.ts`: Non-double-counting spending aggregation across multi-product bills, claim stats, formal complaint template generation, CSV escaping.
   - `backupAndPdf.test.ts`: Zip-Slip path-traversal rejection, manifest validation, digital PDF text stream extraction, invalid/scanned PDF fallback.

2. **Integration Tests (`tests/integration/`)**:
   - `vaultAndAuthFlow.test.ts`: End-to-end store & service integration covering login, bill creation/editing/duplication, soft-delete/restore, permanent delete cascade, claim creation & status timeline update, reminder scheduling & cancellation on deletion, PDF export invocation, and logout state isolation.
   - `uiComponents.test.tsx`: React Native Testing Library rendering of `BillCard` and `WarrantyProgressBar` with `ThemeProvider`.

3. **Security Rules Tests (`tests/security/firestoreRules.test.ts`)**:
   - Uses `@firebase/rules-unit-testing` against `firestore.rules` to test unauthenticated denial, cross-user read/write isolation, and malformed document rejection.

## Running Tests

```bash
npm run typecheck
npm run lint
npm test
```

For Firestore Security Rules tests (requires `firebase-tools` and Java/Emulator):

```bash
firebase emulators:exec --only firestore "npm run test:security"
```
