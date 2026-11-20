import auth from '@react-native-firebase/auth';
import { DeviceIdentity } from '../security/DeviceIdentity';
import { PAIRING_API_BASE_URL } from './PairingApiConfig';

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

async function callPairingApi<T>(
  action: 'create' | 'join' | 'status',
  payload: Record<string, unknown>
): Promise<T> {
  if (PAIRING_API_BASE_URL.includes('YOUR-VERCEL-PROJECT')) {
    throw new Error('The private pairing server has not been connected yet. Deploy the server folder to Vercel first.');
  }

  const currentUser = auth().currentUser;
  if (!currentUser) throw new Error('Firebase authentication is required.');

  const idToken = await currentUser.getIdToken();
  let response: Response;

  try {
    response = await fetch(`${PAIRING_API_BASE_URL}/${action}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('Could not reach the private pairing server. Check your internet connection.');
  }

  let result: { error?: string } & Record<string, unknown>;
  try {
    result = await response.json() as { error?: string } & Record<string, unknown>;
  } catch {
    throw new Error(`The private pairing server returned an invalid response (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(
      typeof result.error === 'string'
        ? result.error
        : `The private pairing server returned HTTP ${response.status}.`
    );
  }

  return result as T;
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

      stage = 'requesting a private pairing code from the private server';
      const result = await callPairingApi<PairingCreated>('create', { deviceId });

      stage = 'refreshing the device authorization token';
      const currentUser = auth().currentUser;
      if (!currentUser) throw new Error('Firebase session disappeared after creating the pairing.');
      await currentUser.getIdToken(true);

      return result;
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
    const result = await callPairingApi<{ roomId: string; peerUid: string }>(
      'join',
      { code: normalized, deviceId }
    );

    const currentUser = auth().currentUser;
    if (!currentUser) throw new Error('Firebase session disappeared after joining the pairing.');
    await currentUser.getIdToken(true);
    return result;
  }

  static async getPairingStatus(pairingId: string): Promise<PairingStatus> {
    await this.ensureAnonymousAuth();
    return callPairingApi<PairingStatus>('status', { pairingId });
  }
}
