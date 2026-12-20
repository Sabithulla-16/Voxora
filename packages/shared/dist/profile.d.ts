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
//# sourceMappingURL=profile.d.ts.map