import { FastifyPluginAsync } from 'fastify';
import crypto from 'node:crypto';
import { AuthService } from '../services/auth.service.js';
import { IDatabase } from '../db/index.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { config } from '../config.js';
import { getStorageService } from '../services/storage.service.js';
import {
  MediaUploadBodySchema,
  MediaCompleteBodySchema,
  MediaIdParamSchema,
} from '../schemas/index.js';

export function createMediaRoutes(
  authService: AuthService,
  db: IDatabase
): FastifyPluginAsync {
  const authenticate = createAuthMiddleware(authService);

  return async (fastify) => {
    // ------------------------------------------------------------------------
    // 1. POST /v1/media/uploads - Initiate a temporary media upload
    // ------------------------------------------------------------------------
    fastify.post('/v1/media/uploads', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const sender = request.userNumber!;
        const parseResult = MediaUploadBodySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: parseResult.error.issues[0]?.message || 'Invalid upload parameters',
          });
        }

        const { recipient, sizeBytes, kind } = parseResult.data;

        // Video is NOT supported
        if ((kind as string) === 'video') {
          return reply.status(400).send({
            error: 'Bad Request',
            message: "Video isn't supported yet",
          });
        }

        // File size check per kind
        if (kind === 'image' && sizeBytes > config.MEDIA_MAX_IMAGE_BYTES) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: `Image exceeds maximum allowed size of 1.5 MB`,
          });
        }
        if (kind === 'document' && sizeBytes > config.MEDIA_MAX_DOCUMENT_BYTES) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: `Document exceeds maximum allowed size of 10 MB`,
          });
        }
        if (kind === 'voice' && sizeBytes > config.MEDIA_MAX_VOICE_BYTES) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: `Voice message exceeds maximum allowed size of 2 MB`,
          });
        }

        // Global Storage Threshold Check
        const totalActiveBytes = await db.getTotalActiveMediaBytes();
        const capacity = config.MEDIA_STORAGE_CAPACITY_BYTES;
        const currentRatio = totalActiveBytes / capacity;

        if (currentRatio >= config.MEDIA_STORAGE_REFUSE_RATIO) {
          request.log.error(`[Storage Refusal] Bucket usage at ${(currentRatio * 100).toFixed(1)}%`);
          return reply.status(503).send({
            error: 'Service Unavailable',
            message: 'Media sharing is temporarily unavailable',
          });
        }

        if (currentRatio >= config.MEDIA_STORAGE_WARNING_RATIO) {
          request.log.warn(`[Storage Warning] Bucket usage reached ${(currentRatio * 100).toFixed(1)}%`);
        }

        // Per-user Quota: in-flight undelivered media (pending + ready) <= 50 MB
        const inFlightBytes = await db.getInFlightMediaBytesForUser(sender);
        if (inFlightBytes + sizeBytes > config.MEDIA_MAX_IN_FLIGHT_BYTES_PER_USER) {
          return reply.status(429).send({
            error: 'Too Many Requests',
            message: 'In-flight media quota exceeded. Please wait for previous transfers to complete.',
          });
        }

        // Per-user Quota: max 30 uploads per day
        const dailyCount = await db.getDailyUploadCountForUser(sender);
        if (dailyCount >= config.MEDIA_MAX_UPLOADS_PER_DAY_PER_USER) {
          return reply.status(429).send({
            error: 'Too Many Requests',
            message: 'Daily upload limit exceeded (maximum 30 uploads per day).',
          });
        }

        // Verify recipient exists
        const recipientUser = await db.getNumber(recipient);
        if (!recipientUser) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'Recipient number does not exist',
          });
        }

        const canonicalRecipient = recipientUser.number;

        // Check if sender is blocked by recipient (or vice-versa)
        // If blocked, respond with exact same success shape, but mark 'dropped'
        const isBlocked = await db.isBlockedBidirectional(sender, canonicalRecipient);

        const mediaId = crypto.randomUUID();
        const objectPath = `blobs/${mediaId}`;
        const status = isBlocked ? 'dropped' : 'pending';

        await db.createMediaBlob({
          id: mediaId,
          sender_number: sender,
          recipient_number: canonicalRecipient,
          object_path: objectPath,
          size_bytes: sizeBytes,
          status,
        });

        // Issue signed upload URL (valid for 1 hour)
        const signedUploadUrl = await getStorageService().createSignedUploadUrl(objectPath, 3600);

        return reply.status(201).send({
          mediaId,
          signedUploadUrl,
          expiresIn: 3600,
        });
      },
    });

    // ------------------------------------------------------------------------
    // 2. POST /v1/media/:id/complete - Verify storage metadata and mark ready
    // ------------------------------------------------------------------------
    fastify.post('/v1/media/:id/complete', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const sender = request.userNumber!;
        const paramResult = MediaIdParamSchema.safeParse(request.params);
        if (!paramResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Invalid media ID format',
          });
        }

        const bodyResult = MediaCompleteBodySchema.safeParse(request.body);
        if (!bodyResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: bodyResult.error.issues[0]?.message || 'Invalid ciphertextSha256 hash',
          });
        }

        const { id } = paramResult.data;
        const { ciphertextSha256 } = bodyResult.data;

        const blob = await db.getMediaBlob(id);
        if (!blob || blob.sender_number !== sender) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'Media blob not found',
          });
        }

        // If it was dropped due to blocking, pretend success but do nothing
        if (blob.status === 'dropped') {
          return reply.status(200).send({
            status: 'ready',
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          });
        }

        if (blob.status !== 'pending') {
          return reply.status(400).send({
            error: 'Bad Request',
            message: `Media blob is already in ${blob.status} status`,
          });
        }

        // Verify object exists in storage and size matches declared size_bytes
        const metadata = await getStorageService().getObjectMetadata(blob.object_path);
        if (!metadata || !metadata.exists) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Object does not exist in storage',
          });
        }

        if (Number(metadata.size) !== Number(blob.size_bytes)) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: `Declared size (${blob.size_bytes}) does not match storage object size (${metadata.size})`,
          });
        }

        // Set expires_at to 7 days after ready
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        const updated = await db.markMediaBlobReady(id, ciphertextSha256, expiresAt);

        return reply.status(200).send({
          status: 'ready',
          expiresAt: expiresAt.toISOString(),
          mediaId: updated?.id || id,
        });
      },
    });

    // ------------------------------------------------------------------------
    // 3. GET /v1/media/:id/download - Retrieve signed download URL for recipient
    // ------------------------------------------------------------------------
    fastify.get('/v1/media/:id/download', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const recipient = request.userNumber!;
        const paramResult = MediaIdParamSchema.safeParse(request.params);
        if (!paramResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Invalid media ID format',
          });
        }

        const { id } = paramResult.data;
        const blob = await db.getMediaBlob(id);

        // Only the named recipient may download
        if (!blob || blob.recipient_number !== recipient) {
          return reply.status(403).send({
            error: 'Forbidden',
            message: 'You are not authorized to download this media blob',
          });
        }

        // Expiry, dropped, downloads exceeded, or not ready -> 410 Gone
        const isExpired = blob.expires_at && blob.expires_at.getTime() < Date.now();
        if (blob.status !== 'ready' || isExpired || blob.downloads_count >= 3) {
          return reply.status(410).send({
            error: 'Gone',
            message: 'This media is no longer available',
          });
        }

        // Increment download count (max 3 downloads per blob for egress protection)
        await db.incrementMediaDownloads(id);

        // Generate short-lived signed download URL (60 seconds)
        const downloadUrl = await getStorageService().createSignedDownloadUrl(blob.object_path, 60);

        return reply.status(200).send({
          downloadUrl,
          expiresIn: 60,
          sizeBytes: blob.size_bytes,
          ciphertextSha256: blob.ciphertext_sha256,
        });
      },
    });

    // ------------------------------------------------------------------------
    // 4. POST /v1/media/:id/ack - Recipient acknowledges delivery, triggering deletion
    // ------------------------------------------------------------------------
    fastify.post('/v1/media/:id/ack', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const recipient = request.userNumber!;
        const paramResult = MediaIdParamSchema.safeParse(request.params);
        if (!paramResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Invalid media ID format',
          });
        }

        const { id } = paramResult.data;
        const blob = await db.getMediaBlob(id);

        if (!blob || blob.recipient_number !== recipient) {
          return reply.status(403).send({
            error: 'Forbidden',
            message: 'You are not authorized to acknowledge this media blob',
          });
        }

        // Idempotency check: already delivered
        if (blob.status === 'delivered') {
          return reply.status(200).send({
            success: true,
            status: 'delivered',
          });
        }

        if (blob.status !== 'ready') {
          return reply.status(400).send({
            error: 'Bad Request',
            message: `Media cannot be acknowledged from status '${blob.status}'`,
          });
        }

        // Delete storage object directly from Supabase Storage
        await getStorageService().deleteObject(blob.object_path);

        // Update database status to 'delivered'
        await db.markMediaBlobDelivered(id);

        return reply.status(200).send({
          success: true,
          status: 'delivered',
        });
      },
    });

    // ------------------------------------------------------------------------
    // 5. DELETE /v1/media/:id - Sender cancels undelivered media transfer
    // ------------------------------------------------------------------------
    fastify.delete('/v1/media/:id', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const sender = request.userNumber!;
        const paramResult = MediaIdParamSchema.safeParse(request.params);
        if (!paramResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Invalid media ID format',
          });
        }

        const { id } = paramResult.data;
        const blob = await db.getMediaBlob(id);

        if (!blob || blob.sender_number !== sender) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'Media blob not found',
          });
        }

        if (blob.status === 'delivered') {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Delivered media cannot be canceled',
          });
        }

        // Remove from storage and mark dropped
        await getStorageService().deleteObject(blob.object_path);
        await db.markMediaBlobDropped(id);

        return reply.status(200).send({
          success: true,
          status: 'dropped',
        });
      },
    });

    // ------------------------------------------------------------------------
    // 6. GET /v1/media/usage - Internal/Admin usage statistics
    // ------------------------------------------------------------------------
    fastify.get('/v1/media/usage', {
      handler: async (request, reply) => {
        const secret = request.headers['x-admin-secret'];
        if (!secret || secret !== config.MEDIA_ADMIN_SECRET) {
          return reply.status(401).send({
            error: 'Unauthorized',
            message: 'Invalid admin secret',
          });
        }

        const stats = await db.getMediaUsageStats();
        const usagePercent = Number(
          ((stats.totalBytes / config.MEDIA_STORAGE_CAPACITY_BYTES) * 100).toFixed(2)
        );

        return reply.status(200).send({
          capacityBytes: config.MEDIA_STORAGE_CAPACITY_BYTES,
          usedBytes: stats.totalBytes,
          usagePercent,
          statusCounts: stats.statusCounts,
        });
      },
    });
  };
}
