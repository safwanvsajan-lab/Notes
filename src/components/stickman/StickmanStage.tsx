import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect, G } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { StickmanPose } from '../../types';
import { Palette } from '../../theme/tokens';

interface StickmanActorProps {
  variant: 'personA' | 'personB';
  pose: StickmanPose;
  accentColor: string;
}

const SingleStickmanAvatar: React.FC<StickmanActorProps> = ({
  variant,
  pose,
  accentColor,
}) => {
  const bobOffset = useSharedValue(0);
  const bubblePulse = useSharedValue(0.4);
  const cameraFlash = useSharedValue(0);
  const lean = useSharedValue(0);

  useEffect(() => {
    if (pose === 'offline') {
      bobOffset.value = withTiming(26, { duration: 400 });
      lean.value = withTiming(0, { duration: 250 });
      return;
    }

    bobOffset.value = withRepeat(
      withSequence(
        withTiming(-2.5, { duration: 1300, easing: Easing.inOut(Easing.sin) }),
        withTiming(1.5, { duration: 1300, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    lean.value = withRepeat(
      withSequence(
        withTiming(-1.4, { duration: 900, easing: Easing.inOut(Easing.sin) }),
        withTiming(1.4, { duration: 900, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );

    if (pose === 'typing') {
      bubblePulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 520 }),
          withTiming(0.35, { duration: 520 })
        ),
        -1,
        true
      );
    } else if (pose === 'selfie') {
      cameraFlash.value = withSequence(
        withTiming(1, { duration: 180 }),
        withTiming(0, { duration: 420 })
      );
    }
  }, [pose, bobOffset, bubblePulse, cameraFlash, lean]);

  const animatedActorStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bobOffset.value }, { rotate: `${lean.value}deg` }],
    opacity: pose === 'offline' ? 0.25 : 1,
  }));

  const animatedBubbleStyle = useAnimatedStyle(() => ({
    opacity: pose === 'typing' ? bubblePulse.value : 0,
    transform: [{ scale: pose === 'typing' ? 0.95 + bubblePulse.value * 0.08 : 0.7 }],
  }));

  return (
    <View style={styles.actorSlot}>
      <Animated.View style={[styles.typingBubbleWrap, animatedBubbleStyle]}>
        <Svg width={44} height={24} viewBox="0 0 44 24" fill="none">
          <Rect
            x="2"
            y="1"
            width="40"
            height="17"
            rx="8.5"
            fill="rgba(30, 41, 59, 0.92)"
            stroke={accentColor}
            strokeWidth="1.2"
          />
          <Circle cx="14" cy="9.5" r="2" fill={accentColor} />
          <Circle cx="22" cy="9.5" r="2" fill={accentColor} />
          <Circle cx="30" cy="9.5" r="2" fill={accentColor} />
          <Circle cx="18" cy="21" r="2" fill={accentColor} />
        </Svg>
      </Animated.View>

      <Animated.View style={animatedActorStyle}>
        <Svg width={86} height={58} viewBox="0 0 86 58" fill="none">
          <Circle
            cx="43"
            cy="21"
            r="11"
            fill="#0F131D"
            stroke="#F3F6FC"
            strokeWidth="2.3"
          />

          {variant === 'personA' ? (
            <G>
              <Path
                d="M39 10C41 5 46 5 49 9"
                stroke={accentColor}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <Path
                d="M37 19H49"
                stroke={accentColor}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </G>
          ) : (
            <G>
              <Path
                d="M43 10C43 5 48 4 50 7"
                stroke={accentColor}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <Circle cx="50" cy="7" r="2" fill={accentColor} />
            </G>
          )}

          <Path
            d="M43 32V58"
            stroke="#F3F6FC"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {pose === 'idle' || pose === 'offline' ? (
            <G>
              <Path
                d="M43 37C33 41 27 48 26 55"
                stroke="#F3F6FC"
                strokeWidth="2.3"
                strokeLinecap="round"
              />
              <Path
                d="M43 37C53 41 59 48 60 55"
                stroke="#F3F6FC"
                strokeWidth="2.3"
                strokeLinecap="round"
              />
              <Circle cx="26" cy="55.5" r="3" fill="#0F131D" stroke={accentColor} strokeWidth="2" />
              <Circle cx="60" cy="55.5" r="3" fill="#0F131D" stroke={accentColor} strokeWidth="2" />
            </G>
          ) : pose === 'typing' ? (
            <G>
              <Path
                d="M43 37C33 41 28 48 27 55"
                stroke="#F3F6FC"
                strokeWidth="2.3"
                strokeLinecap="round"
              />
              <Circle cx="27" cy="55.5" r="3" fill="#0F131D" stroke={accentColor} strokeWidth="2" />
              <Path
                d="M43 37C54 36 58 29 53 23"
                stroke={accentColor}
                strokeWidth="2.3"
                strokeLinecap="round"
              />
            </G>
          ) : (
            <G>
              <Path
                d="M43 37C33 41 28 48 27 55"
                stroke="#F3F6FC"
                strokeWidth="2.3"
                strokeLinecap="round"
              />
              <Path
                d="M43 37C55 34 62 24 63 16"
                stroke="#F3F6FC"
                strokeWidth="2.3"
                strokeLinecap="round"
              />
              <Rect
                x="59"
                y="7"
                width="13"
                height="18"
                rx="3"
                fill="#0F131D"
                stroke={accentColor}
                strokeWidth="1.8"
              />
              <Circle cx="65.5" cy="13" r="2.2" fill={accentColor} />
              <Path
                d="M75 6L79 3M76 12H81M74 17L78 20"
                stroke="#FACC15"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </G>
          )}
        </Svg>
      </Animated.View>
    </View>
  );
};

export const StickmanStage: React.FC<{
  localPose: StickmanPose;
  peerPose: StickmanPose;
}> = ({ localPose, peerPose }) => {
  return (
    <View style={styles.stageRow} pointerEvents="none">
      <SingleStickmanAvatar
        variant="personB"
        pose={peerPose}
        accentColor={Palette.snapCoral}
      />
      <SingleStickmanAvatar
        variant="personA"
        pose={localPose}
        accentColor={Palette.accentCyan}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  stageRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 34,
    height: 68,
    marginBottom: -4,
    zIndex: 20,
    overflow: 'hidden',
  },
  actorSlot: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  typingBubbleWrap: {
    marginBottom: -4,
  },
});
