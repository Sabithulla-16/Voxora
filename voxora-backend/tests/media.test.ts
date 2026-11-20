import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { buildApp } from '../src/app.js';
import { MemoryDatabase } from '../src/db/index.js';
import { AuthService } from '../src/services/auth.service.js';
import { MockSupabaseStorageService, setStorageService } from '../src/services/storage.service.js';
import { MediaCleanupService } from '../src/services/mediaCleanup.service.js';
import { config } from '../src/config.js';

describe('Media Transfer & Supabase Storage Backend', () => {
  let app: FastifyInstance;
  let db: MemoryDatabase;
  let authService: AuthService;
  let mockStorage: MockSupabaseStorageService;

  const userA = '+919876500001';
  const userB = '+919876500002';
  const userC = '+919876500003';
  let tokenA: string;
  let tokenB: string;
  let tokenC: string;

  beforeEach(async () => {
    db = new MemoryDatabase();
    authService = new AuthService(db);
    mockStorage = new MockSupabaseStorageService();
    setStorageService(mockStorage);

    app = buildApp({
      db,
      authService,
      enableRateLimit: false,
      startCleanupJob: false,
    });
    await app.ready();

    // Register test users
    await db.tryReserveCandidate(userA, 'hashA', 10);
    await db.registerNumber(userA, 'secret_hash_A', 'hashA');

    await db.tryReserveCandidate(userB, 'hashB', 10);
    await db.registerNumber(userB, 'secret_hash_B', 'hashB');

    await db.tryReserveCandidate(userC, 'hashC', 10);
    await db.registerNumber(userC, 'secret_hash_C', 'hashC');

    tokenA = authService.generateAccessToken(userA);
    tokenB = authService.generateAccessToken(userB);
    tokenC = authService.generateAccessToken(userC);
  });

  afterEach(async () => {
    await app.close();
  });

  it('rejects unsupported media kind (video)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 1024 * 1024,
        kind: 'video',
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain("Video isn't supported yet");
  });

  it('enforces file size caps (image <= 1.5MB, document <= 10MB)', async () => {
    // Image > 1.5 MB
    const imgRes = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 2 * 1024 * 1024, // 2 MB > 1.5 MB
        kind: 'image',
      },
    });
    expect(imgRes.statusCode).toBe(400);
    expect(imgRes.json().message).toContain('1.5 MB');

    // Document > 10 MB
    const docRes = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 11 * 1024 * 1024, // 11 MB > 10 MB
        kind: 'document',
      },
    });
    expect(docRes.statusCode).toBe(400);
    expect(docRes.json().message).toContain('10 MB');

    // Voice > 2 MB
    const voiceExceedRes = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 3 * 1024 * 1024, // 3 MB > 2 MB
        kind: 'voice',
      },
    });
    expect(voiceExceedRes.statusCode).toBe(400);
    expect(voiceExceedRes.json().message).toContain('2 MB');

    // Valid Voice <= 2 MB succeeds
    const validVoice = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 500 * 1024, // 500 KB
        kind: 'voice',
      },
    });
    expect(validVoice.statusCode).toBe(201);
    expect(validVoice.json().mediaId).toBeDefined();
    expect(validVoice.json().signedUploadUrl).toContain('upload');

    // Valid Image <= 1.5 MB succeeds
    const validImg = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 1 * 1024 * 1024,
        kind: 'image',
      },
    });
    expect(validImg.statusCode).toBe(201);
    expect(validImg.json().mediaId).toBeDefined();
    expect(validImg.json().signedUploadUrl).toContain('upload');
  });

  it('enforces per-user in-flight quota (max 50 MB)', async () => {
    // User already has 45 MB in flight
    await db.createMediaBlob({
      sender_number: userA,
      recipient_number: userB,
      object_path: 'blobs/existing_45mb',
      size_bytes: 45 * 1024 * 1024,
      status: 'pending',
    });

    // Requesting another 8 MB exceeds 50 MB cap
    const res = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 8 * 1024 * 1024,
        kind: 'document',
      },
    });

    expect(res.statusCode).toBe(429);
    expect(res.json().message).toContain('In-flight media quota exceeded');
  });

  it('enforces daily upload limit (max 30 uploads per day)', async () => {
    // Seed 30 uploads for userA today
    for (let i = 0; i < 30; i++) {
      await db.createMediaBlob({
        sender_number: userA,
        recipient_number: userB,
        object_path: `blobs/seed_${i}`,
        size_bytes: 1000,
        status: 'delivered',
      });
    }

    // 31st upload must be rejected with 429
    const res = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 1000,
        kind: 'image',
      },
    });

    expect(res.statusCode).toBe(429);
    expect(res.json().message).toContain('Daily upload limit exceeded');
  });

  it('silently drops uploads to/from blocked users without revealing block', async () => {
    // userB blocks userA
    await db.addBlock(userB, userA);

    const res = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 50000,
        kind: 'image',
      },
    });

    // Returns exact same 201 success response as normal
    expect(res.statusCode).toBe(201);
    const mediaId = res.json().mediaId;
    expect(mediaId).toBeDefined();

    // Verify row was marked 'dropped' in database
    const blob = await db.getMediaBlob(mediaId);
    expect(blob?.status).toBe('dropped');

    // Complete call also pretends success
    const completeRes = await app.inject({
      method: 'POST',
      url: `/v1/media/${mediaId}/complete`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        ciphertextSha256: 'a'.repeat(64),
      },
    });
    expect(completeRes.statusCode).toBe(200);

    // But recipient attempting to download gets 410 Gone
    const downloadRes = await app.inject({
      method: 'GET',
      url: `/v1/media/${mediaId}/download`,
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(downloadRes.statusCode).toBe(410);
  });

  it('verifies complete endpoint checks storage metadata size match', async () => {
    const uploadRes = await app.inject({
      method: 'POST',
      url: '/v1/media/uploads',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: {
        recipient: userB,
        sizeBytes: 5000,
        kind: 'image',
      },
    });
    const mediaId = uploadRes.json().mediaId;

    // Object not uploaded to mockStorage yet -> rejected
    const notUploadedRes = await app.inject({
      method: 'POST',
      url: `/v1/media/${mediaId}/complete`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { ciphertextSha256: 'b'.repeat(64) },
    });
    expect(notUploadedRes.statusCode).toBe(400);
    expect(notUploadedRes.json().message).toContain('does not exist in storage');

    // Upload with wrong size (e.g. 4000 != 5000) -> rejected
    mockStorage.putObject(`blobs/${mediaId}`, 4000);
    const wrongSizeRes = await app.inject({
      method: 'POST',
      url: `/v1/media/${mediaId}/complete`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { ciphertextSha256: 'b'.repeat(64) },
    });
    expect(wrongSizeRes.statusCode).toBe(400);
    expect(wrongSizeRes.json().message).toContain('does not match storage object size');

    // Correct size (5000) -> accepted and marked ready
    mockStorage.putObject(`blobs/${mediaId}`, 5000);
    const successRes = await app.inject({
      method: 'POST',
      url: `/v1/media/${mediaId}/complete`,
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { ciphertextSha256: 'c'.repeat(64) },
    });
    expect(successRes.statusCode).toBe(200);
    expect(successRes.json().status).toBe('ready');

    const updated = await db.getMediaBlob(mediaId);
    expect(updated?.status).toBe('ready');
    expect(updated?.ciphertext_sha256).toBe('c'.repeat(64));
  });

  it('prevents unauthorized download and enforces 3-download cap', async () => {
    // Setup ready blob
    const mediaId = crypto.randomUUID();
    await db.createMediaBlob({
      id: mediaId,
      sender_number: userA,
      recipient_number: userB,
      object_path: `blobs/${mediaId}`,
      size_bytes: 1000,
      status: 'pending',
    });
    await db.markMediaBlobReady(mediaId, 'd'.repeat(64), new Date(Date.now() + 7 * 24 * 3600 * 1000));
    mockStorage.putObject(`blobs/${mediaId}`, 1000);

    // Wrong recipient (userC) gets 403 Forbidden
    const wrongUserRes = await app.inject({
      method: 'GET',
      url: `/v1/media/${mediaId}/download`,
      headers: { authorization: `Bearer ${tokenC}` },
    });
    expect(wrongUserRes.statusCode).toBe(403);

    // Intended recipient (userB) downloads up to 3 times
    for (let i = 1; i <= 3; i++) {
      const res = await app.inject({
        method: 'GET',
        url: `/v1/media/${mediaId}/download`,
        headers: { authorization: `Bearer ${tokenB}` },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().downloadUrl).toBeDefined();
    }

    // 4th download attempt returns 410 Gone (egress protection)
    const fourthRes = await app.inject({
      method: 'GET',
      url: `/v1/media/${mediaId}/download`,
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(fourthRes.statusCode).toBe(410);
    expect(fourthRes.json().message).toContain('no longer available');
  });

  it('deletes storage object on recipient ack and handles idempotent acks', async () => {
    const mediaId = crypto.randomUUID();
    const objectPath = `blobs/${mediaId}`;
    await db.createMediaBlob({
      id: mediaId,
      sender_number: userA,
      recipient_number: userB,
      object_path: objectPath,
      size_bytes: 1000,
      status: 'pending',
    });
    await db.markMediaBlobReady(mediaId, 'e'.repeat(64), new Date(Date.now() + 7 * 24 * 3600 * 1000));
    mockStorage.putObject(objectPath, 1000);

    expect(mockStorage.objects.has(objectPath)).toBe(true);

    // Recipient acknowledges delivery
    const ackRes = await app.inject({
      method: 'POST',
      url: `/v1/media/${mediaId}/ack`,
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(ackRes.statusCode).toBe(200);
    expect(ackRes.json().status).toBe('delivered');

    // Storage object is permanently deleted
    expect(mockStorage.objects.has(objectPath)).toBe(false);

    const blob = await db.getMediaBlob(mediaId);
    expect(blob?.status).toBe('delivered');

    // Second ack call is idempotent
    const secondAck = await app.inject({
      method: 'POST',
      url: `/v1/media/${mediaId}/ack`,
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(secondAck.statusCode).toBe(200);
    expect(secondAck.json().status).toBe('delivered');
  });

  it('allows sender to cancel undelivered transfer and deletes storage object', async () => {
    const mediaId = crypto.randomUUID();
    const objectPath = `blobs/${mediaId}`;
    await db.createMediaBlob({
      id: mediaId,
      sender_number: userA,
      recipient_number: userB,
      object_path: objectPath,
      size_bytes: 2000,
      status: 'pending',
    });
    mockStorage.putObject(objectPath, 2000);

    const cancelRes = await app.inject({
      method: 'DELETE',
      url: `/v1/media/${mediaId}`,
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().status).toBe('dropped');

    expect(mockStorage.objects.has(objectPath)).toBe(false);
  });

  it('cleans up expired pending uploads and expired ready blobs', async () => {
    const cleanup = new MediaCleanupService(db);

    // 1. Pending upload older than 1 hour
    const pendingExpiredId = crypto.randomUUID();
    const pendingPath = `blobs/${pendingExpiredId}`;
    await db.createMediaBlob({
      id: pendingExpiredId,
      sender_number: userA,
      recipient_number: userB,
      object_path: pendingPath,
      size_bytes: 1000,
      status: 'pending',
    });
    // Manually backdate created_at to 2 hours ago
    const rawPending = (db as any).mediaBlobs.get(pendingExpiredId);
    if (rawPending) rawPending.created_at = new Date(Date.now() - 2 * 3600 * 1000);
    mockStorage.putObject(pendingPath, 1000);

    // 2. Ready blob past expires_at
    const readyExpiredId = crypto.randomUUID();
    const readyPath = `blobs/${readyExpiredId}`;
    await db.createMediaBlob({
      id: readyExpiredId,
      sender_number: userA,
      recipient_number: userB,
      object_path: readyPath,
      size_bytes: 2000,
      status: 'pending',
    });
    await db.markMediaBlobReady(readyExpiredId, 'f'.repeat(64), new Date(Date.now() - 1000));
    mockStorage.putObject(readyPath, 2000);

    // Run cleanup
    const result = await cleanup.runCleanup();
    expect(result.expiredPendingCount).toBe(1);
    expect(result.expiredReadyCount).toBe(1);

    // Storage objects deleted
    expect(mockStorage.objects.has(pendingPath)).toBe(false);
    expect(mockStorage.objects.has(readyPath)).toBe(false);

    // Blobs marked expired in DB
    const pBlob = await db.getMediaBlob(pendingExpiredId);
    const rBlob = await db.getMediaBlob(readyExpiredId);
    expect(pBlob?.status).toBe('expired');
    expect(rBlob?.status).toBe('expired');
  });

  it('runs orphan sweep and deletes objects not referenced in database', async () => {
    const cleanup = new MediaCleanupService(db);

    // Active blob in DB and Storage
    const activeId = crypto.randomUUID();
    await db.createMediaBlob({
      id: activeId,
      sender_number: userA,
      recipient_number: userB,
      object_path: `blobs/${activeId}`,
      size_bytes: 1000,
      status: 'ready',
    });
    mockStorage.putObject(`blobs/${activeId}`, 1000);

    // Orphan objects in storage with no DB record
    mockStorage.putObject('blobs/abandoned_orphan_1', 5000);
    mockStorage.putObject('blobs/abandoned_orphan_2', 7000);

    const deletedCount = await cleanup.runOrphanSweep();
    expect(deletedCount).toBe(2);

    expect(mockStorage.objects.has(`blobs/${activeId}`)).toBe(true);
    expect(mockStorage.objects.has('blobs/abandoned_orphan_1')).toBe(false);
    expect(mockStorage.objects.has('blobs/abandoned_orphan_2')).toBe(false);
  });

  it('admin usage endpoint provides accurate bucket statistics', async () => {
    await db.createMediaBlob({
      sender_number: userA,
      recipient_number: userB,
      object_path: 'blobs/usage_1',
      size_bytes: 1000000,
      status: 'ready',
    });

    const res = await app.inject({
      method: 'GET',
      url: '/v1/media/usage',
      headers: {
        'x-admin-secret': config.MEDIA_ADMIN_SECRET,
      },
    });

    expect(res.statusCode).toBe(200);
    const data = res.json();
    expect(data.capacityBytes).toBe(config.MEDIA_STORAGE_CAPACITY_BYTES);
    expect(data.usedBytes).toBe(1000000);
    expect(data.statusCounts.ready).toBe(1);
  });
});
