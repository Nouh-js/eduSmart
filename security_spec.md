# Security Specification — EduSmart AI Super Admin Backoffice

## 1. Data Invariants
1. All PII (`prospects`, `demoRequests`, `subscriptionRequests`, `clientAccounts`, `invoices`) is strictly unreadable (`get`, `list`), unmodifiable (`update`), and undeletable (`delete`) for anyone who is not an authenticated, email-verified Super Admin (`isSuperAdmin()`).
2. Public visitors submitting forms on the Landing Page may only execute `create` on `prospects`, `demoRequests`, `subscriptionRequests`, and initial `adminNotifications`, strictly bounded by allowed keys (`hasOnly`), field types, string length caps, initial status enforcement, and `createdAt == request.time`.
3. `createdAt` is immutable after creation (`incoming().createdAt == existing().createdAt`).
4. Only Super Admins (`uiux.zraidi@gmail.com` or UID present in `/admins/{uid}` with `email_verified == true`) can manage `clientAccounts`, `subscriptions`, `invoices`, `commercialActivities`, and `admins`.
5. No user may self-register into `/admins/{uid}`.

## 2. Dirty Dozen Payloads (Verified Denied)
1. Unauthenticated `list` on `/prospects` -> `PERMISSION_DENIED` (no public read on PII).
2. Signed-in non-admin user `get` on `/demoRequests/{id}` -> `PERMISSION_DENIED`.
3. Unauthenticated `create` on `/prospects` injecting ghost field `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` check).
4. Unauthenticated `create` on `/prospects` setting `followUpStage: "active"` directly -> `PERMISSION_DENIED` (initial stage must be `nouveau_lead`).
5. Unauthenticated `create` on `/subscriptionRequests` setting `provisioningStatus: "actif"` -> `PERMISSION_DENIED` (must be `en_attente_validation`).
6. Spoofed admin email with `email_verified: false` reading `/invoices` -> `PERMISSION_DENIED`.
7. Signed-in non-admin writing to `/admins/{uid}` to escalate privileges -> `PERMISSION_DENIED`.
8. Resource poisoning: `create` on `/prospects/{1.5KB_id}` -> `PERMISSION_DENIED` (`isValidId` <= 128 chars).
9. Backdated timestamp injection: `create` with `createdAt` != `request.time` -> `PERMISSION_DENIED`.
10. Super Admin update attempting to mutate `createdAt` -> `PERMISSION_DENIED`.
11. Unauthenticated `create` on `/clientAccounts` -> `PERMISSION_DENIED`.
12. Unauthenticated `create` on `/adminNotifications` with `read: true` -> `PERMISSION_DENIED`.
