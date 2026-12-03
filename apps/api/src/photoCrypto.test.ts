import { beforeAll, describe, expect, it } from 'vitest';
import type { EncryptedPhoto } from './photoCrypto.js';

let encryptPhoto: (plaintext: Buffer, mimeType: string) => EncryptedPhoto;
let decryptPhoto: (photo: EncryptedPhoto) => Buffer;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'file:../photo-crypto-test.db';
  process.env.JWT_SECRET = '1'.repeat(64);
  process.env.PHOTO_ENCRYPTION_KEY = '2'.repeat(64);
  process.env.REPORT_SIGNING_KEY = '3'.repeat(64);
  process.env.CORS_ORIGINS = 'http://localhost:5173';
  process.env.MOCK_OIDC_CODE = 'test-mock-oidc-code-1234';
  const crypto = await import('./photoCrypto.js');
  encryptPhoto = crypto.encryptPhoto;
  decryptPhoto = crypto.decryptPhoto;
});

describe('photo encryption', () => {
  it('encrypts photos at rest and decrypts them with the configured key', () => {
    const plaintext = Buffer.from('patient photo bytes');
    const encrypted = encryptPhoto(plaintext, 'image/png');

    expect(encrypted.ciphertext.equals(plaintext)).toBe(false);
    expect(decryptPhoto(encrypted)).toEqual(plaintext);
    expect(encrypted.mimeType).toBe('image/png');
  });

  it('rejects ciphertext modified after encryption', () => {
    const encrypted = encryptPhoto(
      Buffer.from('patient photo bytes'),
      'image/jpeg',
    );
    encrypted.ciphertext[0] ^= 0xff;

    expect(() => decryptPhoto(encrypted)).toThrow();
  });
});
