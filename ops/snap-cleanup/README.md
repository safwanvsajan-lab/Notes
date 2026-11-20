# Scheduled Snap retention cleanup

This project keeps temporary encrypted Snap attachments for 31 days. The mobile app already attempts cleanup when Messenger connects. This Apps Script adds an independent scheduled cleanup every six hours, including when both phones are offline.

## Why this uses Apps Script

Firestore TTL deletion is a paid feature, and deleting an attachment parent does not recursively delete its `chunks` subcollection. A scheduled Cloud Function also requires a billable Cloud Functions deployment. This small Apps Script uses the Firestore REST API under the Google account that installs it, so it does not need a service-account JSON key or a Cloud Functions deployment.

It deletes only expired ciphertext documents under:

- `conversations/{roomId}/attachments/{blobId}`
- `conversations/{roomId}/attachments/{blobId}/chunks/{chunkId}`

It never reads, downloads, decrypts, or logs the Snap payload. It does not delete text messages, Notes, or Media Vault content. It verifies the expected document path and the 1–32 chunk limit before deleting a parent attachment. Chunk documents also carry the parent's `expiresAt`, allowing the scheduled job to remove expired orphan chunks left behind by interrupted uploads.

## Install once

1. Open [Google Apps Script](https://script.google.com/home/start) while signed in with the Google account that owns or administers Firebase project `note-app-3ac78`.
2. Create a new standalone project. Replace the default `Code.gs` contents with the contents of this folder's `Code.gs`.
3. In **Project Settings**, enable **Show "appsscript.json" manifest file in editor**. Open `appsscript.json` and replace it with this folder's manifest.
4. Save the project.
5. Select `setupSnapCleanup` in the function picker and press **Run** once. Approve the Google permissions. The function runs a cleanup immediately and installs a recurring trigger every six hours.
6. Open the Apps Script **Triggers** page and confirm that `runSnapCleanup` appears as a time-driven trigger.

The Google account running the script must have Firestore document read/delete permissions for `note-app-3ac78` (for example, Project Owner or an appropriate Cloud Datastore IAM role). The Cloud Firestore API must be enabled for the project. No service-account JSON key, Firebase Storage, Firebase TTL policy, or scheduled Cloud Function is used.

## Operations

- Run `runSnapCleanup` manually to perform a cleanup immediately.
- Check **Executions** in Apps Script for run history and errors.
- Run `removeSnapCleanupTrigger` to stop the six-hour schedule.

Each execution is bounded to at most five pages of 100 expired attachments plus 400 expired orphan chunks. Any remaining backlog is handled by later runs. Apps Script triggers are periodic rather than real-time, so deletion normally happens on the next successful run after expiry. The in-app cleanup remains as an additional fallback when Messenger is opened.

## Retention and privacy

The app sets the attachment and chunk expiry to 31 days. The script acts only on documents whose `expiresAt` timestamp is at or before the current time. Only ciphertext chunk documents and their temporary attachment metadata are deleted; decryption keys are carried in the encrypted message payload and are never accessed by this script.
