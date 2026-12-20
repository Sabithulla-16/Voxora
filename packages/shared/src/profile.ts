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
