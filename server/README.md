# Folio Notes pairing API (free personal deployment)

This Node.js API replaces only the three Firebase callable functions used for
private-device pairing. Firebase Authentication and Cloud Firestore remain the
app's identity and data services. Message contents and encrypted media do not
pass through this API.

## Deploy to Vercel Hobby

This project is intended for personal, non-commercial use. Vercel's free Hobby
plan is restricted to personal/non-commercial projects. Its included function
usage and limits can change; check the current plan page before deployment:

- https://vercel.com/docs/plans/hobby
- https://vercel.com/docs/functions/limitations

1. Sign in to Vercel with GitHub and import this repository:
   https://github.com/safwanvsajan-lab/Notes
2. Deploy the branch `free-pairing-backend`. If the import screen does not let you choose it, open Project Settings → Git and set the Production Branch to `free-pairing-backend`, then trigger a deployment from that branch.
3. Set the **Root Directory** to `server`.
4. Use the Node.js 22 runtime. No custom build command is required.
5. In Project Settings → Environment Variables, add these variables to the
   Preview and Production environments:
   - `FIREBASE_PROJECT_ID` = `note-app-3ac78`
   - `FIREBASE_SERVICE_ACCOUNT` = the complete Firebase service-account JSON
     described below.
6. Save the variables and redeploy the latest deployment.

The health check should return JSON at `https://YOUR-VERCEL-DOMAIN/api/health`.

## Create the Firebase service-account secret

In Firebase Console, open Project settings → Service accounts → Firebase Admin
SDK → Generate new private key. Store the downloaded JSON only as Vercel's
`FIREBASE_SERVICE_ACCOUNT` environment variable.

**Never** commit that JSON, place it in the mobile app, or send it in chat.
Treat it like an administrator password: anyone who obtains it may gain
privileged access to your Firebase project. Keep it only in the server's
encrypted environment-variable settings.

Do not upgrade the Firebase project to Blaze for this API. The service-account
key is used by the external Node.js server to call Firebase Admin APIs.

## Mobile app endpoint

After Vercel deploys, copy the deployment's HTTPS domain. The mobile app
configuration is in `src/services/PairingApiConfig.ts`. Replace the
`YOUR-VERCEL-PROJECT` placeholder with the actual Vercel project domain,
keeping the `/api/pairing` suffix. A new mobile build is required after this
URL is set.

## Security notes

- Every pairing endpoint requires a valid, non-revoked Firebase ID token.
- Device IDs are validated server-side and bound to Firebase Auth custom claims.
- Joining uses a Firestore transaction that refuses a second pairing and
  creates a room with exactly two participants and exactly two authorized
  devices.
- Pairing codes expire after 10 minutes; code creation and join attempts are
  rate-limited per Firebase identity.
- Firestore rules are not loosened. Admin credentials remain server-side.
- This API handles pairing metadata only. It does not receive message plaintext
  or encryption keys.
