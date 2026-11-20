import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { LockShieldIcon } from '../components/icons/VectorIcons';
import { Palette, Radius, Spacing } from '../theme/tokens';

interface SecurityVerificationModalProps {
  visible: boolean;
  safetyNumber: string;
  onClose: () => void;
  onRevokePeerSession: () => void;
}

export const SecurityVerificationModal: React.FC<SecurityVerificationModalProps> = ({
  visible,
  safetyNumber,
  onClose,
  onRevokePeerSession,
}) => {
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <LockShieldIcon size={22} color={Palette.onlineEmerald} />
            <Text style={styles.title}>Verify Signal E2EE Safety Number</Text>
          </View>
          <Text style={styles.description}>
            Compare these 60 digits out-of-band with your partner to verify your X3DH + Double Ratchet identity keys.
          </Text>
          <View style={styles.digitsBox}>
            <Text style={styles.digitsText}>{safetyNumber}</Text>
          </View>
          <Pressable onPress={onRevokePeerSession} style={styles.revokeButton}>
            <Text style={styles.revokeText}>Revoke & Reset Peer Session Keys</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.closeButton}>
            <Text style={styles.closeText}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 11, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  card: {
    width: '100%',
    backgroundColor: Palette.obsidianSurface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    padding: Spacing.xl,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: Palette.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  description: {
    color: Palette.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  digitsBox: {
    backgroundColor: Palette.glassFill,
    padding: 16,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.glassSubtleBorder,
  },
  digitsText: {
    color: Palette.accentCyan,
    fontFamily: 'monospace',
    fontSize: 14,
    letterSpacing: 1.5,
    lineHeight: 22,
    textAlign: 'center',
  },
  revokeButton: {
    paddingVertical: 12,
    borderRadius: Radius.md,
    backgroundColor: 'rgba(244, 63, 94, 0.14)',
    borderWidth: 1,
    borderColor: Palette.dangerRose,
    alignItems: 'center',
  },
  revokeText: {
    color: Palette.dangerRose,
    fontWeight: '600',
    fontSize: 13,
  },
  closeButton: {
    paddingVertical: 12,
    borderRadius: Radius.md,
    backgroundColor: Palette.glassFillElevated,
    alignItems: 'center',
  },
  closeText: {
    color: Palette.textPrimary,
    fontWeight: '600',
    fontSize: 14,
  },
});
