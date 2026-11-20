import QuickCrypto from 'react-native-quick-crypto';

export interface EncryptedBlobResult {
  encryptedPayloadBuffer: Buffer;
  cipherKeyBase64: string;
  ivBase64: string;
  hmacBase64: string;
}

export class MediaCipher {
  static encryptAttachmentBuffer(plaintext: Buffer): EncryptedBlobResult {
    const masterSecret = QuickCrypto.randomBytes(64);
    const aesKey = masterSecret.subarray(0, 32);
    const hmacKey = masterSecret.subarray(32, 64);
    const iv = QuickCrypto.randomBytes(12);

    const cipher = QuickCrypto.createCipheriv('aes-256-gcm', aesKey, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const gcmTag = cipher.getAuthTag();

    const packedCiphertext = Buffer.concat([gcmTag, ciphertext]);

    const hmac = QuickCrypto.createHmac('sha256', hmacKey);
    hmac.update(iv);
    hmac.update(packedCiphertext);
    const hmacDigest = hmac.digest();

    return {
      encryptedPayloadBuffer: packedCiphertext,
      cipherKeyBase64: masterSecret.toString('base64'),
      ivBase64: iv.toString('base64'),
      hmacBase64: hmacDigest.toString('base64'),
    };
  }

  static decryptAttachmentBuffer(
    encryptedPayloadBuffer: Buffer,
    cipherKeyBase64: string,
    ivBase64: string,
    expectedHmacBase64: string
  ): Buffer {
    const masterSecret = Buffer.from(cipherKeyBase64, 'base64');
    const aesKey = masterSecret.subarray(0, 32);
    const hmacKey = masterSecret.subarray(32, 64);
    const iv = Buffer.from(ivBase64, 'base64');

    const hmac = QuickCrypto.createHmac('sha256', hmacKey);
    hmac.update(iv);
    hmac.update(encryptedPayloadBuffer);
    const computedHmac = hmac.digest();
    const expectedHmac = Buffer.from(expectedHmacBase64, 'base64');

    if (
      computedHmac.length !== expectedHmac.length ||
      !constantTimeEqual(computedHmac, expectedHmac)
    ) {
      throw new Error('Encrypted attachment failed HMAC verification');
    }

    const gcmTag = encryptedPayloadBuffer.subarray(0, 16);
    const ciphertext = encryptedPayloadBuffer.subarray(16);

    const decipher = QuickCrypto.createDecipheriv('aes-256-gcm', vaultKeyFromSlice(aesKey), iv);
    decipher.setAuthTag(gcmTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }
}

function vaultKeyFromSlice(buf: Buffer): Buffer {
  return buf;
}
function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}
