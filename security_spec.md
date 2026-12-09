# Security Specification — Invoice Notaris Firestore Rules

## Data Invariants

1. **Strict Multi-Tenant Ownership**: Every user document and subcollection lives under `/users/{userId}` and requires `request.auth != null`, `(request.auth.token.email_verified == true || request.auth.token.firebase.sign_in_provider == 'password')`, `request.auth.uid == userId`, and `exists(/databases/$(database)/documents/users/$(userId))` (Master Gate).
2. **Terminal Finalization Lock**: Once a document reaches `status == 'FINAL'`, it can NEVER be updated or deleted. Its `pdfChunks` and `finalLetterNumbers` lock are strictly create-only and immutable forever.
3. **Atomic Finalization Integrity**: Creating or transitioning a document to `status == 'FINAL'` MUST atomically write `finalLetterNumbers/{letterNumberKey}`, `documents/{docId}/pdfChunks/0000`, and (for `type == 'INVOICE'`) `dailyInvoiceAggregates/{documentDate}` in the same transaction (`existsAfter`).
4. **Optimistic Concurrency & Temporal Integrity**: Draft updates and `invoiceFinancials` / `generalExpenses` updates must increment `version` by exactly 1, preserve `createdAt` and `ownerId`, and set `updatedAt == request.time`.
5. **Volumetric & Type Safety**: Every string field has explicit `.size()` bounds matching `firebase-blueprint.json`, IDs match `^[a-zA-Z0-9_\-]+$`, arrays (`items`, `selectedBankIds`, `costItems`, `visibleKpis`, `widgets`) are bounded, and binary chunks (`data is bytes`) are capped at `410000` bytes.
6. **Financial Revenue Isolation**: For `invoiceFinancials/{invoiceId}`, post-creation edits through the financial module can ONLY modify `costItems`, `totalCostAmount`, `costStatus`, `internalNote`, `version`, and `updatedAt`—never altering `invoiceId`, `letterNumber`, `documentDate`, `documentStatus`, or `revenueAmount` once `documentStatus == 'FINAL'`. Official `documents/{docId}` updates remain strictly locked when `FINAL`.
7. **Immutable Financial Audit Trail & Category Preservation**: `financialAuditLogs/{logId}` are create-only (`update` and `delete` forbidden forever). `expenseCategories/{categoryId}` cannot be hard-deleted (`delete` forbidden) so historical transactions never lose category integrity.
8. **Non-Negative Integer Rupiah & Valid Transaction Amounts**: All Rupiah totals (`totalAmount`, `totalCostAmount`, `revenueAmount`, `monthlyRevenueTarget`, `monthlyProfitTarget`) must be `int >= 0`; individual general expense and payment amounts (`amount`) must be `int > 0`.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Cross-Tenant Read**: User B attempts `get` on `/users/{userA}/invoiceFinancials/{docId}` or `generalExpenses`.
2. **Unverified / Unauthenticated Write**: Request without auth or valid provider attempts `create` on `/users/{uid}`.
3. **Owner Spoofing**: User A creates `invoiceFinancials` or `payments` under `/users/{userA}/...` with `ownerId: userB`.
4. **Shadow Field Injection**: User A updates `financialSettings` or `dashboardSettings` with extra ghost field `isAdmin: true`.
5. **Final Document Mutation**: User A attempts to `update` a document whose `existing().status == 'FINAL'`.
6. **Final Document Deletion**: User A attempts to `delete` a finalized document, its `pdfChunks`, or a `financialAuditLogs` entry.
7. **Orphaned Finalization**: User A transitions a document to `FINAL` without atomically creating `finalLetterNumbers/{letterNumberKey}` and `pdfChunks/0000`.
8. **Version Skipping**: User A updates a Draft, `invoiceFinancials`, or `generalExpenses` without incrementing `version` by `+1`.
9. **Revenue Tampering on Finalized Invoice Financials**: User A attempts to change `revenueAmount` or `documentStatus` in `invoiceFinancials` where `existing().documentStatus == 'FINAL'`.
10. **ID Poisoning**: User A writes a financial document with a 200-character or invalid-character `{docId}`.
11. **Oversized Binary Chunk / Unbounded Array**: User A writes a chunk with `data.size() > 410000` or `costItems.size() > 100`.
12. **Category Deletion & Negative Amount**: User A attempts to delete `expenseCategories/{catId}` or create a `payments` / `generalExpenses` doc with `amount <= 0`.
