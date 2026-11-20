import { MMKV } from 'react-native-mmkv';
import QuickCrypto from 'react-native-quick-crypto';
import RNFS from 'react-native-fs';
import { NoteItem, VaultSavedItem } from '../types';

const notesMmkv = new MMKV({ id: 'folio-public-notes-store' });
const privateMetaMmkv = new MMKV({ id: 'folio-encrypted-vault-index' });

const NOTES_KEY = 'notes.items.v1';
const VAULT_ITEMS_KEY = 'vault.saved.items.v1';

const SEED_NOTES: NoteItem[] = [
  {
    id: 'seed-1',
    title: 'Q4 Grocery & Pantry Restock',
    body: 'Cold brew concentrate\nOat milk (barista edition)\nSourdough loaf\nCastelvetrano olives\nSparkling water',
    category: 'Personal',
    pinned: true,
    createdAt: Date.now() - 86400000 * 4,
    updatedAt: Date.now() - 3600000 * 5,
  },
  {
    id: 'seed-2',
    title: 'Reading Queue',
    body: '1. Designing Data-Intensive Applications\n2. The Architecture of Happiness\n3. Serious Cryptography (Aumasson)',
    category: 'Ideas',
    pinned: false,
    createdAt: Date.now() - 86400000 * 9,
    updatedAt: Date.now() - 86400000 * 2,
  },
];

export class VaultStorage {
  static loadNotes(): NoteItem[] {
    const raw = notesMmkv.getString(NOTES_KEY);
    if (!raw) {
      notesMmkv.set(NOTES_KEY, JSON.stringify(SEED_NOTES));
      return SEED_NOTES;
    }
    try {
      return JSON.parse(raw) as NoteItem[];
    } catch {
      return SEED_NOTES;
    }
  }

  static saveNotes(notes: NoteItem[]): void {
    notesMmkv.set(NOTES_KEY, JSON.stringify(notes));
  }

  static async saveMediaToPersonalVault(
    vaultMasterKey: Buffer,
    plaintextBytes: Buffer,
    metadata: Omit<VaultSavedItem, 'localEncryptedPath' | 'vaultIvBase64' | 'savedAt'>
  ): Promise<VaultSavedItem> {
    const vaultDir = `${RNFS.DocumentDirectoryPath}/private_vault`;
    const dirExists = await RNFS.exists(vaultDir);
    if (!dirExists) {
      await RNFS.mkdir(vaultDir, { NSURLIsExcludedFromBackupKey: true });
    }

    const iv = QuickCrypto.randomBytes(12);
    const cipher = QuickCrypto.createCipheriv('aes-256-gcm', vaultMasterKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintextBytes), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const combinedPayload = Buffer.concat([authTag, encrypted]);

    const localEncryptedPath = `${vaultDir}/${metadata.id}.enc`;
    await RNFS.writeFile(localEncryptedPath, combinedPayload.toString('base64'), 'base64');

    const item: VaultSavedItem = {
      ...metadata,
      localEncryptedPath,
      vaultIvBase64: iv.toString('base64'),
      savedAt: Date.now(),
    };

    const existing = this.listPersonalVaultItems(vaultMasterKey);
    const updated = [item, ...existing.filter((i) => i.id !== item.id)];
    this.saveEncryptedIndex(vaultMasterKey, updated);
    return item;
  }

  static async readMediaFromPersonalVault(
    vaultMasterKey: Buffer,
    item: VaultSavedItem
  ): Promise<Buffer> {
    const base64Payload = await RNFS.readFile(item.localEncryptedPath, 'base64');
    const raw = Buffer.from(base64Payload, 'base64');
    const authTag = raw.subarray(0, 16);
    const ciphertext = raw.subarray(16);
    const iv = Buffer.from(item.vaultIvBase64, 'base64');

    const decipher = QuickCrypto.createDecipheriv('aes-256-gcm', vaultMasterKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  static listPersonalVaultItems(vaultMasterKey: Buffer): VaultSavedItem[] {
    const blobBase64 = privateMetaMmkv.getString(VAULT_ITEMS_KEY);
    if (!blobBase64) return [];
    try {
      const packet = Buffer.from(blobBase64, 'base64');
      const iv = packet.subarray(0, 12);
      const authTag = packet.subarray(12, 28);
      const ciphertext = packet.subarray(28);
      const decipher = QuickCrypto.createDecipheriv('aes-256-gcm', vaultMasterKey, iv);
      decipher.setAuthTag(authTag);
      const jsonStr = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
      return JSON.parse(jsonStr) as VaultSavedItem[];
    } catch {
      return [];
    }
  }

  private static saveEncryptedIndex(vaultMasterKey: Buffer, items: VaultSavedItem[]): void {
    const iv = QuickCrypto.randomBytes(12);
    const cipher = QuickCrypto.createCipheriv('aes-256-gcm', vaultMasterKey, iv);
    const plaintext = Buffer.from(JSON.stringify(items), 'utf8');
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const packet = Buffer.concat([iv, authTag, ciphertext]);
    privateMetaMmkv.set(VAULT_ITEMS_KEY, packet.toString('base64'));
  }
}
