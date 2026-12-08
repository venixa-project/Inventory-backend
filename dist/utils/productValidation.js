const PRODUCT_NAME_HAS_LETTER = /[a-zA-Z\u00C0-\u024F\u0900-\u097F]/;
const PRODUCT_NAME_ALLOWED = /^[a-zA-Z0-9\u00C0-\u024F\u0900-\u097F\s&\-_.,/()+':%]+$/;
const BARCODE_ALLOWED = /^[A-Za-z0-9\-_.]+$/;
export function validateProductName(name) {
    const trimmed = (name || '').trim();
    if (!trimmed) {
        return { isValid: false, message: 'Product name is required.' };
    }
    if (trimmed.length < 2) {
        return { isValid: false, message: 'Product name must be at least 2 characters.' };
    }
    if (trimmed.length > 120) {
        return { isValid: false, message: 'Product name must not exceed 120 characters.' };
    }
    if (!PRODUCT_NAME_HAS_LETTER.test(trimmed)) {
        return {
            isValid: false,
            message: 'Product name must include at least one letter (cannot be only numbers or symbols).',
        };
    }
    if (!PRODUCT_NAME_ALLOWED.test(trimmed)) {
        return {
            isValid: false,
            message: 'Product name contains invalid special characters.',
        };
    }
    return { isValid: true, message: '' };
}
export function validateProductBarcode(barcode) {
    const trimmed = (barcode || '').trim();
    if (!trimmed) {
        return { isValid: true, message: '' };
    }
    if (!BARCODE_ALLOWED.test(trimmed)) {
        return {
            isValid: false,
            message: 'Unsupported barcode format. Use EAN-13 (13 digits), UPC-A (12 digits), EAN-8 (8 digits), or Code-128 (A-Z, 0-9, -, _, .).',
        };
    }
    if (/^\d+$/.test(trimmed)) {
        if (trimmed.length === 13) {
            let sum = 0;
            for (let i = 0; i < 12; i++) {
                const d = parseInt(trimmed[i], 10);
                sum += i % 2 === 0 ? d : d * 3;
            }
            const check = (10 - (sum % 10)) % 10;
            const last = parseInt(trimmed[12], 10);
            if (check === last) {
                return { isValid: true, message: '' };
            }
            return {
                isValid: false,
                message: `Invalid EAN-13 checksum! Expected ${check}, got ${last}.`,
            };
        }
        if (trimmed.length === 12 || trimmed.length === 8) {
            return { isValid: true, message: '' };
        }
        return {
            isValid: false,
            message: 'Numeric barcodes must be 8 (EAN-8), 12 (UPC-A), or 13 (EAN-13) digits.',
        };
    }
    if (trimmed.length < 4 || trimmed.length > 32) {
        return {
            isValid: false,
            message: 'Code-128 barcode must be 4 to 32 characters.',
        };
    }
    return { isValid: true, message: '' };
}
