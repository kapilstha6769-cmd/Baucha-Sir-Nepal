# Firestore Security Specification

## 1. Data Invariants
1. **Identity & Ban Enforcement**: Every user-owned document (`users/{userId}`, `users/{userId}/wallet/{docId}`, `walletRequests/{requestId}`, `orders/{orderId}`, `developerNotifications/{notifId}`) enforces `request.auth.uid` ownership and rejects writes when the user UID exists in `bannedUsers/{uid}`.
2. **PII Isolation**: Email addresses in `users/{userId}/private/{docId}`, `orders/{orderId}`, `walletRequests/{requestId}`, and `developerNotifications/{notifId}` are only readable by the owning user or a verified Admin (`isAdmin()`). Public store settings (`publicSettings/{settingId}`) never contain PII and are only writable by `isAdmin()`.
3. **No Self-Crediting Wallet**: Buyers can initialize `users/{userId}/wallet/{docId}` only with `balanceUsd == 0` and can update it only to decrement (`incoming().balanceUsd <= existing().balanceUsd`); only `isAdmin()` can credit or refund `balanceUsd`.
4. **Admin-Only Order & Wallet Approval**: Buyers create `orders` strictly with `status == 'pending'` and `walletRequests` strictly with `status == 'pending'` and `banPolicyAccepted == true`. Only `isAdmin()` can update `orders` (mark `delivered` / `refunded` / `flagged`), approve/reject `walletRequests`, or manage `bannedUsers`.
5. **Email Verification & Admin Spoofing Prevention**: All write operations require `request.auth.token.email_verified == true`. Admin status is verified via `admins/{uid}` or verified runtime email `bauchasir1@gmail.com` with `email_verified == true`.
6. **Strict Schema & Size Bounds**: Every document enforces `keys().hasAll(...) && keys().hasOnly(...)`, path ID regex `^[a-zA-Z0-9_\-]+$`, numeric bounds (`balanceUsd >= 0 && balanceUsd <= 100000`, `amountUsd >= 0.5 && amountUsd <= 5000`), and `.size()` caps on every string.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Order Create**: `{ buyerId: "other-user-uid", ... }` -> `PERMISSION_DENIED`
2. **Self-Crediting Wallet Attack**: Buyer creating or updating `users/{uid}/wallet/summary` with `balanceUsd: 5000` -> `PERMISSION_DENIED`
3. **Admin Email Spoof**: User with email `bauchasir1@gmail.com` and `email_verified: false` reading admin orders -> `PERMISSION_DENIED`
4. **Shadow / Ghost Field Injection**: Order or walletRequest payload with extra field `isFreeOverride: true` -> `PERMISSION_DENIED`
5. **Path ID Poisoning**: Creating `/orders/invalid$id@123` or 200-char ID -> `PERMISSION_DENIED`
6. **Banned Account Checkout Attempt**: Banned UID submitting an order or `walletRequests` doc -> `PERMISSION_DENIED`
7. **Timestamp Forgery**: Creating `walletRequests` or `orders` with backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`
8. **Buyer Self-Approving Wallet Request**: Buyer updating `walletRequests/{id}` to `status: 'approved'` -> `PERMISSION_DENIED`
9. **Buyer State Shortcutting**: Buyer setting initial order status directly to `delivered` or `refunded` on create -> `PERMISSION_DENIED`
10. **Buyer Self-Delivering Pending Order**: Buyer updating existing `orders/{id}` from `pending` to `delivered` -> `PERMISSION_DENIED`
11. **Blanket List Query Scraping**: Non-admin running unrestricted `list` on `/orders`, `/walletRequests`, or `/bannedUsers` without owner filter -> `PERMISSION_DENIED`
12. **Public QR Hijack**: Non-admin attempting to overwrite `/publicSettings/esewa` with their own merchant QR -> `PERMISSION_DENIED`
