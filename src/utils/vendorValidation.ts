export interface VendorValidationResult {
  isValid: boolean;
  message: string;
}

const NAME_HAS_LETTER = /[a-zA-Z\u00C0-\u024F\u0900-\u097F]/;
const PERSON_NAME_ALLOWED = /^[a-zA-Z\u00C0-\u024F\u0900-\u097F\s]+$/;
const COMPANY_NAME_ALLOWED = /^[a-zA-Z0-9\u00C0-\u024F\u0900-\u097F\s&\-_.,'()]+$/;
const INDIAN_GSTIN_REGEX = /^(0[1-9]|[12][0-9]|3[0-8])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BANK_ACCOUNT_REGEX = /^\d{9,18}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;

export function validateVendorName(name: string): VendorValidationResult {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    return { isValid: false, message: 'Contact person name is required.' };
  }
  if (trimmed.length < 2) {
    return { isValid: false, message: 'Contact person name must be at least 2 characters.' };
  }
  if (trimmed.length > 100) {
    return { isValid: false, message: 'Contact person name must not exceed 100 characters.' };
  }
  if (/\d/.test(trimmed)) {
    return { isValid: false, message: 'Contact person name must not contain numbers.' };
  }
  if (!PERSON_NAME_ALLOWED.test(trimmed)) {
    return { isValid: false, message: 'Contact person name must contain only alphabets and spaces.' };
  }
  return { isValid: true, message: '' };
}

export function validateVendorCompanyName(company: string): VendorValidationResult {
  const trimmed = (company || '').trim();
  if (!trimmed) {
    return { isValid: true, message: '' };
  }
  if (trimmed.length < 2) {
    return { isValid: false, message: 'Company / Firm name must be at least 2 characters.' };
  }
  if (trimmed.length > 120) {
    return { isValid: false, message: 'Company / Firm name must not exceed 120 characters.' };
  }
  if (!NAME_HAS_LETTER.test(trimmed)) {
    return { isValid: false, message: 'Company / Firm name must contain at least one letter.' };
  }
  if (!COMPANY_NAME_ALLOWED.test(trimmed)) {
    return { isValid: false, message: 'Company / Firm name contains invalid special characters.' };
  }
  return { isValid: true, message: '' };
}

export function validateVendorPhone(phone: string, _country = 'IN'): VendorValidationResult {
  const raw = (phone || '').trim();
  if (!raw) {
    return { isValid: false, message: 'Mobile number is required.' };
  }

  if (!/^\d{10}$/.test(raw) || /^(\d)\1+$/.test(raw)) {
    return { isValid: false, message: 'Mobile number must be exactly 10 digits.' };
  }

  return { isValid: true, message: '' };
}

export function validateVendorGstin(gstin: string, country = 'IN'): VendorValidationResult {
  const trimmed = (gstin || '').trim().toUpperCase();
  if (!trimmed) {
    return { isValid: true, message: '' };
  }

  const isIndia = country.toUpperCase().startsWith('IN');
  if (isIndia) {
    if (!INDIAN_GSTIN_REGEX.test(trimmed)) {
      return {
        isValid: false,
        message: 'Invalid GSTIN. Expected 15-char format like 29AAACH7409R1ZX (State 01-38 + PAN + Entity + Z + Checksum).',
      };
    }
    return { isValid: true, message: '' };
  }

  if (!/^[A-Z0-9\-]{5,20}$/.test(trimmed)) {
    return { isValid: false, message: 'Tax ID must be 5 to 20 alphanumeric characters.' };
  }
  return { isValid: true, message: '' };
}

export function validateVendorEmail(email: string): VendorValidationResult {
  const trimmed = (email || '').trim();
  if (!trimmed) {
    return { isValid: true, message: '' };
  }
  if (trimmed.length > 150 || !EMAIL_REGEX.test(trimmed)) {
    return { isValid: false, message: 'Please enter a valid email.' };
  }
  return { isValid: true, message: '' };
}

export function validateVendorBankAccount(accountNumber: string): VendorValidationResult {
  const trimmed = (accountNumber || '').trim();
  if (!trimmed) {
    return { isValid: true, message: '' };
  }
  if (!BANK_ACCOUNT_REGEX.test(trimmed)) {
    return { isValid: false, message: 'Bank account number must be 9 to 18 digits (numbers only).' };
  }
  return { isValid: true, message: '' };
}

export function validateVendorIfsc(ifsc: string): VendorValidationResult {
  const trimmed = (ifsc || '').trim().toUpperCase();
  if (!trimmed) {
    return { isValid: true, message: '' };
  }
  if (!IFSC_REGEX.test(trimmed)) {
    return { isValid: false, message: 'Invalid IFSC code. Expected 11-char format like SBIN0001234.' };
  }
  return { isValid: true, message: '' };
}

export function validateVendorUpi(upi: string): VendorValidationResult {
  const trimmed = (upi || '').trim();
  if (!trimmed) {
    return { isValid: true, message: '' };
  }
  if (!UPI_REGEX.test(trimmed)) {
    return { isValid: false, message: 'Invalid UPI ID / VPA. Expected format like name@okaxis.' };
  }
  return { isValid: true, message: '' };
}
