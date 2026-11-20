import { FieldValue } from 'firebase-admin/firestore';
import {
  authenticateRequest,
  HttpError,
  readJsonBody,
  requireDeviceId,
  requirePost,
  sendApiError,
  type ApiRequest,
  type ApiResponse,
} from '../../lib/http';
import { setAuthorizedDeviceClaim } from '../../lib/firebase';
import { enforceJoinRateLimit } from '../../lib/rateLimit';

function expiryMs(value: unknown): number {
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<ApiResponse | void> {
  if (!requirePost(req, res)) return;

  try {
    const { uid, auth, db } = await authenticateRequest(req);
    const body = readJsonBody(req);
    const deviceId = requireDeviceId(body.deviceId);
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';

    if (!/^[A-Z0-9]{8}$/.test(code)) {
      throw new HttpError(400, 'Enter the complete 8-character pairing code.');
    }

    await enforceJoinRateLimit(db, uid);

    const configRef = db.doc('privatePair/config');
    const pairingRef = db.collection('pairings').doc(code);
    const initialPairing = await pairingRef.get();

    if (!initialPairing.exists) {
      throw new HttpError(404, 'Pairing code not found or expired.');
    }

    const initialData = initialPairing.data()!;
    if (initialData.status !== 'waiting' || expiryMs(initialData.expiresAt) <= Date.now()) {
      throw new HttpError(410, 'Pairing code expired. Ask the other device to create a new one.');
    }
    if (initialData.hostUid === uid) {
      throw new HttpError(400, 'Use the code from the other device.');
    }

    // This claim is not sufficient on its own: Firestore rules still require
    // membership in privatePair/config and the matching authorized device ID.
    await setAuthorizedDeviceClaim(auth, uid, deviceId);

    const result = await db.runTransaction(async (transaction) => {
      const configSnapshot = await transaction.get(configRef);
      const pairingSnapshot = await transaction.get(pairingRef);

      if (configSnapshot.exists) {
        throw new HttpError(409, 'This Folio Notes pair is already configured.');
      }
      if (!pairingSnapshot.exists) {
        throw new HttpError(404, 'Pairing code not found or expired.');
      }

      const pairing = pairingSnapshot.data()!;
      if (pairing.status !== 'waiting' || expiryMs(pairing.expiresAt) <= Date.now()) {
        throw new HttpError(410, 'Pairing code expired. Ask the other device to create a new one.');
      }
      if (pairing.hostUid === uid) {
        throw new HttpError(400, 'Use the code from the other device.');
      }

      const roomId = String(pairing.roomId ?? '');
      if (!/^pair_[A-Za-z0-9_-]+$/.test(roomId)) {
        throw new HttpError(500, 'The pairing record is invalid.');
      }

      const roomRef = db.doc(`conversations/${roomId}`);
      const roomSnapshot = await transaction.get(roomRef);
      if (roomSnapshot.exists) {
        throw new HttpError(409, 'The private conversation already exists. Contact support.');
      }

      transaction.create(roomRef, {
        participants: [pairing.hostUid, uid],
        authorizedDevices: {
          [pairing.hostUid]: pairing.hostDeviceId,
          [uid]: deviceId,
        },
        createdAt: FieldValue.serverTimestamp(),
      });

      transaction.create(configRef, {
        members: [pairing.hostUid, uid],
        devices: {
          [pairing.hostUid]: pairing.hostDeviceId,
          [uid]: deviceId,
        },
        roomId,
        createdAt: FieldValue.serverTimestamp(),
      });

      transaction.update(pairingRef, {
        status: 'paired',
        peerUid: uid,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return { roomId, peerUid: pairing.hostUid };
    });

    return res.status(200).json(result);
  } catch (error) {
    return sendApiError(res, error);
  }
}
