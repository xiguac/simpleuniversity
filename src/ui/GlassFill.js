import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';

// 统一全端视觉以 Web 为标杆（纯白卡片 + 浅灰画布），避免 iOS / Android / Web 出现差异化渲染
export const nativeGlass = false;

export default function GlassFill() {
  return null;
}
