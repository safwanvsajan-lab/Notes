import { getRandomBytes } from 'expo-crypto';
import { SafeKeychain } from './SafeKeychain';

const DEVICE_ID_SERVICE = 'com.folionotes.device.identity.1';
const BASE64_URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * Encode bytes as unpadded Base64URL without relying on Buffer or the
 * react-native-quick-base64 native JSI module.
 */
function encodeBase64Url(bytes: Uint8Array): string {
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0;
    const c = hasC ? bytes[i + 2] : 0;

    output += BASE64_URL_ALPHABET[(a >>> 2) & 63];
    output += BASE64_URL_ALPHABET[((a & 3) << 4) | (b >>> 4)];
    if (hasB) output += BASE64_URL_ALPHABET[((b & 15) << 2) | (c >>> 6)];
    if (hasC) output += BASE64_URL_ALPHABET[c & 63];
  }
  return output;
}

function createSecureDeviceId(): string {
  // Expo Crypto obtains bytes from the platform CSPRNG. The 32-byte
  // identity remains stored only in this device's Keychain.
  const bytes = getRandomBytes(32);
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) {
    throw new Error('Expo Crypto did not return 32 secure random bytes.');
  }
  const deviceId = encodeBase64Url(bytes);
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(deviceId)) {
    throw new Error('Secure device identity has an invalid format.');
  }
  return deviceId;
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string') return error;
  return 'Unknown device identity error';
}

export class DeviceIdentity {
  static async getOrCreateId(): Promise<string> {
    let stage = 'reading the existing device identity from Keychain';
    try {
      const existing = await SafeKeychain.getGenericPassword({ service: DEVICE_ID_SERVICE });
      if (existing?.password) return existing.password;

      stage = 'generating a secure device identity';
      const deviceId = createSecureDeviceId();

      stage = 'saving the device identity in Keychain';
      await SafeKeychain.setGenericPassword('folio-device', deviceId, {
        service: DEVICE_ID_SERVICE,
      });
      return deviceId;
    } catch (error) {
      throw new Error(`Device identity failed while ${stage}: ${messageOf(error)}`);
    }
  }
}
