import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChatMessage, ReactionIconId } from '../../types';
import { ReactionVectorGraphic } from '../icons/VectorIcons';
import { Palette, Radius, Spacing } from '../../theme/tokens';

const REACTION_OPTIONS: ReactionIconId[] = [
  'heart',
  'flame',
  'spark',
  'check',
  'laugh',
  'orbit',
];

interface MessageContextSheetProps {
  message: ChatMessage | null;
  onClose: () => void;
  onSelectReaction: (message: ChatMessage, reaction: ReactionIconId) => void;
  onAction: (
    action: 'reply' | 'copy' | 'save' | 'forward' | 'delete',
    message: ChatMessage
  ) => void;
}

export const MessageContextSheet: React.FC<MessageContextSheetProps> = ({
  message,
  onClose,
  onSelectReaction,
  onAction,
}) => {
  if (!message) return null;

  const actions: Array<{
    key: 'reply' | 'copy' | 'save' | 'forward' | 'delete';
    label: string;
    destructive?: boolean;
  }> = [
    { key: 'reply', label: 'Reply' },
    { key: 'copy', label: 'Copy Text' },
    { key: 'save', label: 'Save to Personal Encrypted Vault' },
    { key: 'forward', label: 'Forward in Chat' },
    { key: 'delete', label: 'Delete Everywhere', destructive: true },
  ];

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={styles.sheetContainer}>
          <View style={styles.reactionBar}>
            {REACTION_OPTIONS.map((id) => (
              <Pressable
                key={id}
                onPress={() => {
                  onSelectReaction(message, id);
                  onClose();
                }}
                style={styles.reactionCircle}
              >
                <ReactionVectorGraphic id={id} size={22} />
              </Pressable>
            ))}
          </View>

          <View style={styles.actionMenuCard}>
            {actions.map((item, index) => (
              <Pressable
                key={item.key}
                onPress={() => {
                  onAction(item.key, message);
                  onClose();
                }}
                style={[
                  styles.actionRow,
                  index < actions.length - 1 && styles.actionDivider,
                ]}
              >
                <Text
                  style={[
                    styles.actionLabel,
                    item.destructive && styles.actionLabelDestructive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 11, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  sheetContainer: {
    width: '100%',
    maxWidth: 320,
    gap: 12,
  },
  reactionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: Palette.glassFillElevated,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  reactionCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionMenuCard: {
    backgroundColor: Palette.glassFillElevated,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    overflow: 'hidden',
  },
  actionRow: {
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  actionDivider: {
    borderBottomWidth: 1,
    borderBottomColor: Palette.glassSubtleBorder,
  },
  actionLabel: {
    color: Palette.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  actionLabelDestructive: {
    color: Palette.dangerRose,
    fontWeight: '600',
  },
});
