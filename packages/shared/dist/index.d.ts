/**
 * @voxora/shared
 * Shared validation rules, formatting, types, and constants between Voxora App and Backend.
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
export declare const DEFAULT_RESERVED_PREFIXES: readonly string[];
/**
 * Strips all formatting, spaces, and country code prefix (+91 / 91)
 * to return the 10 local subscriber digits.
 */
export declare function extractVoxoraDigits(input: string): string;
/**
 * Formats a 10-digit string with spacing for app input & visual display:
 * '8400123456' -> '8400 123 456'
 */
export declare function formatVoxoraNumber(input: string): string;
/**
 * Formats digits into the canonical database and API storage format:
 * '8400123456' -> '+91 8400 123456'
 */
export declare function toCanonicalVoxoraNumber(input: string): string;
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
export declare function validateVoxoraNumber(input: string, options?: NumberValidationOptions): NumberValidationResult;
export declare const COMMON_PASSWORDS: readonly string[];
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
export declare function validatePassword(password: string, phoneNumber?: string): PasswordValidationResult;
export declare const ALLOWED_AVATAR_COLORS: readonly ["teal", "coral", "amber", "emerald", "indigo", "violet", "rose", "sky", "slate", "blue"];
export type AvatarColorId = (typeof ALLOWED_AVATAR_COLORS)[number];
export declare const ALLOWED_AVATAR_PRESETS: readonly ["preset_1", "preset_2", "preset_3", "preset_4", "preset_5", "preset_6", "preset_7", "preset_8"];
export type AvatarPresetId = (typeof ALLOWED_AVATAR_PRESETS)[number];
export interface AvatarDescriptor {
    kind: 'initial' | 'preset' | 'photo';
    value: string;
}
export declare function isValidAvatarDescriptor(avatar: any): avatar is AvatarDescriptor;
export declare const DEFAULT_AVATAR: AvatarDescriptor;
/**
 * Sanitizes a string:
 * 1. Unicode NFC normalization
 * 2. Strip control characters (\u0000-\u001F, \u007F-\u009F)
 * 3. Strip bidirectional-override / embedding / isolate characters
 * 4. Collapse repeated whitespace
 * 5. Trim leading/trailing whitespace
 */
export declare function sanitizeText(input: string): string;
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
export declare function validateDisplayName(input: string): TextValidationResult;
/**
 * Sanitizes and validates the 'about' field:
 * - 0 to 140 characters
 * - Defaults to empty string
 */
export declare function validateAbout(input?: string | null): TextValidationResult;
//# sourceMappingURL=index.d.ts.map