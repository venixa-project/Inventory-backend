const fs = require('fs');
const path = require('path');

const catalogSeedPath = 'c:/Users/koner/OneDrive/Desktop/Inventory Project/Venixa-Expo-Part1/src/data/catalogSeed.ts';
const initialSeedPath = 'c:/Users/koner/OneDrive/Desktop/Inventory Project/Inventory-backend/src/models/initialSeed.ts';

const catalogSeed = fs.readFileSync(catalogSeedPath, 'utf8');

const itemsMatch = catalogSeed.match(/export const BACKEND_ITEMS: MobileItem\[\] = (\[[\s\S]*?\]);\r?\n\r?\nexport const BACKEND_CUSTOMERS/);
const items = JSON.parse(itemsMatch[1]);

const custMatch = catalogSeed.match(/export const BACKEND_CUSTOMERS: MobileCustomer\[\] = (\[[\s\S]*?\]);\r?\n\r?\nexport const BACKEND_BILLS/);
const custs = JSON.parse(custMatch[1]);

const billsMatch = catalogSeed.match(/export const BACKEND_BILLS: MobileBill\[\] = (\[[\s\S]*?\]);\r?\n?$/);
const bills = JSON.parse(billsMatch[1]).slice(0, 15);

// Build typed items for backend
const backendItems = [];
items.forEach(it => {
  const base = {
    id: it.id,
    name: it.name,
    sku: it.sku,
    barcode: it.barcode,
    category: it.category,
    costPrice: it.costPrice,
    sellingPrice: it.sellingPrice,
    mrp: it.mrp || it.sellingPrice,
    stock: it.stock,
    unit: it.unit,
    reorderLevel: it.reorderLevel || 5,
    minStockAlert: it.minStockAlert || 5,
    rackLocation: it.rackLocation || 'Shelf 1',
    gstPercent: it.gstPercent || 0,
    subUnitsPerUnit: it.subUnitsPerUnit || 1,
    subUnitFactor: it.subUnitFactor || 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  backendItems.push({ ...base, tenantId: 'CLI-1001' });
  backendItems.push({ ...base, id: it.id + '-p2', tenantId: 'TENANT-POOJA-02' });
});

// Build typed customers for backend
const backendCustomers = [];
custs.forEach(c => {
  const base = {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email || '',
    companyName: c.companyName || '',
    dueAmount: c.dueAmount || 0,
    creditLimit: c.creditLimit || 50000,
    gstin: c.gstin || '',
    location: c.location || 'Hyderabad',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  backendCustomers.push({ ...base, tenantId: 'CLI-1001' });
  backendCustomers.push({ ...base, id: c.id + '-p2', tenantId: 'TENANT-POOJA-02' });
});

// Suppliers
const baseSuppliers = [
  {
    id: 'sup-1',
    contact: 'Rajesh Kumar',
    company: 'Sri Balaji Samagri Traders',
    phone: '9876543210',
    gstin: '36AAAAA0000A1Z5',
    email: 'balaji.traders@pooja.com',
    city: 'Hyderabad',
    category: 'Camphor & Incense',
    address: 'Shop 12, Begum Bazaar, Hyderabad',
    country: 'India',
    bank: 'State Bank of India',
    account: '30981273910',
    ifsc: 'SBIN0001234',
    upi: 'balaji@sbi',
    terms: 'Net 30 Days',
    credit: '50000',
    status: 'Active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'sup-2',
    contact: 'Sunil Rao',
    company: 'Vedic Aromatics Pvt Ltd',
    phone: '9848012345',
    gstin: '36BBBBB1111B2Z6',
    email: 'info@vedicaromatics.in',
    city: 'Bangalore',
    category: 'Sacred Oils & Ghee',
    address: 'Plot 45, Peenya Industrial Area, Bangalore',
    country: 'India',
    bank: 'HDFC Bank',
    account: '50200012345678',
    ifsc: 'HDFC0000123',
    upi: 'vedic@hdfc',
    terms: 'Net 15 Days',
    credit: '75000',
    status: 'Active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

const suppliers = [
  ...baseSuppliers.map(s => ({ ...s, tenantId: 'CLI-1001' })),
  ...baseSuppliers.map(s => ({ ...s, id: s.id + '-p2', tenantId: 'TENANT-POOJA-02' }))
];

// Sales orders
const baseOrders = [
  {
    id: 'so-2026-001',
    orderNumber: 'SO-2026-001',
    customerId: 'cust-1',
    customerName: 'Rajesh Sharma',
    customerPhone: '+91 98765 43210',
    date: '2026-11-20',
    amount: 14500,
    category: 'Pooja Essentials & Samagri',
    status: 'Confirmed',
    lines: [
      { itemId: 'item-1794391262877-1-zvsc', name: 'Pure Bhimseni Camphor 100g Box', qty: 50, rate: 120, total: 6000 }
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'so-2026-002',
    orderNumber: 'SO-2026-002',
    customerId: 'cust-2',
    customerName: 'Sri Venkateswara Temple Trust',
    customerPhone: '+91 98480 98765',
    date: '2026-11-22',
    amount: 28400,
    category: 'Temple Essentials',
    status: 'Packed',
    lines: [
      { itemId: 'item-1794391262878-13-93qy', name: 'Long Cotton Wicks (Lambi Batti) Pack 100', qty: 200, rate: 35, total: 7000 }
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

const orders = [
  ...baseOrders.map(o => ({ ...o, tenantId: 'CLI-1001' })),
  ...baseOrders.map(o => ({ ...o, id: o.id + '-p2', tenantId: 'TENANT-POOJA-02' }))
];

// Delivery challans
const baseChallans = [
  {
    id: 'dc-2026-001',
    challanNumber: 'DC-2026-001',
    soId: 'so-2026-001',
    soNumber: 'SO-2026-001',
    customerName: 'Rajesh Sharma',
    customerPhone: '+91 98765 43210',
    dispatchDate: '2026-11-21',
    vehicleNumber: 'TS 09 UB 4821',
    transporterName: 'Express Logistics Courier',
    status: 'In Transit / Open',
    lines: [
      { itemId: 'item-1794391262877-1-zvsc', name: 'Pure Bhimseni Camphor 100g Box', qty: 50 }
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

const challans = [
  ...baseChallans.map(c => ({ ...c, tenantId: 'CLI-1001' })),
  ...baseChallans.map(c => ({ ...c, id: c.id + '-p2', tenantId: 'TENANT-POOJA-02' }))
];

// Packages
const basePkgs = [
  {
    id: 'pkg-2026-001',
    packageNumber: 'PKG-2026-001',
    soId: 'so-2026-002',
    soNumber: 'SO-2026-002',
    customerName: 'Sri Venkateswara Temple Trust',
    carrier: 'Express Logistics Courier',
    trackingNumber: 'TRK-982341',
    status: 'packed',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

const pkgs = [
  ...basePkgs.map(p => ({ ...p, tenantId: 'CLI-1001' })),
  ...basePkgs.map(p => ({ ...p, id: p.id + '-p2', tenantId: 'TENANT-POOJA-02' }))
];

const allBills = [
  ...bills.map(b => ({ ...b, tenantId: 'CLI-1001' })),
  ...bills.map(b => ({ ...b, id: b.id + '-p2', tenantId: 'TENANT-POOJA-02' }))
];

const paymentRequests = [
  {
    id: 'req-pos-261119-006',
    orderNumber: '#POS-261119-006',
    amount: 126,
    subtotal: 120,
    tax: 6,
    userId: 'cust-rajesh',
    userName: 'Rajesh kumar',
    userPhone: '8782778391',
    userRole: 'Customer',
    senderName: 'Rajesh kumar',
    vpa: 'rajesh@upi',
    payeeName: 'Ram Store Pooja Inventory',
    createdAt: '2026-11-27T13:55:00.000Z',
    status: 'Pending',
    items: [
      { id: 'item-1', name: 'Pure Bhimseni Camphor 100g Box', quantity: 1, unitPrice: 70, totalPrice: 70 },
      { id: 'item-2', name: 'Handmade Rose Agarbatti 250g', quantity: 1, unitPrice: 56, totalPrice: 56 }
    ],
    tenantId: 'TENANT-POOJA-02'
  },
  {
    id: 'req-pos-261119-006-cli',
    orderNumber: '#POS-261119-006',
    amount: 126,
    subtotal: 120,
    tax: 6,
    userId: 'cust-rajesh',
    userName: 'Rajesh kumar',
    userPhone: '8782778391',
    userRole: 'Customer',
    senderName: 'Rajesh kumar',
    vpa: 'rajesh@upi',
    payeeName: 'Ram Store Pooja Inventory',
    createdAt: '2026-11-27T13:55:00.000Z',
    status: 'Pending',
    items: [
      { id: 'item-1', name: 'Pure Bhimseni Camphor 100g Box', quantity: 1, unitPrice: 70, totalPrice: 70 },
      { id: 'item-2', name: 'Handmade Rose Agarbatti 250g', quantity: 1, unitPrice: 56, totalPrice: 56 }
    ],
    tenantId: 'CLI-1001'
  }
];

// Format initialSeed.ts update
let code = fs.readFileSync(initialSeedPath, 'utf8');

const marker = '// ============================================================================';
const section6Index = code.indexOf('// 6. ALL OPERATIONAL COLLECTIONS');
if (section6Index === -1) {
  console.error('Section 6 not found in initialSeed.ts');
  process.exit(1);
}

const headerPart = code.substring(0, code.lastIndexOf(marker, section6Index));

const replacement = `// ============================================================================
// 6. ALL OPERATIONAL COLLECTIONS (SYNCED FOR LIVE REST API)
// ============================================================================
export const SEED_SUPPLIERS: any[] = ${JSON.stringify(suppliers, null, 2)};
export const SEED_CUSTOMERS: any[] = ${JSON.stringify(backendCustomers, null, 2)};
export const SEED_ITEMS: any[] = ${JSON.stringify(backendItems, null, 2)};
export const SEED_KITS: any[] = [];
export const SEED_PURCHASE_ORDERS: any[] = [];
export const SEED_VENDOR_PAYMENTS: any[] = [];
export const SEED_PURCHASE_RETURNS: any[] = [];
export const SEED_CONTRA_OFFSETS: any[] = [];
export const SEED_BILLS: any[] = ${JSON.stringify(allBills, null, 2)};
export const SEED_PAYMENT_REQUESTS: any[] = ${JSON.stringify(paymentRequests, null, 2)};
export const SEED_SALES_ORDERS: any[] = ${JSON.stringify(orders, null, 2)};
export const SEED_PACKAGES: any[] = ${JSON.stringify(pkgs, null, 2)};
export const SEED_CHALLANS: any[] = ${JSON.stringify(challans, null, 2)};
export const SEED_CASH_SHIFT: any = null;
export const SEED_CASH_EXPENSES: any[] = [];
export const SEED_STOCK_LOGS: any[] = [];
export const SEED_FESTIVALS: any[] = [];
`;

fs.writeFileSync(initialSeedPath, headerPart + replacement, 'utf8');
console.log('Successfully updated initialSeed.ts with all backend data!');
