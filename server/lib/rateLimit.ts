import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpError } from './http';

/** Limit code creation to one attempt per authenticated device every 30 seconds. */
export async function enforceCreateCooldown(db: Firestore, uid: string): Promise<void> {
  const ref = db.collection('pairingRateLimits').doc(uid);
  const now = Date.now();

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const last = snapshot.data()?.lastCreateAt;
    const lastMs = last instanceof Timestamp ? last.toMillis() : 0;

    if (lastMs > 0 && now - lastMs < 30_000) {
      throw new HttpError(429, 'Please wait a moment before creating another pairing code.');
    }

    transaction.set(ref, {
      lastCreateAt: Timestamp.fromMillis(now),
    }, { merge: true });
  });
}

/** Limit each Firebase identity to 10 join-code attempts per 10-minute window. */
export async function enforceJoinRateLimit(db: Firestore, uid: string): Promise<void> {
  const ref = db.collection('pairingRateLimits').doc(uid);
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data() ?? {};
    const start = data.joinWindowStartedAt;
    const startMs = start instanceof Timestamp ? start.toMillis() : 0;
    const attempts = Number.isInteger(data.joinAttempts) ? Number(data.joinAttempts) : 0;

    if (startMs > 0 && now - startMs < windowMs) {
      if (attempts >= 10) {
        throw new HttpError(429, 'Too many pairing-code attempts. Please try again in 10 minutes.');
      }
      transaction.set(ref, { joinAttempts: attempts + 1 }, { merge: true });
      return;
    }

    transaction.set(ref, {
      joinWindowStartedAt: Timestamp.fromMillis(now),
      joinAttempts: 1,
    }, { merge: true });
  });
}
