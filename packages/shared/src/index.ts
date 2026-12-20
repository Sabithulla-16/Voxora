/**
 * @voxora/shared
 * Shared validation rules, formatting, types, and constants between Voxora App and Backend.
 */

// ==========================================
// 1. NUMBER RULES & FORMATTING
// ==========================================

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
 * Strips all formatting, spaces, and country code prefix (+91 / 91)
 * to return the 10 local subscriber digits.
 */
export function extractVoxoraDigits(input: string): string {
  if (!input) return '';
  const digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length > 10) {
    return digits.slice(-10);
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

// ==========================================
// 2. AUTH & PASSWORD VALIDATION
// ==========================================

export const COMMON_PASSWORDS: readonly string[] = [
  'password',
  'password1',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwertyuiop',
  'qwerty123',
  'admin123',
  'iloveyou',
  'welcome1',
  'voxora123',
  'letmein1',
  'monkey12',
  'dragon12',
  'master12',
  'sunshine',
  'princess',
  'football',
  'trustno1',
];

export interface PasswordValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates a password candidate:
 * - min 8 characters, max 128
 * - reject most common passwords (bundled list)
 * - reject password equal to the phone number
 */
export function validatePassword(password: string, phoneNumber?: string): PasswordValidationResult {
  if (typeof password !== 'string') {
    return { valid: false, error: 'Password must be a string' };
  }

  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters' };
  }

  if (password.length > 128) {
    return { valid: false, error: 'Password cannot exceed 128 characters' };
  }

  const lower = password.toLowerCase().trim();
  if (COMMON_PASSWORDS.includes(lower)) {
    return { valid: false, error: 'Password is too common and easily guessed' };
  }

  if (phoneNumber) {
    const cleanPhone = phoneNumber.trim();
    const phoneDigits = extractVoxoraDigits(cleanPhone);
    const passDigits = password.replace(/\D/g, '');

    if (
      cleanPhone.length > 0 &&
      (password.trim() === cleanPhone ||
        (phoneDigits.length >= 5 && (password.trim() === phoneDigits || passDigits === phoneDigits)))
    ) {
      return { valid: false, error: 'Password cannot be equal to your phone number' };
    }
  }

  return { valid: true };
}

// ==========================================
// 3. PROFILE & AVATAR SPECIFICATIONS
// ==========================================

export const ALLOWED_AVATAR_COLORS = [
  'teal',
  'coral',
  'amber',
  'emerald',
  'indigo',
  'violet',
  'rose',
  'sky',
  'slate',
  'blue',
] as const;

export type AvatarColorId = (typeof ALLOWED_AVATAR_COLORS)[number];

export const ALLOWED_AVATAR_PRESETS = [
  'preset_1',
  'preset_2',
  'preset_3',
  'preset_4',
  'preset_5',
  'preset_6',
  'preset_7',
  'preset_8',
] as const;

export type AvatarPresetId = (typeof ALLOWED_AVATAR_PRESETS)[number];

export interface AvatarDescriptor {
  kind: 'initial' | 'preset' | 'photo';
  value: string;
}

export function isValidAvatarDescriptor(avatar: any): avatar is AvatarDescriptor {
  if (!avatar || typeof avatar !== 'object') return false;
  if (avatar.kind === 'initial') {
    return ALLOWED_AVATAR_COLORS.includes(avatar.value as AvatarColorId);
  }
  if (avatar.kind === 'preset') {
    return ALLOWED_AVATAR_PRESETS.includes(avatar.value as AvatarPresetId);
  }
  if (avatar.kind === 'photo') {
    return typeof avatar.value === 'string' && avatar.value.length > 0 && avatar.value.length <= 256;
  }
  return false;
}

export const DEFAULT_AVATAR: AvatarDescriptor = {
  kind: 'initial',
  value: 'teal',
};

/**
 * Sanitizes a string:
 * 1. Unicode NFC normalization
 * 2. Strip control characters (\u0000-\u001F, \u007F-\u009F)
 * 3. Strip bidirectional-override / embedding / isolate characters
 * 4. Collapse repeated whitespace
 * 5. Trim leading/trailing whitespace
 */
export function sanitizeText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .normalize('NFC')
    // Strip ASCII and Latin-1 control characters
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    // Strip Bidi formatting controls (LRM, RLM, LRE, RLE, PDF, LRO, RLO, LRI, RLI, FSI, PDI)
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    // Collapse repeated whitespace
    .replace(/\s+/g, ' ')
    .trim();
}

export interface TextValidationResult {
  valid: boolean;
  value: string;
  error?: string;
}

/**
 * Sanitizes and validates a display name:
 * - 1 to 40 characters (character count via code points)
 * - Required / non-empty
 */
export function validateDisplayName(input: string): TextValidationResult {
  const sanitized = sanitizeText(input);
  const charLength = Array.from(sanitized).length;

  if (charLength < 1) {
    return {
      valid: false,
      value: sanitized,
      error: 'Display name is required and cannot be empty',
    };
  }

  if (charLength > 40) {
    return {
      valid: false,
      value: sanitized,
      error: 'Display name cannot exceed 40 characters',
    };
  }

  return {
    valid: true,
    value: sanitized,
  };
}

/**
 * Sanitizes and validates the 'about' field:
 * - 0 to 140 characters
 * - Defaults to empty string
 */
export function validateAbout(input?: string | null): TextValidationResult {
  if (!input) {
    return { valid: true, value: '' };
  }

  const sanitized = sanitizeText(input);
  const charLength = Array.from(sanitized).length;

  if (charLength > 140) {
    return {
      valid: false,
      value: sanitized,
      error: 'About text cannot exceed 140 characters',
    };
  }

  return {
    valid: true,
    value: sanitized,
  };
}
