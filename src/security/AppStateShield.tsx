import React, { useEffect, useState } from 'react';
import { AppState, AppStateStatus, StyleSheet, View, Text } from 'react-native';
import { Palette } from '../theme/tokens';

interface AppStateShieldProps {
  isMessengerUnlocked: boolean;
  onImmediateLockRequired: () => void;
  children: React.ReactNode;
}

export const AppStateShield: React.FC<AppStateShieldProps> = ({
  isMessengerUnlocked,
  onImmediateLockRequired,
  children,
}) => {
  const [showDecoyCurtain, setShowDecoyCurtain] = useState(false);

  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'inactive' || nextState === 'background') {
        setShowDecoyCurtain(true);
        if (nextState === 'background' && isMessengerUnlocked) {
          onImmediateLockRequired();
        }
      } else if (nextState === 'active') {
        setShowDecoyCurtain(false);
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [isMessengerUnlocked, onImmediateLockRequired]);

  return (
    <View style={styles.container}>
      {children}
      {showDecoyCurtain && (
        <View style={styles.decoySnapshotCurtain} pointerEvents="none">
          <Text style={styles.decoyTitle}>Folio Notes</Text>
          <Text style={styles.decoySubtitle}>All notes synced locally</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  decoySnapshotCurtain: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Palette.notesBg,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 99999,
  },
  decoyTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Palette.notesTextPrimary,
    letterSpacing: -0.4,
  },
  decoySubtitle: {
    marginTop: 6,
    fontSize: 13,
    color: Palette.notesTextSecondary,
  },
});
