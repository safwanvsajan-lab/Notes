import { SafeKeychain } from '../security/SafeKeychain';
import {
  StorageType,
  Direction,
  KeyPairType,
  SessionRecordType,
  KeyHelper,
} from '@privacyresearch/libsignal-protocol-typescript';

const SERVICE_PREFIX = 'com.folionotes.signal.';
const PREKEY_POOL_START = 101;
const PREKEY_POOL_SIZE = 20;
const DEVICE_STATE_VERSION = 'v2';

export { PREKEY_POOL_START, PREKEY_POOL_SIZE, DEVICE_STATE_VERSION };

async function read(service: string): Promise<string | null> {
  const result = await SafeKeychain.getGenericPassword({ service });
  return result && typeof result.password === 'string' ? result.password : null;
}

async function write(service: string, value: string): Promise<void> {
  await SafeKeychain.setGenericPassword('folio-signal', value, { service });
}

async function remove(service: string): Promise<void> {
  await SafeKeychain.resetGenericPassword(service);
}

function encodeArrayBuffer(buf: ArrayBuffer): string {
  return Buffer.from(buf).toString('base64');
}

function decodeToArrayBuffer(b64: string): ArrayBuffer {
  const buf = Buffer.from(b64, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function serializeKeyPair(kp: KeyPairType): string {
  return JSON.stringify({
    pubKey: encodeArrayBuffer(kp.pubKey),
    privKey: encodeArrayBuffer(kp.privKey),
  });
}

function deserializeKeyPair(raw: string): KeyPairType {
  const parsed = JSON.parse(raw) as { pubKey: string; privKey: string };
  return {
    pubKey: decodeToArrayBuffer(parsed.pubKey),
    privKey: decodeToArrayBuffer(parsed.privKey),
  };
}

export class PersistentSignalProtocolStore implements StorageType {
  private identityKeyPair: KeyPairType | undefined;
  private registrationId: number | undefined;
  private readonly remoteIdentities = new Map<string, ArrayBuffer>();

  async initialize(): Promise<void> {
    const savedIdentity = await read(`${SERVICE_PREFIX}identity.v2`);
    const savedRegistration = await read(`${SERVICE_PREFIX}registration-id.v2`);

    if (savedIdentity && savedRegistration) {
      this.identityKeyPair = deserializeKeyPair(savedIdentity);
      this.registrationId = Number(savedRegistration);
      return;
    }

    this.identityKeyPair = await KeyHelper.generateIdentityKeyPair();
    this.registrationId = KeyHelper.generateRegistrationId();
    await write(`${SERVICE_PREFIX}identity.v2`, serializeKeyPair(this.identityKeyPair));
    await write(`${SERVICE_PREFIX}registration-id.v2`, String(this.registrationId));
  }

  async getIdentityKeyPair(): Promise<KeyPairType | undefined> {
    if (!this.identityKeyPair) {
      const saved = await read(`${SERVICE_PREFIX}identity.v2`);
      if (saved) this.identityKeyPair = deserializeKeyPair(saved);
    }
    return this.identityKeyPair;
  }

  async getLocalRegistrationId(): Promise<number | undefined> {
    if (this.registrationId === undefined) {
      const saved = await read(`${SERVICE_PREFIX}registration-id.v2`);
      if (saved) this.registrationId = Number(saved);
    }
    return this.registrationId;
  }

  async isTrustedIdentity(
    identifier: string,
    identityKey: ArrayBuffer,
    _direction: Direction
  ): Promise<boolean> {
    const cleanId = identifier.split('.')[0];
    const existing =
      this.remoteIdentities.get(cleanId) ??
      (await this.loadRemoteIdentity(cleanId));
    if (!existing) return true;
    return Buffer.from(existing).equals(Buffer.from(identityKey));
  }

  async saveIdentity(encodedAddress: string, publicKey: ArrayBuffer): Promise<boolean> {
    const cleanId = encodedAddress.split('.')[0];
    const service = `${SERVICE_PREFIX}remote.${cleanId}`;
    const existing =
      this.remoteIdentities.get(cleanId) ??
      (await this.loadRemoteIdentity(cleanId));

    if (existing) {
      const unchanged = Buffer.from(existing).equals(Buffer.from(publicKey));
      if (!unchanged) {
        throw new Error(`Remote identity changed for ${cleanId}; require safety-number re-verification.`);
      }
      return false;
    }

    this.remoteIdentities.set(cleanId, publicKey);
    await write(service, encodeArrayBuffer(publicKey));
    return true;
  }

  private async loadRemoteIdentity(cleanId: string): Promise<ArrayBuffer | undefined> {
    const saved = await read(`${SERVICE_PREFIX}remote.${cleanId}`);
    if (!saved) return undefined;
    const buf = decodeToArrayBuffer(saved);
    this.remoteIdentities.set(cleanId, buf);
    return buf;
  }

  async loadPreKey(keyId: string | number): Promise<KeyPairType | undefined> {
    const saved = await read(`${SERVICE_PREFIX}prekey.${keyId}`);
    return saved ? deserializeKeyPair(saved) : undefined;
  }

  async storePreKey(keyId: string | number, keyPair: KeyPairType): Promise<void> {
    await write(`${SERVICE_PREFIX}prekey.${keyId}`, serializeKeyPair(keyPair));
  }

  async removePreKey(keyId: string | number): Promise<void> {
    await remove(`${SERVICE_PREFIX}prekey.${keyId}`);
  }

  async listAvailablePreKeyIds(): Promise<number[]> {
    const ids: number[] = [];
    for (let id = PREKEY_POOL_START; id < PREKEY_POOL_START + PREKEY_POOL_SIZE; id += 1) {
      if ((await read(`${SERVICE_PREFIX}prekey.${id}`)) !== null) {
        ids.push(id);
      }
    }
    return ids;
  }

  async loadSignedPreKey(keyId: string | number): Promise<KeyPairType | undefined> {
    const saved = await read(`${SERVICE_PREFIX}signed-prekey.${keyId}`);
    return saved ? deserializeKeyPair(saved) : undefined;
  }

  async storeSignedPreKey(keyId: string | number, keyPair: KeyPairType): Promise<void> {
    await write(`${SERVICE_PREFIX}signed-prekey.${keyId}`, serializeKeyPair(keyPair));
  }

  async removeSignedPreKey(keyId: string | number): Promise<void> {
    await remove(`${SERVICE_PREFIX}signed-prekey.${keyId}`);
  }

  async loadSession(encodedAddress: string): Promise<SessionRecordType | undefined> {
    const saved = await read(`${SERVICE_PREFIX}session.${encodedAddress}`);
    return saved ?? undefined;
  }

  async storeSession(encodedAddress: string, record: SessionRecordType): Promise<void> {
    await write(`${SERVICE_PREFIX}session.${encodedAddress}`, record);
  }

  async removeSession(encodedAddress: string): Promise<void> {
    await remove(`${SERVICE_PREFIX}session.${encodedAddress}`);
  }

  async removeAllSessions(identifier: string): Promise<void> {
    await remove(`${SERVICE_PREFIX}session.${identifier}.1`);
  }
}
