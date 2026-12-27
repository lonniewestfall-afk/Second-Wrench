import * as Haptics from 'expo-haptics';
import { Link, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Card, Eyebrow, Muted, Screen, Title } from '../components/ui';
import { APP_CONFIG } from '../engine/config';
import {
  currentNode,
  isHazardChoice,
  systemMenu,
  thermostatPanel,
  visibleBody
} from '../engine/session';
import { useSession } from '../session-context';
import { colors, spacing } from '../theme';

export default function CheckScreen() {
  const { session, start, act, back, clear, clearPending } = useSession();
  const [agreed, setAgreed] = useState(false);
  const [noticeAck, setNoticeAck] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session) start();
  }, [session, start]);

  useEffect(() => {
    if (session?.state.result) router.replace('/result');
  }, [session?.state.result]);

  useEffect(() => {
    setAgreed(false);
    setNoticeAck(false);
    setError('');
  }, [session?.state.node, session?.history.length]);

  const node = session ? currentNode(session) : null;
  const systemUI = session?.state.node === 'sw.intake.system_type';
  const consentUI = session?.state.node === 'ac.session.consent';
  const panel = session ? thermostatPanel(session) : '';
  const body = visibleBody(node);
  const menu = useMemo(() => systemMenu(), []);

  useEffect(() => {
    if (!session || !session.pendingSystem || session.state.node !== 'sw.intake.system_type') return;
    const err = act({ kind: 'system', id: session.pendingSystem });
    if (err) setError(err);
    else clearPending();
  }, [session, act, clearPending]);

  if (!session || !node) {
    return (
      <Screen>
        <SafeAreaView style={styles.safe}>
          <Muted style={styles.pad}>Opening the guided check…</Muted>
        </SafeAreaView>
      </Screen>
    );
  }

  function choose(choice: string) {
    if (consentUI && choice === 'agree_18_terms' && !agreed) {
      setError('Please read and accept the terms to continue.');
      return;
    }
    if (node && node.noticePrompt && !noticeAck && choice !== 'hazard_now' && choice !== 'cold_exposure_risk') {
      setError('Review the notice and confirm it before continuing.');
      return;
    }
    Haptics.selectionAsync().catch(() => undefined);
    const err = act({ kind: 'answer', choice });
    setError(err || '');
  }

  function chooseSystem(id: string) {
    Haptics.selectionAsync().catch(() => undefined);
    const err = act({ kind: 'system', id });
    setError(err || '');
  }

  function acknowledge() {
    const err = act({ kind: 'ack' });
    if (err) setError(err);
    else setNoticeAck(true);
  }

  const emergencyFirst = session.state.node === 'ac.gate.cluster_entry' || session.state.node === 'sw.co.fast_exit';

  return (
    <Screen>
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          {session.mode === 'test' ? (
            <View style={styles.banner}>
              <Text style={styles.bannerText}>TEST SCENARIO · Answer hypothetically. Do not perform work to test the app.</Text>
            </View>
          ) : null}

          <View style={styles.toolbar}>
            <Pressable onPress={() => (back() ? undefined : router.replace('/'))}>
              <Text style={styles.tool}>Back</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                clear();
                start(session.mode);
              }}
            >
              <Text style={styles.tool}>Restart</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const err = act({ kind: 'stop' });
                if (err) setError(err);
              }}
            >
              <Text style={styles.stopTool}>Get help now</Text>
            </Pressable>
          </View>

          <Eyebrow>{emergencyFirst ? 'Safety comes first' : node.section || 'Guided check'}</Eyebrow>
          <Title>{systemUI ? 'What would you like help with?' : node.title}</Title>
          {body ? <Body style={styles.body}>{body}</Body> : null}
          {panel ? (
            <Card>
              <Text style={styles.cardTitle}>On your thermostat</Text>
              <Body>{panel}</Body>
            </Card>
          ) : null}
          {node.caution ? (
            <View style={styles.caution}>
              <Text style={styles.cautionText}>{node.caution}</Text>
            </View>
          ) : null}

          {node.step ? (
            <Card style={styles.step}>
              <Muted>Do only the step shown. If anything looks different or you see a hazard sign, stop.</Muted>
              {node.step.what ? <Body><Text style={styles.strong}>What this does: </Text>{node.step.what}</Body> : null}
              {node.step.caution ? <Text style={styles.cautionText}>Caution: {node.step.caution}</Text> : null}
              {(node.step.steps || []).map(step => (
                <Body key={step}>• {step}</Body>
              ))}
              {node.step.watch ? <Body><Text style={styles.strong}>Watch: </Text>{node.step.watch}</Body> : null}
              {node.step.stop ? <Body><Text style={styles.strong}>Stop: </Text>{node.step.stop}</Body> : null}
              {node.step.undo ? <Body>{node.step.undo}</Body> : null}
              {node.step.locked ? <Muted>{node.step.locked}</Muted> : null}
            </Card>
          ) : null}

          {node.noticePrompt ? (
            <Card style={styles.step}>
              <Text style={styles.cardTitle}>Before you start</Text>
              {String(node.noticePrompt).split('\n').map(line => (
                <Body key={line}>{line}</Body>
              ))}
              <Pressable onPress={acknowledge} style={styles.checkRow}>
                <View style={[styles.box, noticeAck && styles.boxOn]} />
                <Text style={styles.checkLabel}>{node.ackLabel}</Text>
              </Pressable>
            </Card>
          ) : null}

          {consentUI ? (
            <>
              <Pressable onPress={() => setAgreed(value => !value)} style={styles.checkRow}>
                <View style={[styles.box, agreed && styles.boxOn]} />
                <Text style={styles.checkLabel}>
                  I am 18 or older. I have read the Terms and Privacy notes. I understand this is free informational guidance — not a licensed HVAC tech, not a diagnosis, and not emergency help. Manufacturer instructions and a professional take priority. I may stop and call a pro anytime.
                </Text>
              </Pressable>
              <View style={styles.legalRow}>
                <Link href="/legal/terms" style={styles.tool}>Terms</Link>
                <Link href="/legal/privacy" style={styles.tool}>Privacy</Link>
                <Link href="/legal/safety" style={styles.tool}>Safety & scope</Link>
              </View>
            </>
          ) : null}

          {systemUI
            ? menu.map(group => (
                <View key={group.id} style={styles.group}>
                  <Text style={styles.groupTitle}>{group.title}</Text>
                  {group.choices.map(choice => (
                    <Pressable
                      key={choice.id}
                      onPress={() => chooseSystem(choice.id)}
                      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
                    >
                      <Text style={styles.optionLabel}>{choice.label}</Text>
                      {choice.hint ? <Text style={styles.optionHint}>{choice.hint}</Text> : null}
                    </Pressable>
                  ))}
                </View>
              ))
            : (node.options || []).map(option => {
                const hazard = emergencyFirst ? option.id !== 'none_of_these' && option.id !== 'co_no' : isHazardChoice(option.id);
                const disabled = !!option.disabled || (consentUI && option.id === 'agree_18_terms' && !agreed);
                return (
                  <Pressable
                    key={option.id}
                    disabled={disabled}
                    onPress={() => choose(option.id)}
                    style={({ pressed }) => [
                      styles.option,
                      option.id === 'none_of_these' || option.id === 'co_no' ? styles.optionClear : null,
                      hazard ? styles.optionStop : null,
                      disabled ? styles.disabled : null,
                      pressed && styles.pressed
                    ]}
                  >
                    <Text style={styles.optionLabel}>{option.label}</Text>
                    {option.hint && option.id !== 'agree_18_terms' ? <Text style={styles.optionHint}>{option.hint}</Text> : null}
                    {option.caption ? <Text style={styles.optionHint}>{option.caption}</Text> : null}
                  </Pressable>
                );
              })}

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {consentUI ? (
            <Muted>
              Read the Terms and Privacy notes from About & legal, or at secondwrench.co. Content {APP_CONFIG.contentVersion}.
            </Muted>
          ) : (
            <Muted>Answer only what you know. Do not approach equipment to prove an answer.</Muted>
          )}
          <Button
            label="Stop and get help"
            tone="stop"
            onPress={() => {
              const err = act({ kind: 'stop' });
              if (err) setError(err);
            }}
          />
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  pad: { padding: spacing.lg },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: 48 },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tool: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  stopTool: { color: colors.danger, fontWeight: '800', fontSize: 15 },
  body: { color: colors.muted },
  banner: { backgroundColor: colors.amber, borderRadius: 10, padding: spacing.sm },
  bannerText: { color: colors.orange, fontSize: 13, fontWeight: '700' },
  caution: { backgroundColor: colors.amber, borderRadius: 12, padding: spacing.md, borderWidth: 1, borderColor: '#876943' },
  cautionText: { color: '#f2d3ad', fontSize: 14, lineHeight: 21 },
  cardTitle: { color: colors.ink, fontWeight: '700', fontSize: 16, marginBottom: 8 },
  step: { gap: spacing.sm },
  strong: { fontWeight: '700', color: colors.ink },
  checkRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1, borderColor: colors.line, marginTop: 2 },
  boxOn: { backgroundColor: colors.scarlet, borderColor: colors.scarlet },
  checkLabel: { color: colors.ink, flex: 1, lineHeight: 22 },
  group: { gap: spacing.sm },
  groupTitle: { color: colors.muted, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', fontSize: 12 },
  option: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: spacing.md,
    gap: 6
  },
  optionClear: { backgroundColor: '#2f3036', borderColor: '#93949e' },
  optionStop: { borderColor: '#965866' },
  optionLabel: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  optionHint: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.82 },
  error: { color: colors.danger, fontSize: 14 },
  legalRow: { flexDirection: 'row', gap: spacing.md }
});
