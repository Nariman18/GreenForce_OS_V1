/**
 * Roles and permissions. The API enforces these; the web app uses the same table only to decide what to show.
 */

export const ROLES = ['CLIENT_MEMBER', 'CLIENT_ADMIN', 'GW_ANALYST', 'GW_HEAD', 'GW_ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  CLIENT_MEMBER: 'Client member',
  CLIENT_ADMIN: 'Client admin',
  GW_ANALYST: 'Green Wave compliance analyst',
  GW_HEAD: 'Green Wave Head of Compliance',
  GW_ADMIN: 'Green Wave admin',
};

export const STAFF_ROLES: readonly Role[] = ['GW_ANALYST', 'GW_HEAD', 'GW_ADMIN'];
export const isStaff = (role: Role): boolean => STAFF_ROLES.includes(role);

export const PERMISSIONS = [
  'project.edit',
  'submission.submit',
  'review.read',
  'review.itemDecision',
  'review.requestChanges',
  'review.approve',
  'review.reject',
  'review.secondApprove',
  'rules.signOff',
  'passport.share',
  'admin.manage',
  'demo.reset',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, string> = {
  'project.edit': 'Edit projects and upload evidence',
  'submission.submit': 'Submit / withdraw for Green Wave review',
  'review.read': 'Read the review queue and submissions',
  'review.itemDecision': 'Accept rules and verify documents',
  'review.requestChanges': 'Request changes',
  'review.approve': 'Approve and issue verified passports',
  'review.reject': 'Reject submissions',
  'review.secondApprove': 'Act as second approver (CC3+ / BK3+)',
  'rules.signOff': 'Sign off rule versions',
  'passport.share': 'Create passport share links',
  'admin.manage': 'Manage clients, team and settings',
  'demo.reset': 'Reset demo data',
};

const GRANTS: Record<Role, readonly Permission[]> = {
  CLIENT_MEMBER: ['project.edit'],
  CLIENT_ADMIN: ['project.edit', 'submission.submit', 'passport.share'],
  GW_ANALYST: ['review.read', 'review.itemDecision', 'review.requestChanges'],
  GW_HEAD: [
    'review.read',
    'review.itemDecision',
    'review.requestChanges',
    'review.approve',
    'review.reject',
    'review.secondApprove',
    'rules.signOff',
  ],
  GW_ADMIN: [
    'review.read',
    'review.itemDecision',
    'review.requestChanges',
    'review.approve',
    'review.reject',
    'review.secondApprove',
    'rules.signOff',
    'admin.manage',
    'demo.reset',
  ],
};

export const can = (role: Role, permission: Permission): boolean => GRANTS[role].includes(permission);

export const ORGANIZATION_KINDS = ['CLIENT', 'GREEN_WAVE'] as const;
export type OrganizationKind = (typeof ORGANIZATION_KINDS)[number];

/** Green Wave engagement tiers for client organisations. */
export const CLIENT_TIERS = ['SEED', 'SPROUT', 'BLOOM'] as const;
export type ClientTier = (typeof CLIENT_TIERS)[number];

export const CLIENT_TIER_LABELS: Record<ClientTier, string> = {
  SEED: 'Seed',
  SPROUT: 'Sprout',
  BLOOM: 'Bloom',
};
