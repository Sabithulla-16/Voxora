import { IDatabase } from '../db/index.js';

export class BlockService {
  constructor(private db: IDatabase) {}

  /**
   * Blocks a contact.
   * Throws if a user attempts to block their own number.
   */
  async block(blockerNumber: string, blockedNumber: string): Promise<void> {
    if (blockerNumber === blockedNumber) {
      throw new Error('Cannot block yourself');
    }
    await this.db.addBlock(blockerNumber, blockedNumber);
  }

  /**
   * Unblocks a contact.
   */
  async unblock(blockerNumber: string, blockedNumber: string): Promise<boolean> {
    return this.db.removeBlock(blockerNumber, blockedNumber);
  }

  /**
   * Checks bidirectional block status:
   * Returns true if userA is blocking userB OR userB is blocking userA.
   */
  async isBlocked(userA: string, userB: string): Promise<boolean> {
    if (userA === userB) return false;
    return this.db.isBlockedBidirectional(userA, userB);
  }

  /**
   * Retrieves list of all numbers blocked by a user.
   */
  async getBlockedNumbers(blockerNumber: string): Promise<string[]> {
    return this.db.getBlockedNumbers(blockerNumber);
  }
}
