import {
  User,
  RoleRecord,
  BranchRecord,
  ClientTenant,
  SoftwareLicenseSale,
  PlatformIntegrationSettings,
  ShopSettings,
} from '../types/index.js';

// All hardcoded demo/seed records permanently removed.
// Real data is created, stored, and fetched directly from PostgreSQL.

export const SEED_BRANCHES: BranchRecord[] = [];
export const SEED_ROLES: RoleRecord[] = [];
export const SEED_USERS: User[] = [];
export const SEED_CLIENTS: ClientTenant[] = [];
export const SEED_LICENSE_SALES: SoftwareLicenseSale[] = [];

export const SEED_PLATFORM_INTEGRATIONS: PlatformIntegrationSettings = {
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

export const SEED_SHOP_SETTINGS: ShopSettings = {
  tenantId: '',
  shopName: '',
  shopNameHi: '',
  shopNameTe: '',
  tagline: '',
  phone: '',
  address: '',
  upiId: '',
  gstin: '',
  businessType: 'retail_general',
  enabledBusinessTypes: ['retail_general'],
  unlockedBusinessTypes: [],
  role: 'owner',
  theme: 'light',
  receiptType: '80mm',
  fontSizeScale: 'normal',
  highContrast: false,
  enableVoiceAssist: false,
  enableSoundEffects: true,
  userName: '',
  userEmail: '',
  userPhone: '',
  userDesignation: 'Store Owner',
  hasSelectedDomain: false,
};

export const SEED_SUPPLIERS: any[] = [];
export const SEED_CUSTOMERS: any[] = [];
export const SEED_ITEMS: any[] = [];
export const SEED_KITS: any[] = [];
export const SEED_PURCHASE_ORDERS: any[] = [];
export const SEED_VENDOR_PAYMENTS: any[] = [];
export const SEED_PURCHASE_RETURNS: any[] = [];
export const SEED_CONTRA_OFFSETS: any[] = [];
export const SEED_BILLS: any[] = [];
export const SEED_PAYMENT_REQUESTS: any[] = [];
export const SEED_SALES_ORDERS: any[] = [];
export const SEED_PACKAGES: any[] = [];
export const SEED_CHALLANS: any[] = [];
export const SEED_CASH_SHIFT: any = null;
export const SEED_CASH_EXPENSES: any[] = [];
export const SEED_STOCK_LOGS: any[] = [];
export const SEED_FESTIVALS: any[] = [];
