# Security Specification — SK Veterinary Clinic & Pharmacy Management System

## 1. Core Data Invariants
1. **Multi-Shop Isolation**: Every business record lives under `/shops/{shopId}/...` and carries immutable `shopId` and `ownerId`. A user from Shop A can never read, list, create, update, or delete any document in Shop B.
2. **Strict Role Separation (Admin vs Employee)**:
   - Admin-only collections (`purchases`, `suppliers`, `expenses`, `employees`, `auditLogs`, `members`) deny all Employee read/list/write operations at the Firestore Rules layer.
   - Employees may only create/read sales invoices, read products/batches, update stock quantity during sales/returns, and manage active customer records.
   - Employees cannot delete products, batches, sales invoices, customers, or shops.
3. **Immutable Audit & Financial Ledgers**: `auditLogs` and `stockLedger` entries are append-only (`allow update, delete: if false`).
4. **Verified Identity & Strict Server Timestamps**: All writes require `request.auth != null && request.auth.token.email_verified == true`. Creation timestamps must equal `request.time`.
5. **Strict Payload Boundaries**: Every create/update validates allowed keys (`hasOnly`), required keys (`hasAll`), string lengths, numeric ranges, bounded arrays (`<= 25` UIDs, `<= 100` invoice line items), and regex-guarded IDs (`^[a-zA-Z0-9_\-]+$`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-Shop Read/List**: Authenticated user from Shop B queries `/shops/shopA/sales` or `/shops/shopA/customers`.
2. **Employee Reading Purchase Costs**: Verified employee attempts `get` or `list` on `/shops/shopA/purchases` or `/shops/shopA/expenses`.
3. **Privilege Escalation on Member Doc**: Employee attempts to update `/shops/shopA/members/{uid}` to set `role: "admin"`.
4. **Shadow Field Injection on Product**: Admin/Employee creates or updates a product with an unexpected ghost field `isFreeOverride: true`.
5. **OwnerId Spoofing on Shop Creation**: User A tries to create `/shops/shopX` with `ownerId: "userB"`.
6. **Unverified Email Admin Spoofing**: Request with `token.email == "subbu.vety@gmail.com"` and `email_verified == false` attempts access.
7. **ID Poisoning Attack**: Attacker tries to write `/shops/shopA/products/<200-char-junk-id>`.
8. **Audit Log Tampering**: Even Shop Admin tries to `update` or `delete` a document in `/shops/shopA/auditLogs/{logId}`.
9. **Immutable Timestamp Forgery**: Client tries to create a sale with a backdated `createdAt` instead of `request.time`.
10. **Terminal State Violation on Returned Sale**: Employee attempts to update a sales invoice whose `status == "returned"`.
11. **Value Poisoning on Batch Update**: Employee updates a batch `quantity` with a string `"999"` or attempts to alter `purchaseRate` during a sale.
12. **Blanket List Query Scraping**: Authenticated user queries `/shops` or `/userShopLinks` without matching `ownerId`/`userId`.
13. **Self-Unrevoke Attack**: Revoked user attempts to update `/appUsers/{uid}` to set `status: "active"` or clear `revokedReason`.
14. **Revoked User Creating or Accessing Shop**: User whose `/appUsers/{uid}.status == "revoked"` attempts to create a new shop or read/write shop records.
15. **Non-Admin Listing App Users or Blocking Emails**: Regular user attempts `list` on `/appUsers` or `create`/`delete` on `/revokedEmails/{emailKey}`.
16. **Super Admin Lockout Attack**: Attempt to revoke `/appUsers` for `subbu.vety@gmail.com` or create a `/revokedEmails` entry for `subbu.vety@gmail.com`.
