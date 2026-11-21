import * as SQLite from 'expo-sqlite';
import { accountScope } from '../services/accounts/accountScope';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let currentDbName: string | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

interface Migration {
  id: number;
  name: string;
  up: (db: SQLite.SQLiteDatabase) => Promise<void>;
}

const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: '001_initial_schema',
    up: async (db) => {
      // 1. Contacts table
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS contacts (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          phoneNumber TEXT NOT NULL UNIQUE,
          avatarUri TEXT,
          avatarInitials TEXT,
          status TEXT,
          isOnline INTEGER DEFAULT 0,
          createdAt TEXT NOT NULL
        );
      `);

      // 2. Blocked numbers table
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS blocked (
          phoneNumber TEXT PRIMARY KEY NOT NULL,
          createdAt TEXT NOT NULL
        );
      `);

      // 3. Conversations summary table
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS conversations (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          phoneNumber TEXT,
          avatarUri TEXT,
          avatarInitials TEXT,
          isOnline INTEGER DEFAULT 0,
          isMuted INTEGER DEFAULT 0,
          isEncrypted INTEGER DEFAULT 1,
          lastMessage TEXT NOT NULL,
          lastMessageTime TEXT NOT NULL,
          rawTimestamp INTEGER NOT NULL,
          unreadCount INTEGER DEFAULT 0,
          isOutgoing INTEGER DEFAULT 0,
          deliveryStatus TEXT DEFAULT 'pending'
        );
      `);

      // 4. Messages table
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS messages (
          id TEXT PRIMARY KEY NOT NULL,
          conversationId TEXT NOT NULL,
          senderNumber TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'text',
          body TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending'
        );
      `);

      // 5. Pending outgoing messages queue for offline resilience
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS pending_messages (
          messageId TEXT PRIMARY KEY NOT NULL,
          conversationId TEXT NOT NULL,
          recipientNumber TEXT NOT NULL,
          body TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          retryCount INTEGER DEFAULT 0
        );
      `);

      // 6. Indexes
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages(conversationId, createdAt DESC);
        CREATE INDEX IF NOT EXISTS idx_conversations_timestamp ON conversations(rawTimestamp DESC);
        CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(name ASC);
        CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(phoneNumber ASC);
        CREATE INDEX IF NOT EXISTS idx_pending_created ON pending_messages(createdAt ASC);
      `);
    },
  },
  {
    id: 2,
    name: '002_message_timestamps_and_forwarding',
    up: async (db) => {
      // Add sentAt, deliveredAt, readAt, isForwarded columns to messages
      const columns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(messages)'
      );
      const colNames = new Set(columns.map((c) => c.name));

      if (!colNames.has('sentAt')) {
        await db.execAsync('ALTER TABLE messages ADD COLUMN sentAt TEXT;');
      }
      if (!colNames.has('deliveredAt')) {
        await db.execAsync('ALTER TABLE messages ADD COLUMN deliveredAt TEXT;');
      }
      if (!colNames.has('readAt')) {
        await db.execAsync('ALTER TABLE messages ADD COLUMN readAt TEXT;');
      }
      if (!colNames.has('isForwarded')) {
        await db.execAsync('ALTER TABLE messages ADD COLUMN isForwarded INTEGER DEFAULT 0;');
      }
    },
  },
  {
    id: 3,
    name: '003_local_settings',
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS local_settings (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );
      `);
    },
  },
  {
    id: 4,
    name: '004_link_previews',
    up: async (db) => {
      const columns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(messages)'
      );
      const colNames = new Set(columns.map((c) => c.name));
      if (!colNames.has('linkPreview')) {
        await db.execAsync('ALTER TABLE messages ADD COLUMN linkPreview TEXT;');
      }

      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS link_previews (
          url TEXT PRIMARY KEY NOT NULL,
          title TEXT,
          description TEXT,
          imageUrl TEXT,
          fetchedAt TEXT NOT NULL
        );
      `);
    },
  },
  {
    id: 5,
    name: '005_attachments',
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS attachments (
          id TEXT PRIMARY KEY NOT NULL,
          messageId TEXT NOT NULL,
          conversationId TEXT NOT NULL,
          kind TEXT NOT NULL,
          mime TEXT NOT NULL,
          fileName TEXT NOT NULL,
          sizeBytes INTEGER NOT NULL,
          width INTEGER,
          height INTEGER,
          localPath TEXT,
          thumbBase64 TEXT,
          remoteId TEXT,
          keyRef TEXT,
          status TEXT NOT NULL,
          progress REAL DEFAULT 0,
          createdAt TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_attachments_msg ON attachments(messageId);
        CREATE INDEX IF NOT EXISTS idx_attachments_conv ON attachments(conversationId);
      `);
    },
  },
  {
    id: 6,
    name: '006_attachment_error_reason',
    up: async (db) => {
      try {
        await db.execAsync(`ALTER TABLE attachments ADD COLUMN errorReason TEXT;`);
      } catch {
        // column may already exist
      }
    },
  },
  {
    id: 7,
    name: '007_voice_attachments',
    up: async (db) => {
      const columns = await db.getAllAsync<{ name: string }>(
        'PRAGMA table_info(attachments)'
      );
      const colNames = new Set(columns.map((c) => c.name));
      if (!colNames.has('durationMs')) {
        await db.execAsync('ALTER TABLE attachments ADD COLUMN durationMs INTEGER;');
      }
      if (!colNames.has('waveform')) {
        await db.execAsync('ALTER TABLE attachments ADD COLUMN waveform TEXT;');
      }
      if (!colNames.has('isListened')) {
        await db.execAsync('ALTER TABLE attachments ADD COLUMN isListened INTEGER DEFAULT 0;');
      }
    },
  },
  {
    id: 8,
    name: '008_profile_metadata',
    up: async (db) => {
      // 1. Add profile fields to contacts
      const contactCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(contacts)');
      const contactColNames = new Set(contactCols.map((c) => c.name));
      if (!contactColNames.has('about')) {
        await db.execAsync('ALTER TABLE contacts ADD COLUMN about TEXT;');
      }
      if (!contactColNames.has('avatarKind')) {
        await db.execAsync('ALTER TABLE contacts ADD COLUMN avatarKind TEXT;');
      }
      if (!contactColNames.has('avatarValue')) {
        await db.execAsync('ALTER TABLE contacts ADD COLUMN avatarValue TEXT;');
      }
      if (!contactColNames.has('profileUpdatedAt')) {
        await db.execAsync('ALTER TABLE contacts ADD COLUMN profileUpdatedAt TEXT;');
      }

      // 2. Add avatar metadata to conversations
      const convCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(conversations)');
      const convColNames = new Set(convCols.map((c) => c.name));
      if (!convColNames.has('avatarKind')) {
        await db.execAsync('ALTER TABLE conversations ADD COLUMN avatarKind TEXT;');
      }
      if (!convColNames.has('avatarValue')) {
        await db.execAsync('ALTER TABLE conversations ADD COLUMN avatarValue TEXT;');
      }
    },
  },
  {
    id: 9,
    name: '009_calls_history',
    up: async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS calls (
          id TEXT PRIMARY KEY NOT NULL,
          callId TEXT NOT NULL UNIQUE,
          phoneNumber TEXT NOT NULL,
          direction TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'voice',
          startedAt TEXT NOT NULL,
          connectedAt TEXT,
          endedAt TEXT,
          outcome TEXT NOT NULL,
          duration INTEGER DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_calls_started ON calls(startedAt DESC);
        CREATE INDEX IF NOT EXISTS idx_calls_phone ON calls(phoneNumber ASC);
        CREATE INDEX IF NOT EXISTS idx_calls_outcome ON calls(outcome ASC);
      `);
    },
  },
];

/**
 * Runs versioned SQLite migrations.
 */
async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  // Ensure migrations registry exists
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = await db.getAllAsync<{ id: number; name: string }>(
    'SELECT id, name FROM migrations ORDER BY id ASC'
  );
  const appliedIds = new Set(appliedRows.map((r) => r.id));

  for (const migration of MIGRATIONS) {
    if (!appliedIds.has(migration.id)) {
      await migration.up(db);
      await db.runAsync(
        'INSERT INTO migrations (id, name, applied_at) VALUES (?, ?, ?)',
        migration.id,
        migration.name,
        new Date().toISOString()
      );
    }
  }
}

/**
 * Returns the SQLiteDatabase instance for the ACTIVE account scope.
 * Throws if no account session is active.
 */
export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  const scope = accountScope.requireActiveScope();
  const targetDbName = scope.dbName;

  if (dbInstance && currentDbName === targetDbName) {
    return dbInstance;
  }

  if (initPromise && currentDbName === targetDbName) {
    return initPromise;
  }

  // If a different database is currently open, close it first
  if (dbInstance && currentDbName !== targetDbName) {
    try {
      await dbInstance.closeAsync();
    } catch {
      // Ignore close error
    }
    dbInstance = null;
    currentDbName = null;
  }

  initPromise = (async () => {
    try {
      const db = await SQLite.openDatabaseAsync(targetDbName);
      dbInstance = db;
      currentDbName = targetDbName;
      await runMigrations(db);
      return db;
    } catch (err) {
      dbInstance = null;
      currentDbName = null;
      initPromise = null;
      throw err;
    }
  })();

  return initPromise;
}

/**
 * Closes the currently active SQLite database instance.
 */
export async function closeActiveDatabase(): Promise<void> {
  if (dbInstance) {
    try {
      await dbInstance.closeAsync();
    } catch {
      // Ignore close error
    }
    dbInstance = null;
    currentDbName = null;
    initPromise = null;
  }
}

/**
 * Permanently deletes a specific account's SQLite database file.
 */
export async function deleteAccountDatabase(accountId: string): Promise<void> {
  const dbName = `voxora_${accountId}.db`;
  if (currentDbName === dbName) {
    await closeActiveDatabase();
  }
  try {
    await SQLite.deleteDatabaseAsync(dbName);
  } catch {
    // Ignore if file doesn't exist
  }
}

/**
 * Permanently deletes all messages, conversations, and pending messages,
 * running VACUUM to reclaim space. Contacts, blocked list, and settings are preserved.
 */
export async function deleteAllMessages(): Promise<void> {
  const db = await getDatabase();
  await db.execAsync(`
    DELETE FROM messages;
    DELETE FROM conversations;
    DELETE FROM pending_messages;
    VACUUM;
  `);
}

/**
 * Permanently wipes all tables and settings from local SQLite storage.
 */
export async function resetDatabase(): Promise<void> {
  const db = await getDatabase();
  await db.execAsync(`
    DELETE FROM messages;
    DELETE FROM conversations;
    DELETE FROM contacts;
    DELETE FROM blocked;
    DELETE FROM pending_messages;
    DELETE FROM local_settings;
    VACUUM;
  `);
}
