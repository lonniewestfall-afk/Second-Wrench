import { Stack, useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Muted, Screen, Title } from '../../components/ui';
import { LEGAL_PAGES } from '../../content/legal';
import { colors, spacing } from '../../theme';

function mapHref(href: string): string | null {
  if (!href) return null;
  if (href.startsWith('#/')) return 'https://secondwrench.co/' + href;
  if (href.startsWith('mailto:') || href.startsWith('https://') || href.startsWith('http://')) return href;
  return null;
}

export default function LegalScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const page = LEGAL_PAGES[String(slug || '')];

  if (!page) {
    return (
      <Screen>
        <SafeAreaView style={styles.safe}>
          <Muted style={styles.pad}>That page is not in this app.</Muted>
        </SafeAreaView>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: page.title }} />
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          <Title>{page.title}</Title>
          {String(slug) === 'privacy' ? (
            <Muted>
              This app keeps check answers on the phone so the guide still works with no signal. It does not create an account. The privacy note below is the same public beta note as the website.
            </Muted>
          ) : null}
          {String(slug) === 'safety' ? (
            <Muted>
              These limits match the live site. Heat-pump outdoor units stay look-only, with no breaker reset. Never use a pressure washer on a condenser.
            </Muted>
          ) : null}
          {page.blocks.map((block, index) => {
            if (block.type === 'h1') return null;
            if (block.type === 'h2' || block.type === 'h3') {
              return (
                <Text key={index} style={block.type === 'h2' ? styles.h2 : styles.h3}>
                  {block.text}
                </Text>
              );
            }
            if (block.type === 'li') {
              return (
                <Body key={index} style={styles.li}>
                  • {block.text}
                </Body>
              );
            }
            if (block.type === 'link') {
              const href = mapHref(block.href || '');
              return (
                <Pressable key={index} onPress={() => href && Linking.openURL(href)}>
                  <Text style={styles.link}>{block.text}</Text>
                </Pressable>
              );
            }
            const mail = (block.links || []).find(link => link.href.startsWith('mailto:'));
            return (
              <Pressable
                key={index}
                disabled={!mail}
                onPress={() => mail && Linking.openURL(mail.href)}
              >
                <Body>{block.text}</Body>
              </Pressable>
            );
          })}
          <Pressable onPress={() => Linking.openURL(page.liveUrl)}>
            <Text style={styles.link}>Open this page on secondwrench.co</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  pad: { padding: spacing.lg },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: 48 },
  h2: { color: colors.ink, fontSize: 20, fontWeight: '700', marginTop: spacing.md },
  h3: { color: colors.ink, fontSize: 17, fontWeight: '700', marginTop: spacing.sm },
  li: { paddingLeft: 4 },
  link: { color: colors.accent, fontWeight: '700', marginTop: spacing.sm }
});
