import { randomInt } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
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
import { enforceCreateCooldown } from '../../lib/rateLimit';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode(): string {
  return Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<ApiResponse | void> {
  if (!requirePost(req, res)) return;

  try {
    const { uid, auth, db } = await authenticateRequest(req);
    const body = readJsonBody(req);
    const deviceId = requireDeviceId(body.deviceId);

    await enforceCreateCooldown(db, uid);

    const configRef = db.doc('privatePair/config');
    if ((await configRef.get()).exists) {
      throw new HttpError(409, 'This Folio Notes pair is already configured.');
    }

    // Add/refresh the claim before committing the pairing document. If the
    // transaction loses a race, this claim alone grants no Firestore access.
    await setAuthorizedDeviceClaim(auth, uid, deviceId);

    let createdCode: string | null = null;
    let roomId = '';

    // Use the code as the pairing document ID. The transaction makes code
    // uniqueness atomic rather than relying on a separate query.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = makeCode();
      const pairingRef = db.collection('pairings').doc(candidate);
      const candidateRoomId = `pair_${candidate}`;

      const created = await db.runTransaction(async (transaction) => {
        const config = await transaction.get(configRef);
        if (config.exists) {
          throw new HttpError(409, 'This Folio Notes pair is already configured.');
        }

        const existingPairing = await transaction.get(pairingRef);
        if (existingPairing.exists) return false;

        transaction.create(pairingRef, {
          hostUid: uid,
          hostDeviceId: deviceId,
          code: candidate,
          roomId: candidateRoomId,
          status: 'waiting',
          createdAt: FieldValue.serverTimestamp(),
          expiresAt: Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
        });
        return true;
      });

      if (created) {
        createdCode = candidate;
        roomId = candidateRoomId;
        break;
      }
    }

    if (!createdCode) {
      throw new HttpError(503, 'Could not reserve a pairing code. Please try again.');
    }

    return res.status(200).json({
      pairingId: createdCode,
      code: createdCode,
      roomId,
      status: 'waiting',
    });
  } catch (error) {
    return sendApiError(res, error);
  }
}
