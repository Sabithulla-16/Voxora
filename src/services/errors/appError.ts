/**
 * Unified Application Error Taxonomy and Normalizer for Voxora
 * Maps all HTTP errors, network failures, timeouts, SQLite errors, permissions,
 * and media issues into normalized AppError with human-friendly, polite messages.
 */

export type AppErrorKind =
  | 'network'
  | 'timeout'
  | 'server_waking'
  | 'rate_limited'
  | 'unauthorized'
  | 'session_revoked'
  | 'signed_in_elsewhere'
  | 'locked_out'
  | 'validation'
  | 'not_found'
  | 'conflict'
  | 'unavailable'
  | 'storage_full'
  | 'permission_denied'
  | 'media_expired'
  | 'media_too_large'
  | 'unsupported'
  | 'unknown';

export type ErrorPresentation =
  | 'inline'
  | 'toast'
  | 'dialog'
  | 'fullscreen'
  | 'session'
  | 'boundary';

export interface AppErrorOptions {
  code?: string;
  kind?: AppErrorKind;
  userMessage?: string;
  retryable?: boolean;
  status?: number;
  details?: any;
  context?: string;
}

export class AppError extends Error {
  public readonly code: string;
  public readonly kind: AppErrorKind;
  public readonly userMessage: string;
  public readonly retryable: boolean;
  public readonly status?: number;
  public readonly details?: any;
  public readonly context?: string;

  constructor(message: string, options: AppErrorOptions = {}) {
    super(message);
    this.name = 'AppError';
    this.code = options.code || 'UNKNOWN_ERROR';
    this.kind = options.kind || 'unknown';
    this.userMessage = options.userMessage || getDefaultMessageForKind(this.kind);
    this.retryable = options.retryable ?? isKindRetryable(this.kind);
    this.status = options.status;
    this.details = options.details;
    this.context = options.context;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

/**
 * Standard, polite, human messages mapping table.
 * Designed for sentence case, no exclamation marks, no technical jargon, no raw status codes.
 */
export const ERROR_MESSAGES: Record<string, string> = {
  // Network & Transport
  NETWORK_ERROR: "Couldn't reach Voxora. Check your internet connection and try again.",
  TIMEOUT: 'The request took too long to complete. Please try again.',
  SERVER_WAKING: 'Voxora server is waking up. Please wait a moment while it connects.',
  SERVER_ERROR: 'Voxora is experiencing temporary difficulties. Please try again shortly.',
  WEBSOCKET_DISCONNECTED: 'Connection interrupted. Reconnecting to Voxora...',

  // Auth & Session
  INVALID_CREDENTIALS: 'Invalid number or password. Please check your details.',
  UNAUTHORIZED: 'Your session expired. Please sign in again.',
  SESSION_REVOKED: 'Your session has ended. Please sign in again.',
  SIGNED_IN_ELSEWHERE: 'You were signed out because this number signed in on another device.',
  ACCOUNT_LOCKED: 'Too many attempts. Please wait a few minutes before trying again.',

  // Number Reservation & Registration
  NUMBER_UNAVAILABLE: "That number isn't available. Please choose another one.",
  NUMBER_TAKEN: "That number isn't available. Please choose another one.",
  RESERVATION_EXPIRED: 'Your number reservation expired. Please pick a number to continue.',
  INVALID_TOKEN: 'The number reservation token was invalid. Please select your number again.',
  MISSING_RESERVATION_TOKEN: 'Please reserve a number before completing setup.',
  DAILY_RESERVE_CAP_EXCEEDED: 'Daily reservation limit reached. Please try again tomorrow.',
  ACTIVE_RESERVATION_CAP_EXCEEDED: 'You already have an active reservation. Please proceed with setup.',

  // Validation
  WEAK_PASSWORD: 'Password must be 8 to 128 characters and cannot be a common password.',
  INVALID_DISPLAY_NAME: 'Display name must be between 1 and 40 characters.',
  INVALID_ABOUT: 'About message must be 140 characters or fewer.',
  INVALID_AVATAR: 'Invalid avatar choice. Please select an icon or color.',
  INVALID_PHONE_NUMBER: 'Please enter a valid 10-digit Voxora number.',

  // Storage & Media
  STORAGE_FULL: 'Your device storage is full. Free up space to continue receiving messages.',
  FILE_NOT_FOUND: 'The requested file could not be found on this device.',
  FILE_TOO_LARGE: 'This file is too large to send. Maximum size is 50 MB.',
  FILE_CORRUPT: "Couldn't read this file. It may be damaged or incomplete.",
  MEDIA_EXPIRED: 'This media is no longer available on Voxora servers.',
  UNSUPPORTED_MEDIA: 'This media format is currently not supported.',
  UPLOAD_FAILED: 'Could not upload file. Check your connection and try again.',
  DOWNLOAD_FAILED: 'Could not download file. Tap to retry.',

  // Permissions
  CAMERA_PERMISSION_DENIED: 'Camera access is required to take photos. You can enable it in device settings.',
  MICROPHONE_PERMISSION_DENIED: 'Microphone access is required to record voice messages. You can enable it in device settings.',
  GALLERY_PERMISSION_DENIED: 'Photo library access is required to share pictures. You can enable it in device settings.',
  NOTIFICATION_PERMISSION_DENIED: 'Notifications are turned off. Enable them in settings to receive message alerts.',

  // General & Contacts
  NOT_FOUND: 'The requested item could not be found.',
  CONTACT_ALREADY_EXISTS: 'This contact is already in your contacts list.',
  ALREADY_BLOCKED: 'This contact is already blocked.',
  CALL_UNAVAILABLE: "Calling isn't available at this moment. Please send a message instead.",
  ACTION_FAILED: 'The action could not be completed. Please try again.',
  UNKNOWN_ERROR: 'Something unexpected happened. Please try again.',
};

function isKindRetryable(kind: AppErrorKind): boolean {
  switch (kind) {
    case 'network':
    case 'timeout':
    case 'server_waking':
    case 'unavailable':
      return true;
    default:
      return false;
  }
}

function getDefaultMessageForKind(kind: AppErrorKind): string {
  switch (kind) {
    case 'network':
      return ERROR_MESSAGES.NETWORK_ERROR;
    case 'timeout':
      return ERROR_MESSAGES.TIMEOUT;
    case 'server_waking':
      return ERROR_MESSAGES.SERVER_WAKING;
    case 'rate_limited':
    case 'locked_out':
      return ERROR_MESSAGES.ACCOUNT_LOCKED;
    case 'unauthorized':
    case 'session_revoked':
      return ERROR_MESSAGES.SESSION_REVOKED;
    case 'signed_in_elsewhere':
      return ERROR_MESSAGES.SIGNED_IN_ELSEWHERE;
    case 'validation':
      return ERROR_MESSAGES.WEAK_PASSWORD;
    case 'not_found':
      return ERROR_MESSAGES.NOT_FOUND;
    case 'conflict':
    case 'unavailable':
      return ERROR_MESSAGES.NUMBER_UNAVAILABLE;
    case 'storage_full':
      return ERROR_MESSAGES.STORAGE_FULL;
    case 'permission_denied':
      return ERROR_MESSAGES.CAMERA_PERMISSION_DENIED;
    case 'media_expired':
      return ERROR_MESSAGES.MEDIA_EXPIRED;
    case 'media_too_large':
      return ERROR_MESSAGES.FILE_TOO_LARGE;
    case 'unsupported':
      return ERROR_MESSAGES.UNSUPPORTED_MEDIA;
    default:
      return ERROR_MESSAGES.UNKNOWN_ERROR;
  }
}

/**
 * Normalizes any error input (Error object, API error envelope, string, HTTP status, or SQLite error)
 * into a typed AppError instance with sanitized human text.
 */
export function normalizeError(err: unknown, context?: string): AppError {
  if (err instanceof AppError) {
    if (context && !err.context) {
      return new AppError(err.message, {
        code: err.code,
        kind: err.kind,
        userMessage: err.userMessage,
        retryable: err.retryable,
        status: err.status,
        details: err.details,
        context,
      });
    }
    return err;
  }

  const raw = err as any;
  const rawMsg = typeof raw?.message === 'string' ? raw.message : '';
  const rawCode = typeof raw?.code === 'string' ? raw.code : '';
  const status = typeof raw?.status === 'number' ? raw.status : undefined;

  // 1. WebSocket revocation codes
  if (rawCode === 'signed_in_elsewhere' || raw?.closeCode === 4003 || rawMsg.includes('4003') || rawMsg.includes('Signed in on another device')) {
    return new AppError('Signed in on another device', {
      code: 'SIGNED_IN_ELSEWHERE',
      kind: 'signed_in_elsewhere',
      userMessage: ERROR_MESSAGES.SIGNED_IN_ELSEWHERE,
      retryable: false,
      status: 403,
      context,
    });
  }

  if (rawCode === 'session_revoked' || raw?.closeCode === 4002 || rawMsg.includes('4002')) {
    return new AppError('Session revoked', {
      code: 'SESSION_REVOKED',
      kind: 'session_revoked',
      userMessage: ERROR_MESSAGES.SESSION_REVOKED,
      retryable: false,
      status: 401,
      context,
    });
  }

  // 2. Lockout & Rate limiting
  if (status === 429 || rawCode === 'ACCOUNT_LOCKED' || rawCode === 'RATE_LIMITED' || rawMsg.includes('Too many failed')) {
    const retrySec = Number(raw?.details?.retryAfter || raw?.retryAfterSeconds) || 60;
    const minutes = Math.max(1, Math.ceil(retrySec / 60));
    const msg = minutes === 1
      ? 'Too many attempts. Please wait 1 minute before trying again.'
      : `Too many attempts. Please wait ${minutes} minutes before trying again.`;

    return new AppError('Account temporarily locked', {
      code: 'ACCOUNT_LOCKED',
      kind: 'locked_out',
      userMessage: msg,
      retryable: false,
      status: 429,
      details: { retryAfterSeconds: retrySec },
      context,
    });
  }

  // 3. Unauthorized / Invalid credentials
  if (status === 401 || rawCode === 'UNAUTHORIZED' || rawCode === 'INVALID_CREDENTIALS') {
    // If during login, generic credentials message
    const isLogin = context?.toLowerCase().includes('login') || rawMsg.includes('password');
    return new AppError('Authentication failed', {
      code: isLogin ? 'INVALID_CREDENTIALS' : 'UNAUTHORIZED',
      kind: 'unauthorized',
      userMessage: isLogin ? ERROR_MESSAGES.INVALID_CREDENTIALS : ERROR_MESSAGES.UNAUTHORIZED,
      retryable: false,
      status: 401,
      context,
    });
  }

  // 4. Network and timeout errors
  if (
    rawCode === 'NETWORK_ERROR' ||
    rawMsg.includes('Network request failed') ||
    rawMsg.includes('Failed to fetch') ||
    rawMsg.includes('ECONNREFUSED') ||
    rawMsg.includes('ENOTFOUND')
  ) {
    return new AppError('Network unavailable', {
      code: 'NETWORK_ERROR',
      kind: 'network',
      userMessage: ERROR_MESSAGES.NETWORK_ERROR,
      retryable: true,
      context,
    });
  }

  if (rawCode === 'TIMEOUT' || rawMsg.includes('timeout') || rawMsg.includes('timed out') || rawMsg.includes('AbortError')) {
    return new AppError('Request timed out', {
      code: 'TIMEOUT',
      kind: 'timeout',
      userMessage: ERROR_MESSAGES.TIMEOUT,
      retryable: true,
      context,
    });
  }

  if (rawCode === 'SERVER_WAKING' || rawMsg.includes('waking up')) {
    return new AppError('Server waking up', {
      code: 'SERVER_WAKING',
      kind: 'server_waking',
      userMessage: ERROR_MESSAGES.SERVER_WAKING,
      retryable: true,
      context,
    });
  }

  // 5. Number and conflict errors
  if (
    status === 409 ||
    rawCode === 'NUMBER_UNAVAILABLE' ||
    rawCode === 'NUMBER_TAKEN' ||
    rawMsg.includes("isn't available") ||
    rawMsg.includes('already registered')
  ) {
    return new AppError('Number unavailable', {
      code: 'NUMBER_UNAVAILABLE',
      kind: 'conflict',
      userMessage: ERROR_MESSAGES.NUMBER_UNAVAILABLE,
      retryable: false,
      status: 409,
      context,
    });
  }

  if (rawCode === 'RESERVATION_EXPIRED') {
    return new AppError('Reservation expired', {
      code: 'RESERVATION_EXPIRED',
      kind: 'conflict',
      userMessage: ERROR_MESSAGES.RESERVATION_EXPIRED,
      retryable: false,
      status: 400,
      context,
    });
  }

  // 6. Storage & Disk full
  if (
    rawMsg.includes('SQLITE_FULL') ||
    rawMsg.includes('ENOSPC') ||
    rawMsg.includes('disk full') ||
    rawMsg.includes('no space left on device')
  ) {
    return new AppError('Storage full', {
      code: 'STORAGE_FULL',
      kind: 'storage_full',
      userMessage: ERROR_MESSAGES.STORAGE_FULL,
      retryable: false,
      context,
    });
  }

  // 7. Media errors
  if (rawCode === 'MEDIA_EXPIRED' || rawMsg.includes('410') || rawMsg.includes('expired')) {
    return new AppError('Media expired', {
      code: 'MEDIA_EXPIRED',
      kind: 'media_expired',
      userMessage: ERROR_MESSAGES.MEDIA_EXPIRED,
      retryable: false,
      context,
    });
  }

  if (rawCode === 'FILE_TOO_LARGE' || rawMsg.includes('too large') || rawMsg.includes('413')) {
    return new AppError('File too large', {
      code: 'FILE_TOO_LARGE',
      kind: 'media_too_large',
      userMessage: ERROR_MESSAGES.FILE_TOO_LARGE,
      retryable: false,
      context,
    });
  }

  // 8. Permissions
  if (rawMsg.includes('permission') || rawCode.includes('PERMISSION')) {
    return new AppError('Permission required', {
      code: 'PERMISSION_DENIED',
      kind: 'permission_denied',
      userMessage: ERROR_MESSAGES.CAMERA_PERMISSION_DENIED,
      retryable: false,
      context,
    });
  }

  // 9. Validation
  if (status === 400 || rawCode === 'VALIDATION_ERROR' || rawCode === 'WEAK_PASSWORD') {
    const userMsg = ERROR_MESSAGES[rawCode] || ERROR_MESSAGES.WEAK_PASSWORD;
    return new AppError('Validation failed', {
      code: rawCode || 'VALIDATION_ERROR',
      kind: 'validation',
      userMessage: userMsg,
      retryable: false,
      status: 400,
      context,
    });
  }

  // 10. Not found & Unavailable status codes
  if (status === 404 || rawCode === 'NOT_FOUND') {
    return new AppError('Resource not found', {
      code: 'NOT_FOUND',
      kind: 'not_found',
      userMessage: 'The requested resource or user was not found.',
      retryable: false,
      status: 404,
      context,
    });
  }

  if (status === 503 || (status && status >= 500)) {
    return new AppError('Service unavailable', {
      code: 'SERVER_ERROR',
      kind: 'unavailable',
      userMessage: ERROR_MESSAGES.SERVER_ERROR,
      retryable: true,
      status,
      context,
    });
  }

  // 11. Fallback
  const knownMsg = ERROR_MESSAGES[rawCode];
  return new AppError(rawMsg || 'Unknown error occurred', {
    code: rawCode || 'UNKNOWN_ERROR',
    kind: 'unknown',
    userMessage: knownMsg || ERROR_MESSAGES.UNKNOWN_ERROR,
    retryable: false,
    status,
    context,
  });
}

/**
 * Determines default UI presentation style based on error kind and context.
 */
export function getRecommendedPresentation(error: AppError): ErrorPresentation {
  switch (error.kind) {
    case 'validation':
      return 'inline';
    case 'signed_in_elsewhere':
    case 'session_revoked':
      return 'session';
    case 'network':
    case 'timeout':
    case 'media_expired':
      return 'toast';
    case 'locked_out':
    case 'storage_full':
    case 'permission_denied':
    case 'conflict':
      return 'dialog';
    default:
      return 'toast';
  }
}

// Global dispatcher hook reference
type ErrorHandlerSubscriber = (error: AppError, presentation: ErrorPresentation) => void;
let globalSubscriber: ErrorHandlerSubscriber | null = null;

export function registerErrorPresenter(subscriber: ErrorHandlerSubscriber): () => void {
  globalSubscriber = subscriber;
  return () => {
    if (globalSubscriber === subscriber) {
      globalSubscriber = null;
    }
  };
}

export interface HandleErrorOptions {
  context?: string;
  presentation?: ErrorPresentation;
  onRetry?: () => void;
}

/**
 * Global error handler used by all UI components and services.
 * Sanitizes errors, logs development information safely without leaking user data,
 * and routes to the appropriate presentation.
 */
export function handleError(err: unknown, options: HandleErrorOptions = {}): AppError {
  const normalized = normalizeError(err, options.context);
  const presentation = options.presentation || getRecommendedPresentation(normalized);

  if (__DEV__) {
    console.warn(`[AppError][${normalized.kind}][${normalized.code}] in ${normalized.context || 'global'}:`, {
      message: normalized.message,
      userMessage: normalized.userMessage,
      status: normalized.status,
    });
  }

  if (globalSubscriber) {
    try {
      globalSubscriber(normalized, presentation);
    } catch (e) {
      if (__DEV__) console.error('[handleError] Failed to invoke error presenter:', e);
    }
  }

  return normalized;
}
