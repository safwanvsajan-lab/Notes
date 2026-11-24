import firestore from '@react-native-firebase/firestore';
import RNFS from 'react-native-fs';
import { SignalE2EEEngine, PublicPreKeyBundleDTO } from '../crypto/SignalE2EEEngine';
import { MediaCipher } from '../crypto/MediaCipher';
import { FirebaseClient } from './FirebaseClient';
import { DiagnosticLog } from './DiagnosticLog';
import { DecryptedMessageContent, DeliveryStatus, EncryptedMediaDescriptor, SnapEvent, SnapEventType, SnapLifecycleState } from '../types';

export class MessagingService {
  constructor(
    private readonly roomId: string,
    private readonly signalEngine: SignalE2EEEngine
  ) {}

  async preparePrivatePairSession(): Promise<void> {
    let stage = 'checking the private conversation';
    DiagnosticLog.record('secure_session_setup_started');
    try {
      DiagnosticLog.record('private_pair_room_check_started');
      await FirebaseClient.ensurePrivatePairRoom(this.roomId);
      DiagnosticLog.record('private_pair_room_check_succeeded');
      if (!FirebaseClient.currentUserId) throw new Error('Authentication required.');

      // Both devices can enter the chat at nearly the same time. The peer may
      // therefore not have published its public pre-key bundle yet. Retry only
      // that expected race; surface crypto/runtime errors immediately.
      stage = 'generating and publishing this device’s Signal pre-key bundle';
      DiagnosticLog.record('local_prekey_publication_flow_started');
      await this.publishLocalPreKeyBundle();
      DiagnosticLog.record('local_prekey_publication_flow_succeeded');

      stage = 'looking up the paired user';
      const peerUid = await FirebaseClient.getPeerUid();
      DiagnosticLog.record('paired_user_lookup_succeeded');
      let lastError: unknown;

      for (let attempt = 0; attempt < 20; attempt += 1) {
        let bundle: PublicPreKeyBundleDTO;
        try {
          stage = 'fetching the paired device’s public pre-key bundle';
          DiagnosticLog.record('peer_prekey_fetch_attempt', 'info', { attempt: attempt + 1 });
          bundle = await FirebaseClient.getPeerPreKeyBundle(this.roomId, peerUid);
        } catch (error) {
          if (!(error instanceof Error) || error.message !== 'Peer has not published a pre-key bundle yet.') {
            throw error;
          }
          lastError = error;
          DiagnosticLog.record('peer_prekey_not_published_yet', 'warn', { attempt: attempt + 1 });
          if (attempt === 19) break;
          await new Promise((resolve) => setTimeout(resolve, 1500));
          continue;
        }

        stage = 'establishing the encrypted Signal session';
        DiagnosticLog.record('signal_session_establishment_started');
        await this.signalEngine.establishSessionWithPeer(bundle);
        DiagnosticLog.record('signal_session_established');
        return;
      }

      throw lastError instanceof Error
        ? lastError
        : new Error('Peer secure session is not ready yet.');
    } catch (error) {
      const detail = error instanceof Error
        ? `${error.name}: ${error.message}`
        : String(error);
      DiagnosticLog.record('secure_session_setup_failed', 'error', {
        stage,
        ...DiagnosticLog.errorDetails(error),
      });
      console.error('Folio Notes secure-session setup failed at stage:', stage, error);
      throw new Error(`Secure chat setup failed while ${stage}: ${detail}`);
    }
  }

  async publishLocalPreKeyBundle(): Promise<void> {
    const uid = FirebaseClient.currentUserId;
    if (!uid) throw new Error('Authentication required.');
    DiagnosticLog.record('local_signal_identity_initialization_started');
    const bundle = await this.signalEngine.initializeDeviceIdentity(uid);
    DiagnosticLog.record('local_signal_identity_initialization_succeeded', 'info', {
      deviceNumber: bundle.deviceId,
      registrationNumber: bundle.registrationId,
    });
    DiagnosticLog.record('local_prekey_firestore_write_started');
    await FirebaseClient.publishPreKeyBundle(this.roomId, bundle);
    DiagnosticLog.record('local_prekey_firestore_write_succeeded');
  }

  subscribeToEncryptedMessages(
    onMessage: (message: import('../types').ChatMessage) => void,
    onError?: (error: Error) => void
  ): () => void {
    const uid = FirebaseClient.currentUserId;
    if (!uid) throw new Error('Authentication required.');
    return firestore()
      .collection(`conversations/${this.roomId}/messages`)
      .orderBy('createdAt', 'asc')
      .onSnapshot(
        async (snapshot) => {
          for (const change of snapshot.docChanges()) {
            // Signal messages must be decrypted once; status receipts use their own listener.
            if (change.type !== 'added') continue;
            const data = change.doc.data();
            if (data.senderId === uid) continue;
            try {
              const content = await this.signalEngine.decryptMessage(
                data.senderId as string,
                data.ciphertext as string,
                Number(data.signalMessageType)
              );
              onMessage({
                id: change.doc.id,
                senderId: data.senderId as string,
                recipientId: data.recipientId as string,
                createdAt: data.createdAt?.toMillis?.() ?? content.sentAtClientTimestamp,
                deliveryStatus: (data.deliveryStatus ?? 'sent') as import('../types').DeliveryStatus,
                snapState: data.snapState ?? undefined,
                snapEvents: [],
                content,
                reactions: (data.encryptedReactions ?? {}) as Record<string, import('../types').ReactionIconId>,
              });
            } catch (error) {
              console.warn('Skipped undecryptable message', change.doc.id, error);
            }
          }
        },
        (error) => onError?.(error)
      );
  }

  subscribeToSnapEvents(
    messageId: string,
    onEvents: (events: SnapEvent[]) => void,
    onError?: (error: Error) => void
  ): () => void {
    if (!FirebaseClient.currentUserId) throw new Error('Authentication required.');
    return firestore()
      .collection(`conversations/${this.roomId}/messages/${messageId}/snapEvents`)
      .orderBy('createdAt', 'asc')
      .onSnapshot(
        (snapshot) => {
          const events: SnapEvent[] = snapshot.docs.flatMap((doc) => {
            const data = doc.data();
            const type = data.type as SnapEventType;
            if (!['opened', 'replayed', 'saved', 'screenshot'].includes(type)) return [];
            return [{
              id: doc.id,
              type,
              actorId: String(data.actorId ?? ''),
              createdAt: data.createdAt?.toMillis?.() ?? Date.now(),
            }];
          });
          onEvents(events);
        },
        (error) => onError?.(error)
      );
  }

  /**
   * Atomically changes an unopened Snap to opened and writes its immutable receipt.
   * Firestore rules require the parent update and opened receipt to happen together.
   */
  async openSnap(messageId: string): Promise<boolean> {
    const uid = FirebaseClient.currentUserId;
    if (!uid) throw new Error('Authentication required.');
    const messageRef = firestore().doc(`conversations/${this.roomId}/messages/${messageId}`);
    const openedRef = messageRef.collection('snapEvents').doc('opened');

    return firestore().runTransaction(async (transaction) => {
      const messageSnapshot = await transaction.get(messageRef);
      const openedSnapshot = await transaction.get(openedRef);
      if (!messageSnapshot.exists) throw new Error('Snap no longer exists.');
      const data = messageSnapshot.data();
      if (data?.recipientId !== uid) throw new Error('Only the recipient can open this Snap.');
      if (data?.snapState !== 'unopened' || openedSnapshot.exists) return false;

      transaction.update(messageRef, {
        snapState: 'opened',
        snapOpenedAt: firestore.FieldValue.serverTimestamp(),
      });
      transaction.set(openedRef, {
        type: 'opened',
        actorId: uid,
        createdAt: firestore.FieldValue.serverTimestamp(),
      });
      return true;
    });
  }

  /**
   * Writes an immutable, recipient-authored receipt for replay, save, or screenshot.
   * A Snap can be replayed and saved at most once; screenshot events can repeat.
   */
  async recordSnapEvent(
    messageId: string,
    type: Exclude<SnapEventType, 'opened'>
  ): Promise<boolean> {
    const uid = FirebaseClient.currentUserId;
    if (!uid) throw new Error('Authentication required.');

    const messageRef = firestore().doc(`conversations/${this.roomId}/messages/${messageId}`);
    const openedRef = messageRef.collection('snapEvents').doc('opened');
    const eventId = type === 'screenshot'
      ? `screenshot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`
      : type;
    const eventRef = messageRef.collection('snapEvents').doc(eventId);

    return firestore().runTransaction(async (transaction) => {
      const messageSnapshot = await transaction.get(messageRef);
      const openedSnapshot = await transaction.get(openedRef);
      const existingEvent = type === 'screenshot' ? null : await transaction.get(eventRef);
      if (!messageSnapshot.exists) throw new Error('Snap no longer exists.');
      const data = messageSnapshot.data();
      if (data?.recipientId !== uid) throw new Error('Only the recipient can report this Snap event.');
      if (data?.snapState !== 'opened' || !openedSnapshot.exists) return false;
      if (existingEvent?.exists) return false;

      transaction.set(eventRef, {
        type,
        actorId: uid,
        createdAt: firestore.FieldValue.serverTimestamp(),
      });
      return true;
    });
  }

  async sendEncryptedPayload(
    recipientUid: string,
    content: DecryptedMessageContent
  ): Promise<string> {
    const senderId = FirebaseClient.currentUserId;
    if (!senderId) throw new Error('Authentication required.');
    const peerUid = await FirebaseClient.getPeerUid();
    if (recipientUid !== peerUid) throw new Error('Folio Notes only permits messages to the paired user.');
    const { ciphertextBase64, messageType } = await this.signalEngine.encryptMessage(
      recipientUid,
      content
    );

    const docRef = await firestore()
      .collection(`conversations/${this.roomId}/messages`)
      .add({
        senderId,
        recipientId: recipientUid,
        ciphertext: ciphertextBase64,
        signalMessageType: messageType,
        deliveryStatus: 'sent' as DeliveryStatus,
        snapState: content.kind === 'snap' ? ('unopened' as SnapLifecycleState) : null,
        encryptedReactions: {},
        createdAt: firestore.FieldValue.serverTimestamp(),
      });

    return docRef.id;
  }

  async uploadAndCreateEncryptedAttachmentDescriptor(
    plaintextBuffer: Buffer,
    mimeType: string,
    fileName?: string
  ): Promise<EncryptedMediaDescriptor> {
    const maxBytes = 8 * 1024 * 1024;
    if (plaintextBuffer.length === 0 || plaintextBuffer.length > maxBytes) {
      throw new Error('Snaps must be between 1 byte and 8 MB.');
    }
    const encrypted = MediaCipher.encryptAttachmentBuffer(plaintextBuffer);
    const blobId = `blob_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const storagePath = await FirebaseClient.uploadEncryptedMediaBlob(
      this.roomId,
      blobId,
      encrypted.encryptedPayloadBuffer.toString('base64')
    );

    return {
      storagePath,
      cipherKeyBase64: encrypted.cipherKeyBase64,
      ivBase64: encrypted.ivBase64,
      hmacBase64: encrypted.hmacBase64,
      mimeType,
      fileName,
      byteSize: plaintextBuffer.length,
    };
  }

  /**
   * Downloads only ciphertext from the private Firestore attachment transport,
   * verifies/decrypts it locally, and writes it to the app cache for one-view use.
   */
  async downloadAndDecryptSnapAttachment(
    messageId: string,
    media: NonNullable<DecryptedMessageContent['media']>
  ): Promise<string> {
    if (!media.cipherKeyBase64 || !media.ivBase64 || !media.hmacBase64) {
      throw new Error('This Snap does not contain a valid encryption descriptor.');
    }
    const encryptedBase64 = await FirebaseClient.downloadEncryptedMediaBlob(
      this.roomId,
      media.storagePath
    );
    const encryptedBytes = Buffer.from(encryptedBase64, 'base64');
    const plaintext = MediaCipher.decryptAttachmentBuffer(
      encryptedBytes,
      media.cipherKeyBase64,
      media.ivBase64,
      media.hmacBase64
    );
    if (plaintext.length !== media.byteSize) {
      throw new Error('The Snap failed its integrity check.');
    }

    const extension = media.snapMediaType === 'video'
      ? media.mimeType === 'video/quicktime' ? 'mov' : 'mp4'
      : media.mimeType === 'image/png'
      ? 'png'
      : 'jpg';
    const safeMessageId = messageId.replace(/[^A-Za-z0-9_-]/g, '');
    const localPath = `${RNFS.CachesDirectoryPath}/folio-snap-${safeMessageId}.${extension}`;
    if (await RNFS.exists(localPath)) await RNFS.unlink(localPath);
    await RNFS.writeFile(localPath, plaintext.toString('base64'), 'base64');
    return `file://${localPath}`;
  }

  async deleteSnapAttachment(storagePath: string): Promise<void> {
    await FirebaseClient.deleteEncryptedMediaBlob(this.roomId, storagePath);
  }

  async cleanupExpiredSnapAttachments(): Promise<void> {
    await FirebaseClient.cleanupExpiredMediaAttachments(this.roomId);
  }
}
