/**
 * Scheduled retention cleanup for Folio Notes encrypted Snap attachments.
 *
 * Runs as the Google account that installs the trigger. That account must have
 * permission to delete documents in the Firestore project.
 *
 * This job only removes expired ciphertext documents. It never decrypts,
 * downloads, or logs Snap payloads.
 */
const SNAP_CLEANUP_PROJECT_ID = 'note-app-3ac78';
const SNAP_CLEANUP_DOCUMENTS_ROOT =
  'https://firestore.googleapis.com/v1/projects/' +
  SNAP_CLEANUP_PROJECT_ID +
  '/databases/(default)/documents';

const SNAP_CLEANUP_PASSES = 5;
const SNAP_CLEANUP_ATTACHMENT_PAGE_SIZE = 100;
const SNAP_CLEANUP_ORPHAN_CHUNK_LIMIT = 400;
const SNAP_CLEANUP_COMMIT_BATCH_SIZE = 400;

function setupSnapCleanup() {
  const handler = 'runSnapCleanup';
  ScriptApp.getProjectTriggers().forEach((trigger) => {
    if (trigger.getHandlerFunction() === handler) {
      ScriptApp.deleteTrigger(trigger);
    }
  });

  ScriptApp.newTrigger(handler).timeBased().everyHours(6).create();
  runSnapCleanup();
  Logger.log('Snap cleanup is installed and has run once. It will run every 6 hours.');
}

function removeSnapCleanupTrigger() {
  ScriptApp.getProjectTriggers().forEach((trigger) => {
    if (trigger.getHandlerFunction() === 'runSnapCleanup') {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  Logger.log('Snap cleanup trigger removed.');
}

function runSnapCleanup() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    Logger.log('Another Snap cleanup run is already active; skipping this run.');
    return;
  }

  try {
    const now = new Date().toISOString();
    let removedAttachments = 0;
    let removedChunks = 0;

    // Delete attachment children first and their parent metadata second.
    // Re-query after each pass so a large backlog drains over several pages.
    for (let pass = 0; pass < SNAP_CLEANUP_PASSES; pass += 1) {
      const documents = queryExpiredCollectionGroup_(
        'attachments',
        now,
        SNAP_CLEANUP_ATTACHMENT_PAGE_SIZE
      );
      if (documents.length === 0) break;

      const valid = [];
      documents.forEach((document) => {
        const relativePath = getRelativeDocumentPath_(document.name);
        const parts = relativePath ? relativePath.split('/') : [];
        const rawCount = document.fields &&
          document.fields.chunkCount &&
          document.fields.chunkCount.integerValue;
        const chunkCount = Number(rawCount);

        // Only the app's known attachment path and the enforced 1..32 chunk
        // range are eligible. Unknown shapes are left untouched for review.
        if (
          parts.length !== 4 ||
          parts[0] !== 'conversations' ||
          parts[2] !== 'attachments' ||
          !Number.isInteger(chunkCount) ||
          chunkCount < 1 ||
          chunkCount > 32
        ) {
          Logger.log('Skipping attachment with unexpected path or chunk count: ' + document.name);
          return;
        }

        valid.push({ name: document.name, chunkCount: chunkCount });
      });

      if (valid.length === 0) break;

      const chunkDeleteWrites = [];
      valid.forEach((attachment) => {
        for (let index = 0; index < attachment.chunkCount; index += 1) {
          const chunkId = String(index).padStart(4, '0');
          chunkDeleteWrites.push({
            delete: attachment.name + '/chunks/' + chunkId
          });
        }
      });

      // Commit chunk deletion before parent deletion. If a commit fails, the
      // parent remains and a later run safely retries the idempotent deletes.
      commitDeleteWrites_(chunkDeleteWrites);
      const parentDeleteWrites = valid.map((attachment) => ({
        delete: attachment.name
      }));
      commitDeleteWrites_(parentDeleteWrites);

      removedAttachments += valid.length;
      removedChunks += chunkDeleteWrites.length;

      if (documents.length < SNAP_CLEANUP_ATTACHMENT_PAGE_SIZE) break;
    }

    // Safety net for chunks left behind by interrupted older uploads. New
    // chunks carry the same expiresAt as their parent, so orphaned ciphertext
    // can be deleted independently after its 31-day retention window.
    const expiredChunks = queryExpiredCollectionGroup_(
      'chunks',
      now,
      SNAP_CLEANUP_ORPHAN_CHUNK_LIMIT
    );
    const orphanChunkWrites = expiredChunks
      .filter((document) => {
        const relativePath = getRelativeDocumentPath_(document.name);
        const parts = relativePath ? relativePath.split('/') : [];
        return parts.length === 6 &&
          parts[0] === 'conversations' &&
          parts[2] === 'attachments' &&
          parts[4] === 'chunks';
      })
      .map((document) => ({ delete: document.name }));

    if (orphanChunkWrites.length > 0) {
      commitDeleteWrites_(orphanChunkWrites);
      removedChunks += orphanChunkWrites.length;
    }

    Logger.log(
      'Snap cleanup finished. Attachments removed: ' +
      removedAttachments +
      '; ciphertext chunks removed: ' +
      removedChunks +
      '; orphan/remaining expired chunks checked: ' +
      orphanChunkWrites.length
    );
  } finally {
    lock.releaseLock();
  }
}

function queryExpiredCollectionGroup_(collectionId, nowIso, limit) {
  const request = {
    structuredQuery: {
      from: [{ collectionId: collectionId, allDescendants: true }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'expiresAt' },
          op: 'LESS_THAN_OR_EQUAL',
          value: { timestampValue: nowIso }
        }
      },
      orderBy: [
        {
          field: { fieldPath: 'expiresAt' },
          direction: 'ASCENDING'
        }
      ],
      limit: limit
    }
  };

  const result = firestoreRequest_(
    SNAP_CLEANUP_DOCUMENTS_ROOT + ':runQuery',
    'post',
    request
  );

  if (!Array.isArray(result)) return [];
  return result
    .filter((entry) => entry && entry.document && entry.document.name)
    .map((entry) => entry.document);
}

function commitDeleteWrites_(writes) {
  for (let offset = 0; offset < writes.length; offset += SNAP_CLEANUP_COMMIT_BATCH_SIZE) {
    const batch = writes.slice(offset, offset + SNAP_CLEANUP_COMMIT_BATCH_SIZE);
    firestoreRequest_(
      SNAP_CLEANUP_DOCUMENTS_ROOT + ':commit',
      'post',
      { writes: batch }
    );
  }
}

function getRelativeDocumentPath_(documentName) {
  if (typeof documentName !== 'string') return null;
  const marker = '/documents/';
  const markerIndex = documentName.indexOf(marker);
  if (markerIndex < 0) return null;
  return documentName.slice(markerIndex + marker.length);
}

function firestoreRequest_(url, method, body) {
  const options = {
    method: method,
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken()
    },
    muteHttpExceptions: true
  };

  if (body !== undefined && body !== null) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }

  const response = UrlFetchApp.fetch(url, options);
  const status = response.getResponseCode();
  const responseText = response.getContentText();

  if (status < 200 || status >= 300) {
    throw new Error(
      'Firestore cleanup request failed (' +
      status +
      '): ' +
      responseText.slice(0, 1200)
    );
  }

  return responseText ? JSON.parse(responseText) : {};
}
