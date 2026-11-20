import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config.js';

export interface StorageObjectMetadata {
  size: number;
  exists: boolean;
}

export interface ISupabaseStorageService {
  createSignedUploadUrl(objectPath: string, expiresIn?: number): Promise<string>;
  createSignedDownloadUrl(objectPath: string, expiresIn?: number): Promise<string>;
  deleteObject(objectPath: string): Promise<boolean>;
  deleteObjects(objectPaths: string[]): Promise<number>;
  getObjectMetadata(objectPath: string): Promise<StorageObjectMetadata | null>;
  listObjects(): Promise<{ name: string; size: number }[]>;
  ensureBucket?(): Promise<void>;
}

export class RealSupabaseStorageService implements ISupabaseStorageService {
  private client: SupabaseClient | null = null;
  private bucket: string;

  constructor() {
    this.bucket = config.SUPABASE_MEDIA_BUCKET;
    if (config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY && !config.SUPABASE_URL.includes('mock-supabase')) {
      this.client = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY);
    }
  }

  async ensureBucket(): Promise<void> {
    try {
      const client = this.getClient();
      const { data: bucket, error: getError } = await client.storage.getBucket(this.bucket);
      if (getError || !bucket) {
        console.log(`[Storage] Bucket '${this.bucket}' not found. Auto-creating private bucket '${this.bucket}'...`);
        const { error: createError } = await client.storage.createBucket(this.bucket, {
          public: false,
          fileSizeLimit: config.MEDIA_MAX_DOCUMENT_BYTES || 10485760,
        });
        if (createError && !createError.message?.includes('already exists')) {
          console.warn(`[Storage] Auto-create bucket note: ${createError.message}`);
        } else {
          console.log(`[Storage] Private bucket '${this.bucket}' verified.`);
        }
      }
    } catch (err: any) {
      console.warn(`[Storage] ensureBucket note: ${err?.message || err}`);
    }
  }

  private getClient(): SupabaseClient {
    if (!this.client) {
      if (config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY) {
        this.client = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY);
      } else {
        throw new Error('Supabase Storage is not configured (SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing).');
      }
    }
    return this.client;
  }

  async createSignedUploadUrl(objectPath: string, expiresIn: number = 3600): Promise<string> {
    const { data, error } = await this.getClient().storage
      .from(this.bucket)
      .createSignedUploadUrl(objectPath);
    if (error || !data) {
      throw new Error(`Failed to create signed upload URL: ${error?.message || 'Unknown error'}`);
    }
    return data.signedUrl;
  }

  async createSignedDownloadUrl(objectPath: string, expiresIn: number = 60): Promise<string> {
    const { data, error } = await this.getClient().storage
      .from(this.bucket)
      .createSignedUrl(objectPath, expiresIn);
    if (error || !data) {
      throw new Error(`Failed to create signed download URL: ${error?.message || 'Unknown error'}`);
    }
    return data.signedUrl;
  }

  async deleteObject(objectPath: string): Promise<boolean> {
    const { error } = await this.getClient().storage
      .from(this.bucket)
      .remove([objectPath]);
    return !error;
  }

  async deleteObjects(objectPaths: string[]): Promise<number> {
    if (objectPaths.length === 0) return 0;
    const { data, error } = await this.getClient().storage
      .from(this.bucket)
      .remove(objectPaths);
    if (error || !data) return 0;
    return data.length;
  }

  async getObjectMetadata(objectPath: string): Promise<StorageObjectMetadata | null> {
    const dir = objectPath.includes('/') ? objectPath.substring(0, objectPath.lastIndexOf('/')) : '';
    const fileName = objectPath.includes('/') ? objectPath.substring(objectPath.lastIndexOf('/') + 1) : objectPath;

    const { data, error } = await this.getClient().storage
      .from(this.bucket)
      .list(dir, { search: fileName });

    if (error || !data) return null;
    const match = data.find((item) => item.name === fileName);
    if (!match) return { exists: false, size: 0 };

    return {
      exists: true,
      size: (match.metadata as any)?.size || (match as any).size || 0,
    };
  }

  async listObjects(): Promise<{ name: string; size: number }[]> {
    const { data, error } = await this.getClient().storage
      .from(this.bucket)
      .list();
    if (error || !data) return [];
    return data.map((d) => ({
      name: d.name,
      size: (d.metadata as any)?.size || (d as any).size || 0,
    }));
  }
}

/**
 * In-memory Mock Storage for unit tests and local fallback
 */
export class MockSupabaseStorageService implements ISupabaseStorageService {
  public objects: Map<string, { size: number; content?: Buffer }> = new Map();

  async createSignedUploadUrl(objectPath: string, expiresIn: number = 3600): Promise<string> {
    return `https://mock-storage.voxora.test/upload/${objectPath}?expires=${Date.now() + expiresIn * 1000}&token=mock_upload_token`;
  }

  async createSignedDownloadUrl(objectPath: string, expiresIn: number = 60): Promise<string> {
    return `https://mock-storage.voxora.test/download/${objectPath}?expires=${Date.now() + expiresIn * 1000}&token=mock_download_token`;
  }

  async deleteObject(objectPath: string): Promise<boolean> {
    return this.objects.delete(objectPath);
  }

  async deleteObjects(objectPaths: string[]): Promise<number> {
    let deleted = 0;
    for (const p of objectPaths) {
      if (this.objects.delete(p)) deleted++;
    }
    return deleted;
  }

  async getObjectMetadata(objectPath: string): Promise<StorageObjectMetadata | null> {
    const obj = this.objects.get(objectPath);
    if (!obj) return { exists: false, size: 0 };
    return { exists: true, size: obj.size };
  }

  async listObjects(): Promise<{ name: string; size: number }[]> {
    return Array.from(this.objects.entries()).map(([name, val]) => ({
      name,
      size: val.size,
    }));
  }

  // Test helper
  putObject(objectPath: string, size: number) {
    this.objects.set(objectPath, { size });
  }

  clear() {
    this.objects.clear();
  }
}

let activeStorageService: ISupabaseStorageService =
  config.NODE_ENV === 'test' || config.SUPABASE_URL.includes('mock-supabase')
    ? new MockSupabaseStorageService()
    : new RealSupabaseStorageService();

export function getStorageService(): ISupabaseStorageService {
  return activeStorageService;
}

export function setStorageService(service: ISupabaseStorageService): void {
  activeStorageService = service;
}
