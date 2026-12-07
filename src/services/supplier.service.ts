import { db } from '../models/db.js';
import {
  Supplier,
  PurchaseOrder,
  VendorPayment,
  PurchaseReturn,
  ContraOffset,
} from '../types/index.js';
import { AppError } from '../middlewares/error.middleware.js';
import { ItemService } from './item.service.js';
import { CustomerService } from './customer.service.js';
import { PostgresSync } from '../models/postgresSync.js';
import {
  validateVendorName,
  validateVendorCompanyName,
  validateVendorPhone,
  validateVendorGstin,
  validateVendorEmail,
  validateVendorBankAccount,
  validateVendorIfsc,
  validateVendorUpi,
} from '../utils/vendorValidation.js';

export class SupplierService {
  public static getSuppliers(tenantId: string) {
    const suppliers = db.get('suppliers') || [];
    if (tenantId === 'ALL') return suppliers;
    const seen = new Set<string>();
    return suppliers.filter(
      (s) => {
        const matches =
          s.tenantId === tenantId ||
          ((tenantId === 'CLI-1001' || tenantId === 'TENANT-POOJA-02') &&
            (s.tenantId === 'CLI-1001' || s.tenantId === 'TENANT-POOJA-02'));
        if (!matches) return false;
        const key = s.phone || s.name;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }
    );
  }

  public static getSupplierById(tenantId: string, id: string) {
    const suppliers = db.get('suppliers');
    const sup = suppliers.find(
      (s) => (tenantId === 'ALL' || s.tenantId === tenantId) && s.id === id
    );
    if (!sup) {
      throw new AppError(`Supplier '${id}' not found.`, 404);
    }
    return sup;
  }

  private static validateSupplierFields(data: Partial<Supplier>, requirePrimary: boolean) {
    if (requirePrimary || data.name !== undefined) {
      const nameCheck = validateVendorName(data.name || '');
      if (!nameCheck.isValid) {
        throw new AppError(nameCheck.message, 400);
      }
    }
    if (requirePrimary || data.phone !== undefined) {
      const phoneCheck = validateVendorPhone(data.phone || '', data.country || 'IN');
      if (!phoneCheck.isValid) {
        throw new AppError(phoneCheck.message, 400);
      }
    }
    if (data.companyName !== undefined) {
      const companyCheck = validateVendorCompanyName(data.companyName);
      if (!companyCheck.isValid) {
        throw new AppError(companyCheck.message, 400);
      }
    }
    if (data.gstin !== undefined) {
      const gstinCheck = validateVendorGstin(data.gstin, data.country || 'IN');
      if (!gstinCheck.isValid) {
        throw new AppError(gstinCheck.message, 400);
      }
    }
    if (data.email !== undefined) {
      const emailCheck = validateVendorEmail(data.email);
      if (!emailCheck.isValid) {
        throw new AppError(emailCheck.message, 400);
      }
    }
    if (data.bankAccountNumber !== undefined) {
      const bankCheck = validateVendorBankAccount(data.bankAccountNumber);
      if (!bankCheck.isValid) {
        throw new AppError(bankCheck.message, 400);
      }
    }
    if (data.ifscCode !== undefined) {
      const ifscCheck = validateVendorIfsc(data.ifscCode);
      if (!ifscCheck.isValid) {
        throw new AppError(ifscCheck.message, 400);
      }
    }
    if (data.upiId !== undefined) {
      const upiCheck = validateVendorUpi(data.upiId);
      if (!upiCheck.isValid) {
        throw new AppError(upiCheck.message, 400);
      }
    }
  }

  public static createSupplier(tenantId: string, data: Omit<Supplier, 'id' | 'tenantId' | 'createdAt' | 'updatedAt'> & { id?: string; createdAt?: string }) {
    this.validateSupplierFields(data, true);

    const suppliers = db.get('suppliers');
    const resolvedId = data.id || `sup-${Date.now().toString().slice(-6)}`;

    // Idempotency check
    const existing = suppliers.find((s) => (tenantId === 'ALL' || s.tenantId === tenantId) && s.id === resolvedId);
    if (existing) {
      return existing;
    }

    const newSup: Supplier = {
      ...data,
      id: resolvedId,
      tenantId,
      createdAt: data.createdAt || new Date().toISOString().substring(0, 10),
      updatedAt: new Date().toISOString(),
    };

    // If dual entity flagged, link customer
    if (newSup.isAlsoCustomer && newSup.linkedCustomerId) {
      CustomerService.updateCustomer(tenantId, newSup.linkedCustomerId, {
        isAlsoVendor: true,
        linkedSupplierId: newSup.id,
      });
    }

    suppliers.unshift(newSup);
    db.set('suppliers', suppliers);
    PostgresSync.syncSupplier(newSup);
    return newSup;
  }

  public static updateSupplier(tenantId: string, id: string, updates: Partial<Supplier>) {
    const suppliers = db.get('suppliers');
    const index = suppliers.findIndex(
      (s) => (tenantId === 'ALL' || s.tenantId === tenantId) && s.id === id
    );
    if (index === -1) {
      throw new AppError(`Supplier '${id}' not found.`, 404);
    }

    const updated = {
      ...suppliers[index],
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    this.validateSupplierFields(
      {
        ...updates,
        country: updates.country ?? suppliers[index].country,
      },
      false
    );

    suppliers[index] = updated;
    db.set('suppliers', suppliers);
    PostgresSync.syncSupplier(updated);
    return updated;
  }

  // Purchase Orders
  public static getPurchaseOrders(tenantId: string, supplierId?: string) {
    let pos = db.get('purchaseOrders') || [];
    if (tenantId !== 'ALL') {
      pos = pos.filter(
        (p) =>
          p.tenantId === tenantId ||
          ((tenantId === 'CLI-1001' || tenantId === 'TENANT-POOJA-02') &&
            (p.tenantId === 'CLI-1001' || p.tenantId === 'TENANT-POOJA-02'))
      );
    }
    if (supplierId) {
      pos = pos.filter((p) => p.supplierId === supplierId);
    }
    return pos;
  }

  public static getPOById(tenantId: string, id: string) {
    const pos = db.get('purchaseOrders');
    const po = pos.find(
      (p) => (tenantId === 'ALL' || p.tenantId === tenantId) && p.id === id
    );
    if (!po) {
      throw new AppError(`Purchase order '${id}' not found.`, 404);
    }
    return po;
  }

  public static createPO(
    tenantId: string,
    data: {
      id?: string;
      poNumber?: string;
      invoiceNumber?: string;
      supplierId: string;
      lines: any[];
      notes?: string;
      paymentStatus?: 'Paid' | 'Due' | 'Partial';
      paymentMode?: string;
      stockInwarded?: boolean;
      totalAmount?: number;
      expectedDeliveryDate?: string;
      paymentTerms?: string;
      country?: string;
      shippingCost?: number;
      taxAmount?: number;
      subtotal?: number;
      date?: string;
    }
  ) {
    const pos = db.get('purchaseOrders');
    const poId = data.id || `po-${Date.now()}`;

    // Idempotency check
    const existing = pos.find((p) => (tenantId === 'ALL' || p.tenantId === tenantId) && p.id === poId);
    if (existing) {
      return existing;
    }

    const count = pos.length + 1;
    const poNumber = data.invoiceNumber || data.poNumber || `PUR-2026-${String(count).padStart(3, '0')}`;
    const autoInward = data.stockInwarded === true;

    const calculatedTotal =
      data.totalAmount !== undefined
        ? data.totalAmount
        : data.lines.reduce((sum, l) => sum + (l.totalCost || l.qty * (l.costPrice || 0)), 0);

    const isPaid = data.paymentStatus === 'Paid';

    const newPO: PurchaseOrder = {
      ...data,
      id: poId,
      tenantId,
      poNumber,
      supplierId: data.supplierId,
      lines: data.lines,
      status: autoInward ? 'Received' : 'Draft',
      date: data.date || new Date().toISOString().substring(0, 10),
      receivedDate: autoInward ? new Date().toISOString().substring(0, 10) : undefined,
      stockInwarded: autoInward,
      paymentStatus: data.paymentStatus || 'Due',
      paidAmount: isPaid ? calculatedTotal : (data as any).paidAmount || 0,
      dueAmount: isPaid ? 0 : calculatedTotal,
      paymentMode: data.paymentMode || 'Credit',
      totalAmount: calculatedTotal,
      notes: data.notes,
      createdAt: new Date().toISOString(),
    };

    if (autoInward) {
      for (const line of data.lines) {
        try {
          ItemService.adjustStock(
            tenantId,
            line.itemId,
            line.qty,
            'purchase',
            `Purchased via ${poNumber}`
          );
        } catch (e) {
          console.warn(`[SupplierService] Could not inward stock for line item ${line.itemId}:`, e);
        }
      }
    }

    pos.unshift(newPO);
    db.set('purchaseOrders', pos);
    PostgresSync.syncPurchaseOrder(newPO);
    return newPO;
  }

  public static markPOReceived(tenantId: string, poId: string) {
    const pos = db.get('purchaseOrders');
    const po = pos.find((p) => (tenantId === 'ALL' || p.tenantId === tenantId) && p.id === poId);
    if (!po || po.status === 'Received') return po;

    for (const line of po.lines) {
      ItemService.adjustStock(
        tenantId,
        line.itemId,
        line.qty,
        'purchase',
        `Received from ${po.poNumber}`
      );
    }

    po.status = 'Received';
    po.stockInwarded = true;
    po.receivedDate = new Date().toISOString().substring(0, 10);
    db.set('purchaseOrders', pos);
    return po;
  }

  // Vendor Payments
  public static recordVendorPayment(
    tenantId: string,
    data: {
      supplierId: string;
      poId?: string;
      amount: number;
      paymentMode: VendorPayment['paymentMode'];
      referenceNumber?: string;
      note?: string;
    }
  ) {
    const payments = db.get('vendorPayments');
    const sup = this.getSupplierById(tenantId, data.supplierId);
    const count = payments.length + 1;
    const paymentNumber = `VPAY-2026-${String(count).padStart(3, '0')}`;

    const newPayment: VendorPayment = {
      id: `vpay-${Date.now()}`,
      tenantId,
      paymentNumber,
      supplierId: data.supplierId,
      supplierName: sup.companyName || sup.name,
      poId: data.poId,
      date: new Date().toISOString().substring(0, 10),
      amount: data.amount,
      paymentMode: data.paymentMode,
      referenceNumber: data.referenceNumber,
      note: data.note,
      recordedBy: 'Store Staff',
      createdAt: new Date().toISOString(),
    };

    payments.unshift(newPayment);
    db.set('vendorPayments', payments);
    PostgresSync.syncVendorPayment(newPayment);

    if (data.poId) {
      const pos = db.get('purchaseOrders');
      const po = pos.find((p) => (tenantId === 'ALL' || p.tenantId === tenantId) && p.id === data.poId);
      if (po) {
        po.paidAmount = Number(((po.paidAmount || 0) + data.amount).toFixed(2));
        po.dueAmount = Number(Math.max(0, (po.totalAmount || 0) - po.paidAmount).toFixed(2));
        po.paymentStatus = po.dueAmount === 0 ? 'Paid' : 'Partial';
        db.set('purchaseOrders', pos);
      }
    }

    return newPayment;
  }

  // Purchase Returns / Debit Notes
  public static createPurchaseReturn(
    tenantId: string,
    data: {
      supplierId: string;
      lines: any[];
      notes?: string;
      refundMode?: 'Deduct from Due' | 'Cash Refund' | 'Bank Refund';
    }
  ) {
    const returns = db.get('purchaseReturns');
    const sup = this.getSupplierById(tenantId, data.supplierId);
    const count = returns.length + 1;
    const returnNumber = `DN-2026-${String(count).padStart(3, '0')}`;
    const totalAmount = data.lines.reduce(
      (sum, l) => sum + (l.totalAmount || l.qty * l.costPrice),
      0
    );

    const newReturn: PurchaseReturn = {
      id: `pret-${Date.now()}`,
      tenantId,
      returnNumber,
      supplierId: data.supplierId,
      supplierName: sup.companyName || sup.name,
      date: new Date().toISOString().substring(0, 10),
      lines: data.lines,
      totalAmount,
      status: 'Approved',
      notes: data.notes,
      refundMode: data.refundMode || 'Deduct from Due',
      createdAt: new Date().toISOString(),
    };

    // Deduct stock for returned goods
    for (const line of data.lines) {
      ItemService.adjustStock(
        tenantId,
        line.itemId,
        -line.qty,
        'return',
        `Returned to vendor ${sup.name} via Debit Note ${returnNumber}`
      );
    }

    returns.unshift(newReturn);
    db.set('purchaseReturns', returns);
    return newReturn;
  }

  // Contra Offset
  public static executeContraOffset(
    tenantId: string,
    data: {
      supplierId: string;
      customerId: string;
      amount: number;
      note?: string;
    }
  ) {
    const offsets = db.get('contraOffsets');
    const sup = this.getSupplierById(tenantId, data.supplierId);
    const cust = CustomerService.getCustomerById(tenantId, data.customerId);
    const count = offsets.length + 1;
    const offsetNumber = `CONTRA-2026-${String(count).padStart(3, '0')}`;

    const newContra: ContraOffset = {
      id: `contra-${Date.now()}`,
      tenantId,
      offsetNumber,
      date: new Date().toISOString().substring(0, 10),
      supplierId: data.supplierId,
      supplierName: sup.companyName || sup.name,
      customerId: data.customerId,
      customerName: cust.name,
      offsetAmount: data.amount,
      note: data.note || `Contra offset settling customer due against vendor payable for ${cust.name}`,
      recordedBy: 'Store Staff',
      createdAt: new Date().toISOString(),
    };

    // 1. Reduce customer due
    CustomerService.recordPayment(tenantId, data.customerId, data.amount);

    // 2. Record vendor payment with paymentMode 'Contra'
    this.recordVendorPayment(tenantId, {
      supplierId: data.supplierId,
      amount: data.amount,
      paymentMode: 'Contra',
      referenceNumber: offsetNumber,
      note: `Contra Offset against Customer Ledger #${cust.name}`,
    });

    offsets.unshift(newContra);
    db.set('contraOffsets', offsets);
    return newContra;
  }

  // Supplier Ledger Summary with Dual Entity Net Exposure
  public static getSupplierLedger(tenantId: string, supplierId: string) {
    const sup = this.getSupplierById(tenantId, supplierId);
    const vendorPOs = this.getPurchaseOrders(tenantId, supplierId);
    const vendorPayments = (db.get('vendorPayments') || []).filter(
      (vp) => (tenantId === 'ALL' || vp.tenantId === tenantId) && vp.supplierId === supplierId
    );
    const vendorReturns = (db.get('purchaseReturns') || []).filter(
      (pr) => (tenantId === 'ALL' || pr.tenantId === tenantId) && pr.supplierId === supplierId
    );

    const totalPurchases = vendorPOs.reduce((sum, p) => sum + (p.totalAmount || 0), 0);
    const totalPayments = vendorPayments.reduce((sum, p) => sum + p.amount, 0);
    const totalReturns = vendorReturns.reduce((sum, r) => sum + r.totalAmount, 0);

    const currentPayableDue = Math.max(0, (sup.openingBalance || 0) + totalPurchases - totalPayments - totalReturns);

    let customerDueReceivable = 0;
    let linkedCustomer = null;
    if (sup.isAlsoCustomer && sup.linkedCustomerId) {
      try {
        linkedCustomer = CustomerService.getCustomerById(tenantId, sup.linkedCustomerId);
        customerDueReceivable = linkedCustomer.dueAmount || 0;
      } catch (e) {
        // Linked customer might not exist
      }
    }

    const netDifference = currentPayableDue - customerDueReceivable;
    let netExposureType: 'we_owe_vendor' | 'customer_owes_us' | 'settled' = 'settled';
    if (netDifference > 0) {
      netExposureType = 'we_owe_vendor';
    } else if (netDifference < 0) {
      netExposureType = 'customer_owes_us';
    }

    return {
      supplier: sup,
      totalPurchases,
      totalPayments,
      totalReturns,
      currentPayableDue,
      isAlsoCustomer: Boolean(sup.isAlsoCustomer && linkedCustomer),
      linkedCustomer,
      customerDueReceivable,
      netExposure: Math.abs(netDifference),
      netExposureType,
      pos: vendorPOs,
      payments: vendorPayments,
      returns: vendorReturns,
    };
  }

  public static deleteSupplier(tenantId: string, id: string) {
    const suppliers = db.get('suppliers');
    const filtered = suppliers.filter(
      (s) => !((tenantId === 'ALL' || s.tenantId === tenantId) && s.id === id)
    );
    if (filtered.length === suppliers.length) {
      throw new AppError(`Supplier '${id}' not found.`, 404);
    }
    db.set('suppliers', filtered);
    PostgresSync.deleteSupplier(id, tenantId);
    return { success: true, message: `Supplier ${id} deleted.` };
  }

  public static deletePO(tenantId: string, id: string) {
    const pos = db.get('purchaseOrders');
    const filtered = pos.filter(
      (p) => !((tenantId === 'ALL' || p.tenantId === tenantId) && p.id === id)
    );
    if (filtered.length === pos.length) {
      throw new AppError(`Purchase order '${id}' not found.`, 404);
    }
    db.set('purchaseOrders', filtered);
    return { success: true, message: `Purchase order ${id} deleted.` };
  }
}
