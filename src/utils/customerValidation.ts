export interface CustomerValidationResult {
  isValid: boolean;
  message: string;
}

const ALPHA_ONLY_NAME = /^[a-zA-Z\u00C0-\u024F\u0900-\u097F\s]+$/;
const HAS_LETTER = /[a-zA-Z\u00C0-\u024F\u0900-\u097F]/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INDIAN_GSTIN_REGEX = /^(0[1-9]|[12][0-9]|3[0-8])[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function validateCustomerName(name: string): CustomerValidationResult {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    return { isValid: false, message: 'Customer name is required.' };
  }
  if (trimmed.length < 2) {
    return { isValid: false, message: 'Customer name must be at least 2 characters.' };
  }
  if (trimmed.length > 100) {
    return { isValid: false, message: 'Customer name must not exceed 100 characters.' };
  }
  if (!HAS_LETTER.test(trimmed) || !ALPHA_ONLY_NAME.test(trimmed)) {
    return { isValid: false, message: 'Customer name must contain only alphabets.' };
  }
  return { isValid: true, message: '' };
}

export function validateCustomerPhone(phone: string): CustomerValidationResult {
  const raw = (phone || '').trim();
  if (!raw) {
    return { isValid: false, message: 'Mobile number is required.' };
  }
  if (!/^\d{10}$/.test(raw) || /^(\d)\1+$/.test(raw)) {
    return { isValid: false, message: 'Mobile number must be exactly 10 digits.' };
  }
  return { isValid: true, message: '' };
}

export function validateCustomerEmail(email: string): CustomerValidationResult {
  const trimmed = (email || '').trim();
  if (!trimmed) {
    return { isValid: true, message: '' };
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return { isValid: false, message: 'Enter a valid email address (e.g. name@domain.com).' };
  }
  return { isValid: true, message: '' };
}

export function validateCustomerGstin(gstin: string): CustomerValidationResult {
  const trimmed = (gstin || '').trim().toUpperCase();
  if (!trimmed || trimmed === '-') {
    return { isValid: true, message: '' };
  }
  if (!INDIAN_GSTIN_REGEX.test(trimmed)) {
    return {
      isValid: false,
      message: 'Invalid GSTIN. Expected 15-char format like 29AAACH7409R1ZX (State 01-38 + PAN + Entity + Z + Checksum).',
    };
  }
  return { isValid: true, message: '' };
}

export function validateCustomerPincode(pincode: string): CustomerValidationResult {
  const trimmed = (pincode || '').trim();
  if (!trimmed) {
    return { isValid: true, message: '' };
  }
  if (!/^\d{6}$/.test(trimmed)) {
    return { isValid: false, message: 'Pincode must be exactly 6 digits.' };
  }
  return { isValid: true, message: '' };
}
