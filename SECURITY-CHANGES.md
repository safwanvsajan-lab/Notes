# Folio Notes — private 2-user continuation

## Completed in this revision
- Messenger screen no longer starts with demo chat messages.
- Outgoing text/voice/snap payloads are routed through `MessagingService.sendEncryptedPayload()`.
- Incoming Firestore ciphertext is decrypted by `SignalE2EEEngine` before it reaches the UI.
- The messenger initializes the persistent Signal identity and publishes the local public pre-key bundle before fetching the peer bundle.
- Conversation participant order is now preserved exactly from `privatePair/config`, avoiding Firestore list-order mismatches.
- Presence is connected to the existing Firestore presence collection so the peer Stickman can reflect idle/typing/selfie states.
- Typing state is written to the local user's presence document; no message plaintext is sent as presence data.
- Firebase rules continue to enforce a pair with exactly two authorized UIDs and reject third-party message creation.

## Important deployment requirement
Provision `privatePair/config` in the Firebase project with exactly two Firebase Auth UIDs and the single room ID. The document must not be writable by either client.

Each device must be authenticated as one of those two Firebase users before entering the real messenger.
\n## Reliability hardening in this revision
- Pairing-code input is validated as exactly 8 characters before the callable is invoked.
- Simultaneous first-launch pairing is handled with a bounded pre-key publication retry window, avoiding a race where one device enters the chat before the other has uploaded its public bundle.
- Leaving the messenger explicitly writes the local presence as `offline`.
- The header search control no longer mutates the peer's typing state.
- Firestore message updates now explicitly pin sender, recipient, ciphertext, and Signal message type to their original values.

## Snapchat-style Snap receipts
- Opening a Snap is an atomic Firestore transaction: the message moves from `unopened` to `opened` while an immutable `snapEvents/opened` receipt is created.
- The paired recipient can add immutable `replayed`, `saved`, and `screenshot` receipts. A Snap can have one replay receipt and one save receipt; screenshot receipts can repeat.
- Firestore rules restrict Snap event creation to the message recipient on one of the two authorized devices. Event records cannot be edited or deleted by clients.
- The sender's message bubble listens for receipt changes and displays Opened, Replayed, Saved to Personal Vault, or Screenshot taken.
- Replay availability exists only in the current Messenger screen session and is consumed after one replay.
- Screenshot detection uses `expo-screen-capture`: iOS while the Snap viewer is foregrounded, and Android 14+ without requesting broad photo-library access. Android 13 and earlier are intentionally not granted broad media-read permission for screenshot monitoring.
- Screenshot notifications cannot detect external-camera recordings or guarantee prevention of all screen capture.

## Remaining Snap-media limitation
The repository's current `CameraFilterModal` and `SnapViewerModal` are still visual placeholders. This change adds the receipt/security lifecycle, but does not yet implement real camera capture, encrypted photo/video transfer, or actual media rendering in the Snap viewer. Those are separate pieces required before the complete Snapchat-style media flow is production-ready.

## Real disappearing Snap media transport
- Snap capture now uses `expo-camera` for photos and short videos (15 seconds maximum), including microphone permission for video audio. Capture files are deleted from the sender's temporary cache after send attempts complete.
- The sender encrypts each photo/video with the existing AES-256-GCM `MediaCipher` before any upload. Firestore stores only ciphertext in private chunk documents; the Signal-encrypted message carries the media key, IV, authentication tag, MIME type, and private attachment reference.
- Temporary attachment transfer is Firestore-only. Firebase Storage is no longer configured or required. Snap payloads are capped at 8 MB, split into at most 32 chunks of no more than 500,000 base64 characters each.
- Only the two authorized paired devices can access the attachment parent and its chunks. The sender creates immutable chunks; the paired recipient can read them; either paired participant can delete them. The client rejects writes with more than 32 chunks or more than 8 MB.
- The receiving device downloads ciphertext, verifies HMAC and AES-GCM authentication, decrypts locally, and writes a temporary media file into the app cache. Photo Snaps auto-close after 10 seconds; video Snaps close when playback reaches its end.
- One replay is available only while the recipient remains in the messenger. Leaving the messenger or app background consumes the replay opportunity and deletes the temporary cloud and local copies. Double-tap saves a separately encrypted copy in the recipient's personal vault and records a sender-visible `saved` receipt.
- The app checks the 31-day expiry when the recipient downloads and cleans expired attachment documents when the messenger is opened. This is client-triggered cleanup, not a guaranteed server-side TTL job; an expired upload can remain stored until one of the paired devices next opens the messenger or attempts to download it.
- Screenshot receipts are recorded when the operating system reports a screenshot while the Snap viewer is open. This works on iOS and Android 14+ in this configuration; Android 13 and earlier skip screenshot notifications to avoid requesting broad media-library access. External-camera recordings cannot be detected.
- Camera AR/filter overlays are currently preview decorations only; the selected overlay is not baked into the captured media. Google Drive OAuth integration is not included in this transport revision.
