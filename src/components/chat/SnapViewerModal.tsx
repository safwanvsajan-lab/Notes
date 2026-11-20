import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { ChatMessage } from '../../types';
import { SnapFlameIcon, LockShieldIcon, SendArrowIcon } from '../icons/VectorIcons';
import { Palette, Radius, Spacing } from '../../theme/tokens';

interface SnapViewerModalProps {
  snapMessage: ChatMessage | null;
  mediaUri: string | null;
  onCloseAndConsume: (message: ChatMessage) => void;
  onDoubleTapSaveToVault: (message: ChatMessage, mediaUri: string) => Promise<void>;
  onReplyToSnap: (snapMessage: ChatMessage, replyText: string) => void;
}

const SnapVideo: React.FC<{ uri: string; onFinished: () => void }> = ({ uri, onFinished }) => {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    instance.muted = false;
    instance.staysActiveInBackground = false;
    instance.allowsExternalPlayback = false;
    instance.play();
  });

  useEffect(() => {
    const subscription = player.addListener('playToEnd', onFinished);
    return () => subscription.remove();
  }, [onFinished, player]);

  return (
    <VideoView
      player={player}
      style={styles.media}
      contentFit="contain"
      nativeControls={false}
      allowsFullscreen={false}
      allowsPictureInPicture={false}
      startsPictureInPictureAutomatically={false}
      allowsVideoFrameAnalysis={false}
      requiresLinearPlayback
    />
  );
};

export const SnapViewerModal: React.FC<SnapViewerModalProps> = ({
  snapMessage,
  mediaUri,
  onCloseAndConsume,
  onDoubleTapSaveToVault,
  onReplyToSnap,
}) => {
  const lastTapRef = useRef<number>(0);
  const [savedBannerVisible, setSavedBannerVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [quickReply, setQuickReply] = useState('');
  const mediaType = snapMessage?.content.media?.snapMediaType;

  // Photos auto-close after 10 seconds, like a timed Snap. Videos close as
  // soon as playback reaches the end. The user can always close earlier.
  useEffect(() => {
    if (!snapMessage || !mediaUri || mediaType === 'video') return;
    const message = snapMessage;
    const timeout = setTimeout(() => onCloseAndConsume(message), 10_000);
    return () => clearTimeout(timeout);
    // A new media URI or message starts a fresh Snap timer.
  }, [snapMessage?.id, mediaUri, mediaType]);

  if (!snapMessage) return null;

  const handleSurfacePress = async () => {
    const now = Date.now();
    const isDoubleTap = now - lastTapRef.current < 280;
    lastTapRef.current = now;
    if (!isDoubleTap || !mediaUri || isSaving || savedBannerVisible) return;

    setIsSaving(true);
    setSaveError(null);
    try {
      await onDoubleTapSaveToVault(snapMessage, mediaUri);
      setSavedBannerVisible(true);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save this Snap.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendQuickReply = () => {
    const trimmed = quickReply.trim();
    if (!trimmed) return;
    onReplyToSnap(snapMessage, trimmed);
    setQuickReply('');
    onCloseAndConsume(snapMessage);
  };

  return (
    <Modal
      visible
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={() => onCloseAndConsume(snapMessage)}
    >
      <View style={styles.container}>
        <View style={styles.mediaCanvas}>
          <Pressable
            style={StyleSheet.absoluteFillObject}
            onPress={() => void handleSurfacePress()}
            accessibilityLabel="Double-tap to save this Snap to your encrypted vault"
          >
            {mediaUri && mediaType === 'video' ? (
              <SnapVideo uri={mediaUri} onFinished={() => onCloseAndConsume(snapMessage)} />
            ) : mediaUri ? (
              <Image source={{ uri: mediaUri }} style={styles.media} resizeMode="contain" />
            ) : (
              <View style={styles.noMedia}>
                <SnapFlameIcon size={46} color={Palette.snapCoral} />
                <Text style={styles.noMediaTitle}>Snap media unavailable</Text>
                <Text style={styles.noMediaText}>
                  This Snap may have expired or its encrypted upload is incomplete.
                </Text>
              </View>
            )}
          </Pressable>

          {snapMessage.content.text ? (
            <View pointerEvents="none" style={styles.captionPill}>
              <Text style={styles.captionText}>{snapMessage.content.text}</Text>
            </View>
          ) : null}

          <View style={styles.topBar}>
            <View style={styles.ephemeralBadge}>
              <SnapFlameIcon size={16} color={Palette.snapCoral} />
              <Text style={styles.ephemeralText}>DISAPPEARING SNAP</Text>
            </View>
            <Pressable
              onPress={() => onCloseAndConsume(snapMessage)}
              style={styles.closeCircle}
              accessibilityLabel="Close Snap"
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>

          <View style={styles.bottomHint}>
            <Text style={styles.hintText}>Double-tap to save to your encrypted vault</Text>
          </View>

          {isSaving ? (
            <View style={styles.toast}>
              <Text style={styles.toastText}>Saving encrypted copy…</Text>
            </View>
          ) : savedBannerVisible ? (
            <View style={styles.toast}>
              <LockShieldIcon size={16} color={Palette.onlineEmerald} />
              <Text style={styles.toastText}>Saved to your personal vault</Text>
            </View>
          ) : saveError ? (
            <View style={[styles.toast, styles.errorToast]}>
              <Text style={styles.errorText}>{saveError}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.snapReplyRow}>
          <TextInput
            style={styles.snapReplyInput}
            placeholder="Reply to this Snap…"
            placeholderTextColor={Palette.textMuted}
            value={quickReply}
            onChangeText={setQuickReply}
            returnKeyType="send"
            onSubmitEditing={handleSendQuickReply}
          />
          {quickReply.trim().length > 0 && (
            <Pressable onPress={handleSendQuickReply} style={styles.snapReplySendBtn}>
              <SendArrowIcon size={18} color="#07090E" />
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#030509' },
  mediaCanvas: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  media: { width: '100%', height: '100%' },
  topBar: {
    position: 'absolute',
    top: 58,
    left: 18,
    right: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ephemeralBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(7,9,14,0.72)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    gap: 7,
  },
  ephemeralText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  closeCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(7,9,14,0.72)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeText: { color: '#FFFFFF', fontSize: 25, lineHeight: 29 },
  captionPill: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 94,
    alignItems: 'center',
    padding: 12,
    backgroundColor: 'rgba(7,9,14,0.55)',
    borderRadius: Radius.md,
  },
  captionText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  bottomHint: { position: 'absolute', bottom: 28, alignItems: 'center', left: 0, right: 0 },
  hintText: { color: 'rgba(255,255,255,0.8)', fontSize: 11, fontWeight: '600' },
  toast: {
    position: 'absolute',
    bottom: 62,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(8,12,18,0.88)',
    borderColor: 'rgba(16,185,129,0.72)',
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: Radius.pill,
    gap: 8,
  },
  toastText: { color: Palette.onlineEmerald, fontSize: 12, fontWeight: '700' },
  errorToast: { borderColor: Palette.dangerRose },
  errorText: { color: '#FF9AAA', fontSize: 12, fontWeight: '600' },
  noMedia: { alignItems: 'center', paddingHorizontal: 34, gap: 12 },
  noMediaTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  noMediaText: { color: '#C6CBD4', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  snapReplyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 14,
    paddingBottom: 28,
    gap: 10,
    backgroundColor: '#030509',
  },
  snapReplyInput: {
    flex: 1,
    backgroundColor: Palette.glassFillElevated,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: Palette.textPrimary,
    fontSize: 14,
  },
  snapReplySendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Palette.accentCyan,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
