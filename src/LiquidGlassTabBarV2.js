import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const BAR_HEIGHT = 64;
const MAX_WIDTH = 360;

const ICON_PAIRS = [
  { active: 'calendar', inactive: 'calendar-outline' },
  { active: 'qr-code', inactive: 'qr-code-outline' },
  { active: 'person', inactive: 'person-outline' },
];

export default function LiquidGlassTabBar({ state, descriptors, navigation }) {
  const insets = useSafeAreaInsets();
  const label = (route) => {
    const { options } = descriptors[route.key];
    const raw = options.tabBarLabel ?? options.title ?? route.name;
    return typeof raw === 'string' ? raw : route.name;
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { paddingBottom: Math.max(insets.bottom, 12) }]}
    >
      <View style={styles.bar}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const pair = ICON_PAIRS[index] || { active: 'ellipse', inactive: 'ellipse-outline' };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              onPress={() => {
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!isFocused && !event.defaultPrevented) {
                  navigation.navigate(route.name);
                }
              }}
              style={({ pressed }) => [
                styles.cell,
                isFocused && styles.cellActive,
                pressed && !isFocused && styles.cellPressed,
              ]}
            >
              <Ionicons
                name={isFocused ? pair.active : pair.inactive}
                size={21}
                color={isFocused ? '#0f8f58' : '#73848d'}
              />
              <Text style={[styles.label, isFocused ? styles.labelOn : styles.labelOff]} numberOfLines={1}>
                {label(route)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  bar: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    height: BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 5,
    gap: 4,
    borderRadius: 999,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e4eee8',
    shadowColor: '#1f4b38',
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  cell: {
    flex: 1,
    height: '100%',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  cellActive: {
    backgroundColor: '#e8f8f0',
  },
  cellPressed: {
    backgroundColor: '#f3f7f5',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  labelOn: {
    color: '#0f8f58',
  },
  labelOff: {
    color: '#73848d',
  },
});
