import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import Animated, { FadeIn, LinearTransition, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useAuth } from '../context/AuthContext';
import GlassFill, { nativeGlass } from '../ui/GlassFill';
import {
  buildUserQrPlain,
  desEncrypt,
  fetchCanSignList,
  fetchServerTimeSeconds,
  isQrFresh,
  parseQrPayload,
  QR_TTL_SECONDS,
  staffSign,
} from '../api/puExtra';
import {
  loadUserBookData,
  saveUserGroups,
  buildExportPayload,
  mergeUserBook,
  normalizeUser,
  parseUserBookJson,
  removeUserFromBook,
} from '../utils/userBook';

const SECTION_LAYOUT = LinearTransition.duration(180);
const SECTION_ENTER = FadeIn.duration(140);

const MODES = [
  { key: 'in', label: '签到' },
  { key: 'out', label: '签退' },
];

function fmtActivity(item) {
  const start = item.startTime ? String(item.startTime).substring(5, 16) : '';
  const end = item.endTime ? String(item.endTime).substring(5, 16) : '';
  return start && end ? `${start} ~ ${end}` : start || end || '时间待定';
}

export default function StaffSignScreen() {
  const insets = useSafeAreaInsets();
  const { authFetchJson } = useAuth();

  const [currentUser, setCurrentUser] = useState(null);
  const [token, setToken] = useState('');
  const [sid, setSid] = useState('');

  const [activities, setActivities] = useState([]);
  const [activityId, setActivityId] = useState(null);
  const [activityPicker, setActivityPicker] = useState(false);
  const [loadingActivities, setLoadingActivities] = useState(true);

  const [mode, setMode] = useState('in');
  const [book, setBook] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [groupPicker, setGroupPicker] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState(null);
  const [groupName, setGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState(() => new Set());
  const [savingGroup, setSavingGroup] = useState(false);
  const [bookExpanded, setBookExpanded] = useState(true);
  const [exportText, setExportText] = useState('');
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState('');
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [batchProgress, setBatchProgress] = useState(null);
  const [batchResults, setBatchResults] = useState(null);
  const [bookExportText, setBookExportText] = useState('');
  const [bookCopied, setBookCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const scanLockRef = useRef(false);
  const submitLockRef = useRef(false);

  const [qrUser, setQrUser] = useState(null);
  const [qrValue, setQrValue] = useState('');
  const [qrLeft, setQrLeft] = useState(QR_TTL_SECONDS);

  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const tokenRef = useRef('');
  const sidRef = useRef('');

  const selectedActivity = useMemo(
    () => activities.find((item) => String(item.id) === String(activityId)) || null,
    [activities, activityId]
  );
  const filteredBook = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const members = selectedGroup === null ? null : new Set(groups.find((group) => group.name === selectedGroup)?.userIds || []);
    return book.filter((user) => (!members || members.has(user.id)) && (!keyword || [user.realname, user.username, user.id].some((value) => value.toLowerCase().includes(keyword))));
  }, [book, query, groups, selectedGroup]);

  const chooseGroup = (group) => {
    if (busy) return;
    setSelectedGroup(group?.name ?? null);
    setSelectedIds(new Set(group ? book.filter((user) => group.userIds.includes(user.id)).map((user) => user.id) : []));
    setBatchMode(!!group);
    setBookExpanded(true);
    setQuery('');
    setGroupPicker(false);
  };

  const toggleUser = (user) => {
    if (busy) return;
    if (!batchMode) {
      setQrUser(user);
      return;
    }
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(user.id)) next.delete(user.id);
      else next.add(user.id);
      return next;
    });
  };

  const runBatch = async (users, signMode, selectedActivityId) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setBusy(true);
    const results = [];
    setBatchProgress({ done: 0, total: users.length });
    try {
      for (const user of users) {
        try {
          const json = await staffSign(authFetchJson, tokenRef.current, sidRef.current, {
            activityId: selectedActivityId, mid: user.id, mode: signMode,
          });
          results.push({ user, success: json?.code === 0, message: json?.code === 0 ? '' : json?.message || json?.msg || '服务端未返回错误原因' });
        } catch (error) {
          results.push({ user, success: false, message: error.message || '网络请求失败' });
        }
        setBatchProgress({ done: results.length, total: users.length });
      }
      setBatchResults({ mode: signMode, results });
    } finally {
      submitLockRef.current = false;
      setBusy(false);
      setBatchProgress(null);
    }
  };

  const confirmBatch = () => {
    const users = book.filter((user) => selectedIds.has(user.id));
    if (!users.length || busy) return;
    if (!selectedActivity) {
      Alert.alert('提示', '请先选择活动');
      return;
    }
    const signMode = mode;
    const selectedActivityId = activityId;
    Alert.alert(`确认批量${signMode === 'out' ? '签退' : '签到'}`, `${selectedActivity.name}\n${selectedGroup === null ? '' : `分组：${selectedGroup}\n`}共 ${users.length} 位用户，失败后继续处理下一位。`, [
      { text: '取消', style: 'cancel' },
      { text: '开始处理', onPress: () => runBatch(users, signMode, selectedActivityId) },
    ]);
  };

  // 读取本地账号
  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('user_data');
        if (!saved) return;
        const parsed = JSON.parse(saved);
        const user = normalizeUser(parsed);
        setCurrentUser(user);
        const tk = parsed?.token || '';
        const schoolId = parsed?.baseUserInfo?.sid ?? '';
        setToken(tk);
        setSid(schoolId);
        tokenRef.current = tk;
        sidRef.current = schoolId;
      } catch (error) {
        setLoadingActivities(false);
        Alert.alert('读取账号失败', error.message);
      }
    })();
  }, []);

  // 用户库
  useEffect(() => {
    loadUserBookData().then(({ users, groups: savedGroups }) => { setBook(users); setGroups(savedGroups); }).catch((error) => Alert.alert('读取用户库失败', error.message));
  }, []);

  // 可签到活动
  useEffect(() => {
    if (!token || !sid) return;
    (async () => {
      setLoadingActivities(true);
      try {
        const list = await fetchCanSignList(authFetchJson, token, sid);
        setActivities(list);
        if (list.length > 0) setActivityId(list[0].id);
      } catch (error) {
        if (error.code !== 'AUTH_EXPIRED') {
          Alert.alert('提示', error.message || '获取可签到活动失败');
        }
      } finally {
        setLoadingActivities(false);
      }
    })();
  }, [token, sid, authFetchJson]);

  // 二维码倒计时：每 10 秒重新取服务器时间
  useEffect(() => {
    if (!qrUser) return undefined;
    let cancelled = false;
    let left = QR_TTL_SECONDS;
    setQrValue('');
    const refresh = async () => {
      try {
        const ts = await fetchServerTimeSeconds(authFetchJson, tokenRef.current, sidRef.current);
        if (!cancelled) {
          setQrValue(desEncrypt(buildUserQrPlain(qrUser.id, ts, qrUser.username)));
          left = QR_TTL_SECONDS;
          setQrLeft(left);
        }
      } catch (error) {
        if (!cancelled && error.code !== 'AUTH_EXPIRED') Alert.alert('身份码刷新失败', error.message);
      }
    };
    refresh();
    const timer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        left = QR_TTL_SECONDS;
        refresh();
      }
      if (!cancelled) setQrLeft(left);
    }, 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [qrUser, authFetchJson]);

  const submitSign = useCallback(
    async ({ mid, signMode, label }) => {
      if (submitLockRef.current) return;
      if (!activityId) {
        Alert.alert('提示', '请先选择活动');
        return;
      }
      submitLockRef.current = true;
      setBusy(true);
      try {
        const json = await staffSign(authFetchJson, tokenRef.current, sidRef.current, {
          activityId,
          mid,
          mode: signMode,
        });
        if (json?.code === 0) {
          Alert.alert(
            signMode === 'out' ? '签退成功' : '签到成功',
            `${label || mid} 已完成${signMode === 'out' ? '签退' : '签到'}`
          );
        } else {
          Alert.alert('操作失败', json?.message || json?.msg || '请稍后重试');
        }
      } catch (error) {
        if (error.code !== 'AUTH_EXPIRED') {
          Alert.alert('操作失败', error?.message || '网络请求失败');
        }
      } finally {
        submitLockRef.current = false;
        setBusy(false);
      }
    },
    [activityId, authFetchJson]
  );

  const handleScannedText = useCallback(
    async (text) => {
      const parsed = parseQrPayload(text);
      if (!parsed) {
        Alert.alert('无法识别', '这不是有效的 PU 身份码');
        return;
      }
      if (parsed.kind !== 'user') {
        Alert.alert('暂不支持', '当前仅支持用户身份码，活动码请在活动详情中签到');
        return;
      }

      const serverTs = await fetchServerTimeSeconds(authFetchJson, tokenRef.current, sidRef.current);
      if (!isQrFresh(parsed.timestamp, serverTs)) {
        Alert.alert('二维码已失效', '请让对方刷新身份码后再试');
        return;
      }

      const who = parsed.username ? `学号 ${parsed.username}` : `ID ${parsed.id}`;
      const action = mode === 'out' ? '签退' : '签到';
      Alert.alert(`确认${action}`, `识别到 ${who}\n确定要${action}吗？`, [
        { text: '取消', style: 'cancel' },
        {
          text: `确认${action}`,
          onPress: () => submitSign({ mid: parsed.id, signMode: mode, label: who }),
        },
      ]);
    },
    [authFetchJson, mode, submitSign]
  );

  const handleBarcode = useCallback(
    ({ data }) => {
      if (scanLockRef.current) return;
      scanLockRef.current = true;
      setScanning(false);
      handleScannedText(data).catch((error) => {
        if (error.code !== 'AUTH_EXPIRED') Alert.alert('识别失败', error.message);
      }).finally(() => {
        setTimeout(() => {
          scanLockRef.current = false;
        }, 800);
      });
    },
    [handleScannedText]
  );

  const openScanner = useCallback(async () => {
    if (Platform.OS === 'web' && (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia)) {
      Alert.alert('无法调用摄像头', '请在 HTTPS 环境下使用支持摄像头的浏览器');
      return;
    }
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res?.granted) {
        Alert.alert('没有相机权限', Platform.OS === 'web' ? '请在浏览器地址栏中允许访问摄像头' : '请在系统设置中允许简校园使用相机');
        return;
      }
    }
    scanLockRef.current = false;
    setScanning(true);
  }, [permission, requestPermission]);

  const pickFromGallery = useCallback(async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('没有相册权限', '请在系统设置中允许简校园访问相册');
          return;
        }
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
      });
      if (res.canceled || !res.assets?.length) return;
      if (Platform.OS === 'web') {
        if (typeof window === 'undefined' || !('BarcodeDetector' in window)) {
          Alert.alert('提示', '当前浏览器不支持从图片识别二维码，请使用摄像头扫码');
          return;
        }
        const blob = await (await fetch(res.assets[0].uri)).blob();
        const bitmap = await createImageBitmap(blob);
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const codes = await detector.detect(bitmap);
        if (!codes?.length || !codes[0]?.rawValue) {
          Alert.alert('未识别到二维码', '请选择清晰的身份码截图');
          return;
        }
        await handleScannedText(codes[0].rawValue);
        return;
      }
      const results = await scanFromURLAsync(res.assets[0].uri, ['qr']);
      if (!results?.length) {
        Alert.alert('未识别到二维码', '请选择清晰的身份码截图');
        return;
      }
      await handleScannedText(results[0].data);
    } catch (error) {
      Alert.alert('识别失败', error?.message || '请稍后重试');
    }
  }, [handleScannedText]);

  const confirmImport = useCallback(({ users, groups: importedGroups }) => {
    const names = users.map((user) => user.realname || user.username || `UID ${user.id}`).join('、');
    Alert.alert('确认导入用户', `${users.length ? `是否为用户 ${names}？` : '是否导入这些空分组？'}\n确认后保存到本地用户库（含 ${importedGroups.length} 个分组）。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '确认导入',
        onPress: async () => {
          try {
            const merged = await mergeUserBook(users, importedGroups);
            setGroups((await loadUserBookData()).groups);
            setBook(merged);
            setBookExpanded(true);
            setPasteOpen(false);
            setPasteText('');
            Alert.alert('导入成功', `已保存 ${users.length} 个用户`);
          } catch (error) {
            Alert.alert('导入失败', error.message);
          }
        },
      },
    ]);
  }, []);

  const handlePasteImport = useCallback(async () => {
    try {
      const users = parseUserBookJson(pasteText);
      confirmImport(users);
    } catch (error) {
      Alert.alert('导入失败', error?.message || 'JSON 格式不正确');
    }
  }, [pasteText, confirmImport]);

  const handleClipboardImport = useCallback(async () => {
    try {
      const text = await Clipboard.getStringAsync();
      let users;
      try {
        users = parseUserBookJson(text);
      } catch (error) {
        setPasteText('');
        setPasteOpen(true);
        return;
      }
      confirmImport(users);
    } catch (error) {
      console.warn('读取剪贴板失败，改为手动粘贴', error);
      setPasteText('');
      setPasteOpen(true);
    }
  }, [confirmImport]);

  const handleAddSelf = useCallback(async () => {
    if (!currentUser) return;
    try {
      const merged = await mergeUserBook([currentUser]);
      setBook(merged);
      Alert.alert('已加入', `${currentUser.realname || currentUser.username} 已加入用户库`);
    } catch (error) {
      Alert.alert('保存失败', error.message);
    }
  }, [currentUser]);

  const handleRemove = useCallback((user) => {
    Alert.alert('移除用户', `确定从用户库移除 ${user.realname || user.username || user.id}？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '移除',
        style: 'destructive',
        onPress: async () => {
          try {
            const next = await removeUserFromBook(user.id);
            setBook(next);
            setGroups((await loadUserBookData()).groups);
            setSelectedIds((previous) => {
              const selected = new Set(previous);
              selected.delete(user.id);
              return selected;
            });
          } catch (error) {
            Alert.alert('移除失败', error.message);
          }
        },
      },
    ]);
  }, []);

  const openGroupEditor = (group = null) => {
    setEditingGroup(group ? group.name : '');
    setGroupName(group?.name || '');
    setGroupMembers(new Set(group?.userIds || []));
  };

  const persistGroups = async (next) => {
    setSavingGroup(true);
    try {
      setGroups(await saveUserGroups(next));
      if (selectedGroup !== null && !next.some((group) => group.name === selectedGroup)) {
        setSelectedGroup(null);
        setSelectedIds(new Set());
        setBatchMode(false);
      }
      setEditingGroup(null);
      return true;
    } catch (error) {
      Alert.alert('保存分组失败', error.message);
    } finally {
      setSavingGroup(false);
    }
  };

  const handleSaveGroup = () => {
    const name = groupName.trim();
    if (!name) { Alert.alert('提示', '请输入分组名称'); return; }
    if (groups.some((group) => group.name === name && group.name !== editingGroup)) {
      Alert.alert('提示', '分组名称已存在');
      return;
    }
    const group = { name, userIds: Array.from(groupMembers) };
    return persistGroups(editingGroup === '' ? [...groups, group] : groups.map((item) => item.name === editingGroup ? group : item)).then((saved) => {
      if (saved && selectedGroup === editingGroup) {
        setSelectedGroup(name);
        setSelectedIds(new Set(group.userIds));
        setBatchMode(true);
      }
    });
  };

  const handleDeleteGroup = (group) => {
    Alert.alert('删除分组', `确定删除「${group.name}」？组内用户会保留在用户库中。`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => persistGroups(groups.filter((item) => item.name !== group.name)) },
    ]);
  };

  const handleExport = useCallback(() => {
    if (!currentUser) return;
    setExportText(JSON.stringify(buildExportPayload([currentUser]), null, 2));
    setCopied(false);
  }, [currentUser]);

  const handleCopy = useCallback(async () => {
    try {
      const saved = await Clipboard.setStringAsync(exportText);
      if (!saved) throw new Error('剪贴板写入失败，请重试');
      setCopied(true);
    } catch (error) {
      Alert.alert('复制失败', error.message);
    }
  }, [exportText]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 活动 + 模式 */}
        <View style={styles.card}>
          <GlassFill radius={18} />
          <Text style={styles.cardTitle}>签到/签退</Text>

          <TouchableOpacity
            style={styles.selector}
            activeOpacity={0.7}
            onPress={() => setActivityPicker(true)}
            disabled={busy}
          >
            <View style={styles.selectorLeft}>
              <Ionicons name="calendar-outline" size={18} color="#2ecc71" />
              <View style={{ marginLeft: 10, flex: 1 }}>
                <Text style={styles.selectorLabel}>选择活动</Text>
                <Text style={styles.selectorValue} numberOfLines={1}>
                  {selectedActivity ? selectedActivity.name : loadingActivities ? '加载中…' : '请选择活动'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#b2c0c6" />
          </TouchableOpacity>

          <View style={styles.modeRow}>
            {MODES.map((item) => {
              const active = item.key === mode;
              return (
                <TouchableOpacity
                  key={item.key}
                  style={[styles.modeBtn, active && styles.modeBtnActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  onPress={() => setMode(item.key)}
                  disabled={busy}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modeText, active && styles.modeTextActive]}>{item.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.primaryBtn} onPress={openScanner} disabled={busy} activeOpacity={0.85}>
              <Ionicons name="qr-code-outline" size={20} color="white" />
              <Text style={styles.primaryBtnText}>扫码{ mode === 'out' ? '签退' : '签到'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryBtn} onPress={pickFromGallery} disabled={busy} activeOpacity={0.85}>
              <Ionicons name="image-outline" size={20} color="#2ecc71" />
              <Text style={styles.secondaryBtnText}>从相册选择</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.hint}>
            身份码有效期 10 秒，请使用对方当前展示的二维码。
          </Text>
        </View>

        {/* 个人信息 */}
        <Animated.View layout={Platform.OS === 'ios' ? SECTION_LAYOUT : undefined} style={styles.card}>
          <GlassFill radius={18} />
          <Text style={styles.cardTitle}>导出我的信息</Text>
          <Text style={styles.hint}>复制个人信息，发给签到方导入用户库。</Text>
          <TouchableOpacity style={[styles.secondaryBtn, styles.exportButton]} onPress={handleExport} disabled={!currentUser} activeOpacity={0.8}>
            <Ionicons name="code-slash-outline" size={18} color="#0f8f58" />
            <Text style={styles.secondaryBtnText}>{exportText ? '重新生成 JSON' : '生成我的 JSON'}</Text>
          </TouchableOpacity>
          {exportText ? (
            <Animated.View entering={SECTION_ENTER}>
              <ScrollView style={styles.codeBox} nestedScrollEnabled>
                <Text selectable style={styles.codeText}>{exportText}</Text>
              </ScrollView>
              <TouchableOpacity style={[styles.primaryBtn, styles.exportButton]} onPress={handleCopy} activeOpacity={0.8}>
                <Ionicons name={copied ? 'checkmark-outline' : 'copy-outline'} size={18} color="white" />
                <Text style={styles.primaryBtnText}>{copied ? '已复制到剪贴板' : '复制 JSON'}</Text>
              </TouchableOpacity>
            </Animated.View>
          ) : null}
        </Animated.View>

        {/* 用户库 */}
        <View style={styles.card}>
          <GlassFill radius={18} />
          <View style={styles.bookHeader}>
            <TouchableOpacity
              style={styles.bookToggle}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ expanded: bookExpanded }}
              onPress={() => setBookExpanded((value) => !value)}
            >
              <Text style={styles.cardTitle}>用户库 · {book.length}</Text>
              <Ionicons name={bookExpanded ? 'chevron-up' : 'chevron-down'} size={18} color="#92a2a9" />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.smallBtn, batchMode && styles.smallBtnActive]}
              disabled={busy}
              onPress={() => {
                setBookExpanded(true);
                setBatchMode((value) => {
                  const next = !value;
                  if (!next) setSelectedIds(new Set());
                  return next;
                });
              }}
            >
              <Text style={[styles.smallBtnText, batchMode && styles.smallBtnTextActive]}>
                {batchMode ? '退出多选' : '批量选择'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.importRow}>
            <TouchableOpacity style={styles.importBtn} onPress={handleClipboardImport} disabled={busy} activeOpacity={0.8}>
              <Ionicons name="clipboard-outline" size={16} color="#2ecc71" />
              <Text style={styles.importText}>导入用户</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.importBtn, (!book.length && !groups.length) && { opacity: 0.5 }]}
              disabled={(!book.length && !groups.length) || busy}
              onPress={() => {
                setBookExportText(JSON.stringify(buildExportPayload(book, groups), null, 2));
                setBookCopied(false);
              }}
              activeOpacity={0.8}
            >
              <Ionicons name="share-outline" size={16} color="#2ecc71" />
              <Text style={styles.importText}>导出用户库</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.importBtn}
              disabled={busy}
              onPress={() => { setEditingGroup(null); setGroupsOpen(true); }}
              activeOpacity={0.8}
            >
              <Ionicons name="folder-outline" size={16} color="#2ecc71" />
              <Text style={styles.importText}>管理分组</Text>
            </TouchableOpacity>
          </View>

          {bookExpanded ? (
            <View style={styles.bookSection}>
              {groups.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.groupFilterRow}>
                  <Pressable
                    style={[styles.groupChip, selectedGroup === null && styles.groupChipActive]}
                    onPress={() => setSelectedGroup(null)}
                  >
                    <Text style={[styles.groupChipText, selectedGroup === null && styles.groupChipTextActive]}>
                      全部 ({book.length})
                    </Text>
                  </Pressable>
                  {groups.map((group) => {
                    const active = selectedGroup === group.name;
                    const count = book.filter((u) => group.userIds.includes(u.id)).length;
                    return (
                      <Pressable
                        key={group.name}
                        style={[styles.groupChip, active && styles.groupChipActive]}
                        onPress={() => setSelectedGroup(active ? null : group.name)}
                      >
                        <Text style={[styles.groupChipText, active && styles.groupChipTextActive]}>
                          {group.name} ({count})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <View style={styles.bookSearch}>
                <Ionicons name="search-outline" size={18} color="#92a2a9" />
                <TextInput
                  style={styles.bookSearchInput}
                  value={query}
                  onChangeText={setQuery}
                  placeholder="搜索姓名、学号或 UID"
                  placeholderTextColor="#92a2a9"
                  autoCorrect={false}
                  autoCapitalize="none"
                />
                {query ? (
                  <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color="#92a2a9" />
                  </TouchableOpacity>
                ) : null}
              </View>

              {batchMode ? (
                <View style={styles.batchBar}>
                  <View style={styles.batchLeftActions}>
                    <TouchableOpacity
                      style={styles.textButton}
                      disabled={busy || !filteredBook.length}
                      onPress={() => setSelectedIds((previous) => {
                        const next = new Set(previous);
                        const allSelected = filteredBook.every((user) => next.has(user.id));
                        filteredBook.forEach((user) => {
                          if (allSelected) next.delete(user.id);
                          else next.add(user.id);
                        });
                        return next;
                      })}
                    >
                      <Text style={styles.smallBtnText}>
                        {filteredBook.length && filteredBook.every((u) => selectedIds.has(u.id)) ? '取消全选' : '全选当前'}
                      </Text>
                    </TouchableOpacity>
                    {selectedIds.size > 0 ? (
                      <TouchableOpacity style={styles.textButton} onPress={() => setSelectedIds(new Set())}>
                        <Text style={[styles.smallBtnText, { color: '#92a2a9' }]}>清空</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  <Text style={styles.selectionCount}>已选 {selectedIds.size} 人</Text>
                </View>
              ) : null}

              {currentUser && !book.some((u) => String(u.id) === String(currentUser.id)) ? (
                <TouchableOpacity style={styles.selfRow} onPress={handleAddSelf} disabled={busy} activeOpacity={0.8}>
                  <Ionicons name="person-add-outline" size={16} color="#e67e22" />
                  <Text style={styles.selfText}>将当前账号加入用户库</Text>
                </TouchableOpacity>
              ) : null}

              {book.length === 0 ? (
                <Text style={styles.emptyText}>让对方复制个人信息 JSON，点击「导入用户」保存到这里。</Text>
              ) : filteredBook.length === 0 ? (
                <Text style={styles.emptyText}>
                  {selectedGroup !== null && !query.trim() ? '该分组暂无成员，可在「管理分组」中添加。' : '没有找到匹配的用户'}
                </Text>
              ) : (
                filteredBook.map((user) => {
                  const isSelected = selectedIds.has(user.id);
                  const userGroups = groups.filter((group) => group.userIds.includes(user.id));
                  const displayName = user.realname || user.username || `UID ${user.id}`;
                  return (
                    <View key={user.id} style={[styles.userRow, batchMode && isSelected && styles.userRowSelected]}>
                      <TouchableOpacity style={styles.userMain} onPress={() => toggleUser(user)} disabled={busy} activeOpacity={0.7}>
                        {batchMode ? (
                          <Ionicons
                            name={isSelected ? 'checkbox' : 'square-outline'}
                            size={22}
                            color={isSelected ? '#2ecc71' : '#b2c0c6'}
                            style={{ marginRight: 10 }}
                          />
                        ) : null}
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>{(user.realname || user.username || '?').slice(0, 1)}</Text>
                        </View>
                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <Text style={styles.userName} numberOfLines={1}>{user.realname || '未填写姓名'}</Text>
                          <Text style={styles.userSub} numberOfLines={1}>
                            {user.username ? `学号 ${user.username} · ` : ''}UID {user.id}
                          </Text>
                          {userGroups.length > 0 ? (
                            <View style={styles.tags}>
                              {userGroups.map((group) => (
                                <Text key={group.name} style={styles.tag}>{group.name}</Text>
                              ))}
                            </View>
                          ) : null}
                        </View>
                      </TouchableOpacity>

                      {!batchMode ? (
                        <View style={styles.userActions}>
                          <TouchableOpacity
                            style={styles.quickSignBtn}
                            disabled={busy}
                            onPress={() => {
                              const action = mode === 'out' ? '签退' : '签到';
                              Alert.alert(`确认${action}`, `确定为 ${displayName} ${action}吗？`, [
                                { text: '取消', style: 'cancel' },
                                { text: `确认${action}`, onPress: () => submitSign({ mid: user.id, signMode: mode, label: displayName }) },
                              ]);
                            }}
                            activeOpacity={0.8}
                          >
                            <Text style={styles.quickSignText}>{mode === 'out' ? '签退' : '签到'}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.iconBtn} onPress={() => setQrUser(user)} disabled={busy} accessibilityLabel="查看身份码">
                            <Ionicons name="qr-code-outline" size={18} color="#2ecc71" />
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.iconBtn} onPress={() => handleRemove(user)} disabled={busy} accessibilityLabel="移除用户">
                            <Ionicons name="trash-outline" size={17} color="#e74c3c" />
                          </TouchableOpacity>
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}

              {batchMode ? (
                <TouchableOpacity
                  style={[styles.primaryBtn, styles.exportButton, (!selectedIds.size || busy) && { opacity: 0.5 }]}
                  disabled={!selectedIds.size || busy}
                  onPress={confirmBatch}
                  activeOpacity={0.8}
                >
                  {busy ? <ActivityIndicator color="white" /> : null}
                  <Text style={styles.primaryBtnText}>
                    {batchProgress ? `处理中 ${batchProgress.done}/${batchProgress.total}` : `批量${mode === 'out' ? '签退' : '签到'} · ${selectedIds.size} 人`}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </View>

        <Text style={styles.footerHint}>批量处理遇到失败会继续，完成后显示成功用户和失败原因。</Text>
      </ScrollView>

      <Modal visible={groupsOpen} transparent animationType="fade" onRequestClose={() => { if (!savingGroup) setGroupsOpen(false); }}>
        <KeyboardAvoidingView style={[styles.modalMask, { paddingBottom: Math.max(insets.bottom, 12) }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{editingGroup === null ? '管理分组' : editingGroup === '' ? '新增分组' : '编辑分组'}</Text>
            {editingGroup === null ? <>
              <TouchableOpacity style={[styles.importBtn, { flex: 0 }]} disabled={savingGroup} onPress={() => openGroupEditor()}><Ionicons name="add" size={20} color="#0f8f58" /><Text style={styles.importText}>新增分组</Text></TouchableOpacity>
              <ScrollView style={{ maxHeight: 360 }}>
                {!groups.length ? <Text style={styles.emptyText}>还没有分组，新增后可勾选用户库成员。</Text> : null}
                {groups.map((group) => <View key={group.name} style={styles.userRow}>
                  <TouchableOpacity style={styles.userMain} disabled={savingGroup} onPress={() => openGroupEditor(group)}>
                    <View style={{ flex: 1 }}><Text style={styles.userName}>{group.name}</Text><Text style={styles.userSub}>{group.userIds.length} 位成员 · 点击编辑</Text></View>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.removeBtn} accessibilityLabel={`删除分组 ${group.name}`} disabled={savingGroup} onPress={() => handleDeleteGroup(group)}><Ionicons name="trash-outline" size={18} color="#e74c3c" /></TouchableOpacity>
                </View>)}
              </ScrollView>
            </> : <>
              <TextInput style={[styles.bookSearch, { paddingVertical: 13, color: '#20323a' }]} value={groupName} onChangeText={setGroupName} editable={!savingGroup} placeholder="分组名称" accessibilityLabel="分组名称" />
              <Text style={styles.hint}>选择成员 · 已选 {groupMembers.size} 人（用户可属于多个分组）</Text>
              <ScrollView style={{ maxHeight: 300 }} keyboardShouldPersistTaps="handled">
                {!book.length ? <Text style={styles.emptyText}>请先将用户导入用户库</Text> : null}
                {book.map((user) => <TouchableOpacity key={user.id} style={styles.userRow} disabled={savingGroup} accessibilityRole="checkbox" accessibilityState={{ checked: groupMembers.has(user.id) }} onPress={() => setGroupMembers((previous) => {
                  const next = new Set(previous);
                  if (next.has(user.id)) next.delete(user.id); else next.add(user.id);
                  return next;
                })}>
                  <Ionicons name={groupMembers.has(user.id) ? 'checkbox' : 'square-outline'} size={22} color="#0f8f58" />
                  <View style={{ flex: 1, marginLeft: 12 }}><Text style={styles.userName}>{user.realname || user.username || user.id}</Text><Text style={styles.userSub}>学号 {user.username || '未填写'}</Text><Text style={styles.userSub}>UID {user.id}</Text></View>
                </TouchableOpacity>)}
              </ScrollView>
              <TouchableOpacity style={[styles.primaryBtn, styles.exportButton]} disabled={savingGroup} onPress={handleSaveGroup}><Text style={styles.primaryBtnText}>{savingGroup ? '保存中…' : '保存分组'}</Text></TouchableOpacity>
            </>}
            <TouchableOpacity style={styles.closeBtn} disabled={savingGroup} onPress={() => editingGroup === null ? setGroupsOpen(false) : setEditingGroup(null)}><Text style={styles.closeBtnText}>{editingGroup === null ? '关闭' : '返回分组列表'}</Text></TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={groupPicker} transparent animationType="fade" onRequestClose={() => setGroupPicker(false)}>
        <Pressable style={[styles.modalMask, { paddingBottom: Math.max(insets.bottom, 12) }]} onPress={() => setGroupPicker(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>选择分组</Text>
            <Text style={styles.pasteHint}>一次选择一个分组，自动勾选组内成员。</Text>
            <ScrollView style={{ maxHeight: 360 }}>
              <TouchableOpacity style={[styles.activityItem, selectedGroup === null && styles.activityItemActive]} disabled={busy} onPress={() => chooseGroup(null)}>
                <View style={{ flex: 1 }}><Text style={styles.userName}>全部用户</Text><Text style={styles.userSub}>返回用户库，手动选择成员</Text></View>
                {selectedGroup === null ? <Ionicons name="checkmark-circle" size={22} color="#0f8f58" /> : null}
              </TouchableOpacity>
              {groups.map((group) => <TouchableOpacity key={group.name} style={[styles.activityItem, selectedGroup === group.name && styles.activityItemActive]} disabled={busy} onPress={() => chooseGroup(group)}>
                <View style={{ flex: 1 }}><Text style={styles.userName}>{group.name}</Text><Text style={styles.userSub}>{group.userIds.length} 位成员</Text></View>
                <Ionicons name={selectedGroup === group.name ? 'checkmark-circle' : 'chevron-forward'} size={22} color="#0f8f58" />
              </TouchableOpacity>)}
              {!groups.length ? <Text style={styles.emptyText}>还没有分组，请在“管理分组”中新增并添加成员。</Text> : null}
            </ScrollView>
            <TouchableOpacity style={styles.closeBtn} onPress={() => setGroupPicker(false)}><Text style={styles.closeBtnText}>关闭</Text></TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={!!batchResults} transparent animationType="fade" onRequestClose={() => setBatchResults(null)}>
        <Pressable style={styles.modalMask} onPress={() => setBatchResults(null)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>批量{batchResults?.mode === 'out' ? '签退' : '签到'}结果</Text>
            <ScrollView style={{ maxHeight: 420 }}>
              {[true, false].map((success) => {
                const entries = batchResults?.results.filter((entry) => entry.success === success) || [];
                return (
                  <View key={String(success)}>
                    <Text style={[styles.resultHeading, { color: success ? '#0f8f58' : '#c0392b' }]}>{success ? '成功' : '失败'} · {entries.length} 人</Text>
                    {entries.map(({ user, message }) => (
                      <View key={user.id} style={styles.resultRow}>
                        <Text style={styles.userName}>{user.realname || user.username || user.id}</Text>
                        <Text style={styles.userSub}>{user.username} · UID {user.id}</Text>
                        {!success ? <Text style={styles.resultError}>{message}</Text> : null}
                      </View>
                    ))}
                  </View>
                );
              })}
            </ScrollView>
            <TouchableOpacity style={styles.closeBtn} onPress={() => setBatchResults(null)}><Text style={styles.closeBtnText}>完成</Text></TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={!!bookExportText} transparent animationType="fade" onRequestClose={() => setBookExportText('')}>
        <Pressable style={styles.modalMask} onPress={() => setBookExportText('')}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>导出用户库 JSON</Text>
            <ScrollView style={styles.codeBox}><Text selectable style={styles.codeText}>{bookExportText}</Text></ScrollView>
            <TouchableOpacity style={[styles.primaryBtn, styles.exportButton]} onPress={async () => {
              try {
                if (!await Clipboard.setStringAsync(bookExportText)) throw new Error('剪贴板写入失败');
                setBookCopied(true);
              } catch (error) { Alert.alert('复制失败', error.message); }
            }}><Text style={styles.primaryBtnText}>{bookCopied ? '已复制到剪贴板' : '复制 JSON'}</Text></TouchableOpacity>
            <TouchableOpacity style={styles.closeBtn} onPress={() => setBookExportText('')}><Text style={styles.closeBtnText}>关闭</Text></TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 活动选择 */}
      <Modal visible={activityPicker} transparent animationType="fade" onRequestClose={() => setActivityPicker(false)}>
        <Pressable style={styles.modalMask} onPress={() => setActivityPicker(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>选择活动</Text>
            {loadingActivities ? (
              <ActivityIndicator color="#2ecc71" style={{ marginVertical: 24 }} />
            ) : activities.length === 0 ? (
              <Text style={styles.emptyText}>
                当前账号没有可签到的活动。只有活动签到员 / 管理员才能在这里看到活动。
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 420 }}>
                {activities.map((item) => {
                  const active = String(item.id) === String(activityId);
                  return (
                    <TouchableOpacity
                      key={String(item.id)}
                      style={[styles.activityItem, active && styles.activityItemActive]}
                      onPress={() => {
                        setActivityId(item.id);
                        setActivityPicker(false);
                      }}
                      activeOpacity={0.75}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.activityName} numberOfLines={2}>{item.name}</Text>
                        <Text style={styles.activityTime}>{fmtActivity(item)}</Text>
                      </View>
                      {active ? <Ionicons name="checkmark-circle" size={20} color="#2ecc71" /> : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* 用户二维码 + 代签到 */}
      <Modal
        visible={!!qrUser}
        transparent
        animationType="fade"
        onRequestClose={() => setQrUser(null)}
      >
        <Pressable style={styles.modalMask} onPress={() => setQrUser(null)}>
          <Pressable style={styles.qrSheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>用户身份码</Text>
            <Text style={styles.qrWho}>
              {qrUser?.realname || '未填写姓名'}
              {qrUser?.username ? ` · ${qrUser.username}` : ''}
            </Text>

            <View style={styles.qrBox}>
              {qrValue ? (
                <QRCode value={qrValue} size={220} color="#20323a" backgroundColor="white" quietZone={8} />
              ) : (
                <View style={styles.qrLoading}>
                  <ActivityIndicator color="#2ecc71" />
                </View>
              )}
            </View>
            <Text style={styles.qrTimer}>{qrLeft} 秒后刷新</Text>

            <View style={styles.qrActions}>
              <TouchableOpacity
                style={[styles.qrActionBtn, { backgroundColor: '#2ecc71' }]}
                disabled={busy}
                onPress={() => {
                  if (!qrUser) return;
                  Alert.alert('确认签到', `确定为 ${qrUser.realname || qrUser.username || qrUser.id} 签到？`, [
                    { text: '取消', style: 'cancel' },
                    {
                      text: '确认',
                      onPress: () =>
                        submitSign({
                          mid: qrUser.id,
                          signMode: 'in',
                          label: qrUser.realname || qrUser.username || qrUser.id,
                        }),
                    },
                  ]);
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.qrActionText}>代签到</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.qrActionBtn, { backgroundColor: '#3498db' }]}
                disabled={busy}
                onPress={() => {
                  if (!qrUser) return;
                  Alert.alert('确认签退', `确定为 ${qrUser.realname || qrUser.username || qrUser.id} 签退？`, [
                    { text: '取消', style: 'cancel' },
                    {
                      text: '确认',
                      onPress: () =>
                        submitSign({
                          mid: qrUser.id,
                          signMode: 'out',
                          label: qrUser.realname || qrUser.username || qrUser.id,
                        }),
                    },
                  ]);
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.qrActionText}>代签退</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.closeBtn} onPress={() => setQrUser(null)}>
              <Text style={styles.closeBtnText}>关闭</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 粘贴 JSON */}
      <Modal visible={pasteOpen} transparent animationType="fade" onRequestClose={() => setPasteOpen(false)}>
        <Pressable style={styles.modalMask} onPress={() => setPasteOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>粘贴用户 JSON</Text>
            <Text style={styles.pasteHint}>
              支持 {"{ users: [...] }"}、数组，或单个用户对象。至少包含 id。
            </Text>
            <TextInput
              style={styles.pasteInput}
              multiline
              value={pasteText}
              onChangeText={setPasteText}
              placeholder='{"users":[{"id":"123","username":"S001","fullProfile":{"realname":"示例用户"}}]}'
              placeholderTextColor="#b2c0c6"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.pasteActions}>
              <TouchableOpacity style={styles.pasteCancel} onPress={() => setPasteOpen(false)}>
                <Text style={styles.pasteCancelText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.pasteOk} onPress={handlePasteImport}>
                <Text style={styles.pasteOkText}>导入</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 摄像头扫码 */}
      <Modal visible={scanning} statusBarTranslucent animationType="slide" onRequestClose={() => setScanning(false)}>
        <View style={styles.cameraContainer}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcode}
          />
          <View style={styles.scanOverlay} pointerEvents="none">
            <View style={styles.scanFrame} />
            <Text style={styles.scanTip}>
              对准对方的身份码 · 当前{mode === 'out' ? '签退' : '签到'}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.scanClose, { top: insets.top + 16, left: insets.left + 16 }]}
            accessibilityLabel="关闭扫码"
            accessibilityRole="button"
            onPress={() => setScanning(false)}
          >
            <Ionicons name="close" size={26} color="white" />
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 },
  card: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.5)' : 'white',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#eef3f1',
    padding: 16,
    marginBottom: 16,
    overflow: 'hidden',
  },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#20323a' },
  selector: {
    marginTop: 14,
    backgroundColor: '#f4f8f7',
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectorLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  selectorLabel: { fontSize: 12, color: '#92a2a9', marginBottom: 2 },
  selectorValue: { fontSize: 15, fontWeight: '700', color: '#2c3e50' },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: '#eaf1ef',
    borderRadius: 14,
    padding: 4,
    marginTop: 14,
  },
  modeBtn: { flex: 1, alignItems: 'center', minHeight: 44, justifyContent: 'center', paddingVertical: 10, borderRadius: 11 },
  modeBtnActive: { backgroundColor: 'white' },
  modeText: { fontSize: 14, fontWeight: '600', color: '#799097' },
  modeTextActive: { color: '#20323a' },
  actionRow: { flexDirection: 'row', marginTop: 14, gap: 10 },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#2ecc71',
    borderRadius: 14,
    minHeight: 48,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  primaryBtnText: { color: 'white', fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#e8f8f0',
    borderRadius: 14,
    minHeight: 48,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  secondaryBtnText: { color: '#27ae60', fontSize: 14, fontWeight: '700' },
  hint: { marginTop: 10, fontSize: 12, color: '#92a2a9', lineHeight: 19 },
  exportButton: { marginTop: 14, flex: 0, paddingVertical: 13 },
  bookSearch: { marginTop: 16, flexDirection: 'row', alignItems: 'center', borderRadius: 14, backgroundColor: '#f4f8f7', paddingHorizontal: 12 },
  bookSearchInput: { flex: 1, minHeight: 48, paddingVertical: 12, paddingHorizontal: 8, color: '#20323a', fontSize: 14 },
  batchBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10 },
  resultHeading: { fontSize: 15, fontWeight: '700', marginTop: 12 },
  resultRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#eef3f1' },
  resultError: { color: '#c0392b', fontSize: 12, lineHeight: 18, marginTop: 5 },
  codeBox: { maxHeight: 200, marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: '#f4f8f7' },
  codeText: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 12, lineHeight: 19, color: '#34495e' },
  bookToggle: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'flex-start', paddingVertical: 4 },
  bookHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#e8f8f0',
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 40,
    justifyContent: 'center',
    paddingVertical: 8,
  },
  smallBtnActive: { backgroundColor: '#20323a' },
  smallBtnText: { color: '#2ecc71', fontSize: 13, fontWeight: '700' },
  smallBtnTextActive: { color: 'white' },
  importRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  importBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#f4f8f7',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  importText: { fontSize: 12, fontWeight: '700', color: '#2c3e50' },
  bookSection: { marginTop: 12 },
  groupFilterRow: { gap: 8, paddingVertical: 2, marginBottom: 10 },
  groupChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: '#eaf1ef' },
  groupChipActive: { backgroundColor: '#20323a' },
  groupChipText: { fontSize: 12, fontWeight: '700', color: '#6c8188' },
  groupChipTextActive: { color: 'white' },
  batchLeftActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  selfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    minHeight: 40,
    paddingHorizontal: 2,
  },
  selfText: { fontSize: 12, color: '#e67e22', fontWeight: '600', flex: 1 },
  emptyText: { fontSize: 12, color: '#92a2a9', lineHeight: 19, marginTop: 14, textAlign: 'center' },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fbfa',
    borderRadius: 14,
    padding: 10,
    marginTop: 10,
  },
  userRowSelected: { backgroundColor: '#e8f8f0' },
  userMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: '#e8f8f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#2ecc71', fontWeight: '800', fontSize: 16 },
  userName: { fontSize: 15, fontWeight: '700', color: '#2c3e50' },
  userSub: { fontSize: 12, color: '#92a2a9', marginTop: 2, lineHeight: 17 },
  userActions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 8 },
  quickSignBtn: { backgroundColor: '#2ecc71', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  quickSignText: { color: 'white', fontSize: 12, fontWeight: '700' },
  iconBtn: { padding: 6, alignItems: 'center', justifyContent: 'center' },
  removeBtn: { padding: 10, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  footerHint: { fontSize: 12, color: '#a6b4ba', textAlign: 'center', lineHeight: 17 },
  groupBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  groupSelector: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 12, backgroundColor: '#e8f8f0', borderRadius: 12 },
  groupSelectorText: { flex: 1, fontSize: 13, color: '#0f8f58', fontWeight: '600' },
  manageBtn: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  textButton: { minHeight: 44, justifyContent: 'center' },
  selectionCount: { fontSize: 12, color: '#92a2a9' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  tag: { fontSize: 11, color: '#0f8f58', backgroundColor: '#e8f8f0', borderRadius: 5, paddingHorizontal: 7, paddingVertical: 3, overflow: 'hidden' },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: '#b2c0c6', alignSelf: 'center', marginBottom: 18 },
  modalMask: {
    flex: 1,
    backgroundColor: "rgba(15,28,33,0.45)",
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
    paddingTop: 24,
    paddingBottom: 24,
  },
  sheet: {
    backgroundColor: 'white',
    borderRadius: 24,
    padding: 18,
    maxHeight: '85%',
  },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: '#20323a', marginBottom: 16 },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    minHeight: 60,
    borderRadius: 14,
    marginBottom: 8,
    backgroundColor: '#f6f9f8',
  },
  activityItemActive: { backgroundColor: '#e8f8f0' },
  activityName: { fontSize: 14, fontWeight: '700', color: '#2c3e50' },
  activityTime: { fontSize: 11, color: '#92a2a9', marginTop: 4 },
  qrSheet: { backgroundColor: 'white', borderRadius: 24, padding: 20, alignItems: 'center' },
  qrWho: { fontSize: 13, color: '#7f8c8d', marginTop: -4, marginBottom: 12 },
  qrBox: {
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#eef3f1',
    backgroundColor: 'white',
  },
  qrLoading: { width: 220, height: 220, alignItems: 'center', justifyContent: 'center' },
  qrTimer: { fontSize: 12, color: '#92a2a9', marginTop: 10 },
  qrActions: { flexDirection: 'row', gap: 10, marginTop: 16, alignSelf: 'stretch' },
  qrActionBtn: { flex: 1, borderRadius: 15, paddingVertical: 14, alignItems: 'center' },
  qrActionText: { color: 'white', fontSize: 14, fontWeight: '700' },
  closeBtn: { marginTop: 12, minHeight: 44, justifyContent: 'center', paddingVertical: 10, alignSelf: 'stretch', alignItems: 'center' },
  closeBtnText: { color: '#92a2a9', fontSize: 14, fontWeight: '600' },
  pasteHint: { fontSize: 11, color: '#92a2a9', marginBottom: 10, lineHeight: 17 },
  pasteInput: {
    minHeight: 150,
    maxHeight: 260,
    backgroundColor: '#f4f8f7',
    borderRadius: 14,
    padding: 12,
    fontSize: 12,
    color: '#2c3e50',
    textAlignVertical: 'top',
  },
  pasteActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  pasteCancel: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: '#f1f4f3',
  },
  pasteCancelText: { color: '#7f8c8d', fontSize: 14, fontWeight: '700' },
  pasteOk: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: '#2ecc71',
  },
  pasteOkText: { color: 'white', fontSize: 14, fontWeight: '800' },
  cameraContainer: { flex: 1, backgroundColor: '#000' },
  scanOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  scanFrame: {
    width: 250,
    height: 250,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: "rgba(46,204,113,0.9)",
    backgroundColor: "transparent",
  },
  scanTip: { position: 'absolute', top: '50%', left: 24, right: 24, marginTop: 147, color: 'white', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  scanClose: {
    position: 'absolute',
    left: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: 'center',
    justifyContent: 'center',
  },
});
