/**
 * Shared Voxora Number Formatting & Validation Rules
 * Used symmetrically across App (React Native/Expo) and Backend (Fastify/Node.js).
 */

export interface NumberValidationOptions {
  /**
   * Additional or custom reserved prefixes to reject (e.g. ['000', '911', '112']).
   * Matching is done against the first digits of the 10-digit number.
   */
  reservedPrefixes?: string[];
}

/**
 * Standard default reserved prefixes (emergency numbers, telecommunication service codes).
 * Configurable via NumberValidationOptions.
 */
export const DEFAULT_RESERVED_PREFIXES: readonly string[] = [
  '000',
  '112',
  '911',
  '999',
  '100',
  '101',
  '102',
  '108',
  '00',
];

/**
 * Strips formatting and the supported +91 / 91 country-code prefix to return
 * the 10 local subscriber digits. Other country-code lengths are preserved so
 * validation rejects them instead of silently changing the entered identity.
 */
export function extractVoxoraDigits(input: string): string {
  if (!input) return '';
  const digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

/**
 * Formats a 10-digit string with spacing for app input & visual display:
 * '8400123456' -> '8400 123 456'
 */
export function formatVoxoraNumber(input: string): string {
  const digits = extractVoxoraDigits(input);
  if (digits.length <= 4) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 10)}`;
}

/**
 * Formats digits into the canonical database and API storage format:
 * '8400123456' -> '+91 8400 123456'
 */
export function toCanonicalVoxoraNumber(input: string): string {
  const digits = extractVoxoraDigits(input);
  if (digits.length !== 10) {
    throw new Error(`Cannot canonicalize invalid Voxora number digits: "${input}"`);
  }
  return `+91 ${digits.slice(0, 4)} ${digits.slice(4)}`;
}

export interface NumberValidationResult {
  valid: boolean;
  error?: string;
  digits?: string;
  canonical?: string;
  formatted?: string;
}

/**
 * Validates a Voxora number candidate against format, unusable digit sequences,
 * and reserved prefix lists. All number validation rules are unified in this function.
 */
export function validateVoxoraNumber(
  input: string,
  options: NumberValidationOptions = {}
): NumberValidationResult {
  if (!input || typeof input !== 'string') {
    return {
      valid: false,
      error: 'Voxora number is required',
    };
  }

  const digits = extractVoxoraDigits(input);

  // Rule 1: Length check (Must be exactly 10 digits)
  if (digits.length !== 10) {
    return {
      valid: false,
      error: 'Voxora number must contain exactly 10 digits',
      digits,
    };
  }

  // Rule 2: Reject obviously unusable numbers (all identical digits, e.g. 0000000000, 1111111111, ..., 9999999999)
  if (/^(\d)\1{9}$/.test(digits)) {
    return {
      valid: false,
      error: 'Numbers with all identical digits are unusable',
      digits,
    };
  }

  // Rule 3: Reject reserved prefixes (emergency numbers / special prefixes)
  const reserved = options.reservedPrefixes || DEFAULT_RESERVED_PREFIXES;
  for (const prefix of reserved) {
    if (digits.startsWith(prefix)) {
      return {
        valid: false,
        error: `Number cannot begin with reserved prefix "${prefix}"`,
        digits,
      };
    }
  }

  return {
    valid: true,
    digits,
    canonical: toCanonicalVoxoraNumber(digits),
    formatted: formatVoxoraNumber(digits),
  };
}
