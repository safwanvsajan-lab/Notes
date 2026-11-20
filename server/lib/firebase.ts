import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const APP_NAME = 'folio-notes-pairing-api';

export interface FirebaseAdminServices {
  auth: Auth;
  db: Firestore;
}

/**
 * The service-account JSON is stored only in the hosting provider's encrypted
 * environment variables. It must never be committed to this repository or
 * included in the mobile app.
 */
export function getFirebaseAdminServices(): FirebaseAdminServices {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT;

  if (!projectId || !serviceAccountJson) {
    throw new Error('Missing FIREBASE_PROJECT_ID or FIREBASE_SERVICE_ACCOUNT.');
  }

  let serviceAccount: {
    project_id?: string;
    client_email?: string;
    private_key?: string;
  };

  try {
    serviceAccount = JSON.parse(serviceAccountJson);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON.');
  }

  if (
    serviceAccount.project_id !== projectId ||
    !serviceAccount.client_email ||
    !serviceAccount.private_key
  ) {
    throw new Error('The Firebase service account does not match FIREBASE_PROJECT_ID.');
  }

  const existing = getApps().find((candidate) => candidate.name === APP_NAME);
  const app = existing ?? initializeApp(
    {
      credential: cert({
        projectId: serviceAccount.project_id,
        clientEmail: serviceAccount.client_email,
        privateKey: serviceAccount.private_key,
      }),
      projectId,
    },
    APP_NAME
  );

  return {
    auth: getAuth(app),
    db: getFirestore(app),
  };
}

/**
 * Bind this Firebase Auth identity to the device identity held in the
 * device's Keychain. The value is a public authorization identifier, not a
 * private encryption key.
 */
export async function setAuthorizedDeviceClaim(
  auth: Auth,
  uid: string,
  deviceId: string
): Promise<void> {
  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, {
    ...(user.customClaims ?? {}),
    deviceId,
  });
}
