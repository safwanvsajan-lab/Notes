import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Pressable,
  FlatList,
  SafeAreaView,
} from 'react-native';
import { VaultStorage } from '../security/VaultStorage';
import {
  ChevronLeftIcon,
  LockShieldIcon,
  DocumentSheetIcon,
  SnapFlameIcon,
} from '../components/icons/VectorIcons';
import { Palette, Radius, Spacing } from '../theme/tokens';

type VaultTab = 'all' | 'photos' | 'videos' | 'documents' | 'snaps';

interface MediaVaultScreenProps {
  vaultMasterKey: Buffer;
  onBackToChat: () => void;
}

export const MediaVaultScreen: React.FC<MediaVaultScreenProps> = ({
  vaultMasterKey,
  onBackToChat,
}) => {
  const [activeTab, setActiveTab] = useState<VaultTab>('all');
  const items = useMemo(
    () => VaultStorage.listPersonalVaultItems(vaultMasterKey),
    [vaultMasterKey]
  );

  const filtered = items.filter((i) =>
    activeTab === 'all' ? true : i.category === activeTab
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={onBackToChat} style={styles.backBtn}>
          <ChevronLeftIcon size={22} color={Palette.textPrimary} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={styles.title}>Personal Media Vault</Text>
          <View style={styles.subRow}>
            <LockShieldIcon size={13} color={Palette.onlineEmerald} />
            <Text style={styles.subtitle}>
              Only media explicitly saved by you · Hardware AES-256-GCM
            </Text>
          </View>
        </View>
        <View style={{ width: 38 }} />
      </View>

      <View style={styles.tabsRow}>
        {(['all', 'photos', 'videos', 'documents', 'snaps'] as VaultTab[]).map(
          (tab) => (
            <Pressable
              key={tab}
              onPress={() => setActiveTab(tab)}
              style={[
                styles.tabChip,
                activeTab === tab && styles.tabChipActive,
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === tab && styles.tabTextActive,
                ]}
              >
                {tab.toUpperCase()}
              </Text>
            </Pressable>
          )
        )}
      </View>

      {filtered.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyTitle}>No Saved Vault Media Yet</Text>
          <Text style={styles.emptyBody}>
            Opened Snaps disappear automatically unless you double-tap to save a
            personal encrypted copy here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <View style={styles.vaultCard}>
              {item.category === 'snaps' ? (
                <SnapFlameIcon size={24} color={Palette.snapCoral} />
              ) : (
                <DocumentSheetIcon size={24} color={Palette.accentCyan} />
              )}
              <View style={styles.vaultMeta}>
                <Text style={styles.vaultFileName}>{item.fileName}</Text>
                <Text style={styles.vaultTimestamp}>
                  Saved {new Date(item.savedAt).toLocaleString()} ·{' '}
                  {item.category.toUpperCase()}
                </Text>
              </View>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.obsidianBg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.glassFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: { alignItems: 'center' },
  title: { color: Palette.textPrimary, fontSize: 17, fontWeight: '700' },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  subtitle: { color: Palette.textSecondary, fontSize: 11 },
  tabsRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    gap: 8,
    marginBottom: Spacing.md,
  },
  tabChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    backgroundColor: Palette.glassFill,
    borderWidth: 1,
    borderColor: Palette.glassSubtleBorder,
  },
  tabChipActive: {
    backgroundColor: Palette.accentCyan,
    borderColor: Palette.accentCyan,
  },
  tabText: { color: Palette.textSecondary, fontSize: 11, fontWeight: '700' },
  tabTextActive: { color: '#07090E' },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  emptyTitle: { color: Palette.textPrimary, fontSize: 16, fontWeight: '700' },
  emptyBody: {
    color: Palette.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 19,
  },
  listContent: { paddingHorizontal: Spacing.lg, gap: 10 },
  vaultCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.glassFill,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    padding: 14,
    gap: 12,
  },
  vaultMeta: { flex: 1 },
  vaultFileName: { color: Palette.textPrimary, fontSize: 14, fontWeight: '600' },
  vaultTimestamp: { color: Palette.textSecondary, fontSize: 11, marginTop: 3 },
});
