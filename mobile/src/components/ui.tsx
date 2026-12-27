import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type TextProps,
  type ViewProps
} from 'react-native';
import { colors, spacing } from '../theme';

export function Screen({ children, style, ...rest }: ViewProps) {
  return (
    <View style={[styles.screen, style]} {...rest}>
      {children}
    </View>
  );
}

export function Title({ children, style, ...rest }: TextProps) {
  return (
    <Text style={[styles.title, style]} {...rest}>
      {children}
    </Text>
  );
}

export function Body({ children, style, ...rest }: TextProps) {
  return (
    <Text style={[styles.body, style]} {...rest}>
      {children}
    </Text>
  );
}

export function Muted({ children, style, ...rest }: TextProps) {
  return (
    <Text style={[styles.muted, style]} {...rest}>
      {children}
    </Text>
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function Button({
  label,
  tone = 'primary',
  style,
  ...rest
}: PressableProps & { label: string; tone?: 'primary' | 'secondary' | 'danger' | 'stop' }) {
  return (
    <Pressable
      accessibilityRole="button"
      style={state => [
        styles.button,
        tone === 'secondary' && styles.buttonSecondary,
        tone === 'danger' && styles.buttonDanger,
        tone === 'stop' && styles.buttonStop,
        state.pressed && styles.pressed,
        typeof style === 'function' ? style(state) : style
      ]}
      {...rest}
    >
      <Text
        style={[
          styles.buttonLabel,
          tone === 'secondary' && styles.buttonLabelSecondary
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Card({ children, style, ...rest }: ViewProps) {
  return (
    <View style={[styles.card, style]} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.paper
  },
  title: {
    color: colors.ink,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.4
  },
  body: {
    color: colors.ink,
    fontSize: 16,
    lineHeight: 24
  },
  muted: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21
  },
  eyebrow: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginBottom: spacing.sm
  },
  button: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: colors.scarlet,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12
  },
  buttonSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.line
  },
  buttonDanger: {
    backgroundColor: colors.stop
  },
  buttonStop: {
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: '#93606b'
  },
  buttonLabel: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '700'
  },
  buttonLabelSecondary: {
    color: colors.ink
  },
  pressed: {
    opacity: 0.82
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: spacing.md
  }
});
