import { db } from '../models/db.js';
import { AppError } from '../middlewares/error.middleware.js';
import { PostgresSync } from '../models/postgresSync.js';
import { validateCustomerName, validateCustomerPhone, validateCustomerEmail, validateCustomerGstin, validateCustomerPincode, } from '../utils/customerValidation.js';
export class CustomerService {
    static getCustomers(tenantId, filters) {
        let customers = db.get('customers');
        if (tenantId !== 'ALL') {
            const seen = new Set();
            customers = customers.filter((c) => {
                const matches = c.tenantId === tenantId ||
                    ((tenantId === 'CLI-1001' || tenantId === 'TENANT-POOJA-02') &&
                        (c.tenantId === 'CLI-1001' || c.tenantId === 'TENANT-POOJA-02'));
                if (!matches)
                    return false;
                const key = c.phone || c.name;
                if (seen.has(key))
                    return false;
                seen.add(key);
                return true;
            });
        }
        if (filters?.search) {
            const q = filters.search.toLowerCase().trim();
            customers = customers.filter((c) => c.name.toLowerCase().includes(q) ||
                c.phone.includes(q) ||
                (c.companyName && c.companyName.toLowerCase().includes(q)) ||
                (c.email && c.email.toLowerCase().includes(q)) ||
                (c.gstin && c.gstin.toLowerCase().includes(q)));
        }
        if (filters?.status === 'due') {
            customers = customers.filter((c) => c.dueAmount > 0);
        }
        else if (filters?.status === 'clear') {
            customers = customers.filter((c) => c.dueAmount <= 0);
        }
        return customers;
    }
    static getCustomerById(tenantId, id) {
        const customers = db.get('customers');
        const customer = customers.find((c) => (tenantId === 'ALL' || c.tenantId === tenantId) && c.id === id);
        if (!customer) {
            throw new AppError(`Customer with ID '${id}' not found.`, 404);
        }
        return customer;
    }
    static createCustomer(tenantId, data) {
        const checks = [
            validateCustomerName(data.name || ''),
            validateCustomerPhone(data.phone || ''),
            validateCustomerEmail(data.email || ''),
            validateCustomerGstin(data.gstin || ''),
            validateCustomerPincode(data.pincode || ''),
        ];
        const failed = checks.find((c) => !c.isValid);
        if (failed) {
            throw new AppError(failed.message, 400);
        }
        const customers = db.get('customers');
        const resolvedId = data.id || `cust-${Date.now().toString().slice(-6)}`;
        // Idempotency check
        const existing = customers.find((c) => (tenantId === 'ALL' || c.tenantId === tenantId) && c.id === resolvedId);
        if (existing) {
            return existing;
        }
        // Duplicate phone number check within the tenant
        const normalizePhone = (p) => (p || '').replace(/\D/g, '').slice(-10);
        const incomingPhone = normalizePhone(data.phone);
        if (incomingPhone.length === 10) {
            const duplicate = customers.find((c) => (tenantId === 'ALL' || c.tenantId === tenantId) &&
                c.id !== resolvedId &&
                normalizePhone(c.phone) === incomingPhone);
            if (duplicate) {
                throw new AppError(`A customer with mobile number "${data.phone}" already exists (${duplicate.name}).`, 409);
            }
        }
        const newCustomer = {
            ...data,
            id: resolvedId,
            tenantId,
            dueAmount: data.dueAmount || 0,
            createdAt: data.createdAt || new Date().toISOString().substring(0, 10),
            updatedAt: new Date().toISOString(),
        };
        customers.unshift(newCustomer);
        db.set('customers', customers);
        PostgresSync.syncCustomer(newCustomer);
        return newCustomer;
    }
    static updateCustomer(tenantId, id, updates) {
        const customers = db.get('customers');
        const index = customers.findIndex((c) => (tenantId === 'ALL' || c.tenantId === tenantId) && c.id === id);
        if (index === -1) {
            throw new AppError(`Customer with ID '${id}' not found.`, 404);
        }
        if (updates.phone !== undefined) {
            const normalizePhone = (p) => (p || '').replace(/\D/g, '').slice(-10);
            const incomingPhone = normalizePhone(updates.phone);
            if (incomingPhone.length === 10) {
                const duplicate = customers.find((c) => (tenantId === 'ALL' || c.tenantId === tenantId) &&
                    c.id !== id &&
                    normalizePhone(c.phone) === incomingPhone);
                if (duplicate) {
                    throw new AppError(`A customer with mobile number "${updates.phone}" already exists (${duplicate.name}).`, 409);
                }
            }
        }
        const updated = {
            ...customers[index],
            ...updates,
            updatedAt: new Date().toISOString(),
        };
        customers[index] = updated;
        db.set('customers', customers);
        PostgresSync.syncCustomer(updated);
        return updated;
    }
    static recordPayment(tenantId, id, amount, paymentMode, notes) {
        const customer = this.getCustomerById(tenantId, id);
        const newDue = Number(Math.max(0, customer.dueAmount - amount).toFixed(2));
        // If customer paid via cash, reflect in the active cash register shift
        if (paymentMode === 'Cash') {
            const shifts = db.get('cashShifts');
            const activeShift = shifts.find((s) => s.tenantId === tenantId && s.status === 'Open');
            if (activeShift) {
                activeShift.cashSales = Number((activeShift.cashSales + amount).toFixed(2));
                activeShift.expectedClosingCash = Number((activeShift.openingCash + activeShift.cashSales - activeShift.cashExpenses).toFixed(2));
                db.set('cashShifts', shifts);
            }
        }
        return this.updateCustomer(tenantId, id, { dueAmount: newDue });
    }
    static getCustomerLedger(tenantId, id) {
        const customer = this.getCustomerById(tenantId, id);
        const bills = db
            .get('bills')
            .filter((b) => (tenantId === 'ALL' || b.tenantId === tenantId) && b.customerId === customer.id);
        const salesOrders = db
            .get('salesOrders')
            .filter((so) => (tenantId === 'ALL' || so.tenantId === tenantId) && so.customerId === customer.id);
        const deliveryChallans = db
            .get('deliveryChallans')
            .filter((dc) => (tenantId === 'ALL' || dc.tenantId === tenantId) && dc.customerId === customer.id);
        const contraOffsets = db
            .get('contraOffsets')
            .filter((co) => (tenantId === 'ALL' || co.tenantId === tenantId) && co.customerId === customer.id);
        const totalBilled = Number(bills.reduce((sum, b) => sum + (b.total || 0), 0).toFixed(2));
        const totalPaid = Number(bills.reduce((sum, b) => sum + (b.paid || 0), 0).toFixed(2));
        const totalContraSettled = Number(contraOffsets.reduce((sum, co) => sum + (co.offsetAmount || 0), 0).toFixed(2));
        return {
            customer,
            summary: {
                currentDueAmount: customer.dueAmount,
                creditLimit: customer.creditLimit || 0,
                totalBilled,
                totalPaid,
                totalContraSettled,
                totalOrdersCount: salesOrders.length,
                totalChallansCount: deliveryChallans.length,
                totalInvoicesCount: bills.length,
            },
            bills,
            salesOrders,
            deliveryChallans,
            contraOffsets,
        };
    }
    static deleteCustomer(tenantId, id) {
        const customers = db.get('customers');
        const filtered = customers.filter((c) => !((tenantId === 'ALL' || c.tenantId === tenantId) && c.id === id));
        if (filtered.length === customers.length) {
            throw new AppError(`Customer with ID '${id}' not found.`, 404);
        }
        db.set('customers', filtered);
        PostgresSync.deleteCustomer(id, tenantId);
        return { success: true, message: `Customer ${id} deleted.` };
    }
}
