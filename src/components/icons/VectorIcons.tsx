import React, { useEffect } from 'react';
import Svg, { Path, Circle, Rect, G, Line } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedProps,
  withTiming,
  interpolateColor,
  Easing,
} from 'react-native-reanimated';
import { DeliveryStatus, ReactionIconId } from '../../types';
import { Palette } from '../../theme/tokens';

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface IconProps {
  size?: number;
  color?: string;
}

export const ChevronLeftIcon: React.FC<IconProps> = ({ size = 22, color = Palette.textPrimary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M15 19L8 12L15 5"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const SearchVectorIcon: React.FC<IconProps> = ({ size = 20, color = Palette.textSecondary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="11" cy="11" r="7" stroke={color} strokeWidth={2} />
    <Path d="M20 20L16.35 16.35" stroke={color} strokeWidth={2} strokeLinecap="round" />
  </Svg>
);

export const MoreVerticalIcon: React.FC<IconProps> = ({ size = 20, color = Palette.textPrimary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx="12" cy="5" r="1.8" fill={color} />
    <Circle cx="12" cy="12" r="1.8" fill={color} />
    <Circle cx="12" cy="19" r="1.8" fill={color} />
  </Svg>
);

export const PlusVectorIcon: React.FC<IconProps> = ({ size = 22, color = Palette.textPrimary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 5V19M5 12H19" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
  </Svg>
);

export const MicVectorIcon: React.FC<IconProps> = ({ size = 22, color = Palette.textPrimary }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="9" y="3" width="6" height="11" rx="3" stroke={color} strokeWidth={2} />
    <Path
      d="M5 11C5 14.866 8.13401 18 12 18C15.866 18 19 14.866 19 11M12 18V21"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
    />
  </Svg>
);

export const SendArrowIcon: React.FC<IconProps> = ({ size = 20, color = '#07090E' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M5 12L19 5L14 19L11 13L5 12Z"
      fill={color}
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

export const SnapFlameIcon: React.FC<IconProps & { filled?: boolean }> = ({
  size = 18,
  color = Palette.snapCoral,
  filled = true,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 2C13.5 6 18 7.5 18 13C18 16.866 15.3137 20 12 20C8.68629 20 6 16.866 6 13C6 10.5 7.5 8.5 9 7C9 9 10.5 10 11 10C10.5 7 11 4.5 12 2Z"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
  </Svg>
);

export const DocumentSheetIcon: React.FC<IconProps> = ({ size = 22, color = Palette.accentCyan }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M14 3H7C5.89543 3 5 3.89543 5 5V19C5 20.1046 5.89543 21 7 21H17C18.1046 21 19 20.1046 19 19V8L14 3Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
    <Path d="M14 3V8H19" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
    <Line x1="8" y1="13" x2="16" y2="13" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
    <Line x1="8" y1="17" x2="13" y2="17" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
  </Svg>
);

export const LockShieldIcon: React.FC<IconProps> = ({ size = 18, color = Palette.onlineEmerald }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M12 3L4 7V12C4 16.55 7.4 20.74 12 22C16.6 20.74 20 16.55 20 12V7L12 3Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinejoin="round"
    />
    <Path
      d="M9.5 12L11.2 13.7L14.8 10.1"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const ReactionVectorGraphic: React.FC<{ id: ReactionIconId; size?: number }> = ({
  id,
  size = 18,
}) => {
  switch (id) {
    case 'heart':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 20.5C12 20.5 4 14.8 4 8.8C4 6.1 6.1 4 8.8 4C10.4 4 11.8 4.8 12 6C12.2 4.8 13.6 4 15.2 4C17.9 4 20 6.1 20 8.8C20 14.8 12 20.5 12 20.5Z"
            fill="#FB7185"
          />
        </Svg>
      );
    case 'flame':
      return <SnapFlameIcon size={size} color="#F97316" filled />;
    case 'spark':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4L12 2Z"
            fill="#FACC15"
          />
        </Svg>
      );
    case 'check':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="9" fill="#34D399" />
          <Path
            d="M8 12.3L10.8 15L16.2 9.5"
            stroke="#07090E"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'laugh':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="9" stroke="#38BDF8" strokeWidth={2} />
          <Path d="M8 14C8.8 16 10.3 17 12 17C13.7 17 15.2 16 16 14" stroke="#38BDF8" strokeWidth={2} strokeLinecap="round" />
          <Circle cx="9" cy="10" r="1.3" fill="#38BDF8" />
          <Circle cx="15" cy="10" r="1.3" fill="#38BDF8" />
        </Svg>
      );
    case 'orbit':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="4" fill="#818CF8" />
          <Path
            d="M3 12C3 8.5 7 6 12 6C17 6 21 8.5 21 12C21 15.5 17 18 12 18C7 18 3 15.5 3 12Z"
            stroke="#818CF8"
            strokeWidth={1.6}
          />
        </Svg>
      );
  }
};

export const AnimatedDeliveryTicks: React.FC<{ status: DeliveryStatus }> = ({ status }) => {
  const firstTickProgress = useSharedValue(status === 'sending' ? 0 : 1);
  const secondTickProgress = useSharedValue(
    status === 'delivered' || status === 'read' ? 1 : 0
  );
  const readColorProgress = useSharedValue(status === 'read' ? 1 : 0);

  useEffect(() => {
    firstTickProgress.value = withTiming(status === 'sending' ? 0.25 : 1, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
    secondTickProgress.value = withTiming(
      status === 'delivered' || status === 'read' ? 1 : 0,
      {
        duration: 320,
        easing: Easing.out(Easing.cubic),
      }
    );
    readColorProgress.value = withTiming(status === 'read' ? 1 : 0, {
      duration: 360,
    });
  }, [status, firstTickProgress, secondTickProgress, readColorProgress]);

  const firstTickProps = useAnimatedProps(() => {
    const stroke = interpolateColor(
      readColorProgress.value,
      [0, 1],
      ['#94A3B8', '#38BDF8']
    );
    return {
      stroke,
      strokeDashoffset: (1 - firstTickProgress.value) * 18,
    };
  });

  const secondTickProps = useAnimatedProps(() => {
    const stroke = interpolateColor(
      readColorProgress.value,
      [0, 1],
      ['#94A3B8', '#38BDF8']
    );
    return {
      stroke,
      strokeDashoffset: (1 - secondTickProgress.value) * 18,
      opacity: secondTickProgress.value,
    };
  });

  return (
    <Svg width={20} height={13} viewBox="0 0 22 14" fill="none">
      <AnimatedPath
        d="M2 7.5L5.8 11.2L13.5 3"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="18"
        animatedProps={firstTickProps}
      />
      <AnimatedPath
        d="M7.8 7.5L11.6 11.2L19.5 3"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="18"
        animatedProps={secondTickProps}
      />
    </Svg>
  );
};
