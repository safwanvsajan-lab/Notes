import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';
import { randomBytes } from 'crypto';

admin.initializeApp();
const db = admin.firestore();

function requireAuth(context: functions.https.CallableContext): string {
  const uid = context.auth?.uid;
  if (!uid) throw new functions.https.HttpsError('unauthenticated', 'Authentication required.');
  return uid;
}

function requireDeviceId(data: any): string {
  const deviceId = String(data?.deviceId ?? '');
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(deviceId)) throw new functions.https.HttpsError('invalid-argument', 'Invalid device identity.');
  return deviceId;
}

function makeCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export const createPairing = functions.https.onCall(async (data, context) => {
  const uid = requireAuth(context);
  const deviceId = requireDeviceId(data);
  const configRef = db.doc('privatePair/config');
  const config = await configRef.get();
  if (config.exists) throw new functions.https.HttpsError('failed-precondition', 'This Folio Notes pair is already configured.');

  let code = '';
  const pairingRef = db.collection('pairings').doc();
  for (let i = 0; i < 10; i++) {
    const candidate = makeCode();
    const existing = await db.collection('pairings').where('code', '==', candidate).limit(1).get();
    if (existing.empty) { code = candidate; break; }
  }
  if (!code) throw new functions.https.HttpsError('resource-exhausted', 'Could not create a pairing code. Try again.');

  const roomId = `pair_${pairingRef.id}`;
  await pairingRef.set({
    hostUid: uid,
    hostDeviceId: deviceId,
    code,
    roomId,
    status: 'waiting',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
  });
  await admin.auth().setCustomUserClaims(uid, { deviceId });
  return { pairingId: pairingRef.id, code, roomId, status: 'waiting' };
});

export const joinPairing = functions.https.onCall(async (data, context) => {
  const uid = requireAuth(context);
  const deviceId = requireDeviceId(data);
  const code = String(data?.code ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(code)) throw new functions.https.HttpsError('invalid-argument', 'Enter the 8-character pairing code.');

  const configRef = db.doc('privatePair/config');
  if ((await configRef.get()).exists) throw new functions.https.HttpsError('failed-precondition', 'This Folio Notes pair is already configured.');

  const query = await db.collection('pairings').where('code', '==', code).limit(1).get();
  if (query.empty) throw new functions.https.HttpsError('not-found', 'Pairing code not found or expired.');
  const pairingRef = query.docs[0].ref;

  return db.runTransaction(async (tx) => {
    const pairing = (await tx.get(pairingRef)).data();
    if (!pairing || pairing.status !== 'waiting' || pairing.expiresAt.toMillis() < Date.now()) {
      throw new functions.https.HttpsError('failed-precondition', 'Pairing code expired.');
    }
    if (pairing.hostUid === uid) throw new functions.https.HttpsError('invalid-argument', 'Use the code from the other device.');

    const roomRef = db.doc(`conversations/${pairing.roomId}`);
    tx.set(roomRef, {
      participants: [pairing.hostUid, uid],
      authorizedDevices: { [pairing.hostUid]: pairing.hostDeviceId, [uid]: deviceId },
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: false });
    tx.set(configRef, {
      members: [pairing.hostUid, uid],
      devices: { [pairing.hostUid]: pairing.hostDeviceId, [uid]: deviceId },
      roomId: pairing.roomId,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
    tx.update(pairingRef, { status: 'paired', peerUid: uid, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    return { roomId: pairing.roomId, peerUid: pairing.hostUid };
  }).then(async (result) => {
    await admin.auth().setCustomUserClaims(uid, { deviceId });
    return result;
  });
});

export const getPairingStatus = functions.https.onCall(async (data, context) => {
  const uid = requireAuth(context);
  const pairingId = String(data?.pairingId ?? '');
  if (!pairingId) throw new functions.https.HttpsError('invalid-argument', 'Pairing ID is required.');
  const snap = await db.doc(`pairings/${pairingId}`).get();
  if (!snap.exists) throw new functions.https.HttpsError('not-found', 'Pairing not found.');
  const pairing = snap.data()!;
  if (pairing.hostUid !== uid) throw new functions.https.HttpsError('permission-denied', 'Not your pairing.');
  if (pairing.status === 'waiting' && pairing.expiresAt.toMillis() < Date.now()) return { status: 'expired' };
  return { status: pairing.status, roomId: pairing.roomId, peerUid: pairing.peerUid ?? undefined };
});

export const onEncryptedMessageCreated = functions.firestore
  .document('conversations/{roomId}/messages/{messageId}')
  .onCreate(async (snap, context) => {
    const data = snap.data();
    const room = (await db.doc(`conversations/${context.params.roomId}`).get()).data();
    if (!room || !Array.isArray(room.participants)) return;
    const recipientUid = room.participants.find((uid: string) => uid !== data.senderId);
    if (!recipientUid) return;
    const tokenDoc = await db.doc(`conversations/${context.params.roomId}/tokens/${recipientUid}`).get();
    const fcmToken = tokenDoc.data()?.fcmToken;
    if (!fcmToken) return;
    await admin.messaging().send({
      token: fcmToken,
      notification: { title: 'Folio', body: 'You have a new message' },
      data: { type: 'COALESCED_MESSAGE', collapseKey: 'private_msg_single' },
      android: {
        collapseKey: 'private_msg_single',
        priority: 'high',
        notification: { tag: 'private_msg_single', channelId: 'folio_silent_updates' },
      },
      apns: {
        headers: { 'apns-collapse-id': 'chat-message-collapse', 'apns-priority': '10' },
        payload: { aps: { 'thread-id': 'folio-main-thread', 'mutable-content': 1, sound: 'default' } },
      },
    });
  });

export const onPresenceTypingUpdated = functions.firestore
  .document('conversations/{roomId}/presence/{userId}')
  .onUpdate(async (change, context) => {
    const before = change.before.data();
    const after = change.after.data();
    if (before.pose === after.pose) return;
    const room = (await db.doc(`conversations/${context.params.roomId}`).get()).data();
    if (!room) return;
    const recipientUid = room.participants.find((uid: string) => uid !== context.params.userId);
    if (!recipientUid) return;
    const tokenDoc = await db.doc(`conversations/${context.params.roomId}/tokens/${recipientUid}`).get();
    const fcmToken = tokenDoc.data()?.fcmToken;
    if (!fcmToken) return;
    await admin.messaging().send({
      token: fcmToken,
      data: {
        type: 'TYPING_STATE_CHANGE',
        isTyping: after.pose === 'typing' ? '1' : '0',
        timestamp: String(Date.now()),
      },
      android: { collapseKey: 'typing_indicator', priority: 'high' },
      apns: {
        headers: { 'apns-collapse-id': 'typing-indicator', 'apns-push-type': 'background', 'apns-priority': '5' },
        payload: { aps: { 'content-available': 1 } },
      },
    });
  });
