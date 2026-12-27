import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Card, Eyebrow, Muted, Screen, Title } from '../components/ui';
import { loadEngine } from '../engine/load';
import { currentResult, isUrgentResult, serviceNote } from '../engine/session';
import { useSession } from '../session-context';
import { colors, spacing } from '../theme';

export default function ResultScreen() {
  const { session, start, act, clear } = useSession();
  const [note, setNote] = useState({ complaint: '', began: '', model: '', codes: '' });
  const [copied, setCopied] = useState(false);
  const result = session ? currentResult(session) : null;
  const urgent = isUrgentResult(result);
  const summary = useMemo(() => (session && result ? serviceNote(session, note) : ''), [session, result, note]);

  if (!session || !result) {
    return (
      <Screen>
        <SafeAreaView style={styles.safe}>
          <View style={styles.content}>
            <Muted>No result is open.</Muted>
            <Button label="Start a check" onPress={() => { start(); router.replace('/check'); }} />
          </View>
        </SafeAreaView>
      </Screen>
    );
  }

  const engine = loadEngine();
  const legalFooter =
    result.outcome === 'emergency_exit'
      ? 'Get to safety. Call 911 if there is fire, smoke, or immediate danger. This app is not an emergency service.'
      : 'General guidance only. Not a diagnosis. Call a licensed HVAC pro for repair.';

  return (
    <Screen>
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          {session.mode === 'test' ? (
            <View style={styles.banner}>
              <Text style={styles.bannerText}>TEST SCENARIO · Do not use this hypothetical result as an equipment evaluation.</Text>
            </View>
          ) : null}

          <View style={[styles.heading, urgent && styles.headingUrgent]}>
            <Eyebrow>{result.tier}</Eyebrow>
            <Title>{result.title}</Title>
            {result.urgency ? <Text style={styles.urgency}>{result.urgency}</Text> : null}
            {result.explanation && !result.actionsFirst ? <Body style={styles.explain}>{result.explanation}</Body> : null}
          </View>

          {(result.script || []).map(line => (
            <Body key={line.text}>{line.text}</Body>
          ))}
          {(result.disposal || []).map(line => (
            <Body key={line.text}>{line.text}</Body>
          ))}

          {result.body
            ? String(result.body)
                .split('\n')
                .map(line => line.trim())
                .filter(Boolean)
                .map(line => <Body key={line}>{line}</Body>)
            : (result.actions || []).map(action => (
                <Body key={action}>• {action}</Body>
              ))}

          {result.explanation && result.actionsFirst ? <Body style={styles.explain}>{result.explanation}</Body> : null}
          {result.avoid ? (
            <Card>
              <Text style={styles.cardTitle}>What not to do</Text>
              <Body>{result.avoid}</Body>
            </Card>
          ) : null}
          {result.source ? <Muted>{result.source}</Muted> : null}
          {result.locked ? <Muted>{result.locked}</Muted> : null}

          {(result.exits || []).map(option => (
            <Pressable
              key={option.id}
              onPress={() => {
                const err = act({ kind: 'follow', choice: option.id });
                if (!err) router.replace('/check');
              }}
              style={styles.option}
            >
              <Text style={styles.optionLabel}>{option.label}</Text>
            </Pressable>
          ))}

          {(result.drainLinks || []).map(link => (
            <Button
              key={link.id}
              label={link.label}
              tone="secondary"
              onPress={() => {
                const err = act({ kind: 'drain', which: link.id });
                if (!err) router.replace('/check');
              }}
            />
          ))}

          {result.nextAction ? (
            <Button
              label={result.nextAction.label}
              onPress={() => {
                const err = act({ kind: 'next', node: result.nextAction!.next });
                if (!err) router.replace('/check');
              }}
            />
          ) : null}

          {result.continueTo ? (
            <Button
              label="Continue this check"
              tone="secondary"
              onPress={() => {
                const err = act({ kind: 'resume' });
                if (!err) router.replace('/check');
              }}
            />
          ) : null}

          {result.tier === 'Emergency' ? (
            session.mode === 'test' ? (
              <Muted>Test scenario only: do not place an emergency call for this hypothetical result.</Muted>
            ) : (
              <Button label="Call 911 from safety" tone="danger" onPress={() => Linking.openURL('tel:911')} />
            )
          ) : null}

          <Button
            label="Get help now"
            tone="stop"
            onPress={() => {
              act({ kind: 'stop' });
              router.replace('/check');
            }}
          />

          <Muted>{legalFooter}</Muted>

          <Card style={styles.noteCard}>
            <Text style={styles.cardTitle}>Your service-call note</Text>
            <Muted>Keep it brief for dispatch. Nothing below is a diagnosis.</Muted>
            <TextInput
              placeholder="Main complaint"
              placeholderTextColor={colors.muted}
              value={note.complaint}
              onChangeText={complaint => setNote(current => ({ ...current, complaint }))}
              style={styles.input}
            />
            <TextInput
              placeholder="When it began"
              placeholderTextColor={colors.muted}
              value={note.began}
              onChangeText={began => setNote(current => ({ ...current, began }))}
              style={styles.input}
            />
            <TextInput
              placeholder="Equipment model, only if already known"
              placeholderTextColor={colors.muted}
              value={note.model}
              onChangeText={model => setNote(current => ({ ...current, model }))}
              style={styles.input}
            />
            <TextInput
              placeholder="Code already showing"
              placeholderTextColor={colors.muted}
              value={note.codes}
              onChangeText={codes => setNote(current => ({ ...current, codes }))}
              style={styles.input}
            />
            <Text style={styles.note}>{summary}</Text>
            <Button
              label={copied ? 'Copied' : 'Copy note'}
              onPress={async () => {
                await Clipboard.setStringAsync(summary);
                setCopied(true);
              }}
            />
          </Card>

          {session.state.product === 'ts' && engine.tsTellPro ? (
            <Card>
              <Text style={styles.cardTitle}>What to tell the pro</Text>
              {engine.tsTellPro.map(item => (
                <Body key={item}>• {item}</Body>
              ))}
            </Card>
          ) : null}

          <Button
            label="Start a new check"
            tone="secondary"
            onPress={() => {
              clear();
              start();
              router.replace('/check');
            }}
          />
          <Pressable onPress={() => router.replace('/')}>
            <Text style={styles.link}>Back to home</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: 48 },
  heading: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    gap: spacing.sm
  },
  headingUrgent: { backgroundColor: colors.dangerBg, borderColor: '#ab6370' },
  urgency: { color: colors.ink, fontWeight: '700' },
  explain: { color: colors.muted },
  banner: { backgroundColor: colors.amber, borderRadius: 10, padding: spacing.sm },
  bannerText: { color: colors.orange, fontSize: 13, fontWeight: '700' },
  cardTitle: { color: colors.ink, fontWeight: '700', fontSize: 16, marginBottom: 8 },
  option: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: spacing.md, backgroundColor: colors.card },
  optionLabel: { color: colors.ink, fontWeight: '700' },
  noteCard: { gap: spacing.sm },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    color: colors.ink,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44
  },
  note: {
    color: colors.ink,
    fontFamily: 'Courier',
    fontSize: 12,
    lineHeight: 18,
    backgroundColor: colors.paper,
    padding: spacing.sm,
    borderRadius: 10
  },
  link: { color: colors.accent, fontWeight: '700', textAlign: 'center' }
});
