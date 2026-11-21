import assert from 'node:assert/strict';
import {
  AppError,
  AppErrorKind,
  normalizeError,
  getRecommendedPresentation,
  ERROR_MESSAGES,
} from '../src/services/errors/appError';

console.log('Testing AppError taxonomy and normalization...');

// 1. AppError instantiation
const customErr = new AppError('Custom bad password', {
  code: 'AUTH_INVALID_CREDENTIALS',
  kind: 'unauthorized',
  userMessage: 'Custom bad password',
  retryable: false,
  status: 401,
});
assert.equal(customErr.kind, 'unauthorized');
assert.equal(customErr.userMessage, 'Custom bad password');
assert.equal(customErr.status, 401);
assert.equal(customErr.retryable, false);

// 2. All 18 AppErrorKind values
const allKinds: AppErrorKind[] = [
  'network',
  'timeout',
  'server_waking',
  'rate_limited',
  'unauthorized',
  'session_revoked',
  'signed_in_elsewhere',
  'locked_out',
  'validation',
  'not_found',
  'conflict',
  'unavailable',
  'storage_full',
  'permission_denied',
  'media_expired',
  'media_too_large',
  'unsupported',
  'unknown',
];

assert.equal(allKinds.length, 18);

for (const kind of allKinds) {
  const err = new AppError(`Test for ${kind}`, { kind });
  assert.equal(err.kind, kind);
  assert.ok(err.userMessage.length > 5, `Expected friendly userMessage for kind: ${kind}`);
}

// 3. Normalization of Error instances
const networkError = new Error('Network request failed');
const normalizedNetwork = normalizeError(networkError);
assert.equal(normalizedNetwork.kind, 'network');

const timeoutError = new Error('timeout of 10000ms exceeded');
const normalizedTimeout = normalizeError(timeoutError);
assert.equal(normalizedTimeout.kind, 'timeout');

const lockedError = new Error('Too many failed login attempts. Please wait 60 seconds.');
(lockedError as any).status = 429;
const normalizedLocked = normalizeError(lockedError);
assert.equal(normalizedLocked.kind, 'locked_out');

// 4. Status code mapping
const notFoundErr = { status: 404, message: 'Not found' };
assert.equal(normalizeError(notFoundErr).kind, 'not_found');

const conflictErr = { status: 409, message: 'Conflict' };
assert.equal(normalizeError(conflictErr).kind, 'conflict');

const serverErr = { status: 503, message: 'Service Unavailable' };
assert.equal(normalizeError(serverErr).kind, 'unavailable');

// 5. Recommended presentations
assert.equal(getRecommendedPresentation(new AppError('Offline', { kind: 'network' })), 'toast');
assert.equal(getRecommendedPresentation(new AppError('Expired', { kind: 'session_revoked' })), 'session');
assert.equal(getRecommendedPresentation(new AppError('Locked', { kind: 'locked_out' })), 'dialog');
assert.equal(getRecommendedPresentation(new AppError('Rate limited', { kind: 'rate_limited' })), 'toast');
assert.equal(getRecommendedPresentation(new AppError('Too large', { kind: 'media_too_large' })), 'toast');
assert.equal(getRecommendedPresentation(new AppError('Validation failed', { kind: 'validation' })), 'inline');

console.log('All 18 AppErrorKind tests, normalization tests, and presentation mappings passed successfully!');
