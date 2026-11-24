import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  View,
  TextInput,
  Pressable,
  Text,
  PanResponder,
} from 'react-native';
import {
  PlusVectorIcon,
  MicVectorIcon,
  SendArrowIcon,
} from '../icons/VectorIcons';
import { QuotedReplyMetadata } from '../../types';
import { Palette, Radius, Spacing } from '../../theme/tokens';

interface GlassComposerProps {
  replyingTo: QuotedReplyMetadata | null;
  onClearReply: () => void;
  onTypingChanged: (isTyping: boolean) => void;
  onSendText: (text: string) => void | Promise<void>;
  onSendVoiceRecording: (durationMs: number, waveformPeaks: number[]) => void;
  onOpenAttachmentMenu: () => void;
}

export const GlassComposer: React.FC<GlassComposerProps> = ({
  replyingTo,
  onClearReply,
  onTypingChanged,
  onSendText,
  onSendVoiceRecording,
  onOpenAttachmentMenu,
}) => {
  const [text, setText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [cancelledBySwipe, setCancelledBySwipe] = useState(false);
  const [livePeaks, setLivePeaks] = useState<number[]>([]);

  const recordIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleChangeText = (val: string) => {
    setText(val);
    onTypingChanged(val.trim().length > 0);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      onTypingChanged(false);
    }, 2800);
  };

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;
    setIsSending(true);
    try {
      await onSendText(trimmed);
      // Clear the draft only after encryption and the Firestore write succeed.
      setText('');
      onTypingChanged(false);
    } catch {
      // Keep the user's draft visible so a failed secure send is never silently lost.
    } finally {
      setIsSending(false);
    }
  };

  const startVoiceRecording = () => {
    setIsRecording(true);
    setCancelledBySwipe(false);
    setRecordingSeconds(0);
    setLivePeaks([0.25, 0.5, 0.35]);

    recordIntervalRef.current = setInterval(() => {
      setRecordingSeconds((s) => s + 1);
      setLivePeaks((prev) => [
        ...prev.slice(-26),
        Number((0.18 + Math.random() * 0.78).toFixed(2)),
      ]);
    }, 250);
  };

  const stopVoiceRecording = (shouldSend: boolean) => {
    if (recordIntervalRef.current) {
      clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
    if (isRecording && shouldSend && !cancelledBySwipe) {
      const durationMs = Math.max(1000, recordingSeconds * 250);
      onSendVoiceRecording(durationMs, livePeaks);
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    setLivePeaks([]);
  };

  const micPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => startVoiceRecording(),
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dx < -75) {
          setCancelledBySwipe(true);
          stopVoiceRecording(false);
        }
      },
      onPanResponderRelease: () => stopVoiceRecording(true),
    })
  ).current;

  return (
    <View style={styles.outerWrap}>
      {replyingTo && (
        <View style={styles.replyBanner}>
          <View style={styles.replyAccentBar} />
          <View style={styles.replyTextCol}>
            <Text style={styles.replyLabel}>
              Replying to {replyingTo.kind.toUpperCase()}
            </Text>
            <Text style={styles.replyPreview} numberOfLines={1}>
              {replyingTo.previewText}
            </Text>
          </View>
          <Pressable onPress={onClearReply} style={styles.replyCloseBtn}>
            <Text style={styles.replyCloseText}>×</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.glassPill}>
        <Pressable
          onPress={onOpenAttachmentMenu}
          style={styles.iconCircleButton}
          accessibilityLabel="Add attachment or Snap"
        >
          <PlusVectorIcon size={21} color={Palette.textPrimary} />
        </Pressable>

        {isRecording ? (
          <View style={styles.recordingCenterRow}>
            <View style={styles.recordingPulseDot} />
            <Text style={styles.recordingTimerText}>
              {Math.floor(recordingSeconds / 4)}:
              {String(Math.floor((recordingSeconds % 4) * 15)).padStart(2, '0')}
            </Text>
            <Text style={styles.swipeCancelHint}>Slide left to cancel</Text>
          </View>
        ) : (
          <TextInput
            style={styles.textInput}
            placeholder="Encrypted message..."
            placeholderTextColor={Palette.textMuted}
            value={text}
            onChangeText={handleChangeText}
            multiline
            maxLength={4000}
          />
        )}

        {text.trim().length > 0 ? (
          <Pressable
            onPress={handleSend}
            disabled={isSending}
            style={[styles.iconCircleButton, styles.sendButtonActive]}
            accessibilityLabel="Send encrypted message"
          >
            <SendArrowIcon size={19} color="#07090E" />
          </Pressable>
        ) : (
          <View
            {...micPanResponder.panHandlers}
            style={[
              styles.iconCircleButton,
              isRecording && styles.micButtonRecording,
            ]}
          >
            <MicVectorIcon
              size={21}
              color={isRecording ? Palette.snapCoral : Palette.textPrimary}
            />
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrap: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    paddingTop: Spacing.xs,
  },
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.glassFillElevated,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    borderRadius: Radius.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  replyAccentBar: {
    width: 3,
    height: 28,
    borderRadius: 2,
    backgroundColor: Palette.accentCyan,
    marginRight: 10,
  },
  replyTextCol: { flex: 1 },
  replyLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Palette.accentCyan,
    letterSpacing: 0.4,
  },
  replyPreview: {
    fontSize: 13,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  replyCloseBtn: { paddingHorizontal: 8, paddingVertical: 2 },
  replyCloseText: { fontSize: 18, color: Palette.textSecondary },
  glassPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.glassFill,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    paddingHorizontal: 8,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 10,
  },
  iconCircleButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonActive: {
    backgroundColor: Palette.accentCyan,
  },
  micButtonRecording: {
    backgroundColor: 'rgba(251, 113, 133, 0.2)',
    transform: [{ scale: 1.12 }],
  },
  textInput: {
    flex: 1,
    color: Palette.textPrimary,
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxHeight: 110,
  },
  recordingCenterRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  recordingPulseDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: Palette.snapCoral,
    marginRight: 8,
  },
  recordingTimerText: {
    color: Palette.textPrimary,
    fontWeight: '600',
    fontSize: 14,
    marginRight: 14,
  },
  swipeCancelHint: {
    color: Palette.textSecondary,
    fontSize: 12,
  },
});
