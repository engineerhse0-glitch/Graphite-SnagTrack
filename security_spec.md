# Graphite SnagTrack — Firestore Security Specification

## 1. Data Invariants
1. Every document inside `/users/{userId}/**` belongs strictly to `userId` (`ownerId == userId == request.auth.uid`), preventing cross-tenant reads or writes.
2. User profiles (`/users/{userId}`) contain PII (`email`, `displayName`) and are readable/writable only by the verified owner or bootstrapped admin (`engineerhse0@gmail.com` with `email_verified == true`).
3. Every single-document operation (`get`, `create`, `update`, `delete`) enforces `isValidId(docId)` (`^[a-zA-Z0-9_-]+$`, max 128 chars).
4. Every write requires `request.auth != null && request.auth.token.email_verified == true`.
5. Every `create` enforces exact required + allowed keys (`hasAll` + `hasOnly`), strict string `.size()` limits, immutable `ownerId` matching `request.auth.uid`, and server timestamp `createdAt == request.time`.
6. Every `update` wraps the entire condition with `isValid[Entity](incoming())`, uses named action branches with `affectedKeys().hasOnly(...)`, enforces `incoming().ownerId == existing().ownerId`, `incoming().createdAt == existing().createdAt`, and `incoming().updatedAt == request.time`.
7. Audit logs (`/users/{userId}/snagEvents/{eventId}`) are append-only: `update` and `delete` are denied.
8. Every `allow list` rule explicitly evaluates `resource.data.ownerId == request.auth.uid` (no blanket signed-in list reads).
9. Closed/voided snags are locked from unauthorized updates unless reopened/managed by owner/admin with valid state schema.
10. `/admins/{userId}` is strictly read-only for the authenticated user checking their own admin flag; client writes are denied.

## 2. The "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. **Cross-user write**: User `alice` tries to write `/users/bob/projects/p1`.
2. **Identity spoofing**: User `alice` creates `/users/alice/snags/s1` with `ownerId: "bob"`.
3. **Unverified email write**: User with `email_verified: false` creates `/users/alice/projects/p1`.
4. **Spoofed admin email**: User with `email: "engineerhse0@gmail.com"` and `email_verified: false` attempts admin read on `/users/bob`.
5. **Shadow / ghost field on create**: Create `/users/alice/projects/p1` containing unexpected key `isVerified: true`.
6. **Self-assigned admin**: User writes `/admins/alice` with `{ enabled: true }`.
7. **ID poisoning**: Create `/users/alice/snags/` with a 300-character ID or invalid characters (`../bad`).
8. **Value poisoning on update**: Update snag `status` to `"hacked"` or `description` to a 5,000-char string.
9. **Immutable timestamp forgery**: Create `/users/alice/snags/s1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Audit log tampering**: Attempt `update` or `delete` on `/users/alice/snagEvents/ev1`.
11. **PII scrape via list**: User `alice` runs `list` on `/users/bob/organisations` or `/users`.
12. **Role privilege escalation**: User updates `/users/alice` changing `role` from `"insp"` to `"pd"` when not admin.
