import { getPostgresPool, isPostgresActive } from './postgres.js';
/**
 * PostgreSQL Runtime Synchronizer
 * Serializes and persists every create, update, and delete directly to PostgreSQL.
 */
export class PostgresSync {
    static writeQueue = Promise.resolve();
    static enqueueWrite(label, task) {
        if (!isPostgresActive())
            return Promise.resolve();
        this.writeQueue = this.writeQueue
            .then(task)
            .catch((err) => {
            console.warn(`[PostgresSync] Warning (${label}):`, err?.message || err);
        });
        return this.writeQueue;
    }
    static flush() {
        return this.writeQueue;
    }
    // ---------------------------------------------------------------------------
    // CLIENT TENANTS
    // ---------------------------------------------------------------------------
    static syncClientTenant(c) {
        if (!c || !c.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncClientTenant:${c.id}`, async () => {
            const pool = getPostgresPool();
            const validBiz = ['pooja', 'pharmacy', 'grocery', 'hardware', 'apparel', 'retail_general'].includes(c.businessType)
                ? c.businessType
                : 'retail_general';
            const validTier = ['starter', 'professional', 'enterprise'].includes(c.licenseTier)
                ? c.licenseTier
                : 'professional';
            const validFreq = ['monthly', 'quarterly', 'annual'].includes(c.billingFrequency)
                ? c.billingFrequency
                : 'monthly';
            const validStatus = ['active', 'trial', 'suspended', 'expired'].includes(c.status)
                ? c.status
                : 'suspended';
            await pool.query(`INSERT INTO client_tenants (
          id, business_name, owner_name, email, phone, city, state, address, gstin,
          business_type, license_tier, billing_frequency, monthly_fee, status,
          start_date, renewal_date, branches_count, user_count, sku_count,
          username, temporary_password, tenant_code, login_url, credential_status,
          password_last_reset, last_login, notes, created_at, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,
          $20,$21,$22,$23,$24,$25,$26,$27,COALESCE($28::timestamptz, NOW()), NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          business_name = EXCLUDED.business_name,
          owner_name = EXCLUDED.owner_name,
          email = EXCLUDED.email,
          phone = EXCLUDED.phone,
          city = EXCLUDED.city,
          state = EXCLUDED.state,
          address = EXCLUDED.address,
          gstin = EXCLUDED.gstin,
          business_type = EXCLUDED.business_type,
          license_tier = EXCLUDED.license_tier,
          billing_frequency = EXCLUDED.billing_frequency,
          monthly_fee = EXCLUDED.monthly_fee,
          status = EXCLUDED.status,
          renewal_date = EXCLUDED.renewal_date,
          branches_count = EXCLUDED.branches_count,
          user_count = EXCLUDED.user_count,
          sku_count = EXCLUDED.sku_count,
          username = EXCLUDED.username,
          temporary_password = EXCLUDED.temporary_password,
          credential_status = EXCLUDED.credential_status,
          password_last_reset = EXCLUDED.password_last_reset,
          last_login = EXCLUDED.last_login,
          notes = EXCLUDED.notes,
          updated_at = NOW()`, [
                c.id,
                c.businessName || 'Store',
                c.ownerName || 'Owner',
                (c.email || `${c.id}@store.local`).toLowerCase(),
                c.phone || '',
                c.city || 'Hyderabad',
                c.state || 'Telangana',
                c.address || null,
                c.gstin || null,
                validBiz,
                validTier,
                validFreq,
                parseFloat(c.monthlyFee) || 0,
                validStatus,
                c.startDate || new Date().toISOString().substring(0, 10),
                c.renewalDate || new Date(Date.now() + 365 * 86400000).toISOString().substring(0, 10),
                c.branchesCount || 1,
                c.userCount || 1,
                c.skuCount || 0,
                c.credentials?.username || c.email || c.id,
                c.credentials?.temporaryPassword || null,
                c.credentials?.tenantCode || c.id,
                c.credentials?.loginUrl || '/login',
                c.credentials?.status || 'provisioned',
                c.credentials?.passwordLastReset || null,
                c.credentials?.lastLogin || null,
                c.notes || null,
                c.createdAt || null,
            ]);
        });
    }
    static deleteClientTenant(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteClientTenant:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM client_tenants WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // SOFTWARE LICENSE SALES
    // ---------------------------------------------------------------------------
    static syncLicenseSale(sale) {
        if (!sale || !sale.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncLicenseSale:${sale.id}`, async () => {
            const pool = getPostgresPool();
            const validTier = ['starter', 'professional', 'enterprise'].includes(sale.plan)
                ? sale.plan
                : 'professional';
            await pool.query(`INSERT INTO software_license_sales (
          id, client_id, client_name, invoice_number, date, plan, period,
          amount, payment_method, status, receipt_pdf_url, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::timestamptz, NOW()))
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          amount = EXCLUDED.amount,
          payment_method = EXCLUDED.payment_method,
          receipt_pdf_url = EXCLUDED.receipt_pdf_url`, [
                sale.id,
                sale.clientId,
                sale.clientName || 'Client',
                sale.invoiceNumber || sale.id,
                sale.date || new Date().toISOString().substring(0, 10),
                validTier,
                sale.period || 'monthly',
                parseFloat(sale.amount) || 0,
                sale.paymentMethod || 'Razorpay',
                sale.status || 'paid',
                sale.receiptPdfUrl || null,
                sale.createdAt || null,
            ]);
        });
    }
    static deleteLicenseSale(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteLicenseSale:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM software_license_sales WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // ITEMS
    // ---------------------------------------------------------------------------
    static syncItem(it) {
        if (!it || !it.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncItem:${it.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO items (
          id, tenant_id, name, name_hi, name_te, category, sku, barcode, hsn_code,
          cost_price, selling_price, mrp, stock, min_stock_alert, unit, sub_unit,
          sub_units_per_unit, rack_location, is_active, notes, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20, NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          category = EXCLUDED.category,
          sku = EXCLUDED.sku,
          barcode = EXCLUDED.barcode,
          hsn_code = EXCLUDED.hsn_code,
          cost_price = EXCLUDED.cost_price,
          selling_price = EXCLUDED.selling_price,
          mrp = EXCLUDED.mrp,
          stock = EXCLUDED.stock,
          min_stock_alert = EXCLUDED.min_stock_alert,
          unit = EXCLUDED.unit,
          rack_location = EXCLUDED.rack_location,
          is_active = EXCLUDED.is_active,
          notes = EXCLUDED.notes,
          updated_at = NOW()`, [
                it.id, it.tenantId, it.name, it.nameHi || null, it.nameTe || null,
                it.category || 'General', it.sku || null, it.barcode || null, it.hsnCode || null,
                it.costPrice || 0, it.sellingPrice || 0, it.mrp || 0, it.stock || 0,
                it.minStockAlert ?? it.reorderLevel ?? 5, it.unit || 'pc', it.subUnit || 'none', it.subUnitsPerUnit || 1,
                it.rackLocation || null, it.isActive ?? true, it.notes || null,
            ]);
        });
    }
    static deleteItem(id, tenantId) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteItem:${id}`, async () => {
            const pool = getPostgresPool();
            if (tenantId && tenantId !== 'ALL') {
                await pool.query('DELETE FROM items WHERE id = $1 AND tenant_id = $2', [id, tenantId]);
            }
            else {
                await pool.query('DELETE FROM items WHERE id = $1', [id]);
            }
        });
    }
    // ---------------------------------------------------------------------------
    // KITS
    // ---------------------------------------------------------------------------
    static syncKit(kit) {
        if (!kit || !kit.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncKit:${kit.id}`, async () => {
            const pool = getPostgresPool();
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query(`INSERT INTO kits (id, tenant_id, name, regional_name, price, description, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::timestamptz, NOW()), NOW())
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             regional_name = EXCLUDED.regional_name,
             price = EXCLUDED.price,
             description = EXCLUDED.description,
             updated_at = NOW()`, [
                    kit.id,
                    kit.tenantId,
                    kit.name,
                    kit.nameHi || null,
                    parseFloat(kit.sellingPrice ?? kit.price) || 0,
                    kit.description || null,
                    kit.createdAt || null,
                ]);
                if (Array.isArray(kit.components)) {
                    await client.query('DELETE FROM kit_items WHERE kit_id = $1', [kit.id]);
                    for (const comp of kit.components) {
                        await client.query(`INSERT INTO kit_items (kit_id, item_id, qty, unit) VALUES ($1,$2,$3,$4)`, [kit.id, comp.itemId, parseFloat(comp.qty) || 1, comp.displayUnit || 'pc']);
                    }
                }
                await client.query('COMMIT');
            }
            catch (e) {
                await client.query('ROLLBACK');
                throw e;
            }
            finally {
                client.release();
            }
        });
    }
    static deleteKit(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteKit:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM kits WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // BILLS
    // ---------------------------------------------------------------------------
    static syncBill(b) {
        if (!b || !b.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncBill:${b.id}`, async () => {
            const pool = getPostgresPool();
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query(`INSERT INTO bills (
            id, tenant_id, bill_number, customer_id, customer_name, customer_phone,
            subtotal, gst, discount, total, round_off, paid, due, payment_mode, date, notes
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
          ON CONFLICT (id) DO UPDATE SET
            paid = EXCLUDED.paid,
            due = EXCLUDED.due,
            notes = EXCLUDED.notes`, [
                    b.id, b.tenantId, b.billNumber, b.customerId || null,
                    b.customerName || 'Walk-in', b.customerPhone || null, b.subtotal || 0,
                    b.gst || 0, b.discount || 0, b.total || 0, b.roundOff || 0,
                    b.paid || 0, b.due || 0, b.paymentMode || 'Cash', b.date || new Date().toISOString(), b.notes || null,
                ]);
                if (b.lines && Array.isArray(b.lines)) {
                    await client.query('DELETE FROM bill_lines WHERE bill_id = $1', [b.id]);
                    for (const line of b.lines) {
                        const itemId = line.referenceId || line.itemId;
                        await client.query(`INSERT INTO bill_lines (bill_id, item_id, item_name, qty, unit, rate, gst_percent, total, item_type)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [
                            b.id, itemId || null, line.name || line.itemName || 'Item', line.qty || 1,
                            line.unit || 'pc', line.unitPrice || line.rate || 0, line.gstPercent || 0,
                            line.totalPrice || line.total || 0, line.type || 'item',
                        ]);
                    }
                }
                await client.query('COMMIT');
            }
            catch (e) {
                await client.query('ROLLBACK');
                throw e;
            }
            finally {
                client.release();
            }
        });
    }
    static deleteBill(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteBill:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM bills WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // SALES ORDERS & PACKAGES
    // ---------------------------------------------------------------------------
    static syncSalesOrder(so) {
        if (!so || !so.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncSalesOrder:${so.id}`, async () => {
            const pool = getPostgresPool();
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                const soStatus = ['Draft', 'Confirmed', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Invoiced'].includes(so.status)
                    ? so.status
                    : 'Confirmed';
                await client.query(`INSERT INTO sales_orders (
            id, tenant_id, so_number, customer_id, customer_name, customer_phone,
            date, subtotal, total, status, paid_amount, due_amount, payment_status, tax_amount, customer_notes, notes
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            paid_amount = EXCLUDED.paid_amount,
            due_amount = EXCLUDED.due_amount,
            payment_status = EXCLUDED.payment_status,
            notes = EXCLUDED.notes`, [
                    so.id, so.tenantId, so.soNumber, so.customerId || null,
                    so.customerName || 'Customer', so.customerPhone || null, so.date || new Date().toISOString().substring(0, 10),
                    so.subtotal || 0, so.total || 0, soStatus,
                    so.paidAmount || 0, so.dueAmount || 0, so.paymentStatus || 'Pending',
                    so.taxAmount || 0, so.customerNotes || so.notes || null, so.notes || null,
                ]);
                if (so.lines && Array.isArray(so.lines)) {
                    await client.query('DELETE FROM sales_order_lines WHERE so_id = $1', [so.id]);
                    for (const line of so.lines) {
                        await client.query(`INSERT INTO sales_order_lines (so_id, item_id, item_name, qty, rate, amount)
               VALUES ($1, $2, $3, $4, $5, $6)`, [so.id, line.itemId || null, line.itemName || 'Item', line.qty || 1, line.rate || 0, line.amount || 0]);
                    }
                }
                await client.query('COMMIT');
            }
            catch (e) {
                await client.query('ROLLBACK');
                throw e;
            }
            finally {
                client.release();
            }
        });
    }
    static deleteSalesOrder(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteSalesOrder:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM sales_orders WHERE id = $1', [id]);
        });
    }
    static syncPackage(pkg) {
        if (!pkg || !pkg.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncPackage:${pkg.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO packages (
          id, tenant_id, package_number, sales_order_id, so_number, customer_name,
          date, status, carrier, tracking_number, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::timestamptz, NOW()))
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          carrier = EXCLUDED.carrier,
          tracking_number = EXCLUDED.tracking_number`, [
                pkg.id,
                pkg.tenantId,
                pkg.packageNumber,
                pkg.salesOrderId,
                pkg.soNumber || '',
                pkg.customerName || 'Customer',
                pkg.date || new Date().toISOString().substring(0, 10),
                pkg.status || 'Not Shipped',
                pkg.carrier || '',
                pkg.trackingNumber || '',
                pkg.createdAt || null,
            ]);
        });
    }
    static deletePackage(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deletePackage:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM packages WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // DELIVERY CHALLANS
    // ---------------------------------------------------------------------------
    static syncDeliveryChallan(dc) {
        if (!dc || !dc.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncDeliveryChallan:${dc.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO delivery_challans (
          id, tenant_id, challan_number, customer_id, customer_name, customer_phone,
          delivery_address, date, reference_number, challan_type, transporter_name,
          vehicle_number, total, status, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          transporter_name = EXCLUDED.transporter_name,
          vehicle_number = EXCLUDED.vehicle_number,
          notes = EXCLUDED.notes`, [
                dc.id, dc.tenantId, dc.challanNumber, dc.customerId || null,
                dc.customerName || 'Consignee', dc.customerPhone || null, dc.deliveryAddress || null,
                dc.date || new Date().toISOString().substring(0, 10), dc.referenceNumber || null,
                dc.challanType || 'Customer Delivery / Dispatch', dc.transporterName || null,
                dc.vehicleNumber || null, dc.total || 0, dc.status || 'Open', dc.notes || null,
            ]);
        });
    }
    static deleteDeliveryChallan(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteDeliveryChallan:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM delivery_challans WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // STOCK LOGS
    // ---------------------------------------------------------------------------
    static syncStockLog(sl) {
        if (!sl || !sl.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncStockLog:${sl.id}`, async () => {
            const pool = getPostgresPool();
            const validReasons = ['sale', 'purchase', 'return', 'damage', 'manual_add', 'audit_correction', 'festival_kit_assembly', 'pos_void', 'initial'];
            const slReason = validReasons.includes(sl.reason) ? sl.reason : 'audit_correction';
            await pool.query(`INSERT INTO stock_logs (
          id, tenant_id, item_id, item_name, qty_change, unit, reason, note, date
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (id) DO UPDATE SET
          qty_change = EXCLUDED.qty_change,
          reason = EXCLUDED.reason,
          note = EXCLUDED.note`, [
                sl.id, sl.tenantId, sl.itemId, sl.itemName,
                sl.qtyChange, sl.unit || 'pc', slReason, sl.note || null,
                sl.date || new Date().toISOString(),
            ]);
        });
    }
    static deleteStockLog(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteStockLog:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM stock_logs WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // SHOP SETTINGS & PLATFORM INTEGRATIONS
    // ---------------------------------------------------------------------------
    static syncShopSettings(s) {
        if (!s || !s.tenantId)
            return Promise.resolve();
        return this.enqueueWrite(`syncShopSettings:${s.tenantId}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO shop_settings (
          tenant_id, shop_name, shop_name_hi, shop_name_te, tagline, address, phone, email,
          gstin, theme, role, receipt_type, font_size_scale, high_contrast,
          enable_voice_assist, enable_sound_effects, receipt_footer_message, auto_round_off,
          payload, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19, NOW())
        ON CONFLICT (tenant_id) DO UPDATE SET
          shop_name = EXCLUDED.shop_name,
          shop_name_hi = EXCLUDED.shop_name_hi,
          shop_name_te = EXCLUDED.shop_name_te,
          tagline = EXCLUDED.tagline,
          address = EXCLUDED.address,
          phone = EXCLUDED.phone,
          email = EXCLUDED.email,
          gstin = EXCLUDED.gstin,
          theme = EXCLUDED.theme,
          receipt_type = EXCLUDED.receipt_type,
          font_size_scale = EXCLUDED.font_size_scale,
          high_contrast = EXCLUDED.high_contrast,
          enable_voice_assist = EXCLUDED.enable_voice_assist,
          enable_sound_effects = EXCLUDED.enable_sound_effects,
          receipt_footer_message = EXCLUDED.receipt_footer_message,
          payload = EXCLUDED.payload,
          updated_at = NOW()`, [
                s.tenantId,
                s.shopName || 'Store',
                s.shopNameHi || null,
                s.shopNameTe || null,
                s.tagline || null,
                s.address || null,
                s.phone || null,
                s.userEmail || null,
                s.gstin || null,
                s.theme || 'light',
                s.role || 'owner',
                s.receiptType || '80mm',
                s.fontSizeScale || 'normal',
                Boolean(s.highContrast),
                Boolean(s.enableVoiceAssist),
                s.enableSoundEffects ?? true,
                s.receiptFooterNote || s.receiptFooterMessage || null,
                true,
                JSON.stringify(s),
            ]);
            if (s.tenantId) {
                const validBiz = ['pooja', 'pharmacy', 'grocery', 'hardware', 'apparel', 'retail_general'].includes(s.businessType)
                    ? s.businessType
                    : null;
                if (s.shopName && validBiz) {
                    await pool.query(`UPDATE client_tenants SET business_name = $1, business_type = $2 WHERE id = $3`, [s.shopName, validBiz, s.tenantId]);
                }
                else if (s.shopName) {
                    await pool.query(`UPDATE client_tenants SET business_name = $1 WHERE id = $2`, [s.shopName, s.tenantId]);
                }
                else if (validBiz) {
                    await pool.query(`UPDATE client_tenants SET business_type = $1 WHERE id = $2`, [validBiz, s.tenantId]);
                }
            }
        });
    }
    static syncPlatformIntegrations(p) {
        if (!p)
            return Promise.resolve();
        return this.enqueueWrite('syncPlatformIntegrations', async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO platform_integrations (
          id, thermal_printer_enabled, printer_paper_width, printer_interface,
          cash_drawer_kick_pulse, payment_soundbox_enabled, soundbox_provider,
          whatsapp_enabled, whatsapp_provider, whatsapp_api_key,
          sms_alerts_enabled, sms_gateway, gst_einvoice_enabled, gst_portal_username,
          eway_bill_enabled, payload, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
        ON CONFLICT (id) DO UPDATE SET
          thermal_printer_enabled = EXCLUDED.thermal_printer_enabled,
          printer_paper_width = EXCLUDED.printer_paper_width,
          printer_interface = EXCLUDED.printer_interface,
          cash_drawer_kick_pulse = EXCLUDED.cash_drawer_kick_pulse,
          payment_soundbox_enabled = EXCLUDED.payment_soundbox_enabled,
          soundbox_provider = EXCLUDED.soundbox_provider,
          whatsapp_enabled = EXCLUDED.whatsapp_enabled,
          whatsapp_api_key = EXCLUDED.whatsapp_api_key,
          sms_alerts_enabled = EXCLUDED.sms_alerts_enabled,
          gst_einvoice_enabled = EXCLUDED.gst_einvoice_enabled,
          gst_portal_username = EXCLUDED.gst_portal_username,
          eway_bill_enabled = EXCLUDED.eway_bill_enabled,
          payload = EXCLUDED.payload,
          updated_at = NOW()`, [
                'platform_global',
                Boolean(p.thermalPrinterEnabled),
                p.printerPaperWidth || '80mm',
                p.printerConnectionType || 'USB',
                Boolean(p.kickCashDrawer),
                Boolean(p.soundboxEnabled),
                p.soundboxProvider || 'PhonePe',
                Boolean(p.whatsappEnabled),
                'Meta Cloud API',
                p.whatsappApiToken || null,
                Boolean(p.smsGatewayEnabled),
                'Gateway',
                Boolean(p.gstVerificationEnabled),
                p.nicGspUsername || null,
                Boolean(p.ewayBillEnabled),
                JSON.stringify(p),
            ]);
        });
    }
    // ---------------------------------------------------------------------------
    // ROLES & BRANCHES
    // ---------------------------------------------------------------------------
    static syncRole(role, tenantId) {
        if (!role || !role.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncRole:${role.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO roles (
          id, tenant_id, name, description, permissions, user_count, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, NOW()), NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          description = EXCLUDED.description,
          permissions = EXCLUDED.permissions,
          user_count = EXCLUDED.user_count,
          updated_at = NOW()`, [
                role.id,
                role.tenantId || tenantId || 'ALL',
                role.name,
                role.description || '',
                JSON.stringify(role.permissions || {}),
                role.userCount || 0,
                role.createdAt || null,
            ]);
        });
    }
    static deleteRole(id, tenantId) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteRole:${id}`, async () => {
            const pool = getPostgresPool();
            if (tenantId && tenantId !== 'ALL') {
                await pool.query(`DELETE FROM roles WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
            }
            else {
                await pool.query(`DELETE FROM roles WHERE id = $1`, [id]);
            }
        });
    }
    static syncBranch(branch, tenantId) {
        if (!branch || !branch.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncBranch:${branch.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO branches (
          id, tenant_id, name, code, group_name, city, state, address, is_active, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          code = EXCLUDED.code,
          group_name = EXCLUDED.group_name,
          city = EXCLUDED.city,
          state = EXCLUDED.state,
          address = EXCLUDED.address,
          is_active = EXCLUDED.is_active,
          updated_at = NOW()`, [
                branch.id,
                branch.tenantId || tenantId || 'ALL',
                branch.name,
                branch.code || null,
                branch.group || branch.group_name || 'General',
                branch.city || 'Hyderabad',
                branch.state || 'Telangana',
                branch.address || null,
                branch.isActive ?? true,
            ]);
        });
    }
    static deleteBranch(id, tenantId) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteBranch:${id}`, async () => {
            const pool = getPostgresPool();
            if (tenantId && tenantId !== 'ALL') {
                await pool.query(`DELETE FROM branches WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);
            }
            else {
                await pool.query(`DELETE FROM branches WHERE id = $1`, [id]);
            }
        });
    }
    // ---------------------------------------------------------------------------
    // USERS
    // ---------------------------------------------------------------------------
    static syncUser(user) {
        if (!user || !user.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncUser:${user.id}`, async () => {
            const pool = getPostgresPool();
            const validRole = user.role === 'owner' || user.role === 'product_admin' ? user.role : 'staff';
            await pool.query(`INSERT INTO users (
          id, username, first_name, last_name, name, email, phone,
          role, role_id, role_name, tenant_id, password_hash,
          branches, branches_access, apps, is_active, status, created_by, updated_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,COALESCE($20::timestamptz, NOW()), NOW())
        ON CONFLICT (id) DO UPDATE SET
          username = COALESCE(EXCLUDED.username, users.username),
          first_name = COALESCE(EXCLUDED.first_name, users.first_name),
          last_name = COALESCE(EXCLUDED.last_name, users.last_name),
          name = EXCLUDED.name,
          email = EXCLUDED.email,
          phone = EXCLUDED.phone,
          role = EXCLUDED.role,
          role_id = EXCLUDED.role_id,
          role_name = EXCLUDED.role_name,
          tenant_id = EXCLUDED.tenant_id,
          password_hash = COALESCE(EXCLUDED.password_hash, users.password_hash),
          branches = EXCLUDED.branches,
          branches_access = EXCLUDED.branches_access,
          apps = EXCLUDED.apps,
          is_active = EXCLUDED.is_active,
          status = EXCLUDED.status,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()`, [
                user.id,
                user.username || user.name?.toLowerCase().replace(/\s+/g, '.') || 'user',
                user.firstName || user.first_name || null,
                user.lastName || user.last_name || null,
                user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username || 'User',
                user.email || null,
                user.phone || null,
                validRole,
                user.roleId || user.role_id || (validRole === 'owner' ? 'role-owner' : 'role-sales-purchases'),
                user.roleName || user.role_name || (validRole === 'owner' ? 'Store Owner' : 'SALES & PURCHASES'),
                user.tenantId || user.tenant_id || null,
                user.passwordHash || user.password_hash || '',
                JSON.stringify(user.branches || []),
                user.branchesAccess || user.branches_access || 'All Branches',
                JSON.stringify(user.apps || { pos: true, mobile: false, adminPortal: true, inward: false }),
                user.isActive ?? true,
                user.status || (user.isActive ? 'active' : 'inactive'),
                user.createdBy || user.created_by || 'Store Owner',
                user.updatedBy || user.updated_by || null,
                user.createdAt || null,
            ]);
        });
    }
    static deleteUser(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteUser:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM users WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // CUSTOMERS & SUPPLIERS
    // ---------------------------------------------------------------------------
    static syncCustomer(c) {
        if (!c || !c.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncCustomer:${c.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO customers (
          id, tenant_id, name, phone, email, address, company_name, gstin,
          credit_limit, due_amount, is_also_vendor, linked_supplier_id, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          phone = EXCLUDED.phone,
          email = EXCLUDED.email,
          address = EXCLUDED.address,
          company_name = EXCLUDED.company_name,
          gstin = EXCLUDED.gstin,
          credit_limit = EXCLUDED.credit_limit,
          due_amount = EXCLUDED.due_amount,
          is_also_vendor = EXCLUDED.is_also_vendor,
          linked_supplier_id = EXCLUDED.linked_supplier_id,
          updated_at = NOW()`, [
                c.id,
                c.tenantId,
                c.name,
                c.phone || '',
                c.email || null,
                c.address || null,
                c.companyName || null,
                c.gstin || null,
                parseFloat(c.creditLimit) || 0,
                parseFloat(c.dueAmount) || 0,
                Boolean(c.isAlsoVendor),
                c.linkedSupplierId || null,
                c.createdAt ? new Date(c.createdAt).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
            ]);
        });
    }
    static deleteCustomer(id, tenantId) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteCustomer:${id}`, async () => {
            const pool = getPostgresPool();
            if (tenantId && tenantId !== 'ALL') {
                await pool.query('DELETE FROM customers WHERE id = $1 AND tenant_id = $2', [id, tenantId]);
            }
            else {
                await pool.query('DELETE FROM customers WHERE id = $1', [id]);
            }
        });
    }
    static syncSupplier(s) {
        if (!s || !s.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncSupplier:${s.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO suppliers (
          id, tenant_id, name, company_name, phone, email, address, gstin,
          bank_account_number, bank_ifsc, bank_name, upi_id, payment_terms,
          is_also_customer, linked_customer_id, contact_person, balance_due, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18, NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          company_name = EXCLUDED.company_name,
          phone = EXCLUDED.phone,
          email = EXCLUDED.email,
          address = EXCLUDED.address,
          gstin = EXCLUDED.gstin,
          bank_account_number = EXCLUDED.bank_account_number,
          bank_ifsc = EXCLUDED.bank_ifsc,
          bank_name = EXCLUDED.bank_name,
          upi_id = EXCLUDED.upi_id,
          payment_terms = EXCLUDED.payment_terms,
          is_also_customer = EXCLUDED.is_also_customer,
          linked_customer_id = EXCLUDED.linked_customer_id,
          contact_person = EXCLUDED.contact_person,
          balance_due = EXCLUDED.balance_due,
          updated_at = NOW()`, [
                s.id,
                s.tenantId,
                s.name,
                s.companyName || null,
                s.phone || '',
                s.email || null,
                s.address || null,
                s.gstin || null,
                s.bankAccountNumber || null,
                s.ifscCode || s.bankIfsc || null,
                s.bankName || null,
                s.upiId || null,
                s.paymentTerms || 'Net 30',
                Boolean(s.isAlsoCustomer),
                s.linkedCustomerId || null,
                s.contactPerson || null,
                parseFloat(s.balanceDue ?? s.openingBalance) || 0,
                s.createdAt ? new Date(s.createdAt).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
            ]);
        });
    }
    static deleteSupplier(id, tenantId) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteSupplier:${id}`, async () => {
            const pool = getPostgresPool();
            if (tenantId && tenantId !== 'ALL') {
                await pool.query('DELETE FROM suppliers WHERE id = $1 AND tenant_id = $2', [id, tenantId]);
            }
            else {
                await pool.query('DELETE FROM suppliers WHERE id = $1', [id]);
            }
        });
    }
    // ---------------------------------------------------------------------------
    // PURCHASE ORDERS, VENDOR PAYMENTS, PURCHASE RETURNS, CONTRA OFFSETS
    // ---------------------------------------------------------------------------
    static syncPurchaseOrder(po) {
        if (!po || !po.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncPurchaseOrder:${po.id}`, async () => {
            const pool = getPostgresPool();
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                const validStatus = ['Draft', 'Ordered', 'Sent', 'Received', 'Cancelled'].includes(po.status)
                    ? po.status
                    : 'Draft';
                await client.query(`INSERT INTO purchase_orders (
            id, tenant_id, po_number, supplier_id, date, received_date, status,
            stock_inwarded, payment_status, paid_amount, due_amount, payment_mode, total_amount, notes, created_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, NOW())
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            stock_inwarded = EXCLUDED.stock_inwarded,
            received_date = EXCLUDED.received_date,
            payment_status = EXCLUDED.payment_status,
            paid_amount = EXCLUDED.paid_amount,
            due_amount = EXCLUDED.due_amount,
            total_amount = EXCLUDED.total_amount,
            notes = EXCLUDED.notes`, [
                    po.id,
                    po.tenantId,
                    po.poNumber || `PO-${po.id.slice(-6)}`,
                    po.supplierId,
                    po.date ? new Date(po.date).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
                    po.receivedDate ? new Date(po.receivedDate).toISOString().substring(0, 10) : null,
                    validStatus,
                    Boolean(po.stockInwarded),
                    po.paymentStatus || 'Pending',
                    parseFloat(po.paidAmount) || 0,
                    parseFloat(po.dueAmount) || 0,
                    po.paymentMode || 'Credit',
                    parseFloat(po.totalAmount) || 0,
                    po.notes || null,
                ]);
                const poLines = Array.isArray(po.lines) ? po.lines : Array.isArray(po.items) ? po.items : [];
                await client.query('DELETE FROM purchase_order_lines WHERE po_id = $1', [po.id]);
                for (const item of poLines) {
                    await client.query(`INSERT INTO purchase_order_lines (po_id, item_id, qty, cost_price, total_cost)
             VALUES ($1, $2, $3, $4, $5)`, [
                        po.id,
                        item.itemId,
                        parseFloat(item.qty) || 1,
                        parseFloat(item.costPrice) || 0,
                        parseFloat(item.totalCost) || (parseFloat(item.qty) || 1) * (parseFloat(item.costPrice) || 0),
                    ]);
                }
                await client.query('COMMIT');
            }
            catch (e) {
                await client.query('ROLLBACK');
                throw e;
            }
            finally {
                client.release();
            }
        });
    }
    static deletePurchaseOrder(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deletePurchaseOrder:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM purchase_orders WHERE id = $1', [id]);
        });
    }
    static syncVendorPayment(vp) {
        if (!vp || !vp.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncVendorPayment:${vp.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO vendor_payments (
          id, tenant_id, payment_number, supplier_id, supplier_name, po_id, date,
          amount, payment_mode, reference_number, note, recorded_by, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, NOW())
        ON CONFLICT (id) DO UPDATE SET
          amount = EXCLUDED.amount,
          payment_mode = EXCLUDED.payment_mode,
          note = EXCLUDED.note`, [
                vp.id,
                vp.tenantId,
                vp.paymentNumber || `VPAY-${vp.id.slice(-6)}`,
                vp.supplierId,
                vp.supplierName || 'Vendor',
                vp.poId || null,
                vp.date ? new Date(vp.date).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
                parseFloat(vp.amount) || 0,
                vp.paymentMode || 'Bank Transfer',
                vp.referenceNumber || null,
                vp.note || null,
                vp.recordedBy || 'Store Owner',
            ]);
        });
    }
    static deleteVendorPayment(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteVendorPayment:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM vendor_payments WHERE id = $1', [id]);
        });
    }
    static syncPurchaseReturn(pr) {
        if (!pr || !pr.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncPurchaseReturn:${pr.id}`, async () => {
            const pool = getPostgresPool();
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query(`INSERT INTO purchase_returns (
            id, tenant_id, return_number, supplier_id, supplier_name, date,
            total_amount, status, notes, refund_mode, created_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,COALESCE($11::timestamptz, NOW()))
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            total_amount = EXCLUDED.total_amount,
            notes = EXCLUDED.notes`, [
                    pr.id,
                    pr.tenantId,
                    pr.returnNumber,
                    pr.supplierId,
                    pr.supplierName || 'Vendor',
                    pr.date || new Date().toISOString().substring(0, 10),
                    parseFloat(pr.totalAmount) || 0,
                    pr.status || 'Approved',
                    pr.notes || null,
                    pr.refundMode || 'Deduct from Due',
                    pr.createdAt || null,
                ]);
                if (Array.isArray(pr.lines)) {
                    await client.query('DELETE FROM purchase_return_lines WHERE return_id = $1', [pr.id]);
                    for (const line of pr.lines) {
                        await client.query(`INSERT INTO purchase_return_lines (return_id, item_id, qty, cost_price, total_amount, reason)
               VALUES ($1,$2,$3,$4,$5,$6)`, [
                            pr.id,
                            line.itemId,
                            parseFloat(line.qty) || 1,
                            parseFloat(line.costPrice) || 0,
                            parseFloat(line.totalAmount) || 0,
                            line.reason || 'damaged',
                        ]);
                    }
                }
                await client.query('COMMIT');
            }
            catch (e) {
                await client.query('ROLLBACK');
                throw e;
            }
            finally {
                client.release();
            }
        });
    }
    static deletePurchaseReturn(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deletePurchaseReturn:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM purchase_returns WHERE id = $1', [id]);
        });
    }
    static syncContraOffset(co) {
        if (!co || !co.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncContraOffset:${co.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO contra_offsets (
          id, tenant_id, offset_number, date, supplier_id, supplier_name,
          customer_id, customer_name, offset_amount, note, recorded_by, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::timestamptz, NOW()))
        ON CONFLICT (id) DO UPDATE SET
          offset_amount = EXCLUDED.offset_amount,
          note = EXCLUDED.note`, [
                co.id,
                co.tenantId,
                co.offsetNumber,
                co.date || new Date().toISOString().substring(0, 10),
                co.supplierId,
                co.supplierName || 'Vendor',
                co.customerId,
                co.customerName || 'Customer',
                parseFloat(co.offsetAmount) || 0,
                co.note || null,
                co.recordedBy || 'Store Owner',
                co.createdAt || null,
            ]);
        });
    }
    static deleteContraOffset(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteContraOffset:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM contra_offsets WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // CASH SHIFTS & EXPENSES
    // ---------------------------------------------------------------------------
    static syncCashShift(cs) {
        if (!cs || !cs.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncCashShift:${cs.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO cash_shifts (
          id, tenant_id, date, opened_at, closed_at, opening_cash, cash_sales,
          cash_expenses, expected_closing_cash, actual_closing_cash, discrepancy, status, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (id) DO UPDATE SET
          closed_at = EXCLUDED.closed_at,
          cash_sales = EXCLUDED.cash_sales,
          cash_expenses = EXCLUDED.cash_expenses,
          expected_closing_cash = EXCLUDED.expected_closing_cash,
          actual_closing_cash = EXCLUDED.actual_closing_cash,
          discrepancy = EXCLUDED.discrepancy,
          status = EXCLUDED.status,
          notes = EXCLUDED.notes`, [
                cs.id,
                cs.tenantId,
                cs.date ? new Date(cs.date).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
                cs.openedAt || new Date().toISOString(),
                cs.closedAt || null,
                parseFloat(cs.openingCash) || 0,
                parseFloat(cs.cashSales) || 0,
                parseFloat(cs.cashExpenses) || 0,
                parseFloat(cs.expectedClosingCash) || 0,
                cs.actualClosingCash !== undefined ? parseFloat(cs.actualClosingCash) : null,
                cs.discrepancy !== undefined ? parseFloat(cs.discrepancy) : null,
                cs.status || 'Open',
                cs.notes || null,
            ]);
        });
    }
    static deleteCashShift(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteCashShift:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM cash_shifts WHERE id = $1', [id]);
        });
    }
    static syncCashExpense(ce) {
        if (!ce || !ce.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncCashExpense:${ce.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO cash_expenses (
          id, tenant_id, date, category, amount, note, recorded_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (id) DO UPDATE SET
          amount = EXCLUDED.amount,
          note = EXCLUDED.note`, [
                ce.id,
                ce.tenantId,
                ce.date || new Date().toISOString(),
                ce.category || 'Other',
                parseFloat(ce.amount) || 0,
                ce.note || '',
                ce.recordedBy || 'Store Staff',
            ]);
        });
    }
    static deleteCashExpense(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteCashExpense:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM cash_expenses WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // FESTIVALS
    // ---------------------------------------------------------------------------
    static syncFestival(f) {
        if (!f || !f.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncFestival:${f.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO festivals (
          id, tenant_id, name, description, approx_date, start_date, end_date,
          prep_start_date, sales_peak_date, historical_compare_year, status,
          suggested_tags, buffer_multiplier, selected_product_ids, custom_targets, scenario, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          description = EXCLUDED.description,
          approx_date = EXCLUDED.approx_date,
          start_date = EXCLUDED.start_date,
          end_date = EXCLUDED.end_date,
          prep_start_date = EXCLUDED.prep_start_date,
          sales_peak_date = EXCLUDED.sales_peak_date,
          historical_compare_year = EXCLUDED.historical_compare_year,
          status = EXCLUDED.status,
          suggested_tags = EXCLUDED.suggested_tags,
          buffer_multiplier = EXCLUDED.buffer_multiplier,
          selected_product_ids = EXCLUDED.selected_product_ids,
          custom_targets = EXCLUDED.custom_targets,
          scenario = EXCLUDED.scenario,
          updated_at = NOW()`, [
                f.id,
                f.tenantId || 'ALL',
                f.name,
                f.description || '',
                f.approxDate || f.startDate || '',
                f.startDate || '',
                f.endDate || '',
                f.prepStartDate || '',
                f.salesPeakDate || '',
                f.historicalCompareYear || 2025,
                f.status || 'active',
                f.suggestedTags || [],
                f.bufferMultiplier || 2.0,
                f.selectedProductIds || [],
                JSON.stringify(f.customTargets || {}),
                f.scenario || 'expected',
            ]);
        });
    }
    static deleteFestival(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteFestival:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM festivals WHERE id = $1', [id]);
        });
    }
    // ---------------------------------------------------------------------------
    // SALES RETURNS, PAYMENT REQUESTS & BANK SETTLEMENTS
    // ---------------------------------------------------------------------------
    static syncSalesReturn(sr) {
        if (!sr || !sr.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncSalesReturn:${sr.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO sales_returns (
          id, tenant_id, return_number, bill_id, bill_number, sales_order_id,
          sales_order_number, customer_id, customer_name, customer_phone, date,
          lines, subtotal, gst, total_amount, refund_mode, refund_status, status,
          store_credit_voucher_code, notes, processed_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,COALESCE($22::timestamptz, NOW()), NOW())
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          refund_status = EXCLUDED.refund_status,
          notes = EXCLUDED.notes,
          updated_at = NOW()`, [
                sr.id,
                sr.tenantId || 'ALL',
                sr.returnNumber,
                sr.billId || null,
                sr.billNumber || null,
                sr.salesOrderId || null,
                sr.salesOrderNumber || null,
                sr.customerId || null,
                sr.customerName || 'Walk-in Customer',
                sr.customerPhone || null,
                sr.date || new Date().toISOString().substring(0, 10),
                JSON.stringify(sr.lines || []),
                parseFloat(sr.subtotal) || 0,
                parseFloat(sr.gst) || 0,
                parseFloat(sr.totalAmount) || 0,
                sr.refundMode || 'Cash',
                sr.refundStatus || 'Completed',
                sr.status || 'Completed',
                sr.storeCreditVoucherCode || null,
                sr.notes || null,
                sr.processedBy || null,
                sr.createdAt || null,
            ]);
        });
    }
    static deleteSalesReturn(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteSalesReturn:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM sales_returns WHERE id = $1', [id]);
        });
    }
    static syncPaymentRequest(pr) {
        if (!pr || !pr.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncPaymentRequest:${pr.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO payment_requests (
          id, tenant_id, order_number, amount, user_id, user_name, user_phone,
          user_email, user_role, sender_name, vpa, payee_name, status, paid_at,
          utr, items, subtotal, tax, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,COALESCE($19::timestamptz, NOW()))
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          paid_at = EXCLUDED.paid_at,
          utr = EXCLUDED.utr`, [
                pr.id,
                pr.tenantId || 'ALL',
                pr.orderNumber,
                parseFloat(pr.amount) || 0,
                pr.userId,
                pr.userName,
                pr.userPhone || null,
                pr.userEmail || null,
                pr.userRole || null,
                pr.senderName,
                pr.vpa,
                pr.payeeName,
                pr.status || 'Pending',
                pr.paidAt || null,
                pr.utr || null,
                JSON.stringify(pr.items || []),
                pr.subtotal !== undefined ? parseFloat(pr.subtotal) : null,
                pr.tax !== undefined ? parseFloat(pr.tax) : null,
                pr.createdAt || null,
            ]);
        });
    }
    static deletePaymentRequest(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deletePaymentRequest:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM payment_requests WHERE id = $1', [id]);
        });
    }
    static syncBankSettlement(bs) {
        if (!bs || !bs.id)
            return Promise.resolve();
        return this.enqueueWrite(`syncBankSettlement:${bs.id}`, async () => {
            const pool = getPostgresPool();
            await pool.query(`INSERT INTO bank_settlements (id, tenant_id, payload, created_at)
         VALUES ($1,$2,$3,NOW())
         ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload`, [bs.id, bs.tenantId || null, JSON.stringify(bs)]);
        });
    }
    static deleteBankSettlement(id) {
        if (!id)
            return Promise.resolve();
        return this.enqueueWrite(`deleteBankSettlement:${id}`, async () => {
            const pool = getPostgresPool();
            await pool.query('DELETE FROM bank_settlements WHERE id = $1', [id]);
        });
    }
}
