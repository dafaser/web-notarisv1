# Security Specification — Invoice Notaris Firestore Rules

## Data Invariants

1. **Strict Multi-Tenant Ownership**: Every user document and subcollection lives under `/users/{userId}` and requires `request.auth != null`, `request.auth.token.email_verified == true`, `request.auth.uid == userId`, and `exists(/databases/$(database)/documents/users/$(userId))` (Master Gate).
2. **Terminal Finalization Lock**: Once a document reaches `status == 'FINAL'`, it can NEVER be updated or deleted. Its `pdfChunks` and `finalLetterNumbers` lock are strictly create-only and immutable forever.
3. **Atomic Finalization Integrity**: Creating or transitioning a document to `status == 'FINAL'` MUST atomically write `finalLetterNumbers/{letterNumberKey}`, `documents/{docId}/pdfChunks/0000`, and (for `type == 'INVOICE'`) `dailyInvoiceAggregates/{documentDate}` in the same transaction (`existsAfter`).
4. **Optimistic Concurrency & Temporal Integrity**: Draft updates must increment `version` by exactly 1, preserve `createdAt` and `ownerId`, and set `updatedAt == request.time`.
5. **Volumetric & Type Safety**: Every string field has explicit `.size()` bounds matching `firebase-blueprint.json`, IDs match `^[a-zA-Z0-9_\-]+$`, arrays (`items`, `selectedBankIds`) are bounded, and binary chunks (`data is bytes`) are capped at `410000` bytes.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Cross-Tenant Read**: User B attempts `get` on `/users/{userA}/documents/{docId}`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts `create` on `/users/{uid}`.
3. **Owner Spoofing**: User A creates a document under `/users/{userA}/documents/{docId}` with `ownerId: userB`.
4. **Shadow Field Injection**: User A updates profile with extra ghost field `isAdmin: true`.
5. **Final Document Mutation**: User A attempts to `update` a document whose `existing().status == 'FINAL'`.
6. **Final Document Deletion**: User A attempts to `delete` a finalized document or its `pdfChunks`.
7. **Orphaned Finalization**: User A transitions a document to `FINAL` without atomically creating `finalLetterNumbers/{letterNumberKey}` and `pdfChunks/0000`.
8. **Version Skipping**: User A updates a Draft without incrementing `version` by `+1`.
9. **Client Timestamp Forgery**: User A creates a document with a backdated `createdAt` instead of `request.time`.
10. **ID Poisoning**: User A writes a document with a 200-character or invalid-character `{docId}`.
11. **Oversized Binary Chunk**: User A writes a chunk with `data.size() > 410000`.
12. **Aggregate Decrement**: User A attempts to lower `totalAmount` or `invoiceCount` in `dailyInvoiceAggregates/{dateKey}`.
