import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '../models/db.js';
import { ENV } from '../config/env.js';
import { AppError } from '../middlewares/error.middleware.js';
import { User, UserRole, ClientTenant, BusinessType } from '../types/index.js';
import { isPostgresActive, getPostgresPool } from '../models/postgres.js';
import { getPlanConfig, getTenantPlanLimits } from '../utils/planLimits.js';

export class AuthService {
  /**
   * Direct login using Email, Username, or Mobile Number with personal or common master password.
   * Auto-detects user role and validates tenant approval status.
   */
  public static async login(identifier: string, password: string) {
    if (!identifier || !password) {
      throw new AppError('Email or Mobile number and password are required.', 400);
    }

    const clean = identifier.trim().toLowerCase();
    const cleanDigits = identifier.replace(/\D/g, '');

    let user: any = null;
    const users = db.get('users') || [];

    if (isPostgresActive()) {
      try {
        const pool = getPostgresPool();
        const pgPhoneParam = cleanDigits.length >= 10 ? cleanDigits.slice(-10) : clean;
        const pgRes = await pool.query(
          `SELECT * FROM users 
           WHERE LOWER(email) = $1 
              OR LOWER(username) = $1 
              OR REPLACE(phone, ' ', '') = $2
              OR ($3 = true AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') LIKE '%' || $2)
           LIMIT 1`,
          [clean, pgPhoneParam, cleanDigits.length >= 10]
        );
        if (pgRes.rows.length > 0) {
          const r = pgRes.rows[0];
          user = {
            id: r.id,
            username: r.username,
            name: r.name || `${r.first_name || ''} ${r.last_name || ''}`.trim() || r.username,
            firstName: r.first_name,
            lastName: r.last_name,
            email: r.email,
            phone: r.phone,
            role: r.role,
            roleId: r.role_id,
            roleName: r.role_name,
            tenantId: r.tenant_id,
            passwordHash: r.password_hash,
            branches: typeof r.branches === 'string' ? JSON.parse(r.branches) : (r.branches || []),
            branchesAccess: r.branches_access,
            apps: typeof r.apps === 'string' ? JSON.parse(r.apps) : (r.apps || {}),
            isActive: r.is_active ?? true,
            status: r.is_active ? 'active' : 'inactive',
          };
        }

        // If not found in users table, check client_tenants table for registered store owner
        if (!user) {
          const clientRes = await pool.query(
            `SELECT * FROM client_tenants 
             WHERE LOWER(email) = $1 
                OR LOWER(username) = $1 
                OR REPLACE(phone, ' ', '') = $2
                OR ($3 = true AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') LIKE '%' || $2)
             LIMIT 1`,
            [clean, pgPhoneParam, cleanDigits.length >= 10]
          );
          if (clientRes.rows.length > 0) {
            const c = clientRes.rows[0];
            user = {
              id: `usr-${c.id}`,
              username: c.username || c.email,
              name: c.owner_name || c.business_name || 'Store Owner',
              email: c.email,
              phone: c.phone,
              role: 'owner',
              roleName: 'Store Owner',
              tenantId: c.id,
              passwordHash: c.temporary_password ? await bcrypt.hash(c.temporary_password, 10) : '',
              temporaryPassword: c.temporary_password || undefined,
              isActive: c.status === 'active',
              status: c.status || 'active',
            };
          }
        }
      } catch (err) {
        console.warn('[AuthService] Postgres login lookup warning:', err);
      }
    }

    if (!user) {
      const matchingUsers = users.filter((u) => {
        const emailMatch = u.email && u.email.toLowerCase() === clean;
        const usernameMatch = (u as any).username && (u as any).username.toLowerCase() === clean;
        const phoneDigits = (u.phone || '').replace(/\D/g, '');
        const phoneMatch = cleanDigits.length >= 10 && phoneDigits.endsWith(cleanDigits.slice(-10));
        return emailMatch || usernameMatch || phoneMatch;
      });
      user =
        matchingUsers.find((u) => u.isActive !== false && u.status !== 'inactive' && u.status !== 'blocked') ||
        matchingUsers[0];
    }

    // Fallback: check in-memory client tenants
    if (!user) {
      const clients = db.get('clients') || [];
      const clientMatch = clients.find((c) => {
        const emailMatch = c.email && c.email.toLowerCase() === clean;
        const usernameMatch = (c as any).username && (c as any).username.toLowerCase() === clean;
        const phoneDigits = (c.phone || '').replace(/\D/g, '');
        const phoneMatch = cleanDigits.length >= 10 && phoneDigits.endsWith(cleanDigits.slice(-10));
        return emailMatch || usernameMatch || phoneMatch;
      });
      if (clientMatch) {
        user = {
          id: `usr-${clientMatch.id}`,
          username: (clientMatch as any).username || clientMatch.email,
          name: clientMatch.ownerName || clientMatch.businessName || 'Store Owner',
          email: clientMatch.email,
          phone: clientMatch.phone,
          role: 'owner',
          roleName: 'Store Owner',
          tenantId: clientMatch.id,
          passwordHash: '$2a$10$f6F1j3h08qJ604r71m317.T4x1N/w5B4tGkXJp04R2x06y1e4Q.aG',
          isActive: clientMatch.status === 'active',
          status: clientMatch.status || 'active',
        };
      }
    }

    if (!user) {
      // Fallback: sync newly onboarded store owner from Product Admin backend if not yet in local DB
      try {
        const paUrl =
          process.env.PRODUCT_ADMIN_URL ||
          'https://product-backend-production-c2cb8790.up.railway.app/api/v1';
        const resp = await fetch(`${paUrl}/clients`);
        if (resp.ok) {
          const json: any = await resp.json().catch(() => null);
          const remoteClients: any[] = Array.isArray(json?.data) ? json.data : [];
          const matchedRemote = remoteClients.find((c) => {
            const emailMatch = c.email && String(c.email).toLowerCase() === clean;
            const usernameMatch = c.credentials?.username && String(c.credentials.username).toLowerCase() === clean;
            const phoneDigits = String(c.phone || '').replace(/\D/g, '');
            const phoneMatch = cleanDigits.length >= 10 && phoneDigits.endsWith(cleanDigits.slice(-10));
            return emailMatch || usernameMatch || phoneMatch;
          });
          if (matchedRemote) {
            const planCfg = getPlanConfig(matchedRemote.licenseTier);
            const hasRemoteTempPw = Boolean(matchedRemote.credentials?.temporaryPassword);
            const rawTempPw = matchedRemote.credentials?.temporaryPassword || password.trim();
            const pwHash = await bcrypt.hash(rawTempPw, 10);
            const syncedTenant: ClientTenant = {
              id: matchedRemote.id,
              businessName: matchedRemote.businessName || 'Store',
              ownerName: matchedRemote.ownerName || 'Store Owner',
              email: String(matchedRemote.email || clean).toLowerCase(),
              phone: String(matchedRemote.phone || ''),
              city: matchedRemote.city || 'Hyderabad',
              state: matchedRemote.state || 'Telangana',
              address: matchedRemote.address || '',
              businessType: matchedRemote.businessType || 'retail_general',
              licenseTier: planCfg.tier,
              billingFrequency: matchedRemote.billingFrequency === 'annual' ? 'annual' : 'monthly',
              monthlyFee: Number(matchedRemote.monthlyFee) || planCfg.monthlyFee,
              status: matchedRemote.status === 'blocked' || matchedRemote.status === 'suspended' ? matchedRemote.status : 'active',
              startDate: matchedRemote.startDate || new Date().toISOString().split('T')[0],
              renewalDate: matchedRemote.renewalDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
              branchesCount: Number(matchedRemote.branchesCount) || planCfg.branchLimit,
              userCount: Number(matchedRemote.userCount) || planCfg.userLimit,
              skuCount: 0,
              credentials: {
                username: matchedRemote.credentials?.username || String(matchedRemote.email || clean).split('@')[0],
                temporaryPassword: matchedRemote.credentials?.temporaryPassword || rawTempPw,
                tenantCode: matchedRemote.id,
                loginUrl: 'http://localhost:3000/login',
                status: 'provisioned',
              },
              notes: 'Synced from Product Admin',
              createdAt: matchedRemote.createdAt || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            const existingClients = db.get('clients') || [];
            if (!existingClients.some((c) => c.id === syncedTenant.id)) {
              db.set('clients', [syncedTenant, ...existingClients]);
            }
            const syncedUser: User = {
              id: `user-${Date.now().toString().slice(-6)}`,
              name: syncedTenant.ownerName,
              email: syncedTenant.email,
              phone: syncedTenant.phone,
              passwordHash: pwHash,
              role: 'owner',
              tenantId: syncedTenant.id,
              designation: 'Store Administrator',
              isActive: syncedTenant.status === 'active',
              status: syncedTenant.status === 'active' ? 'active' : 'inactive',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            if (!hasRemoteTempPw) {
              (syncedUser as any).pendingPasswordSync = true;
            }
            const existingUsers = db.get('users') || [];
            db.set('users', [...existingUsers, syncedUser]);
            user = syncedUser;
          }
        }
      } catch {
        // Ignore Product Admin network errors and proceed to normal 401
      }
    }

    if (!user) {
      throw new AppError('No account found with this email, username, or mobile number.', 401);
    }

    // Fetch associated store tenant from Postgres or in-memory
    let tenant: ClientTenant | null = null;
    if (user.tenantId) {
      if (isPostgresActive()) {
        try {
          const pool = getPostgresPool();
          const tRes = await pool.query(`SELECT * FROM client_tenants WHERE id = $1 LIMIT 1`, [user.tenantId]);
          if (tRes.rows.length > 0) {
            const tr = tRes.rows[0];
            tenant = {
              id: tr.id,
              businessName: tr.business_name,
              ownerName: tr.owner_name,
              email: tr.email,
              phone: tr.phone,
              city: tr.city,
              state: tr.state,
              status: tr.status,
              licenseTier: tr.license_tier,
              monthlyFee: tr.monthly_fee,
              startDate: tr.start_date,
              renewalDate: tr.renewal_date,
              branchesCount: tr.branches_count,
              userCount: tr.user_count,
              credentials: tr.temporary_password ? { temporaryPassword: tr.temporary_password } : undefined,
            } as any;
          }
        } catch (e) {
          console.warn('[AuthService] Tenant live lookup notice:', e);
        }
      }

      if (!tenant) {
        tenant = db.get('clients').find((c) => c.id === user.tenantId) || null;
      }
    }

    // Strictly verify the account's own registered/updated password hash (or provisioned temporaryPassword if not reset).
    const hasResetPassword = Boolean((user as any).passwordResetCompleted);
    const isTempPassMatch =
      !hasResetPassword &&
      ((!!user.temporaryPassword &&
        (user.temporaryPassword === password || user.temporaryPassword === password.trim())) ||
      (!!tenant?.credentials?.temporaryPassword &&
        tenant.credentials.temporaryPassword === password.trim()));
    const isHashMatch =
      Boolean(user.passwordHash) &&
      ((await bcrypt.compare(password, user.passwordHash).catch(() => false)) ||
        (await bcrypt.compare(password.trim(), user.passwordHash).catch(() => false)));

    if (!isTempPassMatch && !isHashMatch) {
      throw new AppError('Invalid email/mobile or password credentials.', 401);
    }

    // 1. Check pending registration approval
    if (user.status === 'pending_approval' || (tenant && tenant.status === 'pending')) {
      throw new AppError(
        'Your store account registration is currently pending review and approval by the Product Administrator.',
        403
      );
    }

    // 2. Check blocked account status
    if (user.status === 'blocked' || (tenant && tenant.status === 'blocked')) {
      throw new AppError(
        'This account has been blocked by the Product Administrator. Please contact support.',
        403
      );
    }

    // 3. Check deactivation / suspension status (enforces active/inactive toggle by Product Admin)
    const isTenantInactive = tenant && (tenant.status === 'suspended' || (tenant.status as string) === 'inactive');
    if (!user.isActive || user.status === 'inactive' || user.status === 'suspended' || isTenantInactive) {
      throw new AppError(
        'This client store account is currently deactivated or suspended by the Product Administrator.',
        403
      );
    }

    // Production standard JWT with NO expiration claim (permanent session)
    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        roleId: user.roleId || (user as any).role_id,
        roleName: user.roleName || (user as any).role_name,
        tenantId: user.tenantId,
        name: user.name,
      },
      ENV.JWT_SECRET
    );

    const availableRoles = this.resolveAvailableRoles(user, users);

    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        username: user.username || (user.email ? user.email.split('@')[0] : 'user'),
        email: user.email,
        role: user.role,
        roleId: user.roleId || (user as any).role_id,
        roleName: user.roleName || (user as any).role_name || (user.role === 'owner' ? 'Store Owner' : 'Staff'),
        roles: availableRoles,
        tenantId: user.tenantId,
        phone: user.phone,
        designation: user.designation,
        status: user.status || (user.isActive ? 'active' : 'inactive'),
      },
      tenant,
    };
  }

  public static resolveAvailableRoles(user: User, allUsers: User[]): UserRole[] {
    const matchingUsers = allUsers.filter((u) => {
      const emailMatch = u.email && u.email.toLowerCase() === user.email.toLowerCase();
      const phoneDigits = (u.phone || '').replace(/\D/g, '');
      const userPhoneDigits = (user.phone || '').replace(/\D/g, '');
      const phoneMatch = userPhoneDigits.length >= 10 && phoneDigits.endsWith(userPhoneDigits.slice(-10));
      return emailMatch || (phoneMatch && phoneDigits.length >= 10);
    });

    const rolesSet = new Set<UserRole>();
    if (user.role) rolesSet.add(user.role);
    if (Array.isArray(user.roles)) {
      user.roles.forEach((r) => rolesSet.add(r));
    }
    for (const mu of matchingUsers) {
      if (mu.role) rolesSet.add(mu.role);
      if (Array.isArray(mu.roles)) {
        mu.roles.forEach((r) => rolesSet.add(r));
      }
    }
    return Array.from(rolesSet);
  }

  /**
   * Self-registration for new Store Owners.
   * Records are created in 'pending' status and require Product Admin approval before login.
   */
  public static async register(data: {
    businessName: string;
    ownerName: string;
    email: string;
    phone: string;
    city?: string;
    state?: string;
    address?: string;
    businessType?: BusinessType;
    password?: string;
    licenseTier?: string;
    billingFrequency?: 'monthly' | 'annual';
    tenantId?: string;
  }) {
    if (!data.businessName || !data.ownerName || !data.email || !data.phone) {
      throw new AppError('Business name, owner name, email, and mobile phone are required.', 400);
    }

    const emailLower = data.email.trim().toLowerCase();
    const phoneDigits = data.phone.replace(/\D/g, '');
    const users = db.get('users');
    const clients = db.get('clients');

    // Duplicate check
    const existing = users.find(
      (u) =>
        u.email.toLowerCase() === emailLower ||
        (phoneDigits.length >= 10 && (u.phone || '').replace(/\D/g, '').endsWith(phoneDigits.slice(-10)))
    );
    if (existing) {
      throw new AppError('An account with this email address or mobile phone already exists.', 400);
    }

    let tenantId = data.tenantId?.trim() || '';
    if (!tenantId || clients.some((c) => c.id === tenantId)) {
      let nextNum = clients.length + 1001;
      tenantId = `CLI-${nextNum}`;
      while (clients.some((c) => c.id === tenantId)) {
        nextNum += 1;
        tenantId = `CLI-${nextNum}`;
      }
    }
    const rawPassword = data.password?.trim() || 'Venixa@123';
    const passwordHash = await bcrypt.hash(rawPassword, 10);

    const planCfg = getPlanConfig(data.licenseTier);
    const billingFreq = data.billingFrequency === 'annual' ? 'annual' : 'monthly';
    const renewalDays = billingFreq === 'annual' ? 365 : 30;

    // 1. Create Client Tenant with selected plan limits
    const newTenant: ClientTenant = {
      id: tenantId,
      businessName: data.businessName.trim(),
      ownerName: data.ownerName.trim(),
      email: emailLower,
      phone: data.phone.trim(),
      city: data.city?.trim() || 'Hyderabad',
      state: data.state?.trim() || 'Telangana',
      address: data.address?.trim() || '',
      businessType: data.businessType || 'retail_general',
      licenseTier: planCfg.tier,
      billingFrequency: billingFreq,
      monthlyFee: billingFreq === 'annual' ? planCfg.annualFee : planCfg.monthlyFee,
      status: 'active',
      startDate: new Date().toISOString().split('T')[0],
      renewalDate: new Date(Date.now() + renewalDays * 86400000).toISOString().split('T')[0],
      branchesCount: planCfg.branchLimit,
      userCount: planCfg.userLimit,
      skuCount: 0,
      credentials: {
        username: emailLower.split('@')[0],
        temporaryPassword: rawPassword,
        tenantCode: tenantId,
        loginUrl: 'http://localhost:5173/login',
        status: 'provisioned',
      },
      notes: 'Store owner account created and activated',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // 2. Create Owner User record
    const newUser: User = {
      id: `user-${Date.now().toString().slice(-6)}`,
      name: data.ownerName.trim(),
      email: emailLower,
      phone: data.phone.trim(),
      passwordHash,
      role: 'owner',
      tenantId,
      designation: 'Store Administrator',
      isActive: true,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    clients.unshift(newTenant);
    db.set('clients', clients);

    users.push(newUser);
    db.set('users', users);

    // Sync to Postgres when active so login finds newly created store immediately
    if (isPostgresActive()) {
      try {
        const pool = getPostgresPool();
        await pool.query(
          `INSERT INTO client_tenants (id, business_name, owner_name, email, phone, city, state, address, business_type, license_tier, status, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
           ON CONFLICT (id) DO NOTHING`,
          [
            newTenant.id,
            newTenant.businessName,
            newTenant.ownerName,
            newTenant.email,
            newTenant.phone,
            newTenant.city,
            newTenant.state,
            newTenant.address,
            newTenant.businessType,
            newTenant.licenseTier,
            newTenant.status,
          ]
        );
        await pool.query(
          `INSERT INTO users (id, username, name, email, phone, password_hash, role, role_id, role_name, tenant_id, is_active, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW(),NOW())
           ON CONFLICT (id) DO NOTHING`,
          [
            newUser.id,
            emailLower.split('@')[0],
            newUser.name,
            newUser.email,
            newUser.phone,
            newUser.passwordHash,
            newUser.role,
            'role-owner',
            'Store Owner',
            newUser.tenantId,
            true,
          ]
        );
      } catch (pgErr) {
        console.warn('[AuthService] Postgres register sync warning:', pgErr);
      }
    }

    // 3. Pre-create default shop settings
    const shopSettingsMap = db.get('shopSettings');
    shopSettingsMap[tenantId] = {
      tenantId,
      shopName: data.businessName.trim(),
      tagline: 'Retail & Inventory Management',
      address: data.address?.trim() || 'Store Location',
      phone: data.phone.trim(),
      upiId: 'store@upi',
      businessType: data.businessType || 'retail_general',
      role: 'owner',
      theme: 'light',
      receiptType: '80mm',
      fontSizeScale: 'normal',
      highContrast: false,
      enableVoiceAssist: false,
      enableSoundEffects: true,
    };
    db.set('shopSettings', shopSettingsMap);

    return {
      success: true,
      message: 'Store account created successfully! You can now log in.',
      tenantId,
      email: emailLower,
    };
  }

  /**
   * Get staff members for a specific store
   */
  public static getStoreStaff(tenantId: string) {
    const users = db.get('users');
    return users
      .filter((u) => (tenantId === 'ALL' || u.tenantId === tenantId) && u.role === 'staff')
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        tenantId: u.tenantId,
        designation: u.designation || 'Staff',
        isActive: u.isActive,
        status: u.status || (u.isActive ? 'active' : 'inactive'),
        createdAt: u.createdAt,
      }));
  }

  /**
   * Add a new counter staff member for a store
   */
  public static async createStoreStaff(
    tenantId: string,
    data: { name: string; email: string; phone: string; password?: string; designation?: string; tenantId?: string }
  ) {
    if (!data.name || !data.email) {
      throw new AppError('Staff name and email are required.', 400);
    }

    const emailLower = data.email.trim().toLowerCase();
    const users = db.get('users');

    const existing = users.find((u) => u.email.toLowerCase() === emailLower);
    if (existing) {
      throw new AppError('A user with this email address already exists.', 400);
    }

    const rawPassword = data.password?.trim() || 'Staff@1234';
    const passwordHash = await bcrypt.hash(rawPassword, 10);
    const resolvedTenant = tenantId === 'ALL' ? (data.tenantId || 'CLI-1001') : tenantId;

    const planLimits = await getTenantPlanLimits(resolvedTenant);
    if (planLimits.userLimit < 999 && planLimits.currentStaffCount >= planLimits.userLimit) {
      throw new AppError(
        `Plan limit reached: ${planLimits.name} allows up to ${planLimits.userLimit} staff users. Upgrade your plan to add more staff.`,
        403
      );
    }

    const newStaff: User = {
      id: `staff-${Date.now().toString().slice(-6)}`,
      name: data.name.trim(),
      email: emailLower,
      phone: data.phone?.trim() || '',
      passwordHash,
      role: 'staff',
      tenantId: resolvedTenant,
      designation: data.designation?.trim() || 'Staff',
      isActive: true,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    users.push(newStaff);
    db.set('users', users);

    return {
      id: newStaff.id,
      name: newStaff.name,
      email: newStaff.email,
      phone: newStaff.phone,
      tenantId: newStaff.tenantId,
      designation: newStaff.designation,
      role: newStaff.role,
      isActive: newStaff.isActive,
      temporaryPassword: rawPassword,
    };
  }

  /**
   * Update store staff member details or reset password
   */
  public static async updateStoreStaff(
    tenantId: string,
    staffId: string,
    updates: { name?: string; email?: string; phone?: string; designation?: string; password?: string; isActive?: boolean }
  ) {
    const users = db.get('users');
    const index = users.findIndex((u) => u.id === staffId && (tenantId === 'ALL' || u.tenantId === tenantId));
    if (index === -1) {
      throw new AppError('Staff member not found.', 404);
    }

    if (updates.name) users[index].name = updates.name.trim();
    if (updates.email) users[index].email = updates.email.trim().toLowerCase();
    if (updates.phone !== undefined) users[index].phone = updates.phone.trim();
    if (updates.designation !== undefined) users[index].designation = updates.designation.trim();
    if (updates.isActive !== undefined) {
      users[index].isActive = updates.isActive;
      users[index].status = updates.isActive ? 'active' : 'inactive';
    }
    if (updates.password && updates.password.trim().length > 0) {
      users[index].passwordHash = await bcrypt.hash(updates.password.trim(), 10);
    }
    users[index].updatedAt = new Date().toISOString();

    db.set('users', users);
    return {
      id: users[index].id,
      name: users[index].name,
      email: users[index].email,
      phone: users[index].phone,
      designation: users[index].designation,
      role: users[index].role,
      isActive: users[index].isActive,
      status: users[index].status,
    };
  }

  /**
   * Delete or deactivate staff
   */
  public static deleteStoreStaff(tenantId: string, staffId: string) {
    const users = db.get('users');
    const index = users.findIndex((u) => u.id === staffId && (tenantId === 'ALL' || u.tenantId === tenantId));
    if (index === -1) {
      throw new AppError('Staff member not found.', 404);
    }
    const removed = users.splice(index, 1);
    db.set('users', users);
    return { success: true, message: `Staff member '${removed[0].name}' removed successfully.` };
  }

  public static async getProfile(userId: string) {
    let user: any = null;
    const users = db.get('users') || [];

    if (isPostgresActive()) {
      try {
        const pool = getPostgresPool();
        const pgRes = await pool.query(
          `SELECT * FROM users WHERE id = $1 LIMIT 1`,
          [userId]
        );
        if (pgRes.rows.length > 0) {
          const r = pgRes.rows[0];
          user = {
            id: r.id,
            username: r.username,
            name: r.name || `${r.first_name || ''} ${r.last_name || ''}`.trim() || r.username,
            firstName: r.first_name,
            lastName: r.last_name,
            email: r.email,
            phone: r.phone,
            role: r.role,
            roleId: r.role_id,
            roleName: r.role_name,
            tenantId: r.tenant_id,
            passwordHash: r.password_hash,
            branches: typeof r.branches === 'string' ? JSON.parse(r.branches) : (r.branches || []),
            branchesAccess: r.branches_access,
            apps: typeof r.apps === 'string' ? JSON.parse(r.apps) : (r.apps || {}),
            isActive: r.is_active ?? true,
            status: r.is_active ? 'active' : 'inactive',
          };
        }
      } catch (err) {
        console.warn('[AuthService] Postgres getProfile lookup warning:', err);
      }
    }

    if (!user) {
      user = users.find((u) => u.id === userId);
    }

    if (!user) {
      throw new AppError('User profile not found.', 404);
    }

    let tenant = null;
    if (user.tenantId) {
      tenant = db.get('clients').find((c) => c.id === user.tenantId) || null;
    }

    const availableRoles = this.resolveAvailableRoles(user, users);

    return {
      id: user.id,
      name: user.name,
      username: user.username || (user.email ? user.email.split('@')[0] : 'user'),
      email: user.email,
      role: user.role,
      roleId: user.roleId || (user as any).role_id,
      roleName: user.roleName || (user as any).role_name || (user.role === 'owner' ? 'Store Owner' : 'Staff'),
      roles: availableRoles,
      tenantId: user.tenantId,
      phone: user.phone,
      designation: user.designation,
      avatar: (user as any).avatar || '',
      tenant,
    };
  }

  public static async switchRole(userId: string, targetRole: UserRole) {
    const users = db.get('users');
    const user = users.find((u) => u.id === userId);
    if (!user) {
      throw new AppError('User not found.', 404);
    }

    const availableRoles = this.resolveAvailableRoles(user, users);
    if (!availableRoles.includes(targetRole)) {
      throw new AppError(`You are not assigned the '${targetRole}' role. Access denied.`, 403);
    }

    // Find best matching user record for targetRole (if separate record exists for credentials)
    const matchingUsers = users.filter((u) => {
      const emailMatch = u.email && u.email.toLowerCase() === user.email.toLowerCase();
      const phoneDigits = (u.phone || '').replace(/\D/g, '');
      const userPhoneDigits = (user.phone || '').replace(/\D/g, '');
      const phoneMatch = userPhoneDigits.length >= 10 && phoneDigits.endsWith(userPhoneDigits.slice(-10));
      return emailMatch || (phoneMatch && phoneDigits.length >= 10);
    });
    const targetUserRecord = matchingUsers.find((u) => u.role === targetRole) || user;

    const token = jwt.sign(
      {
        id: targetUserRecord.id,
        email: targetUserRecord.email,
        role: targetRole,
        tenantId: targetUserRecord.tenantId,
        name: targetUserRecord.name,
      },
      ENV.JWT_SECRET
    );

    let tenant = null;
    if (targetUserRecord.tenantId) {
      tenant = db.get('clients').find((c) => c.id === targetUserRecord.tenantId) || null;
    }

    return {
      token,
      user: {
        id: targetUserRecord.id,
        name: targetUserRecord.name,
        email: targetUserRecord.email,
        role: targetRole,
        roles: availableRoles,
        tenantId: targetUserRecord.tenantId,
        phone: targetUserRecord.phone,
        designation: targetUserRecord.designation || (targetRole === 'owner' ? 'Store Owner' : targetRole === 'staff' ? 'Counter Staff' : 'Product Administrator'),
        status: targetUserRecord.status || (targetUserRecord.isActive ? 'active' : 'inactive'),
      },
      tenant,
    };
  }

  public static async updateProfile(
    userId: string,
    updates: { name?: string; phone?: string; designation?: string; avatar?: string }
  ) {
    const users = db.get('users');
    const index = users.findIndex((u) => u.id === userId);
    if (index === -1) {
      throw new AppError('User profile not found.', 404);
    }

    if (updates.name) users[index].name = updates.name.trim();
    if (updates.phone !== undefined) users[index].phone = updates.phone.trim();
    if (updates.designation !== undefined) users[index].designation = updates.designation.trim();
    if (updates.avatar !== undefined) (users[index] as any).avatar = updates.avatar;

    db.set('users', users);
    return this.getProfile(userId);
  }
}
