import { extractVoxoraDigits } from './numberRules';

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
