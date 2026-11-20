import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View, FlatList } from 'react-native';
import { Palette, Radius, Spacing } from '../../theme/tokens';

const SELF_HOSTED_GIFS = [
  { id: 'orbit_pulse', label: 'Orbit Pulse' },
  { id: 'neon_rain', label: 'Midnight Rain' },
  { id: 'coffee_steam', label: 'Espresso Steam' },
  { id: 'prism_wave', label: 'Prism Wave' },
];

interface GifPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectGif: (gifId: string) => void;
}

export const GifPickerSheet: React.FC<GifPickerSheetProps> = ({
  visible,
  onClose,
  onSelectGif,
}) => {
  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Private Encrypted Loops (Zero Third-Party Leakage)</Text>
          <FlatList
            data={SELF_HOSTED_GIFS}
            numColumns={2}
            keyExtractor={(item) => item.id}
            columnWrapperStyle={styles.row}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onSelectGif(item.id);
                  onClose();
                }}
                style={styles.gifCard}
              >
                <Text style={styles.gifLabel}>{item.label}</Text>
              </Pressable>
            )}
          />
        </View>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 11, 0.7)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Palette.obsidianSurface,
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    padding: Spacing.lg,
    borderTopWidth: 1,
    borderColor: Palette.glassHighlightBorder,
  },
  title: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 14,
  },
  row: {
    gap: 10,
    marginBottom: 10,
  },
  gifCard: {
    flex: 1,
    height: 88,
    borderRadius: Radius.md,
    backgroundColor: Palette.glassFillElevated,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gifLabel: {
    color: Palette.accentViolet,
    fontWeight: '700',
    fontSize: 13,
  },
});
