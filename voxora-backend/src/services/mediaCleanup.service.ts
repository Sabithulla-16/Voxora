import { IDatabase } from '../db/index.js';
import { getStorageService } from './storage.service.js';

export interface CleanupResult {
  expiredPendingCount: number;
  expiredReadyCount: number;
  purgedDeliveredCount: number;
  orphansRemovedCount: number;
}

export class MediaCleanupService {
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;
  private lastOrphanSweepTime = 0;

  constructor(
    private db: IDatabase,
    private intervalMs: number = 600000 // 10 minutes
  ) {}

  /**
   * Starts background cleanup ticker.
   */
  start(): void {
    if (this.timer) return;
    // Run once at server startup
    this.runCleanup().catch(() => {});

    this.timer = setInterval(() => {
      this.runCleanup().catch(() => {});
    }, this.intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Main cleanup routine. Idempotent and safe to run repeatedly.
   */
  async runCleanup(): Promise<CleanupResult> {
    if (this.isRunning) {
      return {
        expiredPendingCount: 0,
        expiredReadyCount: 0,
        purgedDeliveredCount: 0,
        orphansRemovedCount: 0,
      };
    }
    this.isRunning = true;

    try {
      const storage = getStorageService();

      // 1. Find expired media blobs:
      // (a) pending older than 1 hour
      // (b) ready past expires_at
      const expiredBlobs = await this.db.getExpiredMediaBlobs();
      let expiredPendingCount = 0;
      let expiredReadyCount = 0;

      const idsToMarkExpired: string[] = [];
      const pathsToDelete: string[] = [];

      for (const blob of expiredBlobs) {
        if (blob.status === 'pending') {
          expiredPendingCount++;
        } else if (blob.status === 'ready') {
          expiredReadyCount++;
        }
        idsToMarkExpired.push(blob.id);
        pathsToDelete.push(blob.object_path);
      }

      // Delete storage objects
      if (pathsToDelete.length > 0) {
        try {
          await storage.deleteObjects(pathsToDelete);
        } catch {
          // Failure will retry on next sweep
        }
      }

      // Mark expired in database
      if (idsToMarkExpired.length > 0) {
        await this.db.markMediaBlobsExpired(idsToMarkExpired);
      }

      // 2. Purge delivered rows older than 1 day
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const purgedDeliveredCount = await this.db.purgeDeliveredBlobs(oneDayAgo);

      // 3. Daily orphan sweep: list bucket, delete objects without a matching row
      let orphansRemovedCount = 0;
      const now = Date.now();
      const oneDayMs = 24 * 60 * 60 * 1000;

      if (now - this.lastOrphanSweepTime >= oneDayMs) {
        this.lastOrphanSweepTime = now;
        orphansRemovedCount = await this.runOrphanSweep();
      }

      if (expiredPendingCount > 0 || expiredReadyCount > 0 || purgedDeliveredCount > 0 || orphansRemovedCount > 0) {
        console.log(
          `[MediaCleanup] Sweep complete: expiredPending=${expiredPendingCount}, expiredReady=${expiredReadyCount}, purgedDelivered=${purgedDeliveredCount}, orphansRemoved=${orphansRemovedCount}`
        );
      }

      return {
        expiredPendingCount,
        expiredReadyCount,
        purgedDeliveredCount,
        orphansRemovedCount,
      };
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Sweeps storage bucket and purges objects that have no corresponding active DB record.
   */
  async runOrphanSweep(): Promise<number> {
    try {
      const storage = getStorageService();
      const activePaths = await this.db.getAllActiveObjectPaths();
      const storageObjects = await storage.listObjects();

      const orphanPaths: string[] = [];
      for (const obj of storageObjects) {
        const fullPath = obj.name.startsWith('blobs/') ? obj.name : `blobs/${obj.name}`;
        // If object is not tracked as an active blob in DB, schedule deletion
        if (!activePaths.has(fullPath) && !activePaths.has(obj.name)) {
          orphanPaths.push(obj.name);
        }
      }

      if (orphanPaths.length > 0) {
        return await storage.deleteObjects(orphanPaths);
      }
      return 0;
    } catch {
      return 0;
    }
  }
}
