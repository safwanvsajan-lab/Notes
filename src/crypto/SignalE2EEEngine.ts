import '../polyfills';
import QuickCrypto from 'react-native-quick-crypto';
import {
  SignalProtocolAddress,
  SessionBuilder,
  SessionCipher,
  KeyHelper,
  Direction,
  KeyPairType,
  setWebCrypto,
} from '@privacyresearch/libsignal-protocol-typescript';
import { SafeKeychain } from '../security/SafeKeychain';
import { DecryptedMessageContent } from '../types';
import {
  PersistentSignalProtocolStore,
  PREKEY_POOL_START,
  PREKEY_POOL_SIZE,
} from './PersistentSignalStores';

// Ensure @privacyresearch/libsignal-protocol-typescript uses our NUL-byte-safe WebCrypto subtle implementation
if (typeof globalThis.crypto !== 'undefined') {
  setWebCrypto(globalThis.crypto as unknown as Crypto);
}

const SIGNED_PREKEY_SIG_SERVICE = 'com.folionotes.signal.signed-prekey-sig.1';

export interface PublicPreKeyBundleDTO {
  userId: string;
  registrationId: number;
  deviceId: number;
  identityKeyBase64: string;
  signedPreKeyId: number;
  signedPreKeyPublicBase64: string;
  signedPreKeySignatureBase64: string;
  oneTimePreKeyId: number;
  oneTimePreKeyPublicBase64: string;
}

function toArrayBuffer(b64: string): ArrayBuffer {
  const buf = Buffer.from(b64, 'base64');
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

export class SignalE2EEEngine {
  private readonly store = new PersistentSignalProtocolStore();
  private identityKeyPair!: KeyPairType;
  private registrationId!: number;
  private localDeviceId = 1;
  private initialized = false;
  private initializationPromise: Promise<void> | null = null;

  constructor() {
    if (typeof globalThis.crypto !== 'undefined') {
      setWebCrypto(globalThis.crypto as unknown as Crypto);
    }
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    if (!this.initializationPromise) {
      this.initializationPromise = (async () => {
        await this.store.initialize();
        const kp = await this.store.getIdentityKeyPair();
        const regId = await this.store.getLocalRegistrationId();
        if (!kp || regId === undefined) {
          throw new Error('Failed to initialize persistent Signal identity.');
        }
        this.identityKeyPair = kp;
        this.registrationId = regId;
        this.initialized = true;
      })();
    }
    await this.initializationPromise;
  }

  async initializeDeviceIdentity(
    userId: string
  ): Promise<PublicPreKeyBundleDTO & { userId: string }> {
    await this.ensureInitialized();
    await this.ensureOneTimePreKeyPool();

    const availablePreKeyIds = await this.store.listAvailablePreKeyIds();
    const oneTimePreKeyId = availablePreKeyIds[0];
    if (oneTimePreKeyId === undefined) {
      throw new Error(
        'No one-time prekeys are available. Refusing to publish a reusable prekey.'
      );
    }

    const preKeyPair = await this.store.loadPreKey(oneTimePreKeyId);
    if (!preKeyPair) {
      throw new Error('Selected one-time prekey missing from secure store.');
    }

    const signedPreKeyId = 1;
    let signedPreKeyPair = await this.store.loadSignedPreKey(signedPreKeyId);
    let sigResult = await SafeKeychain.getGenericPassword({
      service: SIGNED_PREKEY_SIG_SERVICE,
    });
    let signedPreKeySignatureBase64 =
      sigResult && typeof sigResult.password === 'string'
        ? sigResult.password
        : null;

    if (!signedPreKeyPair || !signedPreKeySignatureBase64) {
      const generated = await KeyHelper.generateSignedPreKey(
        this.identityKeyPair,
        signedPreKeyId
      );
      signedPreKeyPair = generated.keyPair;
      signedPreKeySignatureBase64 = Buffer.from(generated.signature).toString(
        'base64'
      );
      await this.store.storeSignedPreKey(signedPreKeyId, signedPreKeyPair);
      await SafeKeychain.setGenericPassword(
        'folio-signal',
        signedPreKeySignatureBase64,
        { service: SIGNED_PREKEY_SIG_SERVICE }
      );
    }

    return {
      userId,
      registrationId: this.registrationId,
      deviceId: this.localDeviceId,
      identityKeyBase64: Buffer.from(this.identityKeyPair.pubKey).toString(
        'base64'
      ),
      signedPreKeyId,
      signedPreKeyPublicBase64: Buffer.from(signedPreKeyPair.pubKey).toString(
        'base64'
      ),
      signedPreKeySignatureBase64,
      oneTimePreKeyId,
      oneTimePreKeyPublicBase64: Buffer.from(preKeyPair.pubKey).toString(
        'base64'
      ),
    };
  }

  private async ensureOneTimePreKeyPool(): Promise<void> {
    const existing = await this.store.listAvailablePreKeyIds();
    const missing = PREKEY_POOL_SIZE - existing.length;
    if (missing <= 0) return;

    const existingSet = new Set(existing);
    let created = 0;
    for (
      let id = PREKEY_POOL_START;
      id < PREKEY_POOL_START + PREKEY_POOL_SIZE && created < missing;
      id += 1
    ) {
      if (existingSet.has(id)) continue;
      const preKey = await KeyHelper.generatePreKey(id);
      await this.store.storePreKey(id, preKey.keyPair);
      created += 1;
    }
  }

  async establishSessionWithPeer(
    peerBundle: PublicPreKeyBundleDTO
  ): Promise<void> {
    await this.ensureInitialized();
    const peerAddress = new SignalProtocolAddress(
      peerBundle.userId,
      peerBundle.deviceId
    );
    const identityKeyBuf = toArrayBuffer(peerBundle.identityKeyBase64);

    // Explicitly await trust check to prevent unawaited trust-check bypass
    const trusted = await this.store.isTrustedIdentity(
      peerAddress.getName(),
      identityKeyBuf,
      Direction.SENDING
    );
    if (!trusted) {
      throw new Error(
        'Peer identity changed. Compare safety numbers before accepting the new identity.'
      );
    }

    await this.store.saveIdentity(peerAddress.toString(), identityKeyBuf);

    // Restore existing ratchet session across app restarts
    const existingSession = await this.store.loadSession(
      peerAddress.toString()
    );
    if (existingSession) return;

    const builder = new SessionBuilder(this.store, peerAddress);
    await builder.processPreKey({
      registrationId: peerBundle.registrationId,
      identityKey: identityKeyBuf,
      signedPreKey: {
        keyId: peerBundle.signedPreKeyId,
        publicKey: toArrayBuffer(peerBundle.signedPreKeyPublicBase64),
        signature: toArrayBuffer(peerBundle.signedPreKeySignatureBase64),
      },
      preKey: {
        keyId: peerBundle.oneTimePreKeyId,
        publicKey: toArrayBuffer(peerBundle.oneTimePreKeyPublicBase64),
      },
    });
  }

  async encryptMessage(
    recipientUserId: string,
    payload: DecryptedMessageContent
  ): Promise<{ ciphertextBase64: string; messageType: number }> {
    await this.ensureInitialized();
    const peerAddress = new SignalProtocolAddress(recipientUserId, 1);
    const cipher = new SessionCipher(this.store, peerAddress);

    const utf8Bytes = Buffer.from(JSON.stringify(payload), 'utf8');
    const arrayBuf = utf8Bytes.buffer.slice(
      utf8Bytes.byteOffset,
      utf8Bytes.byteOffset + utf8Bytes.byteLength
    );
    const encrypted = await cipher.encrypt(arrayBuf);

    return {
      ciphertextBase64: Buffer.from(encrypted.body ?? '', 'binary').toString(
        'base64'
      ),
      messageType: encrypted.type,
    };
  }

  async decryptMessage(
    senderUserId: string,
    ciphertextBase64: string,
    messageType: number
  ): Promise<DecryptedMessageContent> {
    await this.ensureInitialized();
    const peerAddress = new SignalProtocolAddress(senderUserId, 1);
    const cipher = new SessionCipher(this.store, peerAddress);

    const rawBytes = Buffer.from(ciphertextBase64, 'base64');
    const arrayBuf = rawBytes.buffer.slice(
      rawBytes.byteOffset,
      rawBytes.byteOffset + rawBytes.byteLength
    );

    const decryptedBuf =
      messageType === 3
        ? await cipher.decryptPreKeyWhisperMessage(arrayBuf, 'binary')
        : await cipher.decryptWhisperMessage(arrayBuf, 'binary');

    return JSON.parse(
      Buffer.from(decryptedBuf).toString('utf8')
    ) as DecryptedMessageContent;
  }

  generateSafetyNumber(
    localUserId: string,
    peerUserId: string,
    peerIdentityKeyBase64: string
  ): string {
    if (!this.identityKeyPair) {
      throw new Error('Signal identity has not been initialized.');
    }
    const localPair = `${localUserId}:${Buffer.from(
      this.identityKeyPair.pubKey
    ).toString('base64')}`;
    const peerPair = `${peerUserId}:${peerIdentityKeyBase64}`;
    const ordered = [localPair, peerPair].sort().join('|');

    const digest = QuickCrypto.createHash('sha256').update(ordered).digest();
    const digits: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      const val = digest.readUInt16BE((i * 2) % digest.length) % 100000;
      digits.push(String(val).padStart(5, '0'));
    }
    return digits.join(' ');
  }

  async revokePeerDevice(peerUserId: string, deviceId = 1): Promise<void> {
    await this.ensureInitialized();
    await this.store.removeSession(
      new SignalProtocolAddress(peerUserId, deviceId).toString()
    );
  }
}
