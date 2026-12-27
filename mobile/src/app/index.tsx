import { Link, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Card, Eyebrow, Muted, Screen, Title } from '../components/ui';
import { APP_CONFIG } from '../engine/config';
import { useSession } from '../session-context';
import { colors, spacing } from '../theme';

const SYSTEMS = [
  { id: 'cooling_only_ac', label: 'Central AC' },
  { id: 'heat_pump', label: 'Heat pump' },
  { id: 'furnace', label: 'Furnace' },
  { id: 'ductless_mini_split', label: 'Mini-split' },
  { id: 'boiler', label: 'Boiler' },
  { id: 'water_heater', label: 'Water heater' },
  { id: 'thermostat_settings', label: 'Thermostat' },
  { id: 'water_source_geo', label: 'Geothermal' },
  { id: 'not_sure', label: 'Not sure' }
];

export default function HomeScreen() {
  const { session, start, clear } = useSession();
  const inProgress = !!(session && (session.history.length || session.state.node));

  function begin(pendingSystem = '', mode: 'real' | 'test' = 'real') {
    start(mode, pendingSystem);
    router.push('/check');
  }

  return (
    <Screen>
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          <Eyebrow>Second Wrench LLC · Home HVAC checks</Eyebrow>
          <Title>Find the next step for your system.</Title>
          <Body style={styles.lead}>
            A guided check for heating, cooling, thermostats, and hot water. Safety screens come first. The questions work offline.
          </Body>
          <Muted>Know what to check. Know when to stop. Know when to call.</Muted>

          {inProgress ? (
            <Card style={styles.resume}>
              <Text style={styles.resumeTitle}>A check is still open on this phone.</Text>
              <Muted>Answers stay on this device. Nothing is sent unless you email support.</Muted>
              <View style={styles.row}>
                <Button
                  label={session?.state.result ? 'Return to result' : 'Continue check'}
                  onPress={() => router.push(session?.state.result ? '/result' : '/check')}
                  style={styles.flex}
                />
                <Button label="Start over" tone="secondary" onPress={clear} style={styles.flex} />
              </View>
            </Card>
          ) : null}

          <Button label="Start the guided check" onPress={() => begin()} />
          <Muted style={styles.fine}>Free informational guidance. Not a licensed HVAC tech. Not a diagnosis. Not emergency help.</Muted>
          <Pressable onPress={() => begin('', 'test')}>
            <Text style={styles.link}>Just testing? Answer hypothetically.</Text>
          </Pressable>

          <Text style={styles.section}>Choose a system</Text>
          <Muted>A tile starts the same check. Safety screens still come first.</Muted>
          <View style={styles.grid}>
            {SYSTEMS.map(item => (
              <Pressable
                key={item.id}
                onPress={() => begin(item.id)}
                style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
              >
                <Text style={styles.tileLabel}>{item.label}</Text>
              </Pressable>
            ))}
          </View>

          <Card style={styles.how}>
            <Text style={styles.section}>How it works</Text>
            <Body>1. Safety screens first. Gas, CO, and electrical hazards stop the check.</Body>
            <Body>2. One question at a time. Only what you can already see.</Body>
            <Body>3. A next step, plus a short note for a service call.</Body>
          </Card>

          <Card>
            <Text style={styles.section}>Stop and call a technician</Text>
            <Body>
              Heat-pump outdoor units are look-only. This app does not tell you to reset a heat-pump breaker. Never use a pressure washer on a condenser. If you smell gas, see smoke, or hear a CO alarm, leave and call 911.
            </Body>
          </Card>

          <View style={styles.legalRow}>
            <Link href="/legal/safety" style={styles.link}>Safety & scope</Link>
            <Link href="/legal/terms" style={styles.link}>Terms</Link>
            <Link href="/legal/privacy" style={styles.link}>Privacy</Link>
            <Link href="/more" style={styles.link}>More</Link>
          </View>
          <Muted>
            {APP_CONFIG.contactEmail} · Content {APP_CONFIG.contentVersion} · Not a review by a licensed HVAC professional or an attorney.
          </Muted>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: 48 },
  lead: { color: colors.muted },
  resume: { gap: spacing.sm },
  resumeTitle: { color: colors.ink, fontWeight: '700', fontSize: 16 },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  fine: { marginTop: -4 },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  section: { color: colors.ink, fontSize: 18, fontWeight: '700', marginTop: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    width: '31%',
    minHeight: 72,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm
  },
  tileLabel: { color: colors.ink, fontWeight: '700', textAlign: 'center' },
  pressed: { opacity: 0.8 },
  how: { gap: spacing.sm },
  legalRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm }
});
