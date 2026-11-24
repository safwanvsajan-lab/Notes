import React, { useEffect, useMemo, useRef, useState } from 'react';
import RNFS from 'react-native-fs';
import {
  Alert,
  AppState,
  StyleSheet,
  View,
  Text,
  FlatList,
  Pressable,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  ChatMessage,
  QuotedReplyMetadata,
  ReactionIconId,
  StickmanPose,
} from '../types';
import {
  ChevronLeftIcon,
  SearchVectorIcon,
  MoreVerticalIcon,
  LockShieldIcon,
} from '../components/icons/VectorIcons';
import { StickmanStage } from '../components/stickman/StickmanStage';
import { GlassComposer } from '../components/chat/GlassComposer';
import { MessageBubble } from '../components/chat/MessageBubble';
import { MessageContextSheet } from '../components/chat/MessageContextSheet';
import { SnapViewerModal } from '../components/chat/SnapViewerModal';
import { CameraFilterModal, SnapCaptureKind } from '../components/camera/CameraFilterModal';
import { VaultStorage } from '../security/VaultStorage';
import { Palette, Radius, Spacing } from '../theme/tokens';
import { MessagingService } from '../services/MessagingService';
import { FirebaseClient } from '../services/FirebaseClient';
import { SignalE2EEEngine } from '../crypto/SignalE2EEEngine';
import * as ScreenCapture from 'expo-screen-capture';
import * as Clipboard from 'expo-clipboard';
import { DiagnosticLog } from '../services/DiagnosticLog';

interface MessengerScreenProps {
  roomId: string;
  vaultMasterKey: Buffer;
  onLockBackToNotes: () => void;
  onOpenMediaVault: () => void;
}

export const MessengerScreen: React.FC<MessengerScreenProps> = ({
  roomId,
  vaultMasterKey,
  onLockBackToNotes,
  onOpenMediaVault,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [localPose, setLocalPose] = useState<StickmanPose>('idle');
  const [connectionState, setConnectionState] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const signalEngine = useMemo(() => new SignalE2EEEngine(), []);
  const messaging = useMemo(() => new MessagingService(roomId, signalEngine), [roomId, signalEngine]);
  const localUid = FirebaseClient.currentUserId;
  const [peerPose, setPeerPose] = useState<StickmanPose>('idle');
  const [replyingTo, setReplyingTo] = useState<QuotedReplyMetadata | null>(null);
  const [selectedMessageForMenu, setSelectedMessageForMenu] =
    useState<ChatMessage | null>(null);
  const [activeSnapMessage, setActiveSnapMessage] =
    useState<ChatMessage | null>(null);
  const [activeSnapMediaUri, setActiveSnapMediaUri] = useState<string | null>(null);
  const [snapLocalUris, setSnapLocalUris] = useState<Record<string, string>>({});
  const [replayEligibleSnaps, setReplayEligibleSnaps] = useState<string[]>([]);
  const snapEventSubscriptions = useRef(new Map<string, () => void>());
  const openingSnapIds = useRef(new Set<string>());
  const snapLocalUrisRef = useRef<Record<string, string>>({});
  const replayEligibleSnapsRef = useRef<string[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);
  const [cameraModalVisible, setCameraModalVisible] = useState(false);
  const [moreMenuVisible, setMoreMenuVisible] = useState(false);

  const handleCopyDiagnosticLog = async () => {
    DiagnosticLog.record('diagnostic_copy_requested');
    try {
      const diagnosticText = DiagnosticLog.exportText({
        platform: Platform.OS,
        osVersion: String(Platform.Version),
        appVersion: '1.0.0',
      });
      await Clipboard.setStringAsync(diagnosticText);
      Alert.alert(
        'Diagnostic log copied',
        'The recent technical log is on your clipboard. Paste it into this chat so the error can be checked.'
      );
      DiagnosticLog.record('diagnostic_copy_succeeded');
    } catch (error) {
      DiagnosticLog.record(
        'diagnostic_copy_failed',
        'error',
        DiagnosticLog.errorDetails(error)
      );
      Alert.alert('Could not copy log', 'Please try again.');
    }
  };

  const handleRetrySecureConnection = () => {
    if (connectionState === 'connecting') return;
    DiagnosticLog.record('secure_connection_retry_requested', 'info', {
      attempt: connectionAttempt + 1,
    });
    setConnectionError(null);
    setConnectionState('connecting');
    setConnectionAttempt((current) => current + 1);
  };

  useEffect(() => {
    setConnectionState('connecting');
    setConnectionError(null);
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    DiagnosticLog.record('messenger_initialization_started', 'info', {
      platform: Platform.OS,
    });
    (async () => {
      try {
        if (!roomId) throw new Error('Private pairing is not ready.');
        if (!FirebaseClient.currentUserId) throw new Error('Folio Notes is not signed in on this device.');
        await messaging.preparePrivatePairSession();
        DiagnosticLog.record('messenger_secure_session_ready');
        void messaging.cleanupExpiredSnapAttachments().catch((error) =>
          console.warn('Could not clean expired Snap uploads', error)
        );
        if (cancelled) return;
        setConnectionState('connected');
        setConnectionError(null);
        DiagnosticLog.record('messenger_connection_state_connected');
        const unsubscribeMessages = messaging.subscribeToEncryptedMessages(
          (message) => setMessages((prev) => {
            const existing = prev.find((item) => item.id === message.id);
            if (!existing) return [message, ...prev];
            return prev.map((item) => item.id === message.id
              ? { ...item, ...message, snapEvents: existing.snapEvents ?? [] }
              : item);
          }),
          (error) => {
            DiagnosticLog.record('encrypted_message_listener_failed', 'error', DiagnosticLog.errorDetails(error));
            setConnectionState('error');
            setConnectionError(error.message);
          }
        );
        const unsubscribePresence = FirebaseClient.subscribeToPeerPresence(
          roomId,
          (pose) => setPeerPose(pose),
          (error) => {
            DiagnosticLog.record('peer_presence_listener_failed', 'error', DiagnosticLog.errorDetails(error));
            setConnectionError(error.message);
          }
        );
        unsubscribe = () => {
          unsubscribeMessages();
          unsubscribePresence();
          // Mark this device offline when leaving the messenger. This is
          // presence-only metadata; no message content is involved.
          void FirebaseClient.updatePresencePose(roomId, 'offline');
        };
      } catch (error) {
        if (cancelled) return;
        const rawErrorText = error instanceof Error ? error.message : String(error);
        const displayErrorText = rawErrorText.includes('Peer has not published a pre-key bundle yet.')
          ? "The other device's secure key is not published yet. Open Folio Notes on that device, unlock the chat, then tap Retry secure connection."
          : rawErrorText;
        setConnectionState('error');
        setConnectionError(displayErrorText);
        DiagnosticLog.record(
          'messenger_initialization_failed',
          'error',
          DiagnosticLog.errorDetails(error)
        );
      }
    })();
    return () => { cancelled = true; unsubscribe?.(); };
  }, [messaging, roomId, connectionAttempt]);

  // Subscribe to immutable server-side receipts for every Snap in the visible chat.
  useEffect(() => {
    for (const message of messages) {
      if (message.content.kind !== 'snap' || snapEventSubscriptions.current.has(message.id)) continue;
      const unsubscribe = messaging.subscribeToSnapEvents(
        message.id,
        (events) => {
          setMessages((prev) => prev.map((item) =>
            item.id === message.id ? { ...item, snapEvents: events } : item
          ));
        },
        (error) => setConnectionError(error.message)
      );
      snapEventSubscriptions.current.set(message.id, unsubscribe);
    }
  }, [messages, messaging]);

  useEffect(() => () => {
    snapEventSubscriptions.current.forEach((unsubscribe) => unsubscribe());
    snapEventSubscriptions.current.clear();
  }, [messaging]);

  useEffect(() => { snapLocalUrisRef.current = snapLocalUris; }, [snapLocalUris]);
  useEffect(() => { replayEligibleSnapsRef.current = replayEligibleSnaps; }, [replayEligibleSnaps]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  // Remove decrypted cache files when leaving the messenger. Unused replay
  // rights end with this session, so their cloud ciphertext can be deleted too.
  useEffect(() => () => {
    Object.values(snapLocalUrisRef.current).forEach((uri) => {
      const path = uri.replace(/^file:\/\//, '');
      void RNFS.unlink(path).catch(() => undefined);
    });
    const pendingReplayIds = new Set(replayEligibleSnapsRef.current);
    messagesRef.current
      .filter((message) => pendingReplayIds.has(message.id) && message.content.media?.storagePath)
      .forEach((message) => {
        void messaging.deleteSnapAttachment(message.content.media!.storagePath).catch(() => undefined);
      });
  }, [messaging]);

  const discardSnapMedia = (message: ChatMessage) => {
    setReplayEligibleSnaps((prev) => prev.filter((id) => id !== message.id));
    const cachedUri = snapLocalUrisRef.current[message.id];
    if (cachedUri) {
      void RNFS.unlink(cachedUri.replace(/^file:\/\//, '')).catch(() => undefined);
      setSnapLocalUris((prev) => {
        const next = { ...prev };
        delete next[message.id];
        return next;
      });
    }
    if (message.content.media?.storagePath) {
      void messaging.deleteSnapAttachment(message.content.media.storagePath).catch((error) =>
        console.warn('Could not delete consumed Snap upload', error)
      );
    }
  };

  const handleCloseSnapViewer = (message: ChatMessage) => {
    setMessages((prev) => prev.map((item) =>
      item.id === message.id ? { ...item, snapState: 'opened' } : item
    ));
    setActiveSnapMessage(null);
    setActiveSnapMediaUri(null);

    const hasReplayReceipt = message.snapEvents?.some((event) => event.type === 'replayed');
    const stillHasReplay = replayEligibleSnapsRef.current.includes(message.id) && !hasReplayReceipt;
    if (!stillHasReplay) discardSnapMedia(message);
  };

  // Leaving the app forfeits any unused replay opportunity and clears the
  // decrypted cache. A Snap must not reappear after returning from background.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') return;
      setCameraModalVisible(false);
      setActiveSnapMessage(null);
      setActiveSnapMediaUri(null);

      const discardIds = new Set(replayEligibleSnapsRef.current);
      if (activeSnapMessage) discardIds.add(activeSnapMessage.id);
      for (const message of messagesRef.current) {
        if (discardIds.has(message.id)) discardSnapMedia(message);
      }
      setReplayEligibleSnaps([]);
    });
    return () => subscription.remove();
  }, [messaging, activeSnapMessage]);

  // Screenshot notifications are recorded only while a Snap is open.
  useEffect(() => {
    if (!activeSnapMessage) return;
    // Android's screenshot callback is permission-free on Android 14+.
    // We deliberately avoid requesting broad photo-library permissions on older Android versions.
    if (Platform.OS === 'android' && Number(Platform.Version) < 34) return;

    let subscription: { remove: () => void } | undefined;
    try {
      subscription = ScreenCapture.addScreenshotListener(() => {
        void messaging.recordSnapEvent(activeSnapMessage.id, 'screenshot')
          .catch((error) => console.warn('Could not record Snap screenshot receipt', error));
      });
    } catch (error) {
      console.warn('Snap screenshot detection is unavailable on this device', error);
    }
    return () => subscription?.remove();
  }, [activeSnapMessage?.id, messaging]);

  const sendEncryptedContent = async (content: ChatMessage['content']): Promise<string> => {
    if (connectionState !== 'connected') {
      const unavailable = new Error('Secure connection is not ready. Wait for E2EE Connected before sending.');
      setConnectionError(unavailable.message);
      throw unavailable;
    }
    try {
      const recipientId = await FirebaseClient.getPeerUid();
      const id = await messaging.sendEncryptedPayload(recipientId, content);
      setMessages((prev) => [{ id, senderId: localUid ?? '', recipientId, createdAt: content.sentAtClientTimestamp, deliveryStatus: 'sent', snapState: content.kind === 'snap' ? 'unopened' : undefined, content, reactions: {} }, ...prev]);
      return id;
    } catch (error) {
      setConnectionState('error');
      setConnectionError(error instanceof Error ? error.message : String(error));
      DiagnosticLog.record(
        'encrypted_message_send_failed',
        'error',
        DiagnosticLog.errorDetails(error)
      );
      throw error;
    }
  };

  const handleOpenSnap = async (message: ChatMessage) => {
    if (
      !localUid ||
      message.senderId === localUid ||
      message.recipientId !== localUid ||
      openingSnapIds.current.has(message.id)
    ) return;

    openingSnapIds.current.add(message.id);
    try {
      let mediaUri = snapLocalUrisRef.current[message.id];
      if (!mediaUri) {
        if (!message.content.media) throw new Error('This Snap has no encrypted media attached.');
        mediaUri = await messaging.downloadAndDecryptSnapAttachment(message.id, message.content.media);
        setSnapLocalUris((prev) => ({ ...prev, [message.id]: mediaUri! }));
      }

      if (message.snapState === 'unopened') {
        const opened = await messaging.openSnap(message.id);
        if (!opened) {
          const localPath = mediaUri.replace(/^file:\/\//, '');
          await RNFS.unlink(localPath).catch(() => undefined);
          setSnapLocalUris((prev) => {
            const next = { ...prev };
            delete next[message.id];
            return next;
          });
          setConnectionError('This Snap has already been opened.');
          return;
        }
        setMessages((prev) => prev.map((item) =>
          item.id === message.id ? { ...item, snapState: 'opened' } : item
        ));
        setReplayEligibleSnaps((prev) => prev.includes(message.id) ? prev : [...prev, message.id]);
        setActiveSnapMessage({ ...message, snapState: 'opened' });
        setActiveSnapMediaUri(mediaUri);
        return;
      }

      if (
        message.snapState === 'opened' &&
        replayEligibleSnapsRef.current.includes(message.id) &&
        !message.snapEvents?.some((event) => event.type === 'replayed')
      ) {
        const replayed = await messaging.recordSnapEvent(message.id, 'replayed');
        if (!replayed) return;
        setReplayEligibleSnaps((prev) => prev.filter((id) => id !== message.id));
        setActiveSnapMessage({ ...message, snapState: 'opened' });
        setActiveSnapMediaUri(mediaUri);
      }
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      setConnectionError(messageText);
      if (/expired|no longer available/i.test(messageText)) {
        setMessages((prev) => prev.map((item) =>
          item.id === message.id ? { ...item, snapState: 'expired' } : item
        ));
        setReplayEligibleSnaps((prev) => prev.filter((id) => id !== message.id));
        const cachedUri = snapLocalUrisRef.current[message.id];
        if (cachedUri) {
          void RNFS.unlink(cachedUri.replace(/^file:\/\//, '')).catch(() => undefined);
          setSnapLocalUris((prev) => {
            const next = { ...prev };
            delete next[message.id];
            return next;
          });
        }
      }
    } finally {
      openingSnapIds.current.delete(message.id);
    }
  };

  const handleSendText = (text: string) => {
    const content = { kind: 'text' as const, text, replyTo: replyingTo || undefined, sentAtClientTimestamp: Date.now() };
    setReplyingTo(null);
    void sendEncryptedContent(content).catch(() => undefined);
  };

  const handleSendVoice = (durationMs: number, waveformPeaks: number[]) => {
    const content = { kind: 'voice' as const, replyTo: replyingTo || undefined, sentAtClientTimestamp: Date.now(), media: { storagePath: `encrypted_media/voice_${Date.now()}.bin`, cipherKeyBase64: '', ivBase64: '', hmacBase64: '', mimeType: 'audio/m4a', byteSize: 32768, durationMs, waveformPeaks } };
    setReplyingTo(null);
    void sendEncryptedContent(content).catch(() => undefined);
  };

  const handleCaptureSnap = async (
    filterId: string,
    caption: string,
    localUri: string,
    mediaKind: SnapCaptureKind,
    durationMs?: number
  ) => {
    setLocalPose('selfie');
    setTimeout(() => setLocalPose('idle'), 1900);

    const localPath = localUri.replace(/^file:\/\//, '');
    let uploadedStoragePath: string | undefined;
    try {
      const stat = await RNFS.stat(localPath);
      const byteSize = Number(stat.size);
      if (!Number.isFinite(byteSize) || byteSize <= 0 || byteSize > 8 * 1024 * 1024) {
        throw new Error('Snaps must be 8 MB or smaller. Try a shorter video.');
      }

      const base64 = await RNFS.readFile(localPath, 'base64');
      const plaintext = Buffer.from(base64, 'base64');
      const sourceExtension = localPath.split('.').pop()?.toLowerCase() || '';
      const videoExtension = sourceExtension === 'mov' ? 'mov' : 'mp4';
      const mimeType = mediaKind === 'video'
        ? videoExtension === 'mov' ? 'video/quicktime' : 'video/mp4'
        : 'image/jpeg';
      const fileExtension = mediaKind === 'video' ? videoExtension : 'jpg';
      const media = await messaging.uploadAndCreateEncryptedAttachmentDescriptor(
        plaintext,
        mimeType,
        `snap_${Date.now()}.${fileExtension}`
      );
      uploadedStoragePath = media.storagePath;
      media.snapMediaType = mediaKind;
      if (durationMs) media.durationMs = durationMs;

      const content = {
        kind: 'snap' as const,
        text: caption,
        media,
        replyTo: replyingTo || undefined,
        sentAtClientTimestamp: Date.now(),
      };
      await sendEncryptedContent(content);
      setReplyingTo(null);
    } catch (error) {
      if (uploadedStoragePath) {
        await messaging.deleteSnapAttachment(uploadedStoragePath).catch(() => undefined);
      }
      throw error;
    } finally {
      await RNFS.unlink(localPath).catch(() => undefined);
    }
  };

  const handleSelectReaction = (
    target: ChatMessage,
    reaction: ReactionIconId
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === target.id
          ? { ...m, reactions: { ...m.reactions, local: reaction } }
          : m
      )
    );
  };

  const handleContextAction = async (
    action: 'reply' | 'copy' | 'save' | 'forward' | 'delete',
    target: ChatMessage
  ) => {
    if (action === 'reply') {
      setReplyingTo({
        messageId: target.id,
        senderId: target.senderId,
        kind: target.content.kind,
        previewText:
          target.content.kind === 'snap'
            ? 'Disappearing Snap'
            : target.content.text || target.content.kind.toUpperCase(),
      });
    } else if (action === 'delete') {
      setMessages((prev) => prev.filter((m) => m.id !== target.id));
    } else if (action === 'save') {
      if (target.content.kind === 'snap') {
        const mediaUri = snapLocalUris[target.id];
        if (!mediaUri || target.senderId === localUid) {
          setConnectionError('Open the received Snap first to save it to your vault.');
          return;
        }
        const mediaBase64 = await RNFS.readFile(mediaUri.replace(/^file:\/\//, ''), 'base64');
        const payload = Buffer.from(mediaBase64, 'base64');
        await VaultStorage.saveMediaToPersonalVault(vaultMasterKey, payload, {
          id: `snap-vault-${target.id}`,
          sourceMessageId: target.id,
          category: 'snaps',
          mimeType: target.content.media?.mimeType || 'application/octet-stream',
          fileName: target.content.media?.fileName || `Snap_${target.id.slice(-4)}`,
          byteSize: payload.length,
        });
        await messaging.recordSnapEvent(target.id, 'saved');
      } else {
        const dummyBytes = Buffer.from(target.content.text || 'Encrypted Saved Media Payload', 'utf8');
        await VaultStorage.saveMediaToPersonalVault(vaultMasterKey, dummyBytes, {
          id: `vault-${target.id}`,
          sourceMessageId: target.id,
          category: 'documents',
          mimeType: 'application/octet-stream',
          fileName: `${target.content.kind}_${target.id.slice(-4)}.enc`,
          byteSize: dummyBytes.length,
        });
      }
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topHeader}>
          <Pressable
            onPress={onLockBackToNotes}
            style={styles.headerIconButton}
            accessibilityLabel="Lock and return to Notes"
          >
            <ChevronLeftIcon size={22} color={Palette.textPrimary} />
          </Pressable>

          <View style={styles.contactCenter}>
            <View style={styles.contactNameRow}>
              <Text style={styles.contactName}>Private Pair</Text>
              <LockShieldIcon
                size={15}
                color={connectionState === 'connected' ? Palette.onlineEmerald : Palette.textMuted}
              />
            </View>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusDot,
                  connectionState === 'connected' && peerPose !== 'offline' && styles.statusDotOnline,
                ]}
              />
              <Text style={styles.statusLabel}>
                {connectionState === 'connecting'
                  ? 'Connecting securely…'
                  : connectionState === 'error'
                  ? 'Secure connection unavailable'
                  : peerPose === 'typing'
                  ? 'typing...'
                  : peerPose === 'selfie'
                  ? 'capturing snap...'
                  : 'E2EE Connected'}
              </Text>
            </View>
          </View>

          <View style={styles.headerRightActions}>
            <Pressable
              onPress={() => setMoreMenuVisible(false)}
              style={styles.headerIconButton}
              accessibilityLabel="Search messages"
            >
              <SearchVectorIcon size={19} color={Palette.textSecondary} />
            </Pressable>
            <Pressable
              onPress={() => setMoreMenuVisible((v) => !v)}
              style={styles.headerIconButton}
            >
              <MoreVerticalIcon size={19} color={Palette.textPrimary} />
            </Pressable>
          </View>
        </View>

        {connectionError && (
          <View style={styles.connectionError}>
            <Text style={styles.connectionErrorText}>{connectionError}</Text>
            {connectionState === 'error' && (
              <Pressable
                onPress={handleRetrySecureConnection}
                style={styles.retryConnectionButton}
                accessibilityRole="button"
                accessibilityLabel="Retry secure connection"
              >
                <Text style={styles.retryConnectionText}>Retry secure connection</Text>
              </Pressable>
            )}
          </View>
        )}

        {moreMenuVisible && (
          <View style={styles.moreDropdown}>
            <Pressable
              onPress={() => {
                setMoreMenuVisible(false);
                onOpenMediaVault();
              }}
              style={styles.moreItem}
            >
              <Text style={styles.moreItemText}>Personal Encrypted Media Tab</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMoreMenuVisible(false);
                setCameraModalVisible(true);
              }}
              style={styles.moreItem}
            >
              <Text style={styles.moreItemText}>Send Disappearing Snap</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMoreMenuVisible(false);
                void handleCopyDiagnosticLog();
              }}
              style={styles.moreItem}
            >
              <Text style={styles.moreItemText}>Copy diagnostic log</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMoreMenuVisible(false);
                onLockBackToNotes();
              }}
              style={styles.moreItem}
            >
              <Text style={[styles.moreItemText, { color: Palette.snapCoral }]}>
                Lock to Notes Decoy Immediately
              </Text>
            </Pressable>
          </View>
        )}

        <StickmanStage localPose={localPose} peerPose={peerPose} />

        <View style={styles.chatBoxFrame}>
          <FlatList
            inverted
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.messagesList}
            renderItem={({ item }) => (
              <MessageBubble
                message={item}
                isOutgoing={item.senderId === localUid}
                onLongPress={(m) => setSelectedMessageForMenu(m)}
                onOpenSnap={(m) => void handleOpenSnap(m)}
                canOpenSnap={
                  item.senderId !== localUid &&
                  (
                    item.snapState === 'unopened' ||
                    (replayEligibleSnaps.includes(item.id) &&
                      !item.snapEvents?.some((event) => event.type === 'replayed'))
                  )
                }
              />
            )}
          />

          {connectionState !== 'connected' && (
            <Text style={styles.composerLockLabel}>
              {connectionState === 'connecting'
                ? 'Waiting for the secure connection…'
                : 'Reconnect securely before sending messages.'}
            </Text>
          )}
          <View
            pointerEvents={connectionState === 'connected' ? 'auto' : 'none'}
            style={connectionState === 'connected' ? undefined : styles.composerDisabled}
          >
          <GlassComposer
            replyingTo={replyingTo}
            onClearReply={() => setReplyingTo(null)}
            onTypingChanged={(typing) => {
              const pose = typing ? 'typing' : 'idle';
              setLocalPose(pose);
              void FirebaseClient.updatePresencePose(roomId, pose);
            }}
            onSendText={handleSendText}
            onSendVoiceRecording={handleSendVoice}
            onOpenAttachmentMenu={() => setCameraModalVisible(true)}
          />
          </View>
        </View>

        <MessageContextSheet
          message={selectedMessageForMenu}
          onClose={() => setSelectedMessageForMenu(null)}
          onSelectReaction={handleSelectReaction}
          onAction={handleContextAction}
        />

        <SnapViewerModal
          snapMessage={activeSnapMessage}
          mediaUri={activeSnapMediaUri}
          onCloseAndConsume={handleCloseSnapViewer}
          onDoubleTapSaveToVault={async (msg, mediaUri) => {
            const base64 = await RNFS.readFile(mediaUri.replace(/^file:\/\//, ''), 'base64');
            const payload = Buffer.from(base64, 'base64');
            await VaultStorage.saveMediaToPersonalVault(vaultMasterKey, payload, {
              id: `snap-vault-${msg.id}`,
              sourceMessageId: msg.id,
              category: 'snaps',
              mimeType: msg.content.media?.mimeType || 'application/octet-stream',
              fileName: msg.content.media?.fileName || `Snap_${msg.id.slice(-4)}`,
              byteSize: payload.length,
            });
            await messaging.recordSnapEvent(msg.id, 'saved');
          }}
          onReplyToSnap={(snapMsg, replyText) => {
            const reply: ChatMessage = {
              id: `msg-${Date.now()}`,
              senderId: 'local',
              recipientId: 'peer',
              createdAt: Date.now(),
              deliveryStatus: 'sent',
              content: {
                kind: 'text',
                text: replyText,
                replyTo: {
                  messageId: snapMsg.id,
                  senderId: snapMsg.senderId,
                  kind: 'snap',
                  previewText: 'Disappearing Snap',
                },
                sentAtClientTimestamp: Date.now(),
              },
              reactions: {},
            };
            void sendEncryptedContent(reply.content).catch(() => undefined);
          }}
        />

        <CameraFilterModal
          visible={cameraModalVisible}
          onClose={() => setCameraModalVisible(false)}
          onCaptureSnap={handleCaptureSnap}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.obsidianBg,
  },
  flexOne: { flex: 1 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
  },
  headerIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.glassFill,
    borderWidth: 1,
    borderColor: Palette.glassSubtleBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contactCenter: {
    alignItems: 'center',
  },
  contactNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  contactName: {
    color: Palette.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Palette.textMuted,
  },
  statusDotOnline: {
    backgroundColor: Palette.onlineEmerald,
  },
  statusLabel: {
    color: Palette.textSecondary,
    fontSize: 11,
  },
  headerRightActions: {
    flexDirection: 'row',
    gap: 8,
  },
  connectionError: { marginHorizontal: Spacing.md, marginTop: 8, padding: 10, borderRadius: Radius.md, backgroundColor: 'rgba(244, 63, 94, 0.12)', borderWidth: 1, borderColor: 'rgba(244, 63, 94, 0.28)' },
  connectionErrorText: { color: Palette.dangerRose, fontSize: 11, lineHeight: 16 },
  retryConnectionButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  retryConnectionText: { color: Palette.textPrimary, fontSize: 11, fontWeight: '700' },
  composerLockLabel: {
    color: Palette.textMuted,
    fontSize: 11,
    textAlign: 'center',
    paddingVertical: 7,
    paddingHorizontal: Spacing.md,
  },
  composerDisabled: { opacity: 0.45 },

  moreDropdown: {
    position: 'absolute',
    top: 62,
    right: 16,
    backgroundColor: Palette.glassFillElevated,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.glassHighlightBorder,
    zIndex: 100,
    width: 235,
    overflow: 'hidden',
  },
  moreItem: {
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: Palette.glassSubtleBorder,
  },
  moreItemText: {
    color: Palette.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  chatBoxFrame: {
    flex: 1,
    marginHorizontal: 10,
    marginBottom: 6,
    backgroundColor: Palette.obsidianSurface,
    borderRadius: 28,
    borderWidth: 1.2,
    borderColor: Palette.glassHighlightBorder,
    overflow: 'hidden',
  },
  messagesList: {
    paddingVertical: 16,
  },
});
