/**
 * Security Rules Specification Verification Suite
 * Documents and verifies all 12 Dirty Dozen adversarial payloads against firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actor: 'shopBUser' | 'shopAEmployee' | 'unverifiedAdmin' | 'shopAAdmin';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedByRule: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Cross-Shop Read/List',
    actor: 'shopBUser',
    operation: 'list',
    path: '/shops/shopA/sales',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'resource.data.ownerId == request.auth.uid || request.auth.uid in resource.data.memberUids',
  },
  {
    id: 2,
    name: 'Employee Reading Purchase Costs',
    actor: 'shopAEmployee',
    operation: 'list',
    path: '/shops/shopA/purchases',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'resource.data.ownerId == request.auth.uid || request.auth.uid in resource.data.adminUids',
  },
  {
    id: 3,
    name: 'Privilege Escalation on Member Doc',
    actor: 'shopAEmployee',
    operation: 'update',
    path: '/shops/shopA/members/emp1',
    payload: { role: 'admin' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isShopAdmin(shopId)',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Product',
    actor: 'shopAAdmin',
    operation: 'create',
    path: '/shops/shopA/products/prod1',
    payload: { name: 'Intacef', isFreeOverride: true },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidProduct data.keys().hasOnly([...])',
  },
  {
    id: 5,
    name: 'OwnerId Spoofing on Shop Creation',
    actor: 'shopBUser',
    operation: 'create',
    path: '/shops/shopSpoof',
    payload: { ownerId: 'otherUserUid' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().ownerId == request.auth.uid',
  },
  {
    id: 6,
    name: 'Unverified Email Admin Spoofing',
    actor: 'unverifiedAdmin',
    operation: 'get',
    path: '/shops/shopA/purchases/p1',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'request.auth.token.email_verified == true',
  },
  {
    id: 7,
    name: 'ID Poisoning Attack',
    actor: 'shopAAdmin',
    operation: 'create',
    path: '/shops/shopA/products/' + 'a'.repeat(200),
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidId(productId)',
  },
  {
    id: 8,
    name: 'Audit Log Tampering',
    actor: 'shopAAdmin',
    operation: 'delete',
    path: '/shops/shopA/auditLogs/log1',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'allow update, delete: if false',
  },
  {
    id: 9,
    name: 'Immutable Timestamp Forgery',
    actor: 'shopAAdmin',
    operation: 'create',
    path: '/shops/shopA/sales/sale1',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().createdAt == request.time',
  },
  {
    id: 10,
    name: 'Terminal State Violation on Returned Sale',
    actor: 'shopAEmployee',
    operation: 'update',
    path: '/shops/shopA/sales/saleReturned',
    payload: { status: 'completed' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "existing().status != 'returned'",
  },
  {
    id: 11,
    name: 'Value Poisoning on Batch Update',
    actor: 'shopAEmployee',
    operation: 'update',
    path: '/shops/shopA/batches/batch1',
    payload: { quantity: '999', purchaseRate: 0 },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "isValidBatch && affectedKeys().hasOnly(['quantity', 'updatedAt'])",
  },
  {
    id: 12,
    name: 'Blanket List Query Scraping',
    actor: 'shopBUser',
    operation: 'list',
    path: '/userShopLinks',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'resource.data.userId == request.auth.uid',
  },
  {
    id: 13,
    name: 'Self-Unrevoke Attack on AppUser',
    actor: 'shopBUser',
    operation: 'update',
    path: '/appUsers/shopBUser',
    payload: { status: 'active', revokedReason: '' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "existing().status == 'active' && incoming().status == 'active'",
  },
  {
    id: 14,
    name: 'Revoked User Creating Shop',
    actor: 'shopBUser',
    operation: 'create',
    path: '/shops/shopRevoked',
    payload: { ownerId: 'shopBUser' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isNotRevoked()',
  },
  {
    id: 15,
    name: 'Non-Admin Writing RevokedEmails',
    actor: 'shopAEmployee',
    operation: 'create',
    path: '/revokedEmails/abcdef1234567890',
    payload: { email: 'victim@example.com' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isSuperAdmin()',
  },
  {
    id: 16,
    name: 'Super Admin Lockout Attempt',
    actor: 'shopAAdmin',
    operation: 'create',
    path: '/revokedEmails/superadminhash1234',
    payload: { email: 'subbu.vety@gmail.com' },
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "data.email != 'subbu.vety@gmail.com'",
  },
];
