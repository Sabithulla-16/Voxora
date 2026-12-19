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
export declare const DEFAULT_RESERVED_PREFIXES: readonly string[];
/**
 * Strips formatting and the supported +91 / 91 country-code prefix to return
 * the 10 local subscriber digits. Other country-code lengths are preserved so
 * validation rejects them instead of silently changing the entered identity.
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
//# sourceMappingURL=numberRules.d.ts.map