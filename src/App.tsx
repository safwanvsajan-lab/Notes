import './polyfills';
import React, { useState, useCallback } from 'react';
import { StatusBar, Alert } from 'react-native';
import { AppStateShield } from './security/AppStateShield';
import { NotesDecoyScreen } from './screens/NotesDecoyScreen';
import { MessengerScreen } from './screens/MessengerScreen';
import { MediaVaultScreen } from './screens/MediaVaultScreen';
import { PairingScreen } from './screens/PairingScreen';
import { PairingService } from './services/PairingService';
import { FirebaseClient } from './services/FirebaseClient';

type ActiveRoute = 'notes_decoy' | 'pairing' | 'messenger_chat' | 'messenger_vault';

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>('notes_decoy');
  const [roomId, setRoomId] = useState<string | null>(null);
  const [vaultMasterKey, setVaultMasterKey] = useState<Buffer | null>(null);

  const lockMessengerImmediately = useCallback(() => {
    setVaultMasterKey((prevKey) => {
      if (prevKey) {
        prevKey.fill(0);
      }
      return null;
    });
    setRoute('notes_decoy');
  }, []);

  const handlePaired = useCallback((id: string) => {
    setRoomId(id);
    setRoute('messenger_chat');
  }, []);

  const handleBiometricUnlock = async (unsealedKey: Buffer) => {
    setVaultMasterKey(unsealedKey);
    try {
      await PairingService.ensureAnonymousAuth();
      const pair = await FirebaseClient.getPrivatePairConfig();
      setRoomId(pair.roomId);
      setRoute('messenger_chat');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'This device is not one of the two authorized devices.';
      if (message === 'Private pair is not configured.') {
        // A fresh authorized install must be able to complete the two-device pairing flow.
        // Keep the biometric-unsealed vault key in memory while the pairing screen is open.
        setRoute('pairing');
        return;
      }

      unsealedKey.fill(0);
      setVaultMasterKey(null);
      setRoute('notes_decoy');
      setTimeout(() => {
        Alert.alert('Device not authorized', message);
      }, 600);
    }
  };

  return (
    <AppStateShield
      isMessengerUnlocked={route !== 'notes_decoy'}
      onImmediateLockRequired={lockMessengerImmediately}
    >
      <StatusBar
        barStyle={route === 'notes_decoy' ? 'dark-content' : 'light-content'}
      />
      {route === 'notes_decoy' || !vaultMasterKey ? (
        <NotesDecoyScreen
          onSecretBiometricUnlockSuccess={handleBiometricUnlock}
        />
      ) : route === 'pairing' ? (
        <PairingScreen onPaired={handlePaired} />
      ) : route === 'messenger_vault' ? (
        <MediaVaultScreen
          vaultMasterKey={vaultMasterKey}
          onBackToChat={() => setRoute('messenger_chat')}
        />
      ) : (
        <MessengerScreen
          roomId={roomId ?? ''}
          vaultMasterKey={vaultMasterKey}
          onLockBackToNotes={lockMessengerImmediately}
          onOpenMediaVault={() => setRoute('messenger_vault')}
        />
      )}
    </AppStateShield>
  );
}
