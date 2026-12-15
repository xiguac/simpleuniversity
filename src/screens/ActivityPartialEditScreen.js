import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useHeaderHeight } from '@react-navigation/elements';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import GlassFill, { nativeGlass } from '../ui/GlassFill';
import DateTimePickerModal from '../components/DateTimePickerModal';
import { fetchEditActivityInfo, partEditActivity } from '../api/puManage';

const JOIN_TYPES = [
  { value: 1, label: '直接报名' },
  { value: 2, label: '需审核报名' },
];

const SIGN_TYPES = [
  { value: 1, label: '扫码签到' },
  { value: 2, label: '定位签到' },
  { value: 0, label: '自由签到' },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatAnyTime(val) {
  if (val == null || val === '') return '';
  if (typeof val === 'string' && val.includes('-')) return val.slice(0, 16);
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return '';
  const ms = num < 1e12 ? num * 1000 : num;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function parseDateTimeToSec(str) {
  const clean = String(str || '').trim().replace(/\//g, '-');
  if (!clean) return null;
  const m = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/);
  if (!m) return null;
  const d = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6] || 0)
  );
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor(d.getTime() / 1000);
}

export default function ActivityPartialEditScreen({ route }) {
  const navigation = useNavigation();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { authFetchJson } = useAuth();

  const activityId = route?.params?.activityId ? String(route.params.activityId) : '';
  const initialName = route?.params?.activityName || '';

  const [token, setToken] = useState('');
  const [sid, setSid] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadNote, setLoadNote] = useState('');

  const [title, setTitle] = useState(initialName);
  const [address, setAddress] = useState('');
  const [joinStartStr, setJoinStartStr] = useState('');
  const [joinEndStr, setJoinEndStr] = useState('');
  const [startStr, setStartStr] = useState('');
  const [endStr, setEndStr] = useState('');
  const [joinType, setJoinType] = useState(1);
  const [signType, setSignType] = useState(1);
  const [needSignOut, setNeedSignOut] = useState(false);
  const [signPlace, setSignPlace] = useState('');
  const [signLat, setSignLat] = useState('');
  const [signLong, setSignLong] = useState('');
  const [signRadius, setSignRadius] = useState('');
  const [timePickerField, setTimePickerField] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('user_data');
        if (!saved || !active) return;
        const { token: t, baseUserInfo } = JSON.parse(saved);
        setToken(t);
        setSid(baseUserInfo.sid);

        if (!activityId) {
          setLoadNote('缺少活动 ID');
          return;
        }
        const res = await fetchEditActivityInfo(authFetchJson, t, baseUserInfo.sid, activityId);
        if (!active) return;
        const d = res?.data;
        if (d) {
          if (d.name || d.title) setTitle(d.name || d.title);
          if (d.address) setAddress(d.address);
          setJoinStartStr(formatAnyTime(d.joinStartTime));
          setJoinEndStr(formatAnyTime(d.joinEndTime));
          setStartStr(formatAnyTime(d.startTime));
          setEndStr(formatAnyTime(d.endTime));
          if (d.joinType != null) setJoinType(Number(d.joinType));
          if (d.signType != null) setSignType(Number(d.signType));
          if (d.needSignOut != null) setNeedSignOut(Number(d.needSignOut) === 1);
          if (d.signPlace) setSignPlace(String(d.signPlace));
          if (d.signLat) setSignLat(String(d.signLat));
          if (d.signLong) setSignLong(String(d.signLong));
          if (d.signRadius) setSignRadius(String(d.signRadius));
        } else if (res?.message) {
          setLoadNote(res.message);
        }
      } catch (error) {
        if (error?.code !== 'AUTH_EXPIRED' && active) {
          setLoadNote(error?.message || '未能拉取活动原始编辑信息，可直接填写修改项');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authFetchJson, activityId]);

  const handleSave = async () => {
    if (!activityId) {
      Alert.alert('提示', '缺少活动 ID');
      return;
    }

    const payload = {
      title: title.trim(),
      address: address.trim(),
      joinType,
      signType,
      needSignOut: needSignOut ? 1 : 0,
    };

    const timeFields = [
      ['joinStartTime', joinStartStr, '报名开始时间'],
      ['joinEndTime', joinEndStr, '报名截止时间'],
      ['startTime', startStr, '活动开始时间'],
      ['endTime', endStr, '活动结束时间'],
    ];
    for (const [key, str, label] of timeFields) {
      if (str.trim()) {
        const sec = parseDateTimeToSec(str);
        if (!sec) {
          Alert.alert('格式有误', `${label}请按 YYYY-MM-DD HH:mm 格式填写`);
          return;
        }
        payload[key] = sec;
      }
    }

    if (signType === 2) {
      if (signPlace.trim()) payload.signPlace = signPlace.trim();
      if (signLat.trim()) payload.signLat = signLat.trim();
      if (signLong.trim()) payload.signLong = signLong.trim();
      if (signRadius.trim()) {
        const r = Number(signRadius.trim());
        payload.signRadius = Number.isFinite(r) ? r : signRadius.trim();
      }
    }

    setSaving(true);
    try {
      const res = await partEditActivity(authFetchJson, token, sid, activityId, payload);
      if (res?.code === 0) {
        Alert.alert('保存成功', res?.message || '活动时间与设置已更新', [
          { text: '确定', onPress: () => navigation.goBack() },
        ]);
      } else {
        Alert.alert('保存未通过', res?.message || '当前活动状态可能不支持修改该字段');
      }
    } catch (error) {
      if (error?.code !== 'AUTH_EXPIRED') {
        Alert.alert('保存失败', error?.message || '网络异常，请稍后重试');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0f8f58" />
        <Text style={styles.loadingText}>正在读取活动当前配置...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: Math.max(headerHeight, 56) + 12,
          paddingBottom: Math.max(insets.bottom, 20) + 92,
          paddingHorizontal: 16,
          maxWidth: 720,
          width: '100%',
          alignSelf: 'center',
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.bannerCard}>
          <GlassFill radius={18} isInteractive={false} />
          <View style={styles.bannerRow}>
            <View style={styles.bannerIcon}>
              <Ionicons name="time-outline" size={20} color="#2980b9" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle} numberOfLines={1}>{title || `活动 #${activityId}`}</Text>
              <Text style={styles.bannerSub}>活动 ID: {activityId} · 修改报名/活动时间与签到规则</Text>
            </View>
          </View>
        </View>

        {loadNote ? (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={15} color="#d67b14" />
            <Text style={styles.noteText}>{loadNote}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <GlassFill radius={20} isInteractive={false} />
          <Text style={styles.sectionTitle}>时间设置</Text>

          {[
            ['joinStart', '报名开始时间', joinStartStr],
            ['joinEnd', '报名截止时间', joinEndStr],
            ['start', '活动开始时间', startStr],
            ['end', '活动结束时间', endStr],
          ].map(([key, label, val]) => (
            <View key={key}>
              <Text style={styles.label}>{label}</Text>
              <TouchableOpacity
                style={styles.selectRow}
                activeOpacity={0.75}
                onPress={() => setTimePickerField(key)}
              >
                <View style={styles.timeLeft}>
                  <Ionicons name="calendar-outline" size={16} color="#0f8f58" />
                  <Text style={[styles.selectText, !val && styles.selectPlaceholder]}>
                    {val || '点击选择日期与时间'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#9aa7b0" />
              </TouchableOpacity>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <GlassFill radius={20} isInteractive={false} />
          <Text style={styles.sectionTitle}>地点与签到规则</Text>

          <Text style={styles.label}>活动标题</Text>
          <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="活动名称" />

          <Text style={styles.label}>活动地点</Text>
          <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="活动地点" />

          <Text style={styles.label}>报名方式</Text>
          <View style={styles.pillGroup}>
            {JOIN_TYPES.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                style={[styles.choicePill, joinType === opt.value && styles.choicePillActive]}
                onPress={() => setJoinType(opt.value)}
              >
                <Text style={[styles.choiceText, joinType === opt.value && styles.choiceTextActive]}>{opt.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>签到方式</Text>
          <View style={styles.pillGroup}>
            {SIGN_TYPES.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                style={[styles.choicePill, signType === opt.value && styles.choicePillActive]}
                onPress={() => setSignType(opt.value)}
              >
                <Text style={[styles.choiceText, signType === opt.value && styles.choiceTextActive]}>{opt.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchTitle}>开启签退</Text>
            <Switch
              value={needSignOut}
              onValueChange={setNeedSignOut}
              trackColor={{ false: '#dce3e8', true: '#7fd1ae' }}
              thumbColor={needSignOut ? '#0f8f58' : '#ffffff'}
            />
          </View>

          {signType === 2 ? (
            <View style={styles.gpsBox}>
              <Text style={styles.label}>定位地点名称</Text>
              <TextInput style={styles.input} value={signPlace} onChangeText={setSignPlace} placeholder="签到位置名称" />
              <View style={styles.inlineGrid}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>纬度</Text>
                  <TextInput style={styles.input} value={signLat} onChangeText={setSignLat} keyboardType="decimal-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>经度</Text>
                  <TextInput style={styles.input} value={signLong} onChangeText={setSignLong} keyboardType="decimal-pad" />
                </View>
              </View>
              <Text style={styles.label}>签到半径（米）</Text>
              <TextInput style={styles.input} value={signRadius} onChangeText={setSignRadius} keyboardType="numeric" />
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <GlassFill isInteractive={false} />
        <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.saveBtnText}>保存修改</Text>}
        </TouchableOpacity>
      </View>

      <DateTimePickerModal
        visible={Boolean(timePickerField)}
        title={
          timePickerField === 'joinStart'
            ? '报名开始时间'
            : timePickerField === 'joinEnd'
              ? '报名截止时间'
              : timePickerField === 'start'
                ? '活动开始时间'
                : '活动结束时间'
        }
        value={
          timePickerField === 'joinStart'
            ? joinStartStr
            : timePickerField === 'joinEnd'
              ? joinEndStr
              : timePickerField === 'start'
                ? startStr
                : endStr
        }
        onConfirm={(val) => {
          if (timePickerField === 'joinStart') setJoinStartStr(val);
          else if (timePickerField === 'joinEnd') setJoinEndStr(val);
          else if (timePickerField === 'start') setStartStr(val);
          else if (timePickerField === 'end') setEndStr(val);
        }}
        onClose={() => setTimePickerField(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f4f7f6', gap: 10 },
  loadingText: { fontSize: 13, color: '#7f8c8d' },
  bannerCard: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.55)' : '#ffffff',
    borderRadius: 18,
    padding: 14,
    marginBottom: 12,
    overflow: 'hidden',
  },
  bannerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bannerIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#eef8ff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: '#2c3e50' },
  bannerSub: { fontSize: 12, color: '#7f8c8d', marginTop: 2 },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff6e8',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  noteText: { flex: 1, fontSize: 12, color: '#b96d12', lineHeight: 18 },
  card: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.55)' : '#ffffff',
    borderRadius: 20,
    padding: 18,
    marginBottom: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: '#2c3e50', marginBottom: 6 },
  label: { fontSize: 13, fontWeight: '600', color: '#53626c', marginTop: 12, marginBottom: 6 },
  input: {
    backgroundColor: '#f7f9fa',
    borderWidth: 1,
    borderColor: '#e5ecef',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#2c3e50',
  },
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f7f9fa',
    borderWidth: 1,
    borderColor: '#e5ecef',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  timeLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectText: { fontSize: 14, color: '#2c3e50', fontWeight: '500' },
  selectPlaceholder: { color: '#9aa7b0', fontWeight: '400' },
  pillGroup: { flexDirection: 'row', gap: 8 },
  choicePill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#f2f5f7',
  },
  choicePillActive: { backgroundColor: '#e8f8f0', borderWidth: 1, borderColor: '#0f8f58' },
  choiceText: { fontSize: 13, fontWeight: '600', color: '#63707a' },
  choiceTextActive: { color: '#0f8f58' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5ecef',
  },
  switchTitle: { fontSize: 14, fontWeight: '700', color: '#2c3e50' },
  gpsBox: { marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: '#f7faf9' },
  inlineGrid: { flexDirection: 'row', gap: 10 },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.75)' : '#ffffff',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5ecef',
  },
  saveBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#0f8f58',
  },
  saveBtnText: { fontSize: 15, fontWeight: '700', color: '#ffffff' },
});
