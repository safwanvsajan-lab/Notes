import {
  authenticateRequest,
  HttpError,
  readJsonBody,
  requirePost,
  sendApiError,
  type ApiRequest,
  type ApiResponse,
} from '../../lib/http';

function expiryMs(value: unknown): number {
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<ApiResponse | void> {
  if (!requirePost(req, res)) return;

  try {
    const { uid, db } = await authenticateRequest(req);
    const body = readJsonBody(req);
    const pairingId = typeof body.pairingId === 'string' ? body.pairingId : '';

    if (!/^[A-Z0-9]{8}$/.test(pairingId)) {
      throw new HttpError(400, 'Invalid pairing ID.');
    }

    const snapshot = await db.collection('pairings').doc(pairingId).get();
    if (!snapshot.exists) {
      throw new HttpError(404, 'Pairing not found.');
    }

    const pairing = snapshot.data()!;
    if (pairing.hostUid !== uid) {
      throw new HttpError(403, 'This pairing does not belong to this device.');
    }

    if (pairing.status === 'waiting' && expiryMs(pairing.expiresAt) <= Date.now()) {
      return res.status(200).json({ status: 'expired' });
    }

    return res.status(200).json({
      status: pairing.status,
      roomId: pairing.roomId,
      peerUid: pairing.peerUid ?? undefined,
    });
  } catch (error) {
    return sendApiError(res, error);
  }
}
