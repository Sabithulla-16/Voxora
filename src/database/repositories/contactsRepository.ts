import { Contact } from '../../types';
import { getDatabase } from '../db';
import { conversationsRepository } from './conversationsRepository';

export interface IContactsRepository {
  getContacts(): Promise<Contact[]>;
  searchContacts(query: string): Promise<Contact[]>;
  getContact(phoneNumber: string): Promise<Contact | null>;
  getContactByNumber(phoneNumber: string): Promise<Contact | null>;
  addContact(contact: Contact): Promise<Contact>;
  updateContactName(phoneNumber: string, newName: string): Promise<Contact | null>;
  updateProfileMetadata(
    phoneNumber: string,
    metadata: { about?: string; avatarKind?: string; avatarValue?: string; profileUpdatedAt?: string }
  ): Promise<void>;
  deleteContact(phoneNumber: string): Promise<boolean>;
  subscribe(listener: () => void): () => void;
  reset(): void;
}

interface ContactRow {
  id: string;
  name: string;
  phoneNumber: string;
  avatarUri: string | null;
  avatarInitials: string | null;
  status: string | null;
  isOnline: number;
  about?: string | null;
  avatarKind?: string | null;
  avatarValue?: string | null;
  profileUpdatedAt?: string | null;
  createdAt: string;
}

function mapRowToContact(row: ContactRow): Contact {
  return {
    id: row.id,
    name: row.name,
    phoneNumber: row.phoneNumber,
    avatarUri: row.avatarUri ?? undefined,
    avatarInitials: row.avatarInitials ?? undefined,
    status: row.status ?? undefined,
    isOnline: row.isOnline === 1,
    about: row.about ?? undefined,
    avatarKind: (row.avatarKind as any) ?? undefined,
    avatarValue: row.avatarValue ?? undefined,
    profileUpdatedAt: row.profileUpdatedAt ?? undefined,
  };
}

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore listener error
    }
  });
}

/**
 * SQLite-backed Contacts Repository
 * All data survives app restarts while keeping live reactive subscriptions.
 */
class ContactsRepository implements IContactsRepository {
  /**
   * Retrieves all contacts, sorted alphabetically by name (or phone number if name is empty).
   */
  async getContacts(): Promise<Contact[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<ContactRow>(
      `SELECT * FROM contacts
       ORDER BY CASE WHEN name != '' THEN LOWER(name) ELSE LOWER(phoneNumber) END ASC`
    );
    return rows.map(mapRowToContact);
  }

  /**
   * Searches contacts locally by name or phone number.
   */
  async searchContacts(query: string): Promise<Contact[]> {
    const trimmed = query.trim();
    if (!trimmed) {
      return this.getContacts();
    }

    const cleanDigits = trimmed.replace(/\D/g, '');
    const db = await getDatabase();

    const rows = await db.getAllAsync<ContactRow>(
      `SELECT * FROM contacts
       WHERE LOWER(name) LIKE ? OR phoneNumber LIKE ?
       ORDER BY CASE WHEN name != '' THEN LOWER(name) ELSE LOWER(phoneNumber) END ASC`,
      `%${trimmed.toLowerCase()}%`,
      cleanDigits ? `%${cleanDigits}%` : `%${trimmed}%`
    );

    return rows.map(mapRowToContact);
  }

  /**
   * Looks up a single contact by their phone number or id.
   */
  async getContact(phoneNumber: string): Promise<Contact | null> {
    return this.getContactByNumber(phoneNumber);
  }

  /**
   * Looks up a single contact by their phone number digits.
   */
  async getContactByNumber(phoneNumber: string): Promise<Contact | null> {
    const clean = phoneNumber.replace(/\D/g, '');
    if (!clean) return null;

    const db = await getDatabase();
    const rows = await db.getAllAsync<ContactRow>('SELECT * FROM contacts');

    const found = rows.find((r) => {
      const contactClean = r.phoneNumber.replace(/\D/g, '');
      return (
        contactClean === clean ||
        (contactClean.length >= 10 && clean.length >= 10 && contactClean.slice(-10) === clean.slice(-10))
      );
    });

    return found ? mapRowToContact(found) : null;
  }

  /**
   * Saves or updates a contact in SQLite.
   */
  async addContact(contact: Contact): Promise<Contact> {
    const db = await getDatabase();
    const existing = await this.getContactByNumber(contact.phoneNumber);

    const contactId = existing?.id || contact.id || `contact_${Date.now()}`;
    const initials =
      contact.avatarInitials ||
      (contact.name
        ? contact.name
            .trim()
            .split(' ')
            .map((p) => p[0])
            .slice(0, 2)
            .join('')
            .toUpperCase()
        : '??');

    await db.runAsync(
      `INSERT OR REPLACE INTO contacts (
        id, name, phoneNumber, avatarUri, avatarInitials, status, isOnline, about, avatarKind, avatarValue, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      contactId,
      contact.name,
      contact.phoneNumber,
      contact.avatarUri ?? null,
      initials,
      contact.status ?? null,
      contact.isOnline ? 1 : 0,
      contact.about ?? null,
      contact.avatarKind ?? null,
      contact.avatarValue ?? null,
      new Date().toISOString()
    );

    // Synchronize conversation list row immediately
    const cleanDigits = contact.phoneNumber.replace(/\D/g, '');
    if (cleanDigits.length >= 10) {
      const last10 = cleanDigits.slice(-10);
      await db.runAsync(
        `UPDATE conversations SET 
          name = ?, 
          avatarInitials = ?,
          avatarKind = COALESCE(?, avatarKind),
          avatarValue = COALESCE(?, avatarValue)
         WHERE phoneNumber LIKE ? OR id = ? OR id = ?`,
        contact.name,
        initials ?? null,
        contact.avatarKind ?? null,
        contact.avatarValue ?? null,
        `%${last10}%`,
        `conv_${last10}`,
        contactId
      );
      conversationsRepository.notifyListeners();
    }

    notifyListeners();
    return {
      ...contact,
      id: contactId,
      avatarInitials: initials,
    };
  }

  /**
   * Updates local display name / nickname for a contact.
   */
  async updateContactName(phoneNumber: string, newName: string): Promise<Contact | null> {
    const existing = await this.getContactByNumber(phoneNumber);
    if (!existing) return null;

    const trimmed = newName.trim();
    const parts = trimmed.split(' ');
    const initials = trimmed
      ? (parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : parts[0].slice(0, 2)).toUpperCase()
      : existing.avatarInitials;

    const db = await getDatabase();
    await db.runAsync(
      `UPDATE contacts SET name = ?, avatarInitials = ? WHERE id = ?`,
      trimmed,
      initials ?? null,
      existing.id
    );

    // Synchronize conversation list row immediately
    const cleanDigits = (phoneNumber || '').replace(/\D/g, '');
    if (cleanDigits.length >= 10) {
      const last10 = cleanDigits.slice(-10);
      await db.runAsync(
        `UPDATE conversations SET name = ?, avatarInitials = ?
         WHERE phoneNumber LIKE ? OR id = ? OR id = ?`,
        trimmed,
        initials ?? null,
        `%${last10}%`,
        `conv_${last10}`,
        existing.id
      );
      conversationsRepository.notifyListeners();
    }

    notifyListeners();
    return {
      ...existing,
      name: trimmed,
      avatarInitials: initials,
    };
  }

  /**
   * Removes a contact from SQLite.
   */
  async deleteContact(phoneNumber: string): Promise<boolean> {
    const existing = await this.getContactByNumber(phoneNumber);
    if (!existing) return false;

    const db = await getDatabase();
    const res = await db.runAsync(`DELETE FROM contacts WHERE id = ?`, existing.id);

    if (res.changes > 0) {
      notifyListeners();
      return true;
    }
    return false;
  }

  /**
   * Updates a contact's server-synchronized profile metadata (about, avatarKind, avatarValue).
   */
  async updateProfileMetadata(
    phoneNumber: string,
    metadata: { about?: string; avatarKind?: string; avatarValue?: string; profileUpdatedAt?: string }
  ): Promise<void> {
    const existing = await this.getContactByNumber(phoneNumber);
    if (!existing) return;

    const db = await getDatabase();
    await db.runAsync(
      `UPDATE contacts
       SET about = COALESCE(?, about),
           avatarKind = COALESCE(?, avatarKind),
           avatarValue = COALESCE(?, avatarValue),
           profileUpdatedAt = COALESCE(?, profileUpdatedAt)
       WHERE id = ?`,
      metadata.about ?? null,
      metadata.avatarKind ?? null,
      metadata.avatarValue ?? null,
      metadata.profileUpdatedAt ?? null,
      existing.id
    );

    // Also update conversations table for this number
    const cleanDigits = phoneNumber.replace(/\D/g, '');
    if (cleanDigits.length >= 10) {
      const last10 = cleanDigits.slice(-10);
      await db.runAsync(
        `UPDATE conversations SET
          avatarKind = COALESCE(?, avatarKind),
          avatarValue = COALESCE(?, avatarValue)
         WHERE phoneNumber LIKE ? OR id = ? OR id = ?`,
        metadata.avatarKind ?? null,
        metadata.avatarValue ?? null,
        `%${last10}%`,
        `conv_${last10}`,
        existing.id
      );
      conversationsRepository.notifyListeners();
    }

    notifyListeners();
  }

  /**
   * Subscribes to changes in the contacts repository.
   */
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /**
   * Resets in-memory listeners when the active account changes.
   */
  reset(): void {
    listeners.clear();
  }
}

export const contactsRepository = new ContactsRepository();
