import { z } from 'zod';

export const AvailableNumbersQuerySchema = z.object({
  count: z.coerce.number().int().min(1).max(20).default(6),
});

export const SuggestNumbersQuerySchema = AvailableNumbersQuerySchema;

export const ReserveNumberBodySchema = z.object({
  number: z.string().trim().min(5, 'Invalid number format').max(32),
});

export const ReleaseReservationBodySchema = z.object({
  number: z.string().trim().min(5, 'Invalid number format').max(32),
  reservationToken: z.string().min(1, 'Reservation token is required'),
});

export const RegisterBodySchema = z.object({
  number: z.string().trim().min(5, 'Invalid number format').max(32),
  secret: z.string().min(16, 'Secret must be at least 16 characters for sufficient entropy'),
  reservationToken: z.string().min(1, 'Reservation token is required'),
});

export const LoginBodySchema = z.object({
  number: z.string().trim().min(5).max(32),
  secret: z.string().min(1, 'Secret is required'),
});

export const RefreshTokenBodySchema = z.object({
  refreshToken: z.string().min(32, 'Invalid refresh token format'),
});

export const PushTokenBodySchema = z.object({
  fcmToken: z.string().trim().min(1, 'fcmToken is required').max(512),
});

export const NumberLookupParamSchema = z.object({
  number: z.string().trim().min(5, 'Invalid number format').max(32),
});

export const MediaUploadBodySchema = z.object({
  recipient: z.string().trim().min(5, 'Invalid recipient number').max(32),
  sizeBytes: z.coerce.number().int().positive('sizeBytes must be positive'),
  kind: z.enum(['image', 'document', 'video', 'voice']),
});

export const MediaCompleteBodySchema = z.object({
  ciphertextSha256: z.string().trim().length(64, 'ciphertextSha256 must be a 64-char hex SHA-256 hash'),
});

export const MediaIdParamSchema = z.object({
  id: z.string().uuid('Invalid media UUID'),
});

export type AvailableNumbersQuery = z.infer<typeof AvailableNumbersQuerySchema>;
export type SuggestNumbersQuery = z.infer<typeof SuggestNumbersQuerySchema>;
export type ReserveNumberBody = z.infer<typeof ReserveNumberBodySchema>;
export type ReleaseReservationBody = z.infer<typeof ReleaseReservationBodySchema>;
export type RegisterBody = z.infer<typeof RegisterBodySchema>;
export type LoginBody = z.infer<typeof LoginBodySchema>;
export type RefreshTokenBody = z.infer<typeof RefreshTokenBodySchema>;
export type PushTokenBody = z.infer<typeof PushTokenBodySchema>;
export type NumberLookupParam = z.infer<typeof NumberLookupParamSchema>;
export type MediaUploadBody = z.infer<typeof MediaUploadBodySchema>;
export type MediaCompleteBody = z.infer<typeof MediaCompleteBodySchema>;
export type MediaIdParam = z.infer<typeof MediaIdParamSchema>;
