import React, { useEffect, useState } from 'react';
import { StyleSheet, View, Text, Pressable } from 'react-native';
import Svg, { Rect, Path } from 'react-native-svg';
import { ChatMessage } from '../../types';
import {
  AnimatedDeliveryTicks,
  DocumentSheetIcon,
  ReactionVectorGraphic,
  SnapFlameIcon,
} from '../icons/VectorIcons';
import { Palette, Radius, Spacing } from '../../theme/tokens';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';

interface MessageBubbleProps {
  message: ChatMessage;
  isOutgoing: boolean;
  onLongPress: (message: ChatMessage) => void;
  onOpenSnap: (message: ChatMessage) => void;
  canOpenSnap: boolean;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isOutgoing,
  onLongPress,
  onOpenSnap,
  canOpenSnap,
}) => {
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);
  const entrance = useSharedValue(0);

  useEffect(() => {
    entrance.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
  }, [entrance]);

  const bubbleEntranceStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [
      { translateY: (1 - entrance.value) * 10 },
      { scale: 0.985 + entrance.value * 0.015 },
    ],
  }));
  const { content, deliveryStatus, snapState, reactions } = message;

  const formattedTime = new Date(message.createdAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const reactionEntries = Object.values(reactions || {});
  const snapEvents = message.snapEvents ?? [];
  const hasOpened = snapEvents.some((event) => event.type === 'opened');
  const hasScreenshot = snapEvents.some((event) => event.type === 'screenshot');
  const hasSaved = snapEvents.some((event) => event.type === 'saved');
  const hasReplayed = snapEvents.some((event) => event.type === 'replayed');
  const isSnapOpened = snapState === 'opened' || hasOpened;
  const isSnapExpired = snapState === 'expired';

  const snapStatus = isSnapExpired
    ? 'Expired · Media removed'
    : isOutgoing
    ? hasScreenshot
      ? 'Screenshot taken'
      : hasSaved
      ? 'Saved to Personal Vault'
      : hasReplayed
      ? 'Replayed'
      : hasOpened || snapState === 'opened'
      ? 'Opened'
      : 'Encrypted disappearing Snap'
    : isSnapOpened
    ? hasReplayed
      ? 'Replayed · Disappeared'
      : canOpenSnap
      ? 'Opened · Tap to replay once'
      : 'Opened · Disappeared'
    : 'Tap to open';

  return (
    <View
      style={[
        styles.rowContainer,
        isOutgoing ? styles.rowOutgoing : styles.rowIncoming,
      ]}
    >
      <Animated.View style={bubbleEntranceStyle}>
      <Pressable
        onLongPress={() => onLongPress(message)}
        delayLongPress={220}
        style={[
          styles.bubble,
          isOutgoing ? styles.bubbleOutgoing : styles.bubbleIncoming,
        ]}
      >
        {content.replyTo && (
          <View style={styles.quotedReplyBox}>
            <Text style={styles.quotedTypeLabel}>
              {content.replyTo.kind.toUpperCase()}
            </Text>
            <Text style={styles.quotedPreviewText} numberOfLines={1}>
              {content.replyTo.previewText}
            </Text>
          </View>
        )}

        {content.kind === 'snap' && (
          <Pressable
            disabled={!canOpenSnap}
            onPress={() => onOpenSnap(message)}
            style={styles.snapCard}
          >
            <View
              style={[
                styles.snapIconBadge,
                isSnapOpened && styles.snapIconBadgeOpened,
              ]}
            >
              <SnapFlameIcon
                size={18}
                color={isSnapOpened || isSnapExpired
                  ? Palette.textMuted
                  : content.media?.snapMediaType === 'video' ? Palette.accentViolet : Palette.snapCoral}
                filled={!isSnapOpened && !isSnapExpired}
              />
            </View>
            <View style={styles.snapTextCol}>
              <Text style={styles.snapTitleText}>
                {isSnapExpired
                  ? 'Expired'
                  : isSnapOpened
                  ? 'Opened'
                  : isOutgoing
                  ? 'Sent a Snap'
                  : 'New Snap'}
              </Text>
              <Text style={styles.snapSubtitleText}>{snapStatus}</Text>
            </View>
          </Pressable>
        )}

        {content.kind === 'voice' && (
          <View style={styles.voiceRow}>
            <Pressable
              onPress={() => setIsPlayingVoice((p) => !p)}
              style={styles.voicePlayBtn}
            >
              <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
                {isPlayingVoice ? (
                  <Path d="M7 5H10V19H7V5ZM14 5H17V19H14V5Z" fill="#07090E" />
                ) : (
                  <Path d="M6 4L20 12L6 20V4Z" fill="#07090E" />
                )}
              </Svg>
            </Pressable>
            <Svg width={150} height={28} viewBox="0 0 150 28">
              {(content.media?.waveformPeaks || [0.3, 0.7, 0.5, 0.9, 0.4, 0.8, 0.6, 0.3, 0.7, 0.5]).map(
                (peak, idx) => {
                  const barHeight = Math.max(4, Math.min(24, peak * 24));
                  const y = (28 - barHeight) / 2;
                  return (
                    <Rect
                      key={idx}
                      x={idx * 6}
                      y={y}
                      width={3.5}
                      height={barHeight}
                      rx={1.75}
                      fill={isPlayingVoice ? Palette.accentCyan : Palette.textSecondary}
                    />
                  );
                }
              )}
            </Svg>
            <Text style={styles.voiceDurationText}>
              0:0{Math.max(1, Math.round((content.media?.durationMs || 4000) / 1000))}
            </Text>
          </View>
        )}

        {content.kind === 'document' && (
          <View style={styles.documentRow}>
            <DocumentSheetIcon size={26} color={Palette.accentCyan} />
            <View style={styles.documentMetaCol}>
              <Text style={styles.documentTitle} numberOfLines={1}>
                {content.media?.fileName || 'encrypted_document.pdf'}
              </Text>
              <Text style={styles.documentSize}>
                {Math.round((content.media?.byteSize || 24500) / 1024)} KB · AES-256-GCM
              </Text>
            </View>
          </View>
        )}

        {content.kind === 'gif' && (
          <View style={styles.gifContainer}>
            <Text style={styles.gifBadgeText}>PRIVATE LOOP · {content.gifId}</Text>
          </View>
        )}

        {content.text ? (
          <Text style={styles.messageText}>{content.text}</Text>
        ) : null}

        <View style={styles.metaFooter}>
          <Text style={styles.timestampText}>{formattedTime}</Text>
          {isOutgoing && (
            <View style={styles.ticksWrap}>
              <AnimatedDeliveryTicks status={deliveryStatus} />
            </View>
          )}
        </View>

        {reactionEntries.length > 0 && (
          <View style={styles.reactionPill}>
            {reactionEntries.map((rId, idx) => (
              <ReactionVectorGraphic key={idx} id={rId} size={14} />
            ))}
          </View>
        )}
      </Pressable>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  rowContainer: {
    marginVertical: 4,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
  },
  rowOutgoing: { justifyContent: 'flex-end' },
  rowIncoming: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '80%',
    borderRadius: Radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
  },
  bubbleOutgoing: {
    backgroundColor: Palette.bubbleOutgoing,
    borderColor: Palette.bubbleOutgoingBorder,
    borderBottomRightRadius: 6,
  },
  bubbleIncoming: {
    backgroundColor: Palette.bubbleIncoming,
    borderColor: Palette.bubbleIncomingBorder,
    borderBottomLeftRadius: 6,
  },
  quotedReplyBox: {
    backgroundColor: 'rgba(7, 9, 14, 0.45)',
    borderLeftWidth: 3,
    borderLeftColor: Palette.accentCyan,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 8,
  },
  quotedTypeLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.accentCyan,
  },
  quotedPreviewText: {
    fontSize: 12,
    color: Palette.textSecondary,
    marginTop: 2,
  },
  messageText: {
    color: Palette.textPrimary,
    fontSize: 15,
    lineHeight: 21,
  },
  snapCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 190,
    paddingVertical: 4,
  },
  snapIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(251, 113, 133, 0.16)',
    borderWidth: 1,
    borderColor: Palette.snapCoral,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  snapIconBadgeOpened: {
    backgroundColor: 'rgba(100, 116, 139, 0.12)',
    borderColor: Palette.textMuted,
  },
  snapTextCol: { flex: 1 },
  snapTitleText: {
    color: Palette.textPrimary,
    fontWeight: '700',
    fontSize: 14,
  },
  snapSubtitleText: {
    color: Palette.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  voicePlayBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Palette.accentCyan,
    justifyContent: 'center',
    alignItems: 'center',
  },
  voiceDurationText: {
    color: Palette.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  documentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  documentMetaCol: { flex: 1 },
  documentTitle: {
    color: Palette.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  documentSize: {
    color: Palette.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  gifContainer: {
    height: 110,
    width: 190,
    borderRadius: 12,
    backgroundColor: 'rgba(129, 140, 248, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(129, 140, 248, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  gifBadgeText: {
    color: Palette.accentViolet,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  metaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4,
    gap: 5,
  },
  timestampText: {
    color: Palette.textMuted,
    fontSize: 10,
  },
  ticksWrap: { marginLeft: 2 },
  reactionPill: {
    position: 'absolute',
    bottom: -10,
    right: 10,
    flexDirection: 'row',
    backgroundColor: Palette.obsidianSurface,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 3,
    gap: 4,
  },
});
