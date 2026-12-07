import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Theme } from '../../constants/theme';

type Props = {
  label: string;
  onActivate: () => void;
  onRequestConfirmation: () => void;
};

const HOLD_MS = 2200;

export default function PanicSlider({ label, onActivate, onRequestConfirmation }: Props) {
  const [progress] = useState(() => new Animated.Value(0));
  const [holding, setHolding] = useState(false);
  const held = useRef(false);
  const activated = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        held.current = false;
        progress.stopAnimation();
        progress.setValue(0);
        setHolding(false);
      }
    });
    return () => {
      subscription.remove();
      progress.stopAnimation();
    };
  }, [progress]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Tap to review and confirm, or press and hold to start immediately"
      delayLongPress={HOLD_MS}
      onPressIn={() => {
        activated.current = false;
        held.current = true;
        setHolding(true);
        Animated.timing(progress, { toValue: 1, duration: HOLD_MS, useNativeDriver: false }).start();
      }}
      onPressOut={() => {
        held.current = false;
        setHolding(false);
        progress.stopAnimation();
        progress.setValue(0);
      }}
      onLongPress={() => {
        if (held.current && !activated.current) {
          activated.current = true;
          onActivate();
        }
      }}
      onPress={() => {
        if (!activated.current && (AppState.currentState === 'active' || AppState.currentState == null)) onRequestConfirmation();
      }}
      style={styles.track}
    >
      <Animated.View pointerEvents="none" style={[styles.fill, {
        width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
      }]} />
      <View style={styles.content}>
        <Ionicons name={holding ? 'time-outline' : 'alert-circle-outline'} size={24} color={Theme.colors.emergencyDark} />
        <Text style={styles.text}>{holding ? 'Keep holding…' : label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    minHeight: 60,
    borderRadius: Theme.radius.lg,
    backgroundColor: Theme.colors.emergencyBg,
    overflow: 'hidden',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.emergency,
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#F3C5BA',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  text: {
    flexShrink: 1,
    textAlign: 'center',
    fontWeight: '700',
    fontSize: 16,
    color: Theme.colors.emergencyDark,
  },
});
