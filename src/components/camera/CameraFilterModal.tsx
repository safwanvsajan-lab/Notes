import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Modal,
  Pressable,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import RNFS from 'react-native-fs';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { CameraFilterDefinition } from '../../types';
import { Palette, Radius, Spacing } from '../../theme/tokens';

export const BUILTIN_CAMERA_FILTERS: CameraFilterDefinition[] = [
  {
    id: 'raw_glass',
    name: 'Pure',
    colorMatrix: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0],
    arOverlayType: 'none',
    accentColor: '#F3F6FC',
  },
  {
    id: 'cyber_cyan',
    name: 'Cyber Visor',
    colorMatrix: [0.8, 0, 0.2, 0, 0, 0, 1.1, 0.2, 0, 0, 0.1, 0.3, 1.3, 0, 0, 0, 0, 0, 1, 0],
    arOverlayType: 'cyber_visor',
    accentColor: '#38BDF8',
  },
  {
    id: 'dusk_amber',
    name: 'Halo Dusk',
    colorMatrix: [1.2, 0.1, 0, 0, 0, 0, 0.95, 0, 0, 0, 0, 0, 0.8, 0, 0, 0, 0, 0, 1, 0],
    arOverlayType: 'halo_crown',
    accentColor: '#FB7185',
  },
  {
    id: 'noir_mono',
    name: 'Noir Frame',
    colorMatrix: [0.33, 0.59, 0.11, 0, 0, 0.33, 0.59, 0.11, 0, 0, 0.33, 0.59, 0.11, 0, 0, 0, 0, 0, 1, 0],
    arOverlayType: 'focus_brackets',
    accentColor: '#94A3B8',
  },
];

export type SnapCaptureKind = 'photo' | 'video';

interface CameraFilterModalProps {
  visible: boolean;
  onClose: () => void;
  onCaptureSnap: (
    filterId: string,
    caption: string,
    localUri: string,
    mediaKind: SnapCaptureKind,
    durationMs?: number
  ) => Promise<void>;
}

const MAX_SNAP_VIDEO_MS = 15_000;
const MAX_SNAP_BYTES = 8 * 1024 * 1024;

export const CameraFilterModal: React.FC<CameraFilterModalProps> = ({
  visible,
  onClose,
  onCaptureSnap,
}) => {
  const cameraRef = useRef<CameraView | null>(null);
  const recordingStartedAt = useRef(0);
  const cancelledRecording = useRef(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [microphonePermission, requestMicrophonePermission] = useMicrophonePermissions();
  const [selectedFilter, setSelectedFilter] = useState<CameraFilterDefinition>(BUILTIN_CAMERA_FILTERS[1]);
  const [facing, setFacing] = useState<'front' | 'back'>('back');
  const [mode, setMode] = useState<'picture' | 'video'>('picture');
  const [flash, setFlash] = useState<'off' | 'on'>('off');
  const [cameraReady, setCameraReady] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' && visible) close();
    });
    return () => subscription.remove();
  }, [visible, isRecording, isSending, onClose]);

  function close() {
    cancelledRecording.current = true;
    if (isRecording) cameraRef.current?.stopRecording();
    setIsRecording(false);
    setCameraReady(false);
    setError(null);
    setCaption('');
    onClose();
  }

  const submitCapture = async (
    uri: string,
    mediaKind: SnapCaptureKind,
    durationMs?: number
  ) => {
    setIsSending(true);
    setError(null);
    try {
      await onCaptureSnap(selectedFilter.id, caption.trim(), uri, mediaKind, durationMs);
      setCaption('');
      setIsSending(false);
      setCameraReady(false);
      onClose();
    } catch (captureError) {
      setIsSending(false);
      setError(captureError instanceof Error ? captureError.message : 'Could not send this Snap.');
    }
  };

  const takePhoto = async () => {
    if (!cameraRef.current || !cameraReady || isSending) return;
    cancelledRecording.current = false;
    setError(null);
    try {
      const camera = cameraRef.current;
      const photo = await camera.takePictureAsync({
        quality: 0.82,
        exif: false,
        base64: false,
      });
      if (cancelledRecording.current) {
        if (photo?.uri) await RNFS.unlink(photo.uri.replace(/^file:\/\//, '')).catch(() => undefined);
        return;
      }
      if (!photo?.uri) throw new Error('The camera did not return a photo.');
      await submitCapture(photo.uri, 'photo');
    } catch (captureError) {
      setError(captureError instanceof Error ? captureError.message : 'Could not capture the photo.');
    }
  };

  const startVideo = async () => {
    if (!cameraRef.current || !cameraReady || isRecording || isSending) return;
    cancelledRecording.current = false;
    let micGranted = microphonePermission?.granted === true;
    if (!micGranted) {
      const permission = await requestMicrophonePermission();
      micGranted = permission.granted;
    }
    if (cancelledRecording.current || !cameraRef.current) return;
    if (!micGranted) {
      setError('Microphone access is needed to record a Snap video with sound.');
      return;
    }

    try {
      setError(null);
      cancelledRecording.current = false;
      recordingStartedAt.current = Date.now();
      const pending = cameraRef.current.recordAsync({
        maxDuration: MAX_SNAP_VIDEO_MS / 1000,
        maxFileSize: MAX_SNAP_BYTES,
        codec: Platform.OS === 'ios' ? 'avc1' : undefined,
      });
      setIsRecording(true);
      const video = await pending;
      setIsRecording(false);
      if (cancelledRecording.current) {
        cancelledRecording.current = false;
        if (video?.uri) await RNFS.unlink(video.uri.replace(/^file:\/\//, '')).catch(() => undefined);
        return;
      }
      if (!video?.uri) return;
      const durationMs = Math.min(MAX_SNAP_VIDEO_MS, Math.max(500, Date.now() - recordingStartedAt.current));
      await submitCapture(video.uri, 'video', durationMs);
    } catch (captureError) {
      setIsRecording(false);
      setError(captureError instanceof Error ? captureError.message : 'Could not record this Snap.');
    }
  };

  const stopVideo = () => {
    if (!isRecording) return;
    cameraRef.current?.stopRecording();
  };

  const renderPermissionGate = () => (
    <View style={styles.permissionGate}>
      <Text style={styles.permissionTitle}>Camera access needed</Text>
      <Text style={styles.permissionCopy}>
        Folio Notes uses the camera to capture a Snap. Photos and videos are encrypted before they leave this phone.
      </Text>
      <Pressable
        onPress={async () => {
          const permission = await requestCameraPermission();
          if (!permission.granted) setError('Camera permission was not granted.');
          else setError(null);
        }}
        style={styles.permissionButton}
      >
        <Text style={styles.permissionButtonText}>Enable camera</Text>
      </Pressable>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <Pressable onPress={close} style={styles.cancelPermissionButton}>
        <Text style={styles.cancelPermissionText}>Cancel</Text>
      </Pressable>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={close}>
      <View style={styles.container}>
        {!cameraPermission?.granted ? renderPermissionGate() : (
          <>
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing={facing}
              mode={mode}
              flash={flash}
              mirror={facing === 'front'}
              mute={false}
              videoQuality="720p"
              videoBitrate={1_000_000}
              active={visible}
              onCameraReady={() => setCameraReady(true)}
              onMountError={(event) => setError(event.message || 'The camera could not start.')}
            />

            <View pointerEvents="none" style={styles.previewTint} />
            <View pointerEvents="none" style={styles.overlayStage}>
              <Svg width={240} height={240} viewBox="0 0 240 240" fill="none">
                {selectedFilter.arOverlayType === 'cyber_visor' && (
                  <>
                    <Path d="M40 95Q120 75 200 95L188 125Q120 110 52 125Z" fill="rgba(56, 189, 248, 0.24)" stroke="#38BDF8" strokeWidth={2.5} />
                    <Circle cx="82" cy="108" r="5" fill="#38BDF8" />
                    <Circle cx="158" cy="108" r="5" fill="#38BDF8" />
                  </>
                )}
                {selectedFilter.arOverlayType === 'halo_crown' && (
                  <Path d="M55 60C55 42 185 42 185 60C185 78 55 78 55 60Z" stroke="#FB7185" strokeWidth={3} />
                )}
                {selectedFilter.arOverlayType === 'focus_brackets' && (
                  <Rect x="30" y="30" width="180" height="180" rx="24" stroke="#94A3B8" strokeWidth={2} strokeDasharray="16 12" />
                )}
              </Svg>
            </View>

            <View style={styles.topHeader}>
              <Pressable onPress={close} disabled={isSending} style={styles.topButton}>
                <Text style={styles.topButtonText}>Cancel</Text>
              </Pressable>
              <View style={styles.topActions}>
                <Pressable
                  onPress={() => setFlash((value) => value === 'off' ? 'on' : 'off')}
                  disabled={isRecording || facing === 'front'}
                  style={[styles.roundButton, flash === 'on' && styles.roundButtonActive]}
                >
                  <Text style={styles.roundButtonText}>ϟ</Text>
                </Pressable>
                <Pressable
                  onPress={() => setFacing((value) => value === 'back' ? 'front' : 'back')}
                  disabled={isRecording}
                  style={styles.roundButton}
                >
                  <Text style={styles.roundButtonText}>↻</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.bottomControls}>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Add a caption…"
                placeholderTextColor="rgba(255,255,255,0.68)"
                maxLength={120}
                style={styles.captionInput}
                editable={!isRecording && !isSending}
              />

              <View style={styles.filterPillsRow}>
                {BUILTIN_CAMERA_FILTERS.map((filter) => {
                  const active = filter.id === selectedFilter.id;
                  return (
                    <Pressable
                      key={filter.id}
                      onPress={() => setSelectedFilter(filter)}
                      disabled={isRecording || isSending}
                      style={[
                        styles.filterChip,
                        active && { borderColor: filter.accentColor, backgroundColor: 'rgba(255,255,255,0.16)' },
                      ]}
                    >
                      <Text style={styles.filterChipText}>{filter.name}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.modeRow}>
                <Pressable onPress={() => setMode('picture')} disabled={isRecording || isSending}>
                  <Text style={[styles.modeText, mode === 'picture' && styles.modeTextActive]}>PHOTO</Text>
                </Pressable>
                <Pressable onPress={() => setMode('video')} disabled={isRecording || isSending}>
                  <Text style={[styles.modeText, mode === 'video' && styles.modeTextActive]}>VIDEO</Text>
                </Pressable>
              </View>

              <Pressable
                onPress={mode === 'picture' ? takePhoto : (isRecording ? stopVideo : startVideo)}
                disabled={!cameraReady || isSending}
                style={[
                  styles.shutterOuter,
                  { borderColor: isRecording ? Palette.snapCoral : selectedFilter.accentColor },
                  (!cameraReady || isSending) && styles.shutterDisabled,
                ]}
              >
                {isSending ? (
                  <ActivityIndicator color="#07090E" />
                ) : (
                  <View style={[
                    styles.shutterInner,
                    { backgroundColor: isRecording ? Palette.snapCoral : selectedFilter.accentColor },
                    isRecording && styles.shutterRecording,
                  ]} />
                )}
              </Pressable>

              <Text style={styles.hintText}>
                {isSending ? 'Encrypting and sending…' : isRecording ? 'Tap to finish · 15 second maximum' : mode === 'video' ? 'Tap to start recording' : 'Tap to capture'}
              </Text>
              {error ? <Text style={styles.errorText}>{error}</Text> : null}
            </View>
          </>
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#05070B' },
  permissionGate: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    gap: 14,
    backgroundColor: Palette.obsidianBg,
  },
  permissionTitle: { color: Palette.textPrimary, fontSize: 22, fontWeight: '800' },
  permissionCopy: { color: Palette.textSecondary, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  permissionButton: { borderRadius: Radius.pill, paddingHorizontal: 22, paddingVertical: 13, backgroundColor: Palette.accentCyan },
  permissionButtonText: { color: '#07090E', fontSize: 14, fontWeight: '800' },
  cancelPermissionButton: { padding: 10 },
  cancelPermissionText: { color: Palette.textSecondary, fontWeight: '600' },
  previewTint: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(8, 12, 20, 0.08)' },
  overlayStage: { position: 'absolute', top: '28%', alignSelf: 'center', opacity: 0.92 },
  topHeader: {
    paddingTop: 56,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topButton: { backgroundColor: 'rgba(9,12,18,0.64)', borderRadius: Radius.pill, paddingHorizontal: 16, paddingVertical: 10 },
  topButtonText: { color: '#FFFFFF', fontWeight: '700' },
  topActions: { flexDirection: 'row', gap: 10 },
  roundButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(9,12,18,0.64)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  roundButtonActive: { backgroundColor: Palette.accentCyan },
  roundButtonText: { color: '#FFFFFF', fontSize: 23, fontWeight: '700' },
  bottomControls: { position: 'absolute', left: 0, right: 0, bottom: 30, alignItems: 'center', gap: 14, paddingHorizontal: 18 },
  captionInput: {
    width: '100%',
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.26)',
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: 'rgba(9,12,18,0.68)',
    color: '#FFFFFF',
    fontSize: 14,
  },
  filterPillsRow: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
  filterChip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: Radius.pill, borderWidth: 1, borderColor: 'rgba(255,255,255,0.38)', backgroundColor: 'rgba(0,0,0,0.28)' },
  filterChipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  modeRow: { flexDirection: 'row', gap: 30 },
  modeText: { color: 'rgba(255,255,255,0.65)', fontSize: 12, fontWeight: '800', letterSpacing: 1.2 },
  modeTextActive: { color: '#FFFFFF' },
  shutterOuter: { width: 78, height: 78, borderRadius: 39, borderWidth: 5, backgroundColor: 'rgba(0,0,0,0.28)', justifyContent: 'center', alignItems: 'center' },
  shutterInner: { width: 58, height: 58, borderRadius: 29 },
  shutterRecording: { borderRadius: 12, width: 32, height: 32 },
  shutterDisabled: { opacity: 0.5 },
  hintText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  errorText: { color: '#FF8092', fontSize: 12, textAlign: 'center', paddingHorizontal: 12 },
});
