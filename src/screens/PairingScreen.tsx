import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PairingService } from '../services/PairingService';
import { Palette, Radius, Spacing } from '../theme/tokens';

interface PairingScreenProps {
  onPaired: (roomId: string) => void;
}

export const PairingScreen: React.FC<PairingScreenProps> = ({ onPaired }) => {
  const [mode, setMode] = useState<'home' | 'create' | 'join'>('home');
  const [code, setCode] = useState('');
  const [pairingId, setPairingId] = useState<string | null>(null);
  const [myCode, setMyCode] = useState('');
  const [statusText, setStatusText] = useState('');
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState('');

  const reset = () => {
    setMode('home'); setCode(''); setPairingId(null); setMyCode(''); setStatusText(''); setBusy(false); setCompleted(false); setError('');
  };

  const create = async () => {
    try {
      setBusy(true); setError('');
      const result = await PairingService.createPairing();
      setPairingId(result.pairingId);
      setMyCode(result.code);
      setMode('create');
      setStatusText('Waiting for her to enter this code…');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };

  const join = async () => {
    if (code.trim().length !== 8) return;
    try {
      setBusy(true); setError('');
      const result = await PairingService.joinPairing(code);
      onPaired(result.roomId);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };

  useEffect(() => {
    if (!pairingId || mode !== 'create') return;
    let cancelled = false;
    const poll = async () => {
      try {
        const result = await PairingService.getPairingStatus(pairingId);
        if (cancelled) return;
        if (result.status === 'paired' && result.roomId) {
          setCompleted(true);
          setStatusText('Paired securely. Starting your private chat…');
          setTimeout(() => onPaired(result.roomId!), 500);
        } else if (result.status === 'expired') {
          setError('This pairing code expired. Create a new one.');
          setMode('home');
        }
      } catch {
        // Temporary network failures are retried silently.
      }
    };
    poll();
    const timer = setInterval(poll, 1800);
    return () => { cancelled = true; clearInterval(timer); };
  }, [pairingId, mode, onPaired]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Text style={styles.eyebrow}>FOLIO NOTES</Text>
        <Text style={styles.title}>Just you two.</Text>
        <Text style={styles.subtitle}>Pair this device with hers. No groups, no public accounts, no third person.</Text>

        {mode === 'home' && (
          <View style={styles.actions}>
            <Pressable style={styles.primary} onPress={create} disabled={busy}>
              <Text style={styles.primaryText}>{busy ? 'Creating…' : 'Create private pairing'}</Text>
            </Pressable>
            <Pressable style={styles.secondary} onPress={() => { setMode('join'); setError(''); }} disabled={busy}>
              <Text style={styles.secondaryText}>I have her pairing code</Text>
            </Pressable>
          </View>
        )}

        {mode === 'create' && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>PAIRING CODE</Text>
            <Text selectable style={styles.code}>{myCode}</Text>
            <Text style={styles.status}>{statusText}</Text>
            {completed ? <Text style={styles.success}>✓ Two devices paired</Text> : <ActivityIndicator style={{ marginTop: 18 }} />}
            <Pressable style={styles.link} onPress={reset}><Text style={styles.linkText}>Cancel</Text></Pressable>
          </View>
        )}

        {mode === 'join' && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>HER CODE</Text>
            <TextInput
              value={code}
              onChangeText={(v) => setCode(v.replace(/[^a-z0-9]/gi, '').toUpperCase())}
              placeholder="8-character code"
              placeholderTextColor="#8A8F99"
              autoCapitalize="characters"
              maxLength={8}
              style={styles.input}
              autoFocus
            />
            <Pressable style={[styles.primary, code.length !== 8 && styles.disabled]} onPress={join} disabled={busy || code.length !== 8}>
              <Text style={styles.primaryText}>{busy ? 'Joining…' : 'Join private chat'}</Text>
            </Pressable>
            <Pressable style={styles.link} onPress={reset}><Text style={styles.linkText}>Back</Text></Pressable>
          </View>
        )}

        {!!error && <Text style={styles.error}>{error}</Text>}
        <Text style={styles.privacy}>Pairing is only for establishing the two authorized Firebase identities. Messages remain end-to-end encrypted between the two devices.</Text>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0B0D10' },
  container: { flex: 1, paddingHorizontal: Spacing.xl, justifyContent: 'center' },
  eyebrow: { color: '#8E95A3', fontSize: 11, letterSpacing: 2.4, fontWeight: '700', marginBottom: 14 },
  title: { color: '#F7F8FA', fontSize: 38, fontWeight: '800', letterSpacing: -1.2 },
  subtitle: { color: '#AAB0BB', fontSize: 15, lineHeight: 22, marginTop: 10, maxWidth: 360 },
  actions: { marginTop: 34, gap: 12 },
  primary: { backgroundColor: '#F5F7FA', borderRadius: Radius.pill, paddingVertical: 15, alignItems: 'center' },
  primaryText: { color: '#101217', fontWeight: '800', fontSize: 15 },
  secondary: { borderWidth: 1, borderColor: '#343942', borderRadius: Radius.pill, paddingVertical: 14, alignItems: 'center' },
  secondaryText: { color: '#F0F2F5', fontWeight: '700', fontSize: 15 },
  card: { marginTop: 30, backgroundColor: '#14171D', borderWidth: 1, borderColor: '#292D35', borderRadius: 24, padding: 22 },
  cardLabel: { color: '#8E95A3', fontSize: 11, fontWeight: '800', letterSpacing: 1.8, textAlign: 'center' },
  code: { color: '#FFFFFF', fontSize: 35, fontWeight: '900', letterSpacing: 7, textAlign: 'center', marginVertical: 18 },
  status: { color: '#AAB0BB', fontSize: 14, textAlign: 'center' },
  input: { marginTop: 14, borderWidth: 1, borderColor: '#383D47', borderRadius: 15, color: '#FFF', fontSize: 22, fontWeight: '800', letterSpacing: 4, textAlign: 'center', paddingVertical: 13, backgroundColor: '#0F1115' },
  link: { alignItems: 'center', marginTop: 18, padding: 8 },
  linkText: { color: '#AAB0BB', fontSize: 14, fontWeight: '700' },
  error: { color: '#FF9A9A', textAlign: 'center', marginTop: 18, lineHeight: 20 },
  success: { color: '#8FE3B2', textAlign: 'center', marginTop: 18, fontSize: 13, fontWeight: '800' },
  privacy: { color: '#6F7682', fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 28 },
  disabled: { opacity: 0.45 },
});
