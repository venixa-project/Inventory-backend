import fs from 'fs';
import os from 'os';
import path from 'path';
import { ENV } from '../config/env.js';
import { isPostgresActive, getPostgresPool } from './postgres.js';
import { PostgresSync } from './postgresSync.js';
const DEFAULT_PLATFORM_INTEGRATIONS = {
    thermalPrinterEnabled: true,
    printerPaperWidth: '80mm',
    printerConnectionType: 'USB',
    printerName: '',
    autoCutReceipt: true,
    kickCashDrawer: true,
    weighingScaleEnabled: false,
    weighingScalePort: 'COM3',
    barcodePrinterModel: '',
    dynamicUpiEnabled: false,
    storeUpiVpa: '',
    soundboxEnabled: false,
    soundboxProvider: 'PhonePe',
    soundboxDeviceId: '',
    edcTerminalEnabled: false,
    edcTerminalModel: 'PineLabs',
    razorpayEnabled: false,
    razorpayKeyId: '',
    whatsappEnabled: false,
    whatsappSenderNumber: '',
    whatsappApiToken: '',
    sendPdfOnCheckout: false,
    lowStockAlertWhatsapp: false,
    smsGatewayEnabled: false,
    smsSenderId: '',
    smsApiKey: '',
    gstVerificationEnabled: false,
    gstPortalApiKey: '',
    ewayBillEnabled: false,
    nicGspUsername: '',
    eInvoiceAutoGenerate: false,
    productName: 'Venixa Enterprise Cloud ERP',
    productVersion: '1.0.0',
    supportEmail: 'support@venixa.com',
    supportPhone: '',
    portalDomain: '',
    backupCloudEnabled: false,
    backupFrequency: 'daily',
    maintenanceMode: false,
};
const COLLECTION_SYNC_MAP = {
    clients: { sync: (r) => PostgresSync.syncClientTenant(r), del: (id) => PostgresSync.deleteClientTenant(id) },
    users: { sync: (r) => PostgresSync.syncUser(r), del: (id) => PostgresSync.deleteUser(id) },
    roles: { sync: (r) => PostgresSync.syncRole(r), del: (id) => PostgresSync.deleteRole(id) },
    branches: { sync: (r) => PostgresSync.syncBranch(r), del: (id) => PostgresSync.deleteBranch(id) },
    licenseSales: { sync: (r) => PostgresSync.syncLicenseSale(r), del: (id) => PostgresSync.deleteLicenseSale(id) },
    items: { sync: (r) => PostgresSync.syncItem(r), del: (id) => PostgresSync.deleteItem(id) },
    kits: { sync: (r) => PostgresSync.syncKit(r), del: (id) => PostgresSync.deleteKit(id) },
    customers: { sync: (r) => PostgresSync.syncCustomer(r), del: (id) => PostgresSync.deleteCustomer(id) },
    suppliers: { sync: (r) => PostgresSync.syncSupplier(r), del: (id) => PostgresSync.deleteSupplier(id) },
    purchaseOrders: { sync: (r) => PostgresSync.syncPurchaseOrder(r), del: (id) => PostgresSync.deletePurchaseOrder(id) },
    vendorPayments: { sync: (r) => PostgresSync.syncVendorPayment(r), del: (id) => PostgresSync.deleteVendorPayment(id) },
    purchaseReturns: { sync: (r) => PostgresSync.syncPurchaseReturn(r), del: (id) => PostgresSync.deletePurchaseReturn(id) },
    contraOffsets: { sync: (r) => PostgresSync.syncContraOffset(r), del: (id) => PostgresSync.deleteContraOffset(id) },
    bills: { sync: (r) => PostgresSync.syncBill(r), del: (id) => PostgresSync.deleteBill(id) },
    salesOrders: { sync: (r) => PostgresSync.syncSalesOrder(r), del: (id) => PostgresSync.deleteSalesOrder(id) },
    packages: { sync: (r) => PostgresSync.syncPackage(r), del: (id) => PostgresSync.deletePackage(id) },
    deliveryChallans: { sync: (r) => PostgresSync.syncDeliveryChallan(r), del: (id) => PostgresSync.deleteDeliveryChallan(id) },
    cashShifts: { sync: (r) => PostgresSync.syncCashShift(r), del: (id) => PostgresSync.deleteCashShift(id) },
    cashExpenses: { sync: (r) => PostgresSync.syncCashExpense(r), del: (id) => PostgresSync.deleteCashExpense(id) },
    stockLogs: { sync: (r) => PostgresSync.syncStockLog(r), del: (id) => PostgresSync.deleteStockLog(id) },
    festivals: { sync: (r) => PostgresSync.syncFestival(r), del: (id) => PostgresSync.deleteFestival(id) },
    bankSettlements: { sync: (r) => PostgresSync.syncBankSettlement(r), del: (id) => PostgresSync.deleteBankSettlement(id) },
    salesReturns: { sync: (r) => PostgresSync.syncSalesReturn(r), del: (id) => PostgresSync.deleteSalesReturn(id) },
    paymentRequests: { sync: (r) => PostgresSync.syncPaymentRequest(r), del: (id) => PostgresSync.deletePaymentRequest(id) },
};
class DatabaseService {
    data;
    localDbPath = path.join(os.tmpdir(), 'venixa-local-db.json');
    lastSnapshots = new Map();
    lastShopSnapshots = new Map();
    lastPlatformSnapshot = '';
    constructor() {
        this.data = this.loadFromDisk();
        this.captureAllSnapshots();
    }
    captureArraySnapshot(key, list) {
        const map = new Map();
        if (Array.isArray(list)) {
            for (const item of list) {
                if (item && item.id) {
                    map.set(String(item.id), JSON.stringify(item));
                }
            }
        }
        this.lastSnapshots.set(key, map);
    }
    captureAllSnapshots() {
        for (const key of Object.keys(COLLECTION_SYNC_MAP)) {
            this.captureArraySnapshot(key, this.data[key]);
        }
        this.lastShopSnapshots.clear();
        for (const [tid, settings] of Object.entries(this.data.shopSettings || {})) {
            this.lastShopSnapshots.set(tid, JSON.stringify(settings));
        }
        this.lastPlatformSnapshot = JSON.stringify(this.data.platformIntegrations);
    }
    loadFromDisk() {
        const defaults = this.getDefaultData();
        if (ENV.ENABLE_POSTGRES) {
            return defaults;
        }
        try {
            if (fs.existsSync(this.localDbPath)) {
                const raw = fs.readFileSync(this.localDbPath, 'utf-8');
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    return { ...defaults, ...parsed };
                }
            }
        }
        catch {
            // fallback to empty defaults
        }
        return defaults;
    }
    getDefaultData() {
        return {
            users: [],
            roles: [],
            branches: [],
            clients: [],
            licenseSales: [],
            platformIntegrations: { ...DEFAULT_PLATFORM_INTEGRATIONS },
            shopSettings: {},
            items: [],
            kits: [],
            customers: [],
            suppliers: [],
            purchaseOrders: [],
            vendorPayments: [],
            purchaseReturns: [],
            contraOffsets: [],
            bills: [],
            salesOrders: [],
            packages: [],
            deliveryChallans: [],
            cashShifts: [],
            cashExpenses: [],
            stockLogs: [],
            festivals: [],
            bankSettlements: [],
            salesReturns: [],
            paymentRequests: [],
        };
    }
    saveToDisk(dataToSave) {
        if (!ENV.ENABLE_POSTGRES && !isPostgresActive()) {
            try {
                fs.writeFileSync(this.localDbPath, JSON.stringify(dataToSave || this.data), 'utf-8');
            }
            catch {
                // non-blocking persistence
            }
        }
    }
    persist() {
        this.saveToDisk();
    }
    // Generic Getters
    get(key) {
        return this.data[key];
    }
    set(key, value) {
        this.data[key] = value;
        this.persist();
        if (!isPostgresActive())
            return;
        if (key === 'shopSettings' && typeof value === 'object' && value !== null) {
            const nextMap = value;
            for (const [tid, settings] of Object.entries(nextMap)) {
                const serialized = JSON.stringify(settings);
                if (this.lastShopSnapshots.get(tid) !== serialized) {
                    this.lastShopSnapshots.set(tid, serialized);
                    PostgresSync.syncShopSettings(settings);
                }
            }
            return;
        }
        if (key === 'platformIntegrations' && value) {
            const serialized = JSON.stringify(value);
            if (this.lastPlatformSnapshot !== serialized) {
                this.lastPlatformSnapshot = serialized;
                PostgresSync.syncPlatformIntegrations(value);
            }
            return;
        }
        const handlers = COLLECTION_SYNC_MAP[key];
        if (!handlers || !Array.isArray(value))
            return;
        const prevMap = this.lastSnapshots.get(key) || new Map();
        const nextMap = new Map();
        for (const item of value) {
            if (!item || !item.id)
                continue;
            const id = String(item.id);
            const serialized = JSON.stringify(item);
            nextMap.set(id, serialized);
            if (prevMap.get(id) !== serialized) {
                handlers.sync(item);
            }
        }
        if (handlers.del) {
            for (const oldId of prevMap.keys()) {
                if (!nextMap.has(oldId)) {
                    handlers.del(oldId);
                }
            }
        }
        this.lastSnapshots.set(key, nextMap);
    }
    async loadFromPostgres() {
        if (!isPostgresActive())
            return false;
        try {
            const pool = getPostgresPool();
            console.log('🔄 [DatabaseService] Hydrating application state directly from live PostgreSQL database...');
            // 1. Client Tenants
            const tenantsRes = await pool.query('SELECT * FROM client_tenants');
            this.data.clients = tenantsRes.rows.map((r) => ({
                id: r.id,
                businessName: r.business_name,
                ownerName: r.owner_name,
                email: r.email,
                phone: r.phone,
                city: r.city,
                state: r.state,
                address: r.address || '',
                gstin: r.gstin || undefined,
                businessType: r.business_type,
                licenseTier: r.license_tier,
                billingFrequency: r.billing_frequency,
                monthlyFee: parseFloat(r.monthly_fee) || 0,
                status: r.status,
                startDate: r.start_date ? new Date(r.start_date).toISOString().substring(0, 10) : '2026-01-01',
                renewalDate: r.renewal_date ? new Date(r.renewal_date).toISOString().substring(0, 10) : '2027-01-01',
                branchesCount: r.branches_count || 1,
                userCount: r.user_count || 1,
                skuCount: r.sku_count || 0,
                credentials: {
                    username: r.username || r.email,
                    temporaryPassword: r.temporary_password || undefined,
                    tenantCode: r.tenant_code || r.id,
                    loginUrl: r.login_url || '/login',
                    status: r.credential_status || 'provisioned',
                    passwordLastReset: r.password_last_reset ? new Date(r.password_last_reset).toISOString() : undefined,
                    lastLogin: r.last_login ? new Date(r.last_login).toISOString() : undefined,
                },
                notes: r.notes || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
            }));
            // 2. Users
            const usersRes = await pool.query('SELECT * FROM users ORDER BY created_at ASC');
            this.data.users = usersRes.rows.map((r) => ({
                id: r.id,
                username: r.username || (r.name ? r.name.toLowerCase().replace(/\s+/g, '.') : 'user'),
                firstName: r.first_name || '',
                lastName: r.last_name || '',
                name: r.name || `${r.first_name || ''} ${r.last_name || ''}`.trim() || r.username,
                email: r.email,
                phone: r.phone || '',
                role: r.role,
                roleId: r.role_id || (r.role === 'owner' ? 'role-owner' : 'role-sales-purchases'),
                roleName: r.role_name || (r.role === 'owner' ? 'Store Owner' : 'SALES & PURCHASES'),
                tenantId: r.tenant_id || undefined,
                designation: r.designation || undefined,
                passwordHash: r.password_hash,
                branches: typeof r.branches === 'string' ? JSON.parse(r.branches) : (r.branches || []),
                branchesAccess: r.branches_access || 'All Branches',
                apps: typeof r.apps === 'string' ? JSON.parse(r.apps) : (r.apps || { pos: true, mobile: false, adminPortal: true, inward: false }),
                isActive: r.is_active ?? true,
                status: r.status || (r.is_active ? 'active' : 'inactive'),
                createdBy: r.created_by || 'System',
                updatedBy: r.updated_by || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
            }));
            // 3. Items
            const itemsRes = await pool.query('SELECT * FROM items');
            this.data.items = itemsRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                name: r.name,
                nameHi: r.name_hi || undefined,
                nameTe: r.name_te || undefined,
                category: r.category,
                sku: r.sku || '',
                barcode: r.barcode || '',
                hsnCode: r.hsn_code || '',
                costPrice: parseFloat(r.cost_price) || 0,
                sellingPrice: parseFloat(r.selling_price) || 0,
                mrp: parseFloat(r.mrp) || 0,
                stock: parseFloat(r.stock) || 0,
                minStockAlert: r.min_stock_alert ?? r.reorder_level ?? 5,
                unit: r.unit || 'pc',
                subUnit: r.sub_unit || 'none',
                subUnitsPerUnit: parseFloat(r.sub_units_per_unit) || 1,
                rackLocation: r.rack_location || undefined,
                isActive: r.is_active ?? true,
                gstPercent: parseFloat(r.gst_percent) || 0,
                reorderLevel: r.min_stock_alert ?? r.reorder_level ?? 5,
                festivalTags: [],
                notes: r.notes || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
            }));
            // 4. Kits & Kit Items
            const kitsRes = await pool.query('SELECT * FROM kits');
            const kitItemsRes = await pool.query('SELECT * FROM kit_items');
            const compByKit = new Map();
            for (const ki of kitItemsRes.rows) {
                if (!compByKit.has(ki.kit_id))
                    compByKit.set(ki.kit_id, []);
                compByKit.get(ki.kit_id).push({
                    itemId: ki.item_id,
                    qty: parseFloat(ki.qty) || 1,
                    displayUnit: ki.unit || 'pc',
                });
            }
            this.data.kits = kitsRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                name: r.name,
                nameHi: r.regional_name || undefined,
                description: r.description || '',
                sellingPrice: parseFloat(r.price) || 0,
                components: compByKit.get(r.id) || [],
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
            }));
            // 5. Shop Settings
            const shopRes = await pool.query('SELECT * FROM shop_settings');
            this.data.shopSettings = {};
            for (const r of shopRes.rows) {
                const tenantClient = this.data.clients.find((c) => c.id === r.tenant_id);
                const savedPayload = r.payload && typeof r.payload === 'object' && Object.keys(r.payload).length > 0
                    ? r.payload
                    : typeof r.payload === 'string'
                        ? JSON.parse(r.payload)
                        : {};
                this.data.shopSettings[r.tenant_id] = {
                    ...savedPayload,
                    tenantId: r.tenant_id,
                    shopName: r.shop_name,
                    shopNameHi: r.shop_name_hi || savedPayload.shopNameHi || '',
                    shopNameTe: r.shop_name_te || savedPayload.shopNameTe || '',
                    tagline: r.tagline || savedPayload.tagline || '',
                    phone: r.phone || savedPayload.phone || '',
                    address: r.address || savedPayload.address || '',
                    upiId: r.upi_id || savedPayload.upiId || '',
                    gstin: r.gstin || savedPayload.gstin || '',
                    businessType: savedPayload.businessType || tenantClient?.businessType || 'retail_general',
                    enabledBusinessTypes: Array.isArray(savedPayload.enabledBusinessTypes) && savedPayload.enabledBusinessTypes.length > 0
                        ? savedPayload.enabledBusinessTypes
                        : [savedPayload.businessType || tenantClient?.businessType || 'retail_general'],
                    unlockedBusinessTypes: Array.isArray(savedPayload.unlockedBusinessTypes)
                        ? savedPayload.unlockedBusinessTypes
                        : [],
                    freeDomainQuota: savedPayload.freeDomainQuota,
                    domainAddons: Array.isArray(savedPayload.domainAddons) ? savedPayload.domainAddons : [],
                    drugLicenseNumber: savedPayload.drugLicenseNumber || '',
                    fssaiLicenseNumber: savedPayload.fssaiLicenseNumber || '',
                    defaultDoctorName: savedPayload.defaultDoctorName || '',
                    hasSelectedDomain: savedPayload.hasSelectedDomain ?? true,
                    role: r.role || savedPayload.role || 'owner',
                    theme: r.theme || savedPayload.theme || 'light',
                    receiptType: r.receipt_type || savedPayload.receiptType || '80mm',
                    fontSizeScale: r.font_size_scale || savedPayload.fontSizeScale || 'normal',
                    highContrast: r.high_contrast ?? savedPayload.highContrast ?? false,
                    enableVoiceAssist: r.enable_voice_assist ?? savedPayload.enableVoiceAssist ?? false,
                    enableSoundEffects: r.enable_sound_effects ?? savedPayload.enableSoundEffects ?? true,
                    userName: savedPayload.userName || tenantClient?.ownerName || '',
                    userEmail: r.email || savedPayload.userEmail || tenantClient?.email || '',
                    userPhone: savedPayload.userPhone || tenantClient?.phone || '',
                    userDesignation: savedPayload.userDesignation || 'Store Owner',
                };
            }
            // 6. Platform Integrations
            const piRes = await pool.query('SELECT * FROM platform_integrations LIMIT 1');
            if (piRes.rows.length > 0) {
                const pi = piRes.rows[0];
                const savedPayload = pi.payload && typeof pi.payload === 'object' && Object.keys(pi.payload).length > 0
                    ? pi.payload
                    : typeof pi.payload === 'string'
                        ? JSON.parse(pi.payload)
                        : {};
                this.data.platformIntegrations = {
                    ...DEFAULT_PLATFORM_INTEGRATIONS,
                    ...savedPayload,
                };
            }
            else {
                this.data.platformIntegrations = { ...DEFAULT_PLATFORM_INTEGRATIONS };
            }
            // 7. Software License Sales
            const licRes = await pool.query('SELECT * FROM software_license_sales ORDER BY created_at DESC');
            this.data.licenseSales = licRes.rows.map((r) => ({
                id: r.id,
                clientId: r.client_id,
                clientName: r.client_name,
                invoiceNumber: r.invoice_number,
                date: r.date ? new Date(r.date).toISOString().substring(0, 10) : '',
                plan: r.plan,
                period: r.period,
                amount: parseFloat(r.amount) || 0,
                paymentMethod: r.payment_method,
                status: r.status,
                receiptPdfUrl: r.receipt_pdf_url || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            }));
            // 8. Customers
            const custRes = await pool.query('SELECT * FROM customers');
            this.data.customers = custRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                name: r.name,
                phone: r.phone || '',
                email: r.email || undefined,
                address: r.address || undefined,
                companyName: r.company_name || undefined,
                gstin: r.gstin || undefined,
                dueAmount: parseFloat(r.due_amount) || 0,
                creditLimit: parseFloat(r.credit_limit) || 0,
                isAlsoVendor: Boolean(r.is_also_vendor),
                linkedSupplierId: r.linked_supplier_id || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
            }));
            // 9. Suppliers
            const suppRes = await pool.query('SELECT * FROM suppliers');
            this.data.suppliers = suppRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                name: r.name,
                companyName: r.company_name || undefined,
                contactPerson: r.contact_person || undefined,
                phone: r.phone || '',
                email: r.email || undefined,
                address: r.address || undefined,
                gstin: r.gstin || undefined,
                bankAccountNumber: r.bank_account_number || undefined,
                ifscCode: r.bank_ifsc || undefined,
                bankName: r.bank_name || undefined,
                upiId: r.upi_id || undefined,
                paymentTerms: r.payment_terms || undefined,
                isAlsoCustomer: Boolean(r.is_also_customer),
                linkedCustomerId: r.linked_customer_id || undefined,
                openingBalance: parseFloat(r.balance_due) || 0,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
            }));
            // 10. Bills & Bill Lines
            const billsRes = await pool.query('SELECT * FROM bills ORDER BY date ASC');
            const billLinesRes = await pool.query('SELECT * FROM bill_lines');
            const linesByBill = new Map();
            for (const l of billLinesRes.rows) {
                if (!linesByBill.has(l.bill_id))
                    linesByBill.set(l.bill_id, []);
                linesByBill.get(l.bill_id).push({
                    id: `bline-${l.bill_id}-${l.item_id || l.id}`,
                    type: l.item_type || 'item',
                    referenceId: l.item_id,
                    itemId: l.item_id,
                    name: l.item_name,
                    itemName: l.item_name,
                    unit: l.unit || 'pc',
                    qty: parseFloat(l.qty) || 1,
                    mainUnitEquivalentQty: parseFloat(l.qty) || 1,
                    unitPrice: parseFloat(l.rate) || 0,
                    rate: parseFloat(l.rate) || 0,
                    gstPercent: parseFloat(l.gst_percent) || 0,
                    gstAmount: 0,
                    totalPrice: parseFloat(l.total) || 0,
                    total: parseFloat(l.total) || 0,
                });
            }
            this.data.bills = billsRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                billNumber: r.bill_number,
                date: r.date ? new Date(r.date).toISOString().replace('T', ' ').substring(0, 16) : new Date().toISOString(),
                customerId: r.customer_id || undefined,
                customerName: r.customer_name || 'Walk-in',
                customerPhone: r.customer_phone || undefined,
                lines: linesByBill.get(r.id) || [],
                subtotal: parseFloat(r.subtotal) || 0,
                gst: parseFloat(r.gst) || 0,
                discount: parseFloat(r.discount) || 0,
                total: parseFloat(r.total) || 0,
                roundOff: parseFloat(r.round_off) || 0,
                paid: parseFloat(r.paid) || 0,
                due: parseFloat(r.due) || 0,
                paymentMode: r.payment_mode || 'Cash',
                notes: r.notes || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            }));
            // 11. Sales Orders & Lines
            const soRes = await pool.query('SELECT * FROM sales_orders ORDER BY date ASC');
            const soLinesRes = await pool.query('SELECT * FROM sales_order_lines');
            const linesBySo = new Map();
            for (const l of soLinesRes.rows) {
                if (!linesBySo.has(l.so_id))
                    linesBySo.set(l.so_id, []);
                linesBySo.get(l.so_id).push({
                    itemId: l.item_id,
                    itemName: l.item_name,
                    qty: parseFloat(l.qty) || 1,
                    rate: parseFloat(l.rate) || 0,
                    amount: parseFloat(l.amount) || 0,
                    unit: 'pc',
                    gstPercent: 0,
                    gstAmount: 0,
                });
            }
            this.data.salesOrders = soRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                soNumber: r.so_number,
                date: r.date ? new Date(r.date).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
                customerId: r.customer_id || '',
                customerName: r.customer_name || 'Customer',
                customerPhone: r.customer_phone || undefined,
                lines: linesBySo.get(r.id) || [],
                subtotal: parseFloat(r.subtotal) || 0,
                taxAmount: parseFloat(r.tax_amount) || 0,
                total: parseFloat(r.total) || 0,
                status: r.status,
                paidAmount: parseFloat(r.paid_amount) || 0,
                dueAmount: parseFloat(r.due_amount) || 0,
                paymentStatus: r.payment_status || 'Pending',
                paymentTerms: r.payment_terms || 'Due on Receipt',
                customerNotes: r.customer_notes || undefined,
                notes: r.notes || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            }));
            // 12. Packages
            const pkgRes = await pool.query('SELECT * FROM packages ORDER BY created_at DESC');
            this.data.packages = pkgRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                packageNumber: r.package_number,
                salesOrderId: r.sales_order_id,
                soNumber: r.so_number,
                customerName: r.customer_name,
                date: r.date ? new Date(r.date).toISOString().substring(0, 10) : '',
                status: r.status,
                carrier: r.carrier || undefined,
                trackingNumber: r.tracking_number || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            }));
            // 13. Delivery Challans
            const dcRes = await pool.query('SELECT * FROM delivery_challans');
            this.data.deliveryChallans = dcRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                challanNumber: r.challan_number,
                customerId: r.customer_id || '',
                customerName: r.customer_name,
                customerPhone: r.customer_phone || undefined,
                deliveryAddress: r.delivery_address || undefined,
                date: r.date ? new Date(r.date).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
                referenceNumber: r.reference_number || undefined,
                challanType: r.challan_type,
                transporterName: r.transporter_name || undefined,
                vehicleNumber: r.vehicle_number || undefined,
                total: parseFloat(r.total) || 0,
                status: r.status,
                lines: [],
                notes: r.notes || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            }));
            // 14. Stock Logs
            const slRes = await pool.query('SELECT * FROM stock_logs ORDER BY date DESC LIMIT 500');
            this.data.stockLogs = slRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                itemId: r.item_id,
                itemName: r.item_name,
                qtyChange: parseFloat(r.qty_change) || 0,
                unit: r.unit || 'pc',
                reason: r.reason,
                note: r.note || '',
                date: r.date ? new Date(r.date).toISOString() : new Date().toISOString(),
            }));
            // 15. Roles
            const rolesRes = await pool.query('SELECT * FROM roles ORDER BY created_at ASC');
            this.data.roles = rolesRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                name: r.name,
                description: r.description || '',
                permissions: typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || {}),
                userCount: r.user_count || 0,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
            }));
            // 16. Branches
            const branchesRes = await pool.query('SELECT * FROM branches ORDER BY created_at ASC');
            this.data.branches = branchesRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                name: r.name,
                code: r.code || '',
                group: r.group_name || 'General',
                city: r.city || '',
                state: r.state || '',
                address: r.address || '',
                isActive: r.is_active ?? true,
            }));
            // 17. Purchase Orders & Lines
            const poRes = await pool.query('SELECT * FROM purchase_orders ORDER BY created_at DESC');
            const poLinesRes = await pool.query('SELECT * FROM purchase_order_lines');
            const linesByPo = new Map();
            for (const l of poLinesRes.rows) {
                if (!linesByPo.has(l.po_id))
                    linesByPo.set(l.po_id, []);
                linesByPo.get(l.po_id).push({
                    itemId: l.item_id,
                    qty: parseFloat(l.qty) || 1,
                    costPrice: parseFloat(l.cost_price) || 0,
                    totalCost: parseFloat(l.total_cost) || 0,
                });
            }
            this.data.purchaseOrders = poRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                poNumber: r.po_number,
                supplierId: r.supplier_id,
                date: r.date ? new Date(r.date).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
                receivedDate: r.received_date ? new Date(r.received_date).toISOString().substring(0, 10) : undefined,
                status: r.status,
                stockInwarded: r.stock_inwarded ?? false,
                paymentStatus: r.payment_status || 'Pending',
                paidAmount: parseFloat(r.paid_amount) || 0,
                dueAmount: parseFloat(r.due_amount) || 0,
                paymentMode: r.payment_mode || 'Credit',
                totalAmount: parseFloat(r.total_amount) || 0,
                notes: r.notes || undefined,
                lines: linesByPo.get(r.id) || [],
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            }));
            // 18. Vendor Payments
            const vpRes = await pool.query('SELECT * FROM vendor_payments ORDER BY created_at DESC');
            this.data.vendorPayments = vpRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                paymentNumber: r.payment_number,
                supplierId: r.supplier_id,
                supplierName: r.supplier_name,
                poId: r.po_id || undefined,
                date: r.date ? new Date(r.date).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
                amount: parseFloat(r.amount) || 0,
                paymentMode: r.payment_mode || 'Bank Transfer',
                referenceNumber: r.reference_number || undefined,
                note: r.note || undefined,
                recordedBy: r.recorded_by || 'Store Owner',
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            }));
            // 19. Purchase Returns & Lines
            const prRes = await pool.query('SELECT * FROM purchase_returns ORDER BY created_at DESC');
            const prLinesRes = await pool.query('SELECT * FROM purchase_return_lines');
            const linesByPr = new Map();
            for (const l of prLinesRes.rows) {
                if (!linesByPr.has(l.return_id))
                    linesByPr.set(l.return_id, []);
                linesByPr.get(l.return_id).push({
                    itemId: l.item_id,
                    itemName: '',
                    qty: parseFloat(l.qty) || 1,
                    unit: 'pc',
                    costPrice: parseFloat(l.cost_price) || 0,
                    totalAmount: parseFloat(l.total_amount) || 0,
                    reason: l.reason,
                });
            }
            this.data.purchaseReturns = prRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                returnNumber: r.return_number,
                supplierId: r.supplier_id,
                supplierName: r.supplier_name,
                date: r.date ? new Date(r.date).toISOString().substring(0, 10) : '',
                lines: linesByPr.get(r.id) || [],
                totalAmount: parseFloat(r.total_amount) || 0,
                status: r.status,
                notes: r.notes || undefined,
                refundMode: r.refund_mode,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            }));
            // 20. Contra Offsets
            const coRes = await pool.query('SELECT * FROM contra_offsets ORDER BY created_at DESC');
            this.data.contraOffsets = coRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                offsetNumber: r.offset_number,
                date: r.date ? new Date(r.date).toISOString().substring(0, 10) : '',
                supplierId: r.supplier_id,
                supplierName: r.supplier_name,
                customerId: r.customer_id,
                customerName: r.customer_name,
                offsetAmount: parseFloat(r.offset_amount) || 0,
                note: r.note || undefined,
                recordedBy: r.recorded_by || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
            }));
            // 21. Cash Shifts & Cash Expenses
            const csRes = await pool.query('SELECT * FROM cash_shifts ORDER BY opened_at DESC');
            this.data.cashShifts = csRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                date: r.date ? new Date(r.date).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10),
                openedAt: r.opened_at ? new Date(r.opened_at).toISOString() : new Date().toISOString(),
                closedAt: r.closed_at ? new Date(r.closed_at).toISOString() : undefined,
                openingCash: parseFloat(r.opening_cash) || 0,
                cashSales: parseFloat(r.cash_sales) || 0,
                cashExpenses: parseFloat(r.cash_expenses) || 0,
                expectedClosingCash: parseFloat(r.expected_closing_cash) || 0,
                actualClosingCash: r.actual_closing_cash !== null ? parseFloat(r.actual_closing_cash) : undefined,
                discrepancy: r.discrepancy !== null ? parseFloat(r.discrepancy) : undefined,
                status: r.status,
                notes: r.notes || undefined,
            }));
            const ceRes = await pool.query('SELECT * FROM cash_expenses ORDER BY date DESC');
            this.data.cashExpenses = ceRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                date: r.date ? new Date(r.date).toISOString() : new Date().toISOString(),
                category: r.category,
                amount: parseFloat(r.amount) || 0,
                note: r.note || '',
                recordedBy: r.recorded_by || 'Store Staff',
            }));
            // 22. Festivals
            const festRes = await pool.query('SELECT * FROM festivals ORDER BY start_date ASC');
            this.data.festivals = festRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                name: r.name,
                description: r.description || '',
                approxDate: r.approx_date || r.start_date,
                startDate: r.start_date || '',
                endDate: r.end_date || '',
                prepStartDate: r.prep_start_date || '',
                salesPeakDate: r.sales_peak_date || '',
                historicalCompareYear: r.historical_compare_year || 2025,
                status: r.status || 'active',
                suggestedTags: r.suggested_tags || [],
                bufferMultiplier: parseFloat(r.buffer_multiplier) || 2.0,
                selectedProductIds: r.selected_product_ids || [],
                customTargets: typeof r.custom_targets === 'string' ? JSON.parse(r.custom_targets) : (r.custom_targets || {}),
                scenario: r.scenario || 'expected',
            }));
            // 23. Sales Returns, Payment Requests & Bank Settlements
            const srRes = await pool.query('SELECT * FROM sales_returns ORDER BY created_at DESC');
            this.data.salesReturns = srRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                returnNumber: r.return_number,
                billId: r.bill_id || undefined,
                billNumber: r.bill_number || undefined,
                salesOrderId: r.sales_order_id || undefined,
                salesOrderNumber: r.sales_order_number || undefined,
                customerId: r.customer_id || undefined,
                customerName: r.customer_name,
                customerPhone: r.customer_phone || undefined,
                date: r.date,
                lines: typeof r.lines === 'string' ? JSON.parse(r.lines) : (r.lines || []),
                subtotal: parseFloat(r.subtotal) || 0,
                gst: parseFloat(r.gst) || 0,
                totalAmount: parseFloat(r.total_amount) || 0,
                refundMode: r.refund_mode,
                refundStatus: r.refund_status,
                status: r.status,
                storeCreditVoucherCode: r.store_credit_voucher_code || undefined,
                notes: r.notes || undefined,
                processedBy: r.processed_by || undefined,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
            }));
            const prqRes = await pool.query('SELECT * FROM payment_requests ORDER BY created_at DESC');
            this.data.paymentRequests = prqRes.rows.map((r) => ({
                id: r.id,
                tenantId: r.tenant_id,
                orderNumber: r.order_number,
                amount: parseFloat(r.amount) || 0,
                userId: r.user_id,
                userName: r.user_name,
                userPhone: r.user_phone || undefined,
                userEmail: r.user_email || undefined,
                userRole: r.user_role || undefined,
                senderName: r.sender_name,
                vpa: r.vpa,
                payeeName: r.payee_name,
                createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
                status: r.status,
                paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : undefined,
                utr: r.utr || undefined,
                items: typeof r.items === 'string' ? JSON.parse(r.items) : (r.items || undefined),
                subtotal: r.subtotal !== null ? parseFloat(r.subtotal) : undefined,
                tax: r.tax !== null ? parseFloat(r.tax) : undefined,
            }));
            const bsRes = await pool.query('SELECT * FROM bank_settlements ORDER BY created_at DESC');
            this.data.bankSettlements = bsRes.rows.map((r) => typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload);
            this.captureAllSnapshots();
            console.log(`✅ [DatabaseService] Loaded live PostgreSQL data! (${this.data.items.length} items, ${this.data.bills.length} bills, ${this.data.festivals.length} festivals, ${this.data.clients.length} tenants, ${this.data.users.length} users, ${this.data.roles.length} roles)`);
            return true;
        }
        catch (err) {
            console.warn('⚠️ [DatabaseService] loadFromPostgres failed:', err.message);
            return false;
        }
    }
    resetToDefault() {
        this.data = this.getDefaultData();
        this.captureAllSnapshots();
        this.saveToDisk();
    }
}
export const db = new DatabaseService();
