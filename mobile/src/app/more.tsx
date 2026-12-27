import { Link } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Card, Muted, Screen, Title } from '../components/ui';
import { APP_CONFIG, LIVE_LINKS } from '../engine/config';
import { LEGAL_ORDER, LEGAL_PAGES } from '../content/legal';
import { colors, spacing } from '../theme';

export default function MoreScreen() {
  return (
    <Screen>
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          <Title>About & legal</Title>
          <Body style={styles.lead}>
            Second Wrench is free informational software from Second Wrench LLC. The same terms, privacy note, and safety limits as secondwrench.co apply.
          </Body>
          {LEGAL_ORDER.map(slug => (
            <Link key={slug} href={`/legal/${slug}`} asChild>
              <Pressable style={styles.row}>
                <Text style={styles.rowTitle}>{LEGAL_PAGES[slug].title}</Text>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            </Link>
          ))}
          <Card>
            <Text style={styles.cardTitle}>Live website copies</Text>
            <Muted>These pages match the public site. Open the website if you want the same notes in a browser.</Muted>
            <Pressable onPress={() => Linking.openURL(LIVE_LINKS.terms)}>
              <Text style={styles.link}>Terms on secondwrench.co</Text>
            </Pressable>
            <Pressable onPress={() => Linking.openURL(LIVE_LINKS.privacy)}>
              <Text style={styles.link}>Privacy on secondwrench.co</Text>
            </Pressable>
            <Pressable onPress={() => Linking.openURL(LIVE_LINKS.safety)}>
              <Text style={styles.link}>Safety on secondwrench.co</Text>
            </Pressable>
          </Card>
          <Card>
            <Text style={styles.cardTitle}>Contact</Text>
            <Body>Email {APP_CONFIG.contactEmail}. This address is not monitored for emergencies.</Body>
            <Pressable onPress={() => Linking.openURL('mailto:' + APP_CONFIG.contactEmail)}>
              <Text style={styles.link}>Write to support</Text>
            </Pressable>
          </Card>
          <Muted>
            Checks stay on this phone. The app does not send your answers unless you choose to email support. Content {APP_CONFIG.contentVersion}.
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
  row: {
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  rowTitle: { color: colors.ink, fontWeight: '700', fontSize: 16, flex: 1 },
  chevron: { color: colors.accent, fontSize: 22 },
  cardTitle: { color: colors.ink, fontWeight: '700', marginBottom: 8 },
  link: { color: colors.accent, fontWeight: '700', marginTop: 8 }
});
