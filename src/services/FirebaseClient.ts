import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import QuickCrypto from 'react-native-quick-crypto';
import messaging from '@react-native-firebase/messaging';
import { StickmanPose } from '../types';
import { PublicPreKeyBundleDTO } from '../crypto/SignalE2EEEngine';
import { DiagnosticLog } from './DiagnosticLog';

export class FirebaseClient {
  // Stable short hashes let us compare pairing paths across devices without
  // putting raw Firebase UIDs or room IDs into a copied diagnostic log.
  private static shortFingerprint(value: string): string {
    return QuickCrypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
  }

  static get currentUserId(): string | null {
    return auth().currentUser?.uid ?? null;
  }

  static async signInPairMember(email: string, password: string): Promise<string> {
    const cred = await auth().signInWithEmailAndPassword(email, password);
    return cred.user.uid;
  }

  static async getPrivatePairConfig(): Promise<{ members: string[]; roomId: string; devices: Record<string, string> }> {
    const uid = this.currentUserId;
    if (!uid) throw new Error('Authentication required.');
    const user = auth().currentUser!;
    const token = await user.getIdTokenResult(true);
    const snap = await firestore().doc('privatePair/config').get();
    if (!snap.exists) throw new Error('Private pair is not configured.');
    const data = snap.data() as { members?: unknown; roomId?: unknown; devices?: Record<string, unknown> } | undefined;
    const members = Array.isArray(data?.members) ? data.members.filter((v): v is string => typeof v === 'string') : [];
    if (members.length !== 2 || !members.includes(uid) || typeof data?.roomId !== 'string' || !/^pair_[A-Za-z0-9_-]+$/.test(data.roomId)) {
      throw new Error('This account is not one of the two authorized Folio Notes users.');
    }
    const devices = data?.devices;
    const authorizedDeviceId = devices && typeof devices === 'object' ? devices[uid] : undefined;
    const claimedDeviceId = token.claims?.deviceId;
    if (typeof authorizedDeviceId !== 'string' || claimedDeviceId !== authorizedDeviceId) {
      throw new Error('This device is not one of the two authorized Folio Notes devices.');
    }
    const normalizedDevices: Record<string, string> = {};
    if (devices && typeof devices === 'object') {
      for (const [memberUid, deviceValue] of Object.entries(devices)) {
        if (typeof deviceValue === 'string') normalizedDevices[memberUid] = deviceValue;
      }
    }
    return { members, roomId: data.roomId, devices: normalizedDevices };
  }

  static async getPeerUid(): Promise<string> {
    const config = await this.getPrivatePairConfig();
    const uid = this.currentUserId!;
    const peer = config.members.find((member) => member !== uid);
    if (!peer) throw new Error('Private pair peer is unavailable.');
    return peer;
  }

  static async publishPreKeyBundle(roomId: string, bundle: PublicPreKeyBundleDTO): Promise<void> {
    const uid = this.currentUserId;
    if (!uid || uid !== bundle.userId) throw new Error('Cannot publish a pre-key bundle for another user.');
    DiagnosticLog.record('firestore_local_prekey_write_started', 'info', {
      roomFingerprint: this.shortFingerprint(roomId),
      localUserFingerprint: this.shortFingerprint(uid),
    });
    try {
      await firestore().doc(`conversations/${roomId}/preKeyBundles/${uid}`).set({
        userId: bundle.userId,
        registrationId: bundle.registrationId,
        deviceId: bundle.deviceId,
        identityKeyBase64: bundle.identityKeyBase64,
        signedPreKeyId: bundle.signedPreKeyId,
        signedPreKeyPublicBase64: bundle.signedPreKeyPublicBase64,
        signedPreKeySignatureBase64: bundle.signedPreKeySignatureBase64,
        oneTimePreKeyId: bundle.oneTimePreKeyId,
        oneTimePreKeyPublicBase64: bundle.oneTimePreKeyPublicBase64,
        updatedAt: firestore.FieldValue.serverTimestamp(),
      });
      DiagnosticLog.record('firestore_local_prekey_write_succeeded');
    } catch (error) {
      DiagnosticLog.record('firestore_local_prekey_write_failed', 'error', DiagnosticLog.errorDetails(error));
      throw error;
    }
  }

  static async getPeerPreKeyBundle(roomId: string, peerUid: string): Promise<PublicPreKeyBundleDTO> {
    const config = await this.getPrivatePairConfig();
    if (!config.members.includes(peerUid) || peerUid === this.currentUserId) throw new Error('Invalid private-pair peer.');
    DiagnosticLog.record('firestore_peer_prekey_read_started', 'info', {
      roomFingerprint: this.shortFingerprint(roomId),
      localUserFingerprint: this.shortFingerprint(this.currentUserId ?? ''),
      peerUserFingerprint: this.shortFingerprint(peerUid),
    });
    try {
      const snap = await firestore().doc(`conversations/${roomId}/preKeyBundles/${peerUid}`).get();
      DiagnosticLog.record('firestore_peer_prekey_read_result', snap.exists ? 'info' : 'warn', {
        found: snap.exists,
        roomFingerprint: this.shortFingerprint(roomId),
        peerUserFingerprint: this.shortFingerprint(peerUid),
      });
      if (!snap.exists) throw new Error('Peer has not published a pre-key bundle yet.');

      const data = snap.data() ?? {};
      DiagnosticLog.record('firestore_peer_prekey_record_shape', 'info', {
        recordHasUser: typeof data.userId === 'string',
        recordHasRegistration: typeof data.registrationId === 'number',
        recordHasIdentityField: typeof data.identityKeyBase64 === 'string' && data.identityKeyBase64.length > 0,
        recordHasSignedPublicField: typeof data.signedPreKeyPublicBase64 === 'string' && data.signedPreKeyPublicBase64.length > 0,
        recordHasOneTimePublicField: typeof data.oneTimePreKeyPublicBase64 === 'string' && data.oneTimePreKeyPublicBase64.length > 0,
      });
      return data as PublicPreKeyBundleDTO;
    } catch (error) {
      // A missing peer document is an expected pairing race, not a Firestore
      // transport failure. The caller records the retry; keep logs actionable.
      if (!(error instanceof Error) || error.message !== 'Peer has not published a pre-key bundle yet.') {
        DiagnosticLog.record('firestore_peer_prekey_read_failed', 'error', DiagnosticLog.errorDetails(error));
      }
      throw error;
    }
  }

  static async ensurePrivatePairRoom(roomId: string): Promise<void> {
    const config = await this.getPrivatePairConfig();
    const ref = firestore().doc(`conversations/${roomId}`);
    const snap = await ref.get();
    if (!snap.exists) {
      await ref.set({
        participants: [...config.members],
        authorizedDevices: { ...config.devices },
        createdAt: firestore.FieldValue.serverTimestamp(),
      });
      return;
    }
    const participants = (snap.data()?.participants ?? []) as string[];
    const expected = config.members;
    if (participants.length !== 2 || participants[0] !== expected[0] || participants[1] !== expected[1]) {
      throw new Error('Conversation is not the configured private pair.');
    }
  }


  static subscribeToPeerPresence(
    roomId: string,
    onPose: (pose: StickmanPose) => void,
    onError?: (error: Error) => void
  ): () => void {
    const uid = this.currentUserId;
    if (!uid) throw new Error('Authentication required.');
    return firestore()
      .collection(`conversations/${roomId}/presence`)
          .where('pose', 'in', ['offline', 'idle', 'typing', 'selfie'])
      .onSnapshot(
        (snapshot) => {
          const peer = snapshot.docs.find((doc) => doc.id !== uid);
          const pose = peer?.data()?.pose;
          if (pose === 'offline' || pose === 'idle' || pose === 'typing' || pose === 'selfie') onPose(pose);
        },
        (error) => onError?.(error)
      );
  }
  static async updatePresencePose(roomId: string, pose: StickmanPose): Promise<void> {
    const uid = this.currentUserId;
    if (!uid) return;
    await firestore()
      .doc(`conversations/${roomId}/presence/${uid}`)
      .set(
        {
          pose,
          updatedAt: firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  }

  /**
   * Temporary encrypted media transport using Firestore chunks.
   * The payload is already AES-GCM encrypted by MediaCipher before it reaches
   * this method. A 500 KB base64 chunk stays below Firestore's 1 MiB doc cap.
   */
  static async uploadEncryptedMediaBlob(
    roomId: string,
    blobId: string,
    encryptedBase64: string
  ): Promise<string> {
    const uid = this.currentUserId;
    if (!uid) throw new Error('Authentication required.');
    const peerUid = await this.getPeerUid();
    const encryptedByteLength = Math.floor((encryptedBase64.length * 3) / 4);
    const maxBytes = 8 * 1024 * 1024 + 64;
    if (!encryptedBase64 || encryptedByteLength > maxBytes) {
      throw new Error('Snaps must be 8 MB or smaller. Please record a shorter video.');
    }

    const chunkSize = 500_000;
    const chunks: string[] = [];
    for (let offset = 0; offset < encryptedBase64.length; offset += chunkSize) {
      chunks.push(encryptedBase64.slice(offset, offset + chunkSize));
    }
    if (chunks.length > 32) throw new Error('This attachment is too large to send.');

    const attachmentRef = firestore().doc(`conversations/${roomId}/attachments/${blobId}`);
    const expiresAt = firestore.Timestamp.fromDate(new Date(Date.now() + 31 * 24 * 60 * 60 * 1000));

    await attachmentRef.set({
      senderId: uid,
      recipientId: peerUid,
      chunkCount: chunks.length,
      encryptedByteLength,
      createdAt: firestore.FieldValue.serverTimestamp(),
      expiresAt,
    });

    try {
      const batch = firestore().batch();
      chunks.forEach((payload, index) => {
        batch.set(attachmentRef.collection('chunks').doc(String(index).padStart(4, '0')), {
          index,
          payload,
          expiresAt,
        });
      });
      await batch.commit();
    } catch (error) {
      // If the chunk batch reached Firestore but the client lost the response,
      // remove its deterministic chunk IDs before removing the metadata.
      await this.deleteEncryptedMediaBlob(roomId, `firestore://${blobId}`).catch(() => undefined);
      throw error;
    }

    return `firestore://${blobId}`;
  }

  static async downloadEncryptedMediaBlob(roomId: string, storagePath: string): Promise<string> {
    const uid = this.currentUserId;
    if (!uid) throw new Error('Authentication required.');
    const blobId = this.getFirestoreBlobId(storagePath);
    const attachmentRef = firestore().doc(`conversations/${roomId}/attachments/${blobId}`);
    const attachment = await attachmentRef.get();
    if (!attachment.exists) throw new Error('This Snap is no longer available.');
    const metadata = attachment.data();
    if (metadata?.senderId !== uid && metadata?.recipientId !== uid) {
      throw new Error('This attachment does not belong to your private pair.');
    }
    const expiresAtMs = metadata?.expiresAt?.toMillis?.();
    if (typeof expiresAtMs === 'number' && expiresAtMs <= Date.now()) {
      await this.deleteEncryptedMediaBlob(roomId, storagePath).catch(() => undefined);
      throw new Error('This Snap expired after 31 days.');
    }
    const chunkCount = Number(metadata?.chunkCount);
    if (!Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > 32) {
      throw new Error('The encrypted attachment metadata is invalid.');
    }
    const chunkSnapshot = await attachmentRef.collection('chunks').orderBy('index', 'asc').get();
    if (chunkSnapshot.size !== chunkCount) throw new Error('The Snap upload is incomplete. Please try again.');
    const ordered = chunkSnapshot.docs.map((doc, index) => {
      const data = doc.data();
      if (data.index !== index || typeof data.payload !== 'string') {
        throw new Error('The encrypted Snap is incomplete or out of order.');
      }
      return data.payload as string;
    });
    return ordered.join('');
  }

  static async deleteEncryptedMediaBlob(roomId: string, storagePath: string): Promise<void> {
    const uid = this.currentUserId;
    if (!uid) return;
    const blobId = this.getFirestoreBlobId(storagePath);
    const attachmentRef = firestore().doc(`conversations/${roomId}/attachments/${blobId}`);
    const attachment = await attachmentRef.get();
    if (!attachment.exists) return;
    const metadata = attachment.data();
    if (metadata?.senderId !== uid && metadata?.recipientId !== uid) {
      throw new Error('Only the paired sender or recipient can delete this attachment.');
    }
    const chunkCount = Number(metadata?.chunkCount);
    if (!Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > 32) {
      throw new Error('The encrypted attachment metadata is invalid; refusing broad cleanup.');
    }
    // Chunk IDs are deterministic and the metadata records the exact count.
    // Delete only known chunks to avoid paying for no-op deletes.
    const batch = firestore().batch();
    for (let index = 0; index < chunkCount; index += 1) {
      batch.delete(attachmentRef.collection('chunks').doc(String(index).padStart(4, '0')));
    }
    batch.delete(attachmentRef);
    await batch.commit();
  }

  static async cleanupExpiredMediaAttachments(roomId: string): Promise<void> {
    const uid = this.currentUserId;
    if (!uid) return;
    const attachmentCollection = firestore().collection(`conversations/${roomId}/attachments`);

    // The rules require a query to prove that every document belongs to the
    // requesting sender or recipient. Run both constrained queries separately.
    const expiryCutoff = firestore.Timestamp.fromDate(new Date());
    const [sent, received] = await Promise.all([
      attachmentCollection
        .where('senderId', '==', uid)
        .where('expiresAt', '<=', expiryCutoff)
        .get(),
      attachmentCollection
        .where('recipientId', '==', uid)
        .where('expiresAt', '<=', expiryCutoff)
        .get(),
    ]);
    const docsById = new Map([...sent.docs, ...received.docs].map((doc) => [doc.id, doc]));
    const now = Date.now();

    for (const doc of docsById.values()) {
      const metadata = doc.data();
      const expiresAt = metadata.expiresAt?.toMillis?.();
      if (typeof expiresAt !== 'number' || expiresAt > now) continue;

      const chunkCount = Number(metadata.chunkCount);
      if (!Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > 32) {
        console.warn('Skipping expired Snap with invalid chunk metadata', doc.id);
        continue;
      }

      // Reuse the query snapshot instead of performing another metadata read.
      // One bounded batch removes the exact chunks and their parent record.
      const batch = firestore().batch();
      for (let index = 0; index < chunkCount; index += 1) {
        batch.delete(doc.ref.collection('chunks').doc(String(index).padStart(4, '0')));
      }
      batch.delete(doc.ref);

      await batch.commit().catch((error) => {
        console.warn('Could not clean expired encrypted attachment', doc.id, error);
      });
    }
  }

  private static getFirestoreBlobId(storagePath: string): string {
    const prefix = 'firestore://';
    if (!storagePath.startsWith(prefix)) throw new Error('Unsupported attachment transport.');
    const blobId = storagePath.slice(prefix.length);
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(blobId)) throw new Error('Invalid attachment reference.');
    return blobId;
  }

  static async registerCoalescedPushToken(roomId: string): Promise<void> {
    const uid = this.currentUserId;
    if (!uid) return;
    const fcmToken = await messaging().getToken();
    await firestore()
      .doc(`conversations/${roomId}/tokens/${uid}`)
      .set({ fcmToken, updatedAt: firestore.FieldValue.serverTimestamp() });
  }
}
