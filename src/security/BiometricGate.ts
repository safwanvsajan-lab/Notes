import ReactNativeBiometrics, { BiometryTypes } from 'react-native-biometrics';
import QuickCrypto from 'react-native-quick-crypto';
import * as SecureStore from 'expo-secure-store';
import { Buffer as RuntimeBuffer } from '@craftzdog/react-native-buffer';

const rnBiometrics = new ReactNativeBiometrics({ allowDeviceCredentials: false });

// The vault key is stored as a freshly generated, biometric-protected Keychain item.
// The marker is deliberately separate and has no biometric gate: it lets us
// distinguish a never-created vault from a key that became unavailable after
// a Face ID enrollment change. Never replace an initialized but unreadable key.
const VAULT_MASTER_KEY = 'folio_vault_master_key_v3';
const VAULT_MASTER_KEY_MARKER = 'folio_vault_master_key_state_v3';
const VAULT_KEY_OPTIONS = {
  keychainService: 'com.folionotes.vault.masterkey.securestore.v3',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  requireAuthentication: true,
  authenticationPrompt: 'Unlock your private Notes',
};
const VAULT_MARKER_OPTIONS = {
  keychainService: 'com.folionotes.vault.metadata.v3',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const DEFAULT_TRIGGER_SHA256 = QuickCrypto.createHash('sha256')
  .update('irfuuu', 'utf8')
  .digest('hex');

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  try { return JSON.stringify(error) || 'Unknown secure-storage error'; } catch {
    return 'Unknown secure-storage error';
  }
}

const VAULT_BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeBase64(bytes: Uint8Array): string {
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0;
    const c = hasC ? bytes[i + 2] : 0;
    output += VAULT_BASE64_ALPHABET[(a >>> 2) & 63];
    output += VAULT_BASE64_ALPHABET[((a & 3) << 4) | (b >>> 4)];
    output += hasB
      ? VAULT_BASE64_ALPHABET[((b & 15) << 2) | (c >>> 6)]
      : '=';
    output += hasC ? VAULT_BASE64_ALPHABET[c & 63] : '=';
  }
  return output;
}

function decodeBase64(encoded: string): Uint8Array {
  const normalized = encoded
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/\s/g, '')
    .replace(/=+$/g, '');

  if (normalized.length % 4 === 1) {
    throw new Error('The protected vault key has invalid Base64 data.');
  }

  const lookup = new Int16Array(128).fill(-1);
  for (let i = 0; i < VAULT_BASE64_ALPHABET.length; i += 1) {
    lookup[VAULT_BASE64_ALPHABET.charCodeAt(i)] = i;
  }

  const output = new Uint8Array(Math.floor((normalized.length * 6) / 8));
  let accumulator = 0;
  let bits = 0;
  let offset = 0;

  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    const value = code < 128 ? lookup[code] : -1;
    if (value < 0) throw new Error('The protected vault key has invalid Base64 data.');

    accumulator = (accumulator << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output[offset++] = (accumulator >>> bits) & 0xff;
      accumulator &= (1 << bits) - 1;
    }
  }

  return output.subarray(0, offset);
}

function generateSecureRandomBytes(length: number): Buffer {
  // react-native-get-random-values uses the platform's secure random source.
  // Call it directly so vault initialization does not depend on QuickCrypto's
  // randomBytes wrapper (which has failed in some sideloaded iOS builds).
  const cryptoObject = (globalThis as any).crypto;
  const getRandomValues = cryptoObject?.getRandomValues;

  if (typeof getRandomValues !== 'function') {
    throw new Error(
      'Secure random generation is unavailable: crypto.getRandomValues() was not installed by react-native-get-random-values.'
    );
  }

  const bytes = new Uint8Array(length);
  getRandomValues.call(cryptoObject, bytes);
  if (bytes.length !== length) {
    throw new Error('The native secure random generator returned an invalid number of bytes.');
  }

  return RuntimeBuffer.from(bytes) as unknown as Buffer;
}

function decodeVaultKey(encoded: string): Buffer {
  const bytes = decodeBase64(encoded);
  if (bytes.length !== 32) {
    throw new Error('The protected vault key has an invalid length. It was not replaced.');
  }
  return RuntimeBuffer.from(bytes) as unknown as Buffer;
}

export class BiometricGate {
  static lastError: string | null = null;

  static matchesSecretTrigger(
    candidateInput: string,
    storedDigestHex = DEFAULT_TRIGGER_SHA256
  ): boolean {
    const normalized = candidateInput.trim().toLowerCase();
    if (!normalized) return false;
    const candidateHash = QuickCrypto.createHash('sha256').update(normalized, 'utf8').digest();
    const expectedBuffer = RuntimeBuffer.from(storedDigestHex, 'hex');
    if (candidateHash.length !== expectedBuffer.length) return false;
    return constantTimeEqual(candidateHash, expectedBuffer);
  }

  private static async promptForVaultCreation(message: string): Promise<boolean> {
    const simplePrompt = (rnBiometrics as unknown as {
      simplePrompt?: (options: { promptMessage: string; cancelButtonText: string }) =>
        Promise<{ success: boolean }>;
    }).simplePrompt;

    if (typeof simplePrompt !== 'function') {
      throw new Error('The native biometric module does not expose simplePrompt(). Rebuild the iOS app with react-native-biometrics linked.');
    }

    const result = await simplePrompt.call(rnBiometrics, {
      promptMessage: message,
      cancelButtonText: 'Cancel',
    });
    if (!result || typeof result.success !== 'boolean') {
      throw new Error('The biometric module returned an invalid authentication result.');
    }
    return result.success;
  }

  static async authenticateAndUnsealVaultKey(): Promise<Buffer | null> {
    this.lastError = null;
    let stage = 'checking biometric sensor availability';

    try {
      const isSensorAvailable = (rnBiometrics as unknown as {
        isSensorAvailable?: () => Promise<{ available: boolean; biometryType?: string }>;
      }).isSensorAvailable;
      if (typeof isSensorAvailable !== 'function') {
        throw new Error('The native biometric module does not expose isSensorAvailable(). Rebuild the iOS app with react-native-biometrics linked.');
      }

      const { available, biometryType } = await isSensorAvailable.call(rnBiometrics);
      if (!available || !biometryType) {
        this.lastError = 'Biometric authentication is not available on this device.';
        return null;
      }

      const promptTitle = biometryType === BiometryTypes.FaceID
        ? 'Verify identity to open your private vault'
        : 'Authenticate to open your private vault';

      stage = 'checking the vault initialization state';
      const marker = await SecureStore.getItemAsync(
        VAULT_MASTER_KEY_MARKER,
        VAULT_MARKER_OPTIONS
      );

      if (marker === 'ready' || marker === 'creating') {
        stage = 'reading the biometric-protected vault key';
        const savedKey = await SecureStore.getItemAsync(
          VAULT_MASTER_KEY,
          VAULT_KEY_OPTIONS
        );

        if (!savedKey) {
          throw new Error(
            'The vault was previously initialized, but its biometric-protected key is unavailable. It may have been invalidated by a Face ID enrollment change. Refusing to create a replacement so existing vault data is not lost.'
          );
        }

        if (marker !== 'ready') {
          stage = 'completing the vault initialization marker';
          await SecureStore.setItemAsync(
            VAULT_MASTER_KEY_MARKER,
            'ready',
            VAULT_MARKER_OPTIONS
          );
        }

        return decodeVaultKey(savedKey);
      }

      // Recover a key if the process stopped after writing the protected key
      // but before writing the ready marker.
      stage = 'checking for a previously written protected vault key';
      const recoverableKey = await SecureStore.getItemAsync(
        VAULT_MASTER_KEY,
        VAULT_KEY_OPTIONS
      );
      if (recoverableKey) {
        stage = 'recording the recovered vault initialization state';
        await SecureStore.setItemAsync(
          VAULT_MASTER_KEY_MARKER,
          'ready',
          VAULT_MARKER_OPTIONS
        );
        return decodeVaultKey(recoverableKey);
      }

      const createPromptTitle = biometryType === BiometryTypes.FaceID
        ? 'Verify identity to create your private vault'
        : 'Authenticate to create your private vault';
      stage = 'confirming Face ID before creating the vault key';
      const authenticated = await this.promptForVaultCreation(createPromptTitle);
      if (!authenticated) {
        this.lastError = 'Biometric verification was cancelled or failed.';
        return null;
      }

      stage = 'generating the secure vault key';
      const newVaultKey = generateSecureRandomBytes(32);
      const encodedKey = encodeBase64(newVaultKey);

      // Mark creation as pending before writing. If the app is interrupted,
      // the next attempt will first try to recover the same key and will fail
      // closed if the existing protected key can no longer be read.
      stage = 'starting secure vault initialization';
      await SecureStore.setItemAsync(
        VAULT_MASTER_KEY_MARKER,
        'creating',
        VAULT_MARKER_OPTIONS
      );

      try {
        stage = 'saving the biometric-protected vault key in iOS Keychain';
        await SecureStore.setItemAsync(
          VAULT_MASTER_KEY,
          encodedKey,
          VAULT_KEY_OPTIONS
        );

        stage = 'finalizing secure vault initialization';
        await SecureStore.setItemAsync(
          VAULT_MASTER_KEY_MARKER,
          'ready',
          VAULT_MARKER_OPTIONS
        );
      } catch (error) {
        await SecureStore.deleteItemAsync(
          VAULT_MASTER_KEY_MARKER,
          VAULT_MARKER_OPTIONS
        ).catch(() => undefined);
        throw error;
      }

      return newVaultKey;
    } catch (error) {
      this.lastError = `${stage}: ${errorMessage(error)}`;
      return null;
    }
  }
}
