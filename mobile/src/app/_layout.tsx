import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SessionProvider, useSession } from '../session-context';
import { colors } from '../theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function RootStack() {
  const { ready } = useSession();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.paper },
          headerTintColor: colors.ink,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.paper },
          headerShadowVisible: false
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Second Wrench' }} />
        <Stack.Screen name="check" options={{ title: 'Guided check', headerBackTitle: 'Home' }} />
        <Stack.Screen name="result" options={{ title: 'Next step', headerBackTitle: 'Check' }} />
        <Stack.Screen name="more" options={{ title: 'About & legal' }} />
        <Stack.Screen name="legal/[slug]" options={{ title: 'Second Wrench' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <RootStack />
    </SessionProvider>
  );
}
