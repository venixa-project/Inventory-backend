import { Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { AuthRequest } from '../middlewares/auth.middleware.js';
import { AuthService } from '../services/auth.service.js';
import { getPlanConfig, getTenantPlanLimits } from '../utils/planLimits.js';
import { db } from '../models/db.js';
import { isPostgresActive, getPostgresPool } from '../models/postgres.js';

const passwordResetOtpStore = new Map<string, { otp: string; expiresAt: number; verified: boolean }>();

export class AuthController {
  public static async login(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { email, mobile, phone, identifier, password } = req.body;
      const targetIdentifier = identifier || email || mobile || phone;
      const result = await AuthService.login(targetIdentifier, password);
      res.json({
        success: true,
        message: 'Authentication successful',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async register(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.register(req.body);
      res.status(201).json({
        success: true,
        message: result.message,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getProfile(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.getProfile(req.user!.id);
      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateProfile(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.updateProfile(req.user!.id, req.body);
      res.json({
        success: true,
        message: 'Profile updated successfully',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async switchRole(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { targetRole } = req.body;
      const result = await AuthService.switchRole(req.user!.id, targetRole);
      res.json({
        success: true,
        message: `Switched to role '${targetRole}' successfully`,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getPlanLimits(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tenantId = req.tenantId || req.user?.tenantId || 'CLI-1001';
      const limits = await getTenantPlanLimits(tenantId);
      res.json({
        success: true,
        data: limits,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async upgradePlan(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tenantId = req.tenantId || req.user?.tenantId || 'CLI-1001';
      const { licenseTier, billingFrequency } = req.body || {};
      const cfg = getPlanConfig(licenseTier);
      const freq: 'monthly' | 'annual' = billingFrequency === 'annual' ? 'annual' : 'monthly';
      const fee = freq === 'annual' ? cfg.annualFee : cfg.monthlyFee;

      const clients = db.get('clients') || [];
      const userEmail = String(req.user?.email || '').trim().toLowerCase();
      let matched = false;
      const updatedClients = clients.map((c) => {
        const isMatch =
          c.id === tenantId ||
          (userEmail && String(c.email || '').trim().toLowerCase() === userEmail) ||
          ((tenantId === 'CLI-1001' || tenantId === 'TENANT-POOJA-02') &&
            (c.id === 'CLI-1001' || c.id === 'TENANT-POOJA-02'));
        if (!isMatch) return c;
        matched = true;
        return {
          ...c,
          licenseTier: cfg.tier,
          billingFrequency: freq,
          monthlyFee: fee,
          branchesCount: cfg.branchLimit,
          userCount: cfg.userLimit,
          updatedAt: new Date().toISOString(),
        };
      });
      if (!matched) {
        updatedClients.unshift({
          id: tenantId,
          businessName: 'Store',
          ownerName: (req.user as any)?.name || (req.user as any)?.username || 'Store Owner',
          email: userEmail || 'owner@store.in',
          phone: '',
          city: 'Hyderabad',
          state: 'Telangana',
          address: '',
          businessType: 'retail_general',
          licenseTier: cfg.tier,
          billingFrequency: freq,
          monthlyFee: fee,
          status: 'active',
          startDate: new Date().toISOString().split('T')[0],
          renewalDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
          branchesCount: cfg.branchLimit,
          userCount: cfg.userLimit,
          skuCount: 0,
          credentials: {
            username: (req.user as any)?.username || userEmail.split('@')[0] || 'owner',
            temporaryPassword: '',
            tenantCode: tenantId,
            loginUrl: 'http://localhost:3000/login',
            status: 'provisioned',
          },
          notes: 'Upgraded via Razorpay',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      db.set('clients', updatedClients);

      if (isPostgresActive()) {
        try {
          const pool = getPostgresPool();
          const ownerName = (req.user as any)?.name || (req.user as any)?.username || 'Store Owner';
          await pool.query(
            `INSERT INTO client_tenants (id, business_name, owner_name, email, license_tier, branches_count, user_count, monthly_fee, status, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', NOW())
             ON CONFLICT (id) DO UPDATE SET
               license_tier = EXCLUDED.license_tier,
               branches_count = EXCLUDED.branches_count,
               user_count = EXCLUDED.user_count,
               monthly_fee = EXCLUDED.monthly_fee,
               updated_at = NOW()`,
            [tenantId, 'Store', ownerName, userEmail || 'owner@store.in', cfg.tier, cfg.branchLimit, cfg.userLimit, fee]
          );
        } catch {
          // non-blocking Postgres sync
        }
      }

      const limits = await getTenantPlanLimits(tenantId);
      res.json({
        success: true,
        message: `Plan upgraded to ${cfg.name}`,
        data: limits,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async sendPasswordResetOtp(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
      }

      let users = db.get('users') || [];
      let matchedUser = users.find((u) => String(u.email || '').trim().toLowerCase() === cleanEmail);

      if (!matchedUser && isPostgresActive()) {
        try {
          const pool = getPostgresPool();
          const pgRes = await pool.query('SELECT * FROM users WHERE LOWER(email) = $1 LIMIT 1', [cleanEmail]);
          if (pgRes.rows.length > 0) {
            matchedUser = pgRes.rows[0];
          }
        } catch {
          // ignore
        }
      }

      if (!matchedUser) {
        return res.status(404).json({
          success: false,
          message: 'No account found with this email address.',
        });
      }

      const otp = String(Math.floor(100000 + Math.random() * 900000));
      passwordResetOtpStore.set(cleanEmail, {
        otp,
        expiresAt: Date.now() + 10 * 60 * 1000,
        verified: false,
      });

      const resendKey = process.env.RESEND_API_KEY || '';
      if (!resendKey) {
        return res.status(500).json({
          success: false,
          message: 'Email service (RESEND_API_KEY) is not configured on the backend.',
        });
      }

      const htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #f8fafc; border-radius: 16px; border: 1px solid #e2e8f0;">
          <h2 style="margin: 0 0 8px 0; color: #0f172a;">VeniInventory Password Reset</h2>
          <p style="margin: 0 0 18px 0; color: #475569; font-size: 14px;">Use the verification code below to reset your password. This OTP is valid for 10 minutes.</p>
          <div style="background: #ffffff; border: 2px dashed #7c3aed; border-radius: 12px; padding: 18px; text-align: center; font-size: 30px; font-weight: 900; letter-spacing: 8px; color: #6d28d9;">
            ${otp}
          </div>
          <p style="margin: 18px 0 0 0; color: #94a3b8; font-size: 12px;">If you did not request this password reset, you can safely ignore this email.</p>
        </div>
      `;

      const primaryFrom = process.env.RESEND_FROM || 'VeniInventory <support@venixa.co.in>';
      let resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: primaryFrom,
          to: [cleanEmail],
          subject: 'Your VeniInventory Password Reset OTP',
          html: htmlBody,
        }),
      });

      if (!resendRes.ok && primaryFrom !== 'VeniInventory <onboarding@resend.dev>') {
        resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'VeniInventory <onboarding@resend.dev>',
            to: [cleanEmail],
            subject: 'Your VeniInventory Password Reset OTP',
            html: htmlBody,
          }),
        });
      }

      if (!resendRes.ok) {
        const errBody = await resendRes.json().catch(() => ({})) as any;
        return res.status(502).json({
          success: false,
          message: errBody?.message || 'Failed to send OTP email. Please try again.',
        });
      }

      return res.json({
        success: true,
        message: `OTP sent successfully to ${cleanEmail}`,
      });
    } catch (err) {
      next(err);
    }
  }

  public static verifyPasswordResetOtp(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
      const cleanOtp = String(req.body?.otp || '').trim();
      const record = passwordResetOtpStore.get(cleanEmail);

      if (!record || Date.now() > record.expiresAt) {
        passwordResetOtpStore.delete(cleanEmail);
        return res.status(400).json({
          success: false,
          message: 'OTP has expired or was not requested. Please request a new OTP.',
        });
      }

      if (record.otp !== cleanOtp) {
        return res.status(400).json({
          success: false,
          message: 'Invalid OTP. Please check your email and try again.',
        });
      }

      record.verified = true;
      passwordResetOtpStore.set(cleanEmail, record);

      return res.json({
        success: true,
        message: 'OTP verified successfully.',
      });
    } catch (err) {
      next(err);
    }
  }

  public static async resetPasswordWithOtp(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
      const cleanOtp = String(req.body?.otp || '').trim();
      const newPassword = String(req.body?.newPassword || '').trim();

      if (!cleanEmail || !cleanOtp) {
        return res.status(400).json({ success: false, message: 'Email and OTP are required.' });
      }
      if (newPassword.length < 6) {
        return res.status(400).json({ success: false, message: 'New password must be at least 6 characters long.' });
      }

      const record = passwordResetOtpStore.get(cleanEmail);
      if (!record || Date.now() > record.expiresAt || record.otp !== cleanOtp) {
        return res.status(400).json({
          success: false,
          message: 'Invalid or expired OTP. Please request a new OTP.',
        });
      }

      const newHash = await bcrypt.hash(newPassword, 10);
      const users = db.get('users') || [];
      let found = false;
      const updatedUsers = users.map((u) => {
        if (String(u.email || '').trim().toLowerCase() !== cleanEmail) return u;
        found = true;
        const nextUser: any = {
          ...u,
          passwordHash: newHash,
          passwordResetCompleted: true,
          updatedAt: new Date().toISOString(),
        };
        delete nextUser.temporaryPassword;
        delete nextUser.pendingPasswordSync;
        return nextUser;
      });
      if (found) {
        db.set('users', updatedUsers);
      }

      const clients = db.get('clients') || [];
      const updatedClients = clients.map((c) => {
        if (String(c.email || '').trim().toLowerCase() !== cleanEmail) return c;
        return {
          ...c,
          credentials: c.credentials
            ? { ...c.credentials, temporaryPassword: '' }
            : c.credentials,
          updatedAt: new Date().toISOString(),
        };
      });
      db.set('clients', updatedClients);

      if (isPostgresActive()) {
        try {
          const pool = getPostgresPool();
          await pool.query(
            `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE LOWER(email) = $2`,
            [newHash, cleanEmail]
          );
          found = true;
        } catch {
          // non-blocking
        }
      }

      if (!found) {
        return res.status(404).json({ success: false, message: 'Account not found.' });
      }

      passwordResetOtpStore.delete(cleanEmail);

      return res.json({
        success: true,
        message: 'Password updated successfully! You can now sign in with your new password.',
      });
    } catch (err) {
      next(err);
    }
  }

  public static getStaff(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const staff = AuthService.getStoreStaff(req.tenantId!);
      res.json({
        success: true,
        count: staff.length,
        data: staff,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async createStaff(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const newStaff = await AuthService.createStoreStaff(req.tenantId!, req.body);
      res.status(201).json({
        success: true,
        message: 'Counter staff member added successfully',
        data: newStaff,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async updateStaff(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const staffId = req.params.id as string;
      const updated = await AuthService.updateStoreStaff(req.tenantId!, staffId, req.body);
      res.json({
        success: true,
        message: 'Counter staff updated successfully',
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  }

  public static deleteStaff(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const staffId = req.params.id as string;
      const result = AuthService.deleteStoreStaff(req.tenantId!, staffId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}
