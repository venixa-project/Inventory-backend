import crypto from 'crypto';
import { db } from '../models/db.js';
import { BusinessType, DomainAddonRecord, ShopSettings, PlatformIntegrationSettings } from '../types/index.js';
import { SEED_SHOP_SETTINGS } from '../models/initialSeed.js';
import { ENV } from '../config/env.js';
import { AppError } from '../middlewares/error.middleware.js';
import { getPostgresPool, isPostgresActive } from '../models/postgres.js';
import { PostgresSync } from '../models/postgresSync.js';

const ALL_BUSINESS_TYPES: BusinessType[] = [
  'pooja',
  'pharmacy',
  'hardware',
  'grocery',
  'apparel',
  'retail_general',
];

function normalizeDomains(list: unknown, fallback: BusinessType): BusinessType[] {
  if (!Array.isArray(list) || list.length === 0) return [fallback];
  const valid = list.filter((d): d is BusinessType =>
    typeof d === 'string' && ALL_BUSINESS_TYPES.includes(d as BusinessType)
  );
  return valid.length > 0 ? Array.from(new Set(valid)) : [fallback];
}

export class SettingsService {
  private static enrichDomainFields(s: ShopSettings): ShopSettings {
    const primary: BusinessType = ALL_BUSINESS_TYPES.includes(s.businessType)
      ? s.businessType
      : 'retail_general';
    const enabled = normalizeDomains(s.enabledBusinessTypes, primary);
    const paidDomains = (s.domainAddons || [])
      .filter((a) => a.status === 'active')
      .map((a) => a.domain);
    const unlocked = Array.from(new Set([...(s.unlockedBusinessTypes || []), ...paidDomains]));
    const quota = ENV.FREE_DOMAIN_QUOTA || 2;
    return {
      ...s,
      businessType: enabled.includes(primary) ? primary : enabled[0],
      enabledBusinessTypes: enabled,
      unlockedBusinessTypes: unlocked,
      freeDomainQuota: quota,
      domainAddons: s.domainAddons || [],
    };
  }

  public static getShopSettings(tenantId: string): ShopSettings {
    const allSettings = db.get('shopSettings') || {};
    const client = (db.get('clients') || []).find((c) => c.id === tenantId);
    const fullAddress = client
      ? [client.address, client.city, client.state].filter(Boolean).join(', ')
      : '';

    if (!allSettings[tenantId]) {
      const primaryBiz: BusinessType = client?.businessType && ALL_BUSINESS_TYPES.includes(client.businessType)
        ? client.businessType
        : 'retail_general';
      const fallbackSettings: ShopSettings = this.enrichDomainFields({
        ...SEED_SHOP_SETTINGS,
        tenantId,
        ...(client?.businessName ? { shopName: client.businessName } : {}),
        ...(client?.phone ? { phone: client.phone, userPhone: client.phone } : {}),
        ...(client?.email ? { userEmail: client.email } : {}),
        ...(client?.ownerName ? { userName: client.ownerName } : {}),
        ...(fullAddress ? { address: fullAddress } : {}),
        businessType: primaryBiz,
        enabledBusinessTypes: [primaryBiz],
        unlockedBusinessTypes: [],
        freeDomainQuota: ENV.FREE_DOMAIN_QUOTA || 2,
        hasSelectedDomain: Boolean(client),
      });
      if (client) {
        allSettings[tenantId] = fallbackSettings;
        db.set('shopSettings', allSettings);
      }
      return fallbackSettings;
    }

    const existing = this.enrichDomainFields(allSettings[tenantId]);
    if (client) {
      let changed = false;
      if (!existing.shopName && client.businessName) { existing.shopName = client.businessName; changed = true; }
      if (!existing.phone && client.phone) { existing.phone = client.phone; changed = true; }
      if (!existing.address && fullAddress) { existing.address = fullAddress; changed = true; }
      if (!existing.userName && client.ownerName) { existing.userName = client.ownerName; changed = true; }
      if (!existing.userPhone && client.phone) { existing.userPhone = client.phone; changed = true; }
      if (!existing.userEmail && client.email) { existing.userEmail = client.email; changed = true; }
      if (changed) {
        allSettings[tenantId] = existing;
        db.set('shopSettings', allSettings);
      }
    }
    return existing;
  }

  public static updateShopSettings(
    tenantId: string,
    updates: Partial<ShopSettings>,
    role?: string
  ): ShopSettings {
    const allSettings = db.get('shopSettings') || {};
    const current = this.enrichDomainFields(this.getShopSettings(tenantId));

    // If counter staff, strictly disallow modifying banking, UPI QR, domains, or store financial configuration
    // Only Store Owners ('owner') have permission to add or modify bank details, domains, and UPI destinations
    let sanitizedUpdates: Partial<ShopSettings> = { ...updates };
    // Never allow client payloads to directly grant paid domain unlocks
    delete (sanitizedUpdates as any).unlockedBusinessTypes;
    delete (sanitizedUpdates as any).domainAddons;
    delete (sanitizedUpdates as any).freeDomainQuota;

    if (role === 'staff') {
      sanitizedUpdates = {
        theme: updates.theme,
        fontSizeScale: updates.fontSizeScale,
        highContrast: updates.highContrast,
        receiptType: updates.receiptType,
        enableSoundEffects: updates.enableSoundEffects,
        enableVoiceAssist: updates.enableVoiceAssist,
      };
    } else {
      const quota = current.freeDomainQuota || ENV.FREE_DOMAIN_QUOTA || 2;
      const paidSet = new Set<BusinessType>(
        (current.domainAddons || []).filter((a) => a.status === 'active').map((a) => a.domain)
      );

      let nextEnabled = current.enabledBusinessTypes || [current.businessType];
      if (Array.isArray(sanitizedUpdates.enabledBusinessTypes)) {
        nextEnabled = normalizeDomains(sanitizedUpdates.enabledBusinessTypes, current.businessType);
      } else if (
        sanitizedUpdates.businessType &&
        ALL_BUSINESS_TYPES.includes(sanitizedUpdates.businessType)
      ) {
        // Legacy single-domain update: ensure the selected domain is included in enabled list
        if (!nextEnabled.includes(sanitizedUpdates.businessType)) {
          const nonPaidIfAdded = [...nextEnabled, sanitizedUpdates.businessType].filter((d) => !paidSet.has(d));
          if (nonPaidIfAdded.length <= quota) {
            nextEnabled = [...nextEnabled, sanitizedUpdates.businessType];
          } else {
            // Replace the last non-paid slot if already at quota unless user unlocks more
            const paidEnabled = nextEnabled.filter((d) => paidSet.has(d));
            const freeEnabled = nextEnabled.filter((d) => !paidSet.has(d));
            if (freeEnabled.length >= quota) {
              freeEnabled[freeEnabled.length - 1] = sanitizedUpdates.businessType;
            } else {
              freeEnabled.push(sanitizedUpdates.businessType);
            }
            nextEnabled = Array.from(new Set([...paidEnabled, ...freeEnabled]));
          }
        }
      }

      const freeSelectedCount = nextEnabled.filter((d) => !paidSet.has(d)).length;
      if (freeSelectedCount > quota) {
        throw new AppError(
          `Free plan allows up to ${quota} active business domains at a time. Unlock extra domains via Razorpay to enable more.`,
          402
        );
      }

      sanitizedUpdates.enabledBusinessTypes = nextEnabled;
      if (!sanitizedUpdates.businessType || !nextEnabled.includes(sanitizedUpdates.businessType)) {
        sanitizedUpdates.businessType = nextEnabled[0];
      }
    }

    const updated: ShopSettings = this.enrichDomainFields({
      ...current,
      ...sanitizedUpdates,
      tenantId,
      hasSelectedDomain: updates.hasSelectedDomain !== undefined ? updates.hasSelectedDomain : true,
    });
    allSettings[tenantId] = updated;
    db.set('shopSettings', allSettings);

    // Synchronize client tenant businessName & primary businessType in client registry
    const clients = db.get('clients') || [];
    const tenant = clients.find((c) => c.id === tenantId);
    if (tenant) {
      let dirty = false;
      if (updated.shopName && tenant.businessName !== updated.shopName) {
        tenant.businessName = updated.shopName;
        dirty = true;
      }
      if (updated.businessType && tenant.businessType !== updated.businessType) {
        tenant.businessType = updated.businessType;
        dirty = true;
      }
      if (dirty) {
        db.set('clients', clients);
      }
    }

    return updated;
  }

  public static getDomainPricing(tenantId: string) {
    const settings = this.getShopSettings(tenantId);
    return {
      freeQuota: settings.freeDomainQuota || ENV.FREE_DOMAIN_QUOTA || 2,
      extraDomainPriceInr: ENV.EXTRA_DOMAIN_PRICE_INR || 149,
      allDomainsBundlePriceInr: ENV.ALL_DOMAINS_BUNDLE_PRICE_INR || 299,
      currency: 'INR',
      allDomains: ALL_BUSINESS_TYPES,
      enabledBusinessTypes: settings.enabledBusinessTypes || [settings.businessType],
      unlockedBusinessTypes: settings.unlockedBusinessTypes || [],
      domainAddons: settings.domainAddons || [],
    };
  }

  public static async createDomainAddonOrder(
    tenantId: string,
    domainsInput: string[],
    _bundleAll = false
  ) {
    const settings = this.getShopSettings(tenantId);
    const paidSet = new Set<BusinessType>(
      (settings.domainAddons || []).filter((a) => a.status === 'active').map((a) => a.domain)
    );
    const enabledSet = new Set<BusinessType>(settings.enabledBusinessTypes || [settings.businessType]);

    const candidateDomains = Array.from(
      new Set(
        (domainsInput || []).filter((d): d is BusinessType =>
          ALL_BUSINESS_TYPES.includes(d as BusinessType)
        )
      )
    ).filter((d) => !paidSet.has(d) && !enabledSet.has(d));

    if (candidateDomains.length === 0) {
      throw new AppError('Selected domain is already active or unlocked for this store.', 400);
    }

    // Unlock one next domain at a time
    const targetDomain = candidateDomains[0];
    const requested: BusinessType[] = [targetDomain];

    const perDomainPrice = ENV.EXTRA_DOMAIN_PRICE_INR || 149;
    const amountInr = perDomainPrice;
    const amountPaise = Math.round(amountInr * 100);

    const keyId = ENV.RAZORPAY_KEY_ID || db.get('platformIntegrations')?.razorpayKeyId || '';
    const keySecret = ENV.RAZORPAY_KEY_SECRET || '';

    if (!keyId || !keySecret || keyId.includes('secret_key_venixa')) {
      throw new AppError(
        'Razorpay API credentials (RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET) are not configured on the backend server.',
        503
      );
    }

    const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const receipt = `dom_${tenantId.slice(-8)}_${Date.now().toString().slice(-6)}`;

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          tenantId,
          domains: requested.join(','),
          type: 'domain_addon',
        },
      }),
    });

    const rzpBody: any = await rzpRes.json().catch(() => ({}));
    if (!rzpRes.ok || !rzpBody?.id) {
      throw new AppError(
        rzpBody?.error?.description || 'Failed to create Razorpay order for domain unlock.',
        502
      );
    }

    const orderRecordId = `domord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (isPostgresActive()) {
      const pool = getPostgresPool();
      await pool.query(
        `INSERT INTO domain_addon_orders (id, tenant_id, razorpay_order_id, domains, amount_paise, currency, status)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, 'pending')`,
        [orderRecordId, tenantId, rzpBody.id, JSON.stringify(requested), amountPaise, 'INR']
      );
    }

    return {
      orderId: rzpBody.id,
      amount: amountPaise,
      amountInr,
      currency: 'INR',
      keyId,
      domains: requested,
      bundleAll: false,
    };
  }

  public static async verifyDomainAddonPayment(
    tenantId: string,
    payload: {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
      domains?: string[];
    }
  ): Promise<ShopSettings> {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = payload;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      throw new AppError('Missing Razorpay payment verification parameters.', 400);
    }

    const keySecret = ENV.RAZORPAY_KEY_SECRET || '';
    if (!keySecret) {
      throw new AppError('Razorpay secret key is not configured on backend.', 503);
    }

    const expectedHex = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpay_signature, 'hex');
    const expBuf = Buffer.from(expectedHex, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new AppError('Invalid Razorpay payment signature. Verification failed.', 400);
    }

    let domainsToUnlock: BusinessType[] = Array.isArray(payload.domains)
      ? payload.domains.filter((d): d is BusinessType => ALL_BUSINESS_TYPES.includes(d as BusinessType))
      : [];
    let amountPaidInr = ENV.EXTRA_DOMAIN_PRICE_INR || 149;

    if (isPostgresActive()) {
      const pool = getPostgresPool();
      const orderRes = await pool.query(
        `SELECT * FROM domain_addon_orders WHERE razorpay_order_id = $1 AND tenant_id = $2 LIMIT 1`,
        [razorpay_order_id, tenantId]
      );
      if (orderRes.rows.length > 0) {
        const row = orderRes.rows[0];
        const dbDomains = Array.isArray(row.domains)
          ? row.domains
          : typeof row.domains === 'string'
            ? JSON.parse(row.domains)
            : [];
        if (dbDomains.length > 0) {
          domainsToUnlock = dbDomains.filter((d: any): d is BusinessType =>
            ALL_BUSINESS_TYPES.includes(d as BusinessType)
          );
        }
        amountPaidInr = Math.round(Number(row.amount_paise || 0) / 100) || amountPaidInr;
      }

      await pool.query(
        `UPDATE domain_addon_orders
         SET razorpay_payment_id = $1, status = 'paid', paid_at = NOW()
         WHERE razorpay_order_id = $2 AND tenant_id = $3`,
        [razorpay_payment_id, razorpay_order_id, tenantId]
      );
    }

    if (domainsToUnlock.length === 0) {
      throw new AppError('No valid domains found to unlock for this order.', 400);
    }

    const allSettings = db.get('shopSettings') || {};
    const current = this.enrichDomainFields(this.getShopSettings(tenantId));
    const now = new Date().toISOString();

    const existingAddons = (current.domainAddons || []).filter(
      (a) => !domainsToUnlock.includes(a.domain)
    );
    const perDomainAmount = Math.round(amountPaidInr / domainsToUnlock.length);
    const newAddons: DomainAddonRecord[] = domainsToUnlock.map((domain) => ({
      domain,
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      amountPaid: perDomainAmount,
      purchasedAt: now,
      status: 'active',
    }));

    const nextUnlocked = Array.from(
      new Set([...(current.unlockedBusinessTypes || []), ...domainsToUnlock])
    );
    const nextEnabled = Array.from(
      new Set([...(current.enabledBusinessTypes || [current.businessType]), ...domainsToUnlock])
    );

    const updated = this.enrichDomainFields({
      ...current,
      enabledBusinessTypes: nextEnabled,
      unlockedBusinessTypes: nextUnlocked,
      domainAddons: [...existingAddons, ...newAddons],
      hasSelectedDomain: true,
    });

    allSettings[tenantId] = updated;
    db.set('shopSettings', allSettings);
    await PostgresSync.flush();

    return updated;
  }

  public static getPlatformIntegrations(): PlatformIntegrationSettings {
    return db.get('platformIntegrations');
  }

  public static updatePlatformIntegrations(
    updates: Partial<PlatformIntegrationSettings>
  ): PlatformIntegrationSettings {
    const current = db.get('platformIntegrations');
    const updated = {
      ...current,
      ...updates,
    };
    db.set('platformIntegrations', updated);
    return updated;
  }

  /**
   * Complete Tenant Data Backup Export
   */
  public static getTenantBackup(tenantId: string) {
    const filterTenant = <T extends { tenantId?: string }>(items: T[]): T[] => {
      return tenantId === 'ALL' ? items : items.filter((i) => i.tenantId === tenantId);
    };

    return {
      backupVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      tenantId,
      shopSettings: this.getShopSettings(tenantId),
      items: filterTenant(db.get('items')),
      kits: filterTenant(db.get('kits')),
      customers: filterTenant(db.get('customers')),
      suppliers: filterTenant(db.get('suppliers')),
      purchaseOrders: filterTenant(db.get('purchaseOrders')),
      vendorPayments: filterTenant(db.get('vendorPayments')),
      purchaseReturns: filterTenant(db.get('purchaseReturns')),
      contraOffsets: filterTenant(db.get('contraOffsets')),
      bills: filterTenant(db.get('bills')),
      salesOrders: filterTenant(db.get('salesOrders')),
      packages: filterTenant(db.get('packages')),
      deliveryChallans: filterTenant(db.get('deliveryChallans')),
      festivals: filterTenant(db.get('festivals')),
      stockLogs: filterTenant(db.get('stockLogs')),
    };
  }

  /**
   * Restore Tenant Data from Backup
   */
  public static restoreTenantBackup(tenantId: string, backupData: any) {
    if (!backupData || typeof backupData !== 'object') {
      throw new Error('Invalid backup file payload');
    }

    // Helper to merge or overwrite tenant records
    const mergeCollection = <T extends { tenantId?: string }>(
      key: any,
      newRecords?: T[]
    ) => {
      if (!Array.isArray(newRecords)) return;
      const current = db.get(key) as T[];
      const others = current.filter((c) => c.tenantId && c.tenantId !== tenantId);
      const incoming = newRecords.map((r) => ({ ...r, tenantId }));
      db.set(key, [...others, ...incoming] as any);
    };

    if (backupData.shopSettings) {
      const allSettings = db.get('shopSettings');
      allSettings[tenantId] = { ...backupData.shopSettings, tenantId };
      db.set('shopSettings', allSettings);
    }

    mergeCollection('items', backupData.items);
    mergeCollection('kits', backupData.kits);
    mergeCollection('customers', backupData.customers);
    mergeCollection('suppliers', backupData.suppliers);
    mergeCollection('purchaseOrders', backupData.purchaseOrders);
    mergeCollection('vendorPayments', backupData.vendorPayments);
    mergeCollection('purchaseReturns', backupData.purchaseReturns);
    mergeCollection('contraOffsets', backupData.contraOffsets);
    mergeCollection('bills', backupData.bills);
    mergeCollection('salesOrders', backupData.salesOrders);
    mergeCollection('packages', backupData.packages);
    mergeCollection('deliveryChallans', backupData.deliveryChallans);
    mergeCollection('festivals', backupData.festivals);
    mergeCollection('stockLogs', backupData.stockLogs);

    return {
      success: true,
      message: `Tenant backup successfully restored for ${tenantId}`,
      restoredAt: new Date().toISOString(),
    };
  }
}
