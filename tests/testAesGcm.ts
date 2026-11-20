import { AESEncryptionKey, aesEncryptAsync, aesDecryptAsync, getRandomBytes } from 'expo-crypto';

export async function runAesGcmBenchmark(): Promise<{
  sizeBytes: number;
  encryptMs: number;
  decryptMs: number;
  success: boolean;
}> {
  try {
    console.log('[AES-BENCHMARK] Starting 10 MB AES-256-GCM Benchmark...');
    const sizeBytes = 10 * 1024 * 1024; // 10 MB
    // Allocate 10 MB buffer
    const plaintext = new Uint8Array(sizeBytes);
    for (let i = 0; i < 1000; i++) {
      plaintext[i] = (i * 31) % 256;
    }

    const key = await AESEncryptionKey.generate(256);
    const nonce = getRandomBytes(12); // Standard 96-bit GCM IV

    // 1. Measure Encryption
    const t0 = Date.now();
    const sealedData = await aesEncryptAsync(plaintext, key, {
      nonce: { bytes: nonce },
    });
    const encryptMs = Date.now() - t0;
    console.log(`[AES-BENCHMARK] 10 MB Encrypted in ${encryptMs} ms`);

    // 2. Measure Decryption
    const t1 = Date.now();
    const decrypted = await aesDecryptAsync(sealedData, key);
    const decryptMs = Date.now() - t1;
    console.log(`[AES-BENCHMARK] 10 MB Decrypted in ${decryptMs} ms`);

    const decLen = decrypted instanceof Uint8Array ? decrypted.byteLength : 0;
    const success = decLen === sizeBytes;
    console.log(`[AES-BENCHMARK] Verification success=${success}, decrypted size=${decLen}`);

    return { sizeBytes, encryptMs, decryptMs, success };
  } catch (err: any) {
    console.error('[AES-BENCHMARK] Error:', err);
    return { sizeBytes: 0, encryptMs: -1, decryptMs: -1, success: false };
  }
}
