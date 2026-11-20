import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { getFirebaseAdminServices } from './firebase';

export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(value: unknown): ApiResponse;
  end(): void;
}

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function requirePost(req: ApiRequest, res: ApiResponse): boolean {
  if (req.method === 'POST') return true;
  res.setHeader('Allow', 'POST');
  res.status(405).json({ error: 'Method not allowed.' });
  return false;
}

export function readJsonBody(req: ApiRequest): Record<string, unknown> {
  let value = req.body;

  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw new HttpError(400, 'Request body must be valid JSON.');
    }
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'Request body must be a JSON object.');
  }

  return value as Record<string, unknown>;
}

export async function authenticateRequest(
  req: ApiRequest
): Promise<{ uid: string; auth: Auth; db: Firestore }> {
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string') {
    throw new HttpError(401, 'A Firebase sign-in is required.');
  }

  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match) {
    throw new HttpError(401, 'A Firebase sign-in is required.');
  }

  const services = getFirebaseAdminServices();

  try {
    const decoded = await services.auth.verifyIdToken(match[1], true);
    return { uid: decoded.uid, auth: services.auth, db: services.db };
  } catch {
    throw new HttpError(
      401,
      'Your Firebase session is invalid or expired. Unlock the app and try again.'
    );
  }
}

export function sendApiError(res: ApiResponse, error: unknown): ApiResponse {
  if (error instanceof HttpError) {
    return res.status(error.statusCode).json({ error: error.message });
  }

  // Do not log request headers, Firebase ID tokens, service-account JSON,
  // pairing codes, or message content.
  console.error(
    'Folio Notes pairing API error:',
    error instanceof Error ? error.message : 'Unknown server error'
  );
  return res.status(500).json({
    error: 'The private pairing service is temporarily unavailable. Please try again.'
  });
}

export function requireDeviceId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{40,64}$/.test(value)) {
    throw new HttpError(400, 'Invalid device identity.');
  }
  return value;
}
