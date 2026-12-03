import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { getConfig } from './config.js';

export interface EncryptedPhoto {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  mimeType: string;
}

export function encryptPhoto(
  plaintext: Buffer,
  mimeType: string,
): EncryptedPhoto {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    'aes-256-gcm',
    getConfig().photoEncryptionKey,
    iv,
  );
  const ciphertext = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
  ]);
  return {
    ciphertext,
    iv,
    authTag: cipher.getAuthTag(),
    mimeType,
  };
}

export function decryptPhoto(photo: {
  ciphertext: Uint8Array;
  iv: Uint8Array;
  authTag: Uint8Array;
}): Buffer {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    getConfig().photoEncryptionKey,
    photo.iv,
  );
  decipher.setAuthTag(photo.authTag);
  return Buffer.concat([
    decipher.update(photo.ciphertext),
    decipher.final(),
  ]);
}
