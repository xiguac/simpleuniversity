import React, { useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';

export const APP_VERSION = '1.0.3';

const RELEASE_API = 'https://api.github.com/repos/xiguac/simpleuniversity/releases/latest';
const RELEASES_PAGE = 'https://github.com/xiguac/simpleuniversity/releases/latest';
const IGNORED_VERSION_KEY = 'su_ignored_update_version';

function normalizeVersion(raw) {
  return String(raw || '').trim().replace(/^v/i, '');
}

function compareSemver(a, b) {
  const pa = normalizeVersion(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function pickDownloadUrl(release) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  if (Platform.OS === 'android') {
    const apk = assets.find((a) => /\.apk$/i.test(a?.name || '') && a?.browser_download_url);
    if (apk) return apk.browser_download_url;
  }
  return release?.html_url || RELEASES_PAGE;
}

export default function UpdateChecker() {
  const [updateInfo, setUpdateInfo] = useState(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const resp = await fetch(RELEASE_API, {
          headers: { Accept: 'application/vnd.github+json' },
        });
        if (!resp.ok || !active) return;
        const release = await resp.json();
        const latestVersion = normalizeVersion(release?.tag_name || release?.name);
        if (!latestVersion || compareSemver(latestVersion, APP_VERSION) <= 0) {
          return;
        }
        const ignored = await AsyncStorage.getItem(IGNORED_VERSION_KEY);
        if (!active || normalizeVersion(ignored) === latestVersion) {
          return;
        }
        setUpdateInfo({
          version: latestVersion,
          title: release?.name || `v${latestVersion}`,
          notes: String(release?.body || '').trim() || '发现新版本，建议更新以获取最新功能与体验优化。',
          downloadUrl: pickDownloadUrl(release),
          releaseUrl: release?.html_url || RELEASES_PAGE,
        });
        setVisible(true);
      } catch (_) {
        // 检查更新失败静默忽略，不影响正常使用
      }
    }, 3500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  if (!visible || !updateInfo) return null;

  const handleIgnore = async () => {
    try {
      await AsyncStorage.setItem(IGNORED_VERSION_KEY, updateInfo.version);
    } catch (_) {}
    setVisible(false);
  };

  const handleDownload = () => {
    setVisible(false);
    Linking.openURL(updateInfo.downloadUrl || updateInfo.releaseUrl).catch(() => {});
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <Pressable style={styles.backdrop} onPress={() => setVisible(false)}>
        <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
          <View style={styles.iconCircle}>
            <Ionicons name="sparkles-outline" size={24} color="#0f8f58" />
          </View>
          <Text style={styles.title}>发现新版本</Text>
          <View style={styles.versionRow}>
            <Text style={styles.versionOld}>v{APP_VERSION}</Text>
            <Ionicons name="arrow-forward" size={14} color="#8c9ba5" />
            <View style={styles.versionNewBadge}>
              <Text style={styles.versionNew}>v{updateInfo.version}</Text>
            </View>
          </View>

          <ScrollView style={styles.notesScroll} contentContainerStyle={styles.notesContent}>
            <Text style={styles.notesText}>{updateInfo.notes}</Text>
          </ScrollView>

          <TouchableOpacity style={styles.primaryBtn} activeOpacity={0.85} onPress={handleDownload}>
            <Ionicons name="download-outline" size={17} color="#ffffff" />
            <Text style={styles.primaryBtnText}>前往下载</Text>
          </TouchableOpacity>

          <View style={styles.subActions}>
            <TouchableOpacity style={styles.subBtn} onPress={handleIgnore}>
              <Text style={styles.subBtnText}>忽略此版本</Text>
            </TouchableOpacity>
            <View style={styles.subDivider} />
            <TouchableOpacity style={styles.subBtn} onPress={() => setVisible(false)}>
              <Text style={styles.subBtnText}>稍后再说</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 28, 34, 0.42)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 12,
  },
  iconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#e8f8f0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 18, fontWeight: '800', color: '#2c3e50' },
  versionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, marginBottom: 14 },
  versionOld: { fontSize: 13, color: '#8c9ba5', fontWeight: '600' },
  versionNewBadge: {
    backgroundColor: '#e8f8f0',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  versionNew: { fontSize: 13, fontWeight: '700', color: '#0f8f58' },
  notesScroll: {
    width: '100%',
    maxHeight: 160,
    backgroundColor: '#f7f9fa',
    borderRadius: 14,
    marginBottom: 16,
  },
  notesContent: { padding: 12 },
  notesText: { fontSize: 13, color: '#4a5a64', lineHeight: 20 },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0f8f58',
    borderRadius: 14,
    paddingVertical: 13,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  subActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    width: '100%',
  },
  subBtn: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  subBtnText: { fontSize: 13, fontWeight: '600', color: '#7f8c8d' },
  subDivider: { width: 1, height: 14, backgroundColor: '#e5ecef' },
});
