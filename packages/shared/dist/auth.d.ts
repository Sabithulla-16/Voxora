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
//# sourceMappingURL=auth.d.ts.map