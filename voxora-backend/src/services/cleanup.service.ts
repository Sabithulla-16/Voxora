import { MessageQueue } from './queue.service.js';
import { IDatabase } from '../db/index.js';
import { config } from '../config.js';

export class CleanupService {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private queue: MessageQueue,
    private db?: IDatabase
  ) {}

  /**
   * Starts the periodic cleanup job for expired queue items and expired number reservations.
   */
  start(intervalMs = config.RESERVATION_CLEANUP_INTERVAL_MS) {
    if (this.timer) return;
    this.timer = setInterval(async () => {
      try {
        await this.runOnce();
      } catch {
        // Suppress timer errors
      }
    }, intervalMs);

    // Unref so the interval does not hold process open during tests or shutdown
    this.timer.unref();
  }

  /**
   * Stops the cleanup job.
   */
  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Explicitly cleans up expired number reservations.
   */
  async cleanupReservations(): Promise<number> {
    if (this.db) {
      return this.db.cleanupExpiredReservations();
    }
    return 0;
  }

  /**
   * Explicitly triggers an expiration pass (useful in unit tests).
   * Returns count of expired messages for backwards compatibility.
   */
  async runOnce(): Promise<number> {
    const expiredMessages = await this.queue.expire();
    await this.cleanupReservations();
    return expiredMessages;
  }
}
