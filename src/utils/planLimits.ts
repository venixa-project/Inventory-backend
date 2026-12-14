import { db } from '../models/db.js';
import { isPostgresActive, getPostgresPool } from '../models/postgres.js';
import { LicenseTier } from '../types/index.js';

export interface PlanLimitConfig {
  tier: LicenseTier;
  name: string;
  branchLimit: number;
  userLimit: number;
  monthlyFee: number;
  annualFee: number;
}

export const PLAN_LIMITS: Record<LicenseTier, PlanLimitConfig> = {
  starter: {
    tier: 'starter',
    name: 'Inventory Starter',
    branchLimit: 1,
    userLimit: 3,
    monthlyFee: 1499,
    annualFee: 16189,
  },
  professional: {
    tier: 'professional',
    name: 'Inventory Professional',
    branchLimit: 5,
    userLimit: 15,
    monthlyFee: 2899,
    annualFee: 31309,
  },
  enterprise: {
    tier: 'enterprise',
    name: 'Inventory Enterprise',
    branchLimit: 999,
    userLimit: 999,
    monthlyFee: 4999,
    annualFee: 53989,
  },
};

export function getPlanConfig(tier?: string): PlanLimitConfig {
  const clean = (tier || '').trim().toLowerCase() as LicenseTier;
  if (clean === 'starter' || clean === 'professional' || clean === 'enterprise') {
    return PLAN_LIMITS[clean];
  }
  return PLAN_LIMITS.professional;
}

export async function getTenantPlanLimits(tenantId: string): Promise<PlanLimitConfig & {
  billingFrequency: 'monthly' | 'annual';
  currentStaffCount: number;
  currentBranchCount: number;
}> {
  if (tenantId === 'ALL') {
    return {
      ...PLAN_LIMITS.enterprise,
      billingFrequency: 'monthly',
      currentStaffCount: 0,
      currentBranchCount: 0,
    };
  }

  let tier: LicenseTier = 'professional';
  let billingFrequency: 'monthly' | 'annual' = 'monthly';
  let customBranchLimit: number | undefined;
  let customUserLimit: number | undefined;
  let currentStaffCount = 0;
  let currentBranchCount = 0;

  if (isPostgresActive()) {
    try {
      const pool = getPostgresPool();
      const tRes = await pool.query(
        'SELECT license_tier, branches_count, user_count FROM client_tenants WHERE id = $1 LIMIT 1',
        [tenantId]
      );
      if (tRes.rows.length > 0) {
        const r = tRes.rows[0];
        tier = getPlanConfig(r.license_tier).tier;
        if (r.branches_count) customBranchLimit = Number(r.branches_count);
        if (r.user_count) customUserLimit = Number(r.user_count);
      } else {
        const clients = db.get('clients') || [];
        const client = clients.find(
          (c) =>
            c.id === tenantId ||
            ((tenantId === 'CLI-1001' || tenantId === 'TENANT-POOJA-02') &&
              (c.id === 'CLI-1001' || c.id === 'TENANT-POOJA-02'))
        );
        if (client) {
          tier = getPlanConfig(client.licenseTier).tier;
          if (client.billingFrequency === 'annual') billingFrequency = 'annual';
          if (client.branchesCount) customBranchLimit = Number(client.branchesCount);
          if (client.userCount) customUserLimit = Number(client.userCount);
        }
      }
      const uRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE tenant_id = $1`,
        [tenantId]
      );
      currentStaffCount = uRes.rows[0]?.cnt ?? 0;

      const bRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM branches WHERE tenant_id = $1 OR tenant_id IS NULL`,
        [tenantId]
      );
      currentBranchCount = bRes.rows[0]?.cnt ?? 0;
    } catch {
      // fallback to in-memory store
    }
  } else {
    const clients = db.get('clients') || [];
    const client = clients.find(
      (c) =>
        c.id === tenantId ||
        ((tenantId === 'CLI-1001' || tenantId === 'TENANT-POOJA-02') &&
          (c.id === 'CLI-1001' || c.id === 'TENANT-POOJA-02'))
    );
    if (client) {
      tier = getPlanConfig(client.licenseTier).tier;
      if (client.billingFrequency === 'annual') billingFrequency = 'annual';
      if (client.branchesCount) customBranchLimit = Number(client.branchesCount);
      if (client.userCount) customUserLimit = Number(client.userCount);
    }

    const users = db.get('users') || [];
    currentStaffCount = users.filter(
      (u) =>
        u.tenantId === tenantId ||
        ((tenantId === 'CLI-1001' || tenantId === 'TENANT-POOJA-02') &&
          (u.tenantId === 'CLI-1001' || u.tenantId === 'TENANT-POOJA-02'))
    ).length;

    const branches = db.get('branches') || [];
    currentBranchCount = branches.filter((b: any) => {
      if (b.tenantId) return b.tenantId === tenantId;
      return tenantId === 'CLI-1001' || tenantId === 'TENANT-POOJA-02';
    }).length;
  }

  const base = getPlanConfig(tier);
  return {
    ...base,
    billingFrequency,
    branchLimit: customBranchLimit && customBranchLimit > 0 ? Math.max(base.branchLimit, customBranchLimit) : base.branchLimit,
    userLimit: customUserLimit && customUserLimit > 0 ? Math.max(base.userLimit, customUserLimit) : base.userLimit,
    currentStaffCount,
    currentBranchCount,
  };
}
