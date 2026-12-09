/**
 * Pairing API base URL.
 *
 * Set this in GitHub Actions as:
 *   PAIRING_API_URL=https://<your-vercel-domain>/api/pairing
 *
 * The iOS/Android build workflows must expose it to Expo as:
 *   EXPO_PUBLIC_PAIRING_API_URL=${{ vars.PAIRING_API_URL }}
 *
 * Do not put Firebase service-account credentials, private keys, pairing codes,
 * message content or any other secret in this file.
 */

declare const process:
  | {
      env?: {
        EXPO_PUBLIC_PAIRING_API_URL?: string;
        PAIRING_API_URL?: string;
      };
    }
  | undefined;

const PLACEHOLDER_PAIRING_API_URL =
  'https://YOUR-VERCEL-PROJECT.vercel.app/api/pairing';

function normalizePairingApiUrl(value: string | undefined): string {
  const trimmed = (value ?? '').trim();

  if (!trimmed) {
    return PLACEHOLDER_PAIRING_API_URL;
  }

  const withoutTrailingSlash = trimmed.replace(/\/+$/, '');

  if (!/^https:\/\/[^/]+\/api\/pairing$/.test(withoutTrailingSlash)) {
    return PLACEHOLDER_PAIRING_API_URL;
  }

  return withoutTrailingSlash;
}

export const PAIRING_API_BASE_URL = normalizePairingApiUrl(
  process?.env?.EXPO_PUBLIC_PAIRING_API_URL ?? process?.env?.PAIRING_API_URL
);
