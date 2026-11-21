import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().optional(),
  SUPABASE_URL: z.string().default('https://mock-supabase.supabase.co'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().default('mock_supabase_service_role_key'),
  SUPABASE_MEDIA_BUCKET: z.string().default('media'),
  MEDIA_ADMIN_SECRET: z.string().default('voxora_media_admin_secret_super_secure'),
  MEDIA_MAX_IMAGE_BYTES: z.coerce.number().default(1572864), // 1.5 MB
  MEDIA_MAX_DOCUMENT_BYTES: z.coerce.number().default(10485760), // 10 MB
  MEDIA_MAX_VOICE_BYTES: z.coerce.number().default(2097152), // 2 MB
  MEDIA_MAX_IN_FLIGHT_BYTES_PER_USER: z.coerce.number().default(52428800), // 50 MB
  MEDIA_MAX_UPLOADS_PER_DAY_PER_USER: z.coerce.number().default(30),
  MEDIA_STORAGE_WARNING_RATIO: z.coerce.number().default(0.70), // 70%
  MEDIA_STORAGE_REFUSE_RATIO: z.coerce.number().default(0.90), // 90%
  MEDIA_STORAGE_CAPACITY_BYTES: z.coerce.number().default(1073741824), // 1 GB (Supabase free plan limit)
  MEDIA_CLEANUP_INTERVAL_MS: z.coerce.number().default(600000), // 10 minutes
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long').default('voxora_high_entropy_jwt_secret_must_be_configured_properly_32char'),
  JWT_ACCESS_EXPIRATION: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRATION_DAYS: z.coerce.number().default(30),
  RESERVATION_DURATION_MINUTES: z.coerce.number().default(10),
  MAX_ACTIVE_RESERVATIONS_PER_IP: z.coerce.number().default(10),
  RESERVE_RATE_LIMIT_PER_MINUTE: z.coerce.number().default(10),
  RESERVE_DAILY_CAP_PER_IP: z.coerce.number().default(100),
  RESERVATION_CLEANUP_INTERVAL_MS: z.coerce.number().default(120000), // 2 minutes
  RATE_LIMIT_MAX: z.coerce.number().default(60),
  MAX_CIPHERTEXT_SIZE: z.coerce.number().default(65536), // 64 KB
  MESSAGE_EXPIRATION_DAYS: z.coerce.number().default(7),
  CLEANUP_INTERVAL_MS: z.coerce.number().default(3600000), // 1 hour
  ENABLE_FCM_PUSH: z.coerce.boolean().default(false),
  FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
  CORS_ORIGIN: z.string().default('*'),
  WS_RATE_LIMIT_MAX: z.coerce.number().default(30),
  WS_RATE_LIMIT_WINDOW_MS: z.coerce.number().default(10000), // 10 seconds
  WS_TYPING_RATE_LIMIT_MAX: z.coerce.number().default(15),
  WS_TYPING_RATE_LIMIT_WINDOW_MS: z.coerce.number().default(5000), // 5 seconds
  WS_MAX_PRESENCE_SUBSCRIPTIONS: z.coerce.number().default(20),
  WS_AUTH_TIMEOUT_MS: z.coerce.number().default(5000), // 5 seconds
  WS_HEARTBEAT_INTERVAL_MS: z.coerce.number().default(25000), // 25 seconds (comfortably under Render's 55s proxy idle timeout)
  CF_TURN_KEY_ID: z.string().optional(),
  CF_TURN_API_TOKEN: z.string().optional(),
  CALL_RING_TIMEOUT_MS: z.coerce.number().default(45000), // 45 seconds ring timeout
  CALL_MAX_DURATION_MS: z.coerce.number().default(14400000), // 4 hours maximum call duration
  CALL_STALE_CLEANUP_INTERVAL_MS: z.coerce.number().default(60000), // 1 minute cleanup interval
  CALL_INVITE_RATE_LIMIT_CALLER: z.coerce.number().default(6), // 6 per minute per caller
  CALL_INVITE_RATE_LIMIT_CALLEE: z.coerce.number().default(3), // 3 per minute to the same callee
  CALL_SIGNAL_RATE_LIMIT: z.coerce.number().default(120), // 120 signals per minute per call
  CALL_ICE_SERVERS_DAILY_CAP: z.coerce.number().default(100), // 100 requests per day per account
});

function validateEnvironment(): z.infer<typeof envSchema> {
  const parseResult = envSchema.safeParse(process.env);
  if (!parseResult.success) {
    // Fail fast with clear error message that NEVER prints secret values or input values
    const errorLines = parseResult.error.issues.map(
      (issue) => `  - ${issue.path.join('.')}: ${issue.message}`
    );
    console.error(
      `[Config] FATAL: Environment variable validation failed at startup:\n${errorLines.join('\n')}\n(Ensure required environment variables are set in Render Dashboard or local .env)`
    );
    process.exit(1);
  }
  return parseResult.data;
}

export const config = validateEnvironment();
export type Config = z.infer<typeof envSchema>;
