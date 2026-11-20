import React, { useState, useMemo, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  FlatList,
  Pressable,
  SafeAreaView,
  Alert,
} from 'react-native';
import { NoteCategory, NoteItem } from '../types';
import { BiometricGate } from '../security/BiometricGate';
import { VaultStorage } from '../security/VaultStorage';
import { Palette, Radius, Spacing } from '../theme/tokens';

const CATEGORIES: NoteCategory[] = ['All', 'Personal', 'Work', 'Ideas', 'Journal'];

interface NotesDecoyScreenProps {
  onSecretBiometricUnlockSuccess: (vaultKey: Buffer) => void;
}

export const NotesDecoyScreen: React.FC<NotesDecoyScreenProps> = ({
  onSecretBiometricUnlockSuccess,
}) => {
  const [notes, setNotes] = useState<NoteItem[]>(() => VaultStorage.loadNotes());
  const [selectedCategory, setSelectedCategory] = useState<NoteCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null);

  const persistNotes = (updated: NoteItem[]) => {
    setNotes(updated);
    VaultStorage.saveNotes(updated);
  };

  const unlockInFlight = useRef(false);

  const inspectForSecretTrigger = async (input: string, clearFn: () => void) => {
    if (!BiometricGate.matchesSecretTrigger(input) || unlockInFlight.current) return;
    unlockInFlight.current = true;
    clearFn();
    try {
      const unsealedKey = await BiometricGate.authenticateAndUnsealVaultKey();
      if (unsealedKey) {
        await onSecretBiometricUnlockSuccess(unsealedKey);
      } else {
        const detail = BiometricGate.lastError ? `\n\nDetails: ${BiometricGate.lastError}` : '';
        setTimeout(() => Alert.alert(
          'Unlock cancelled',
          `Face ID did not unlock the private vault. Try typing the secret trigger again and complete Face ID.${detail}`
        ), 600);
      }
    } finally {
      unlockInFlight.current = false;
    }
  };

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    inspectForSecretTrigger(val, () => setSearchQuery(''));
  };

  const filteredNotes = useMemo(() => {
    return notes
      .filter((n) =>
        selectedCategory === 'All' ? true : n.category === selectedCategory
      )
      .filter(
        (n) =>
          n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          n.body.toLowerCase().includes(searchQuery.toLowerCase())
      )
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [notes, selectedCategory, searchQuery]);

  const handleCreateNote = () => {
    const fresh: NoteItem = {
      id: `note-${Date.now()}`,
      title: 'Untitled Note',
      body: '',
      category: selectedCategory === 'All' ? 'Personal' : selectedCategory,
      pinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const next = [fresh, ...notes];
    persistNotes(next);
    setEditingNote(fresh);
  };

  const handleDeleteNote = (id: string) => {
    persistNotes(notes.filter((n) => n.id !== id));
    if (editingNote?.id === id) setEditingNote(null);
  };

  const handleTogglePin = (id: string) => {
    persistNotes(
      notes.map((n) =>
        n.id === id ? { ...n, pinned: !n.pinned, updatedAt: Date.now() } : n
      )
    );
  };

  if (editingNote) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.editorHeader}>
          <Pressable
            onPress={() => {
              persistNotes(
                notes.map((n) => (n.id === editingNote.id ? editingNote : n))
              );
              setEditingNote(null);
            }}
          >
            <Text style={styles.editorBackText}>Done</Text>
          </Pressable>
          <View style={styles.editorActionsRow}>
            <Pressable onPress={() => handleTogglePin(editingNote.id)}>
              <Text style={styles.editorActionLink}>
                {editingNote.pinned ? 'Unpin' : 'Pin'}
              </Text>
            </Pressable>
            <Pressable onPress={() => handleDeleteNote(editingNote.id)}>
              <Text style={[styles.editorActionLink, { color: Palette.dangerRose }]}>
                Delete
              </Text>
            </Pressable>
          </View>
        </View>
        <TextInput
          style={styles.editorTitleInput}
          value={editingNote.title}
          onChangeText={(t) =>
            setEditingNote({ ...editingNote, title: t, updatedAt: Date.now() })
          }
          placeholder="Note Title"
        />
        <TextInput
          style={styles.editorBodyInput}
          value={editingNote.body}
          onChangeText={(b) => {
            setEditingNote({ ...editingNote, body: b, updatedAt: Date.now() });
            inspectForSecretTrigger(b, () =>
              setEditingNote((prev) => (prev ? { ...prev, body: '' } : null))
            );
          }}
          placeholder="Start writing..."
          multiline
          textAlignVertical="top"
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.brandTitle}>Folio</Text>
          <Text style={styles.brandSubtitle}>{notes.length} local notes</Text>
        </View>
        <Pressable onPress={handleCreateNote} style={styles.newNoteButton}>
          <Text style={styles.newNoteButtonText}>+ New Note</Text>
        </Pressable>
      </View>

      <View style={styles.searchWrap}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search notes, tags, or phrases..."
          placeholderTextColor={Palette.notesTextSecondary}
          value={searchQuery}
          onChangeText={handleSearchChange}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      <View style={styles.categoriesRow}>
        {CATEGORIES.map((cat) => {
          const active = cat === selectedCategory;
          return (
            <Pressable
              key={cat}
              onPress={() => setSelectedCategory(cat)}
              style={[styles.categoryChip, active && styles.categoryChipActive]}
            >
              <Text
                style={[
                  styles.categoryChipText,
                  active && styles.categoryChipTextActive,
                ]}
              >
                {cat}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setEditingNote(item)}
            style={styles.noteCard}
          >
            <View style={styles.noteCardTop}>
              <Text style={styles.noteTitle} numberOfLines={1}>
                {item.title}
              </Text>
              {item.pinned && <Text style={styles.pinnedBadge}>PINNED</Text>}
            </View>
            <Text style={styles.noteBodyPreview} numberOfLines={2}>
              {item.body || 'Empty note'}
            </Text>
            <View style={styles.noteFooter}>
              <Text style={styles.noteCategoryTag}>{item.category}</Text>
              <Text style={styles.noteDateText}>
                {new Date(item.updatedAt).toLocaleDateString()}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.notesBg,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  brandTitle: {
    fontSize: 30,
    fontWeight: '800',
    color: Palette.notesTextPrimary,
    letterSpacing: -0.8,
  },
  brandSubtitle: {
    fontSize: 13,
    color: Palette.notesTextSecondary,
    marginTop: 2,
  },
  newNoteButton: {
    backgroundColor: Palette.notesTextPrimary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.pill,
  },
  newNoteButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
  },
  searchWrap: {
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
  },
  searchInput: {
    backgroundColor: Palette.notesCard,
    borderWidth: 1,
    borderColor: Palette.notesBorder,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: Palette.notesTextPrimary,
  },
  categoriesRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.xl,
    gap: 8,
    marginBottom: Spacing.md,
  },
  categoryChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.notesBorder,
    backgroundColor: Palette.notesCard,
  },
  categoryChipActive: {
    backgroundColor: Palette.notesAccent,
    borderColor: Palette.notesAccent,
  },
  categoryChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.notesTextSecondary,
  },
  categoryChipTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    paddingHorizontal: Spacing.xl,
    paddingBottom: 40,
    gap: 12,
  },
  noteCard: {
    backgroundColor: Palette.notesCard,
    borderRadius: Radius.md,
    padding: 16,
    borderWidth: 1,
    borderColor: Palette.notesBorder,
  },
  noteCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  noteTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.notesTextPrimary,
    flex: 1,
  },
  pinnedBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: Palette.notesAccent,
    letterSpacing: 0.6,
  },
  noteBodyPreview: {
    fontSize: 14,
    color: Palette.notesTextSecondary,
    marginTop: 6,
    lineHeight: 20,
  },
  noteFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  noteCategoryTag: {
    fontSize: 11,
    fontWeight: '600',
    color: Palette.notesAccent,
  },
  noteDateText: {
    fontSize: 11,
    color: Palette.notesTextSecondary,
  },
  editorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  editorBackText: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.notesAccent,
  },
  editorActionsRow: {
    flexDirection: 'row',
    gap: 18,
  },
  editorActionLink: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.notesTextPrimary,
  },
  editorTitleInput: {
    fontSize: 24,
    fontWeight: '800',
    color: Palette.notesTextPrimary,
    paddingHorizontal: Spacing.xl,
    paddingVertical: 10,
  },
  editorBodyInput: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
    color: Palette.notesTextPrimary,
    paddingHorizontal: Spacing.xl,
  },
});
