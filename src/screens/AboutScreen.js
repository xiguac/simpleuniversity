import React from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GlassFill, { nativeGlass } from '../ui/GlassFill';
import { APP_VERSION } from '../components/UpdateChecker';

const APP_LOGO = require('../../icon.png');
const GITHUB_URL = 'https://github.com/xiguac/simpleuniversity';
const FEEDBACK_EMAIL = '17.applets.mulch@icloud.com';

export default function AboutScreen() {
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: headerHeight + 36,
          paddingBottom: Math.max(insets.bottom, 24) + 24,
        },
      ]}
    >
      <View style={styles.brandBlock}>
        <View style={styles.logoWrap}>
          <Image source={APP_LOGO} style={styles.logo} resizeMode="cover" />
        </View>
        <Text style={styles.appName}>简校园</Text>
        <Text style={styles.versionText}>v{APP_VERSION}</Text>
      </View>

      <View style={styles.infoCard}>
        <GlassFill radius={20} />

        <TouchableOpacity
          style={styles.infoRow}
          activeOpacity={0.7}
          onPress={() => Linking.openURL(GITHUB_URL)}
        >
          <View style={[styles.rowIconBg, { backgroundColor: '#f2f0fa' }]}>
            <Ionicons name="logo-github" size={20} color="#7d6ee0" />
          </View>
          <View style={styles.rowTextWrap}>
            <Text style={styles.rowLabel}>GitHub 开源地址</Text>
            <Text style={styles.rowValue} numberOfLines={1} selectable>
              {GITHUB_URL}
            </Text>
          </View>
          <Ionicons name="open-outline" size={18} color="#b2c0c6" />
        </TouchableOpacity>

        <View style={styles.divider} />

        <TouchableOpacity
          style={styles.infoRow}
          activeOpacity={0.7}
          onPress={() => Linking.openURL(`mailto:${FEEDBACK_EMAIL}`)}
        >
          <View style={[styles.rowIconBg, { backgroundColor: '#e8f8f0' }]}>
            <Ionicons name="mail-outline" size={20} color="#0f8f58" />
          </View>
          <View style={styles.rowTextWrap}>
            <Text style={styles.rowLabel}>问题反馈邮箱</Text>
            <Text style={styles.rowValue} numberOfLines={1} selectable>
              {FEEDBACK_EMAIL}
            </Text>
          </View>
          <Ionicons name="open-outline" size={18} color="#b2c0c6" />
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f4f7f6',
  },
  content: {
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  brandBlock: {
    alignItems: 'center',
    marginBottom: 32,
  },
  logoWrap: {
    width: 92,
    height: 92,
    borderRadius: 24,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
    marginBottom: 16,
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  appName: {
    fontSize: 22,
    fontWeight: '700',
    color: '#20323a',
    marginBottom: 6,
  },
  versionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#73848d',
  },
  infoCard: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.45)' : '#ffffff',
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
  },
  rowIconBg: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  rowTextWrap: {
    flex: 1,
    minWidth: 0,
    marginRight: 10,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 3,
  },
  rowValue: {
    fontSize: 13,
    color: '#7f8c8d',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#e6ecef',
    marginLeft: 52,
  },
});
