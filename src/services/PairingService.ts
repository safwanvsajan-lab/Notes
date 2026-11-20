import functions from '@react-native-firebase/functions';
import auth from '@react-native-firebase/auth';
import { DeviceIdentity } from '../security/DeviceIdentity';

export interface PairingCreated {
  pairingId: string;
  code: string;
  roomId: string;
  status: 'waiting';
}

export interface PairingStatus {
  status: 'waiting' | 'paired' | 'expired';
  roomId?: string;
  peerUid?: string;
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string') return error;
  try { return JSON.stringify(error) || 'Unknown error'; } catch { return 'Unknown error'; }
}

export class PairingService {
  static async ensureAnonymousAuth(): Promise<string> {
    const existing = auth().currentUser;
    if (existing) return existing.uid;
    const credential = await auth().signInAnonymously();
    return credential.user.uid;
  }

  static async createPairing(): Promise<PairingCreated> {
    let stage = 'signing in anonymously with Firebase';
    try {
      await this.ensureAnonymousAuth();

      stage = 'creating or reading this device identity';
      const deviceId = await DeviceIdentity.getOrCreateId();

      stage = 'preparing the Firebase createPairing callable';
      const functionsClient = functions();
      if (!functionsClient || typeof functionsClient.httpsCallable !== 'function') {
        throw new Error('Firebase Functions HTTPS callable API is unavailable in this app build.');
      }
      const callable = functionsClient.httpsCallable('createPairing');

      stage = 'requesting a private pairing code from Firebase';
      const result = await callable({ deviceId });

      stage = 'refreshing the device authorization token';
      const currentUser = auth().currentUser;
      if (!currentUser) throw new Error('Firebase session disappeared after creating the pairing.');
      await currentUser.getIdToken(true);

      return result.data as PairingCreated;
    } catch (error) {
      throw new Error(`Could not create private pairing while ${stage}: ${errorText(error)}`);
    }
  }

  static async joinPairing(code: string): Promise<{ roomId: string; peerUid: string }> {
    const normalized = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(normalized)) {
      throw new Error('Enter the complete 8-character pairing code.');
    }
    await this.ensureAnonymousAuth();
    const deviceId = await DeviceIdentity.getOrCreateId();
    const callable = functions().httpsCallable('joinPairing');
    const result = await callable({ code: normalized, deviceId });
    const currentUser = auth().currentUser;
    if (!currentUser) throw new Error('Firebase session disappeared after joining the pairing.');
    await currentUser.getIdToken(true);
    return result.data as { roomId: string; peerUid: string };
  }

  static async getPairingStatus(pairingId: string): Promise<PairingStatus> {
    await this.ensureAnonymousAuth();
    const callable = functions().httpsCallable('getPairingStatus');
    const result = await callable({ pairingId });
    return result.data as PairingStatus;
  }
}
