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
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useHeaderHeight } from '@react-navigation/elements';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import GlassFill, { nativeGlass } from '../ui/GlassFill';
import {
  fetchFinishEventInfo,
  fetchFinishIndex,
  fetchFinishMapping,
  submitActivityFinish,
  uploadPuAttachment,
} from '../api/puManage';

export default function ActivityApplyFinishScreen({ route }) {
  const navigation = useNavigation();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { authFetchJson } = useAuth();

  const activityId = route?.params?.activityId ? String(route.params.activityId) : '';
  const activityName = route?.params?.activityName || '';

  const [token, setToken] = useState('');
  const [sid, setSid] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [mapping, setMapping] = useState(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // FinishBodyEntity 字段
  const [content, setContent] = useState('');
  const [pay, setPay] = useState('0');
  const [pics, setPics] = useState('');
  const [teacherCount, setTeacherCount] = useState('0');
  const [teacherIn, setTeacherIn] = useState('0');
  const [teacherOut, setTeacherOut] = useState('0');
  const [studentOut, setStudentOut] = useState('0');
  const [isMatch, setIsMatch] = useState(false);
  const [isSz, setIsSz] = useState(false);
  const [uploadedPics, setUploadedPics] = useState([]);
  const [uploadingPic, setUploadingPic] = useState(false);

  const handleUploadFinishPic = async () => {
    if (!token || !sid) return;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
      if (res.canceled || !res.assets?.[0]) return;
      setUploadingPic(true);
      const uploaded = await uploadPuAttachment(authFetchJson, token, sid, res.assets[0], 'event');
      setUploadedPics((prev) => [...prev, uploaded]);
      setPics((prev) => {
        const list = prev.split(',').map((s) => s.trim()).filter(Boolean);
        list.push(uploaded.id);
        return list.join(',');
      });
    } catch (error) {
      if (error?.code !== 'AUTH_EXPIRED') {
        Alert.alert('上传失败', error?.message || '图片上传失败');
      }
    } finally {
      setUploadingPic(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('user_data');
        if (!saved || !active) return;
        const { token: t, baseUserInfo } = JSON.parse(saved);
        setToken(t);
        setSid(baseUserInfo.sid);

        const [mapRes, idxRes, infoRes] = await Promise.allSettled([
          fetchFinishMapping(authFetchJson, t, baseUserInfo.sid),
          activityId ? fetchFinishIndex(authFetchJson, t, baseUserInfo.sid, activityId) : Promise.resolve(null),
          activityId ? fetchFinishEventInfo(authFetchJson, t, baseUserInfo.sid, activityId) : Promise.resolve(null),
        ]);
        if (!active) return;

        if (mapRes.status === 'fulfilled' && mapRes.value?.data) {
          setMapping(mapRes.value.data);
        }
        if (idxRes.status === 'fulfilled' && idxRes.value?.data) {
          if (Number(idxRes.value.data.hasInput) === 1) {
            setIsEditMode(true);
          }
        }
        if (infoRes.status === 'fulfilled' && infoRes.value?.data) {
          const info = infoRes.value.data;
          if (info.content) {
            setContent(String(info.content));
            setIsEditMode(true);
          }
          if (info.pay != null && info.pay !== '') setPay(String(info.pay));
          if (info.teacherCount != null && info.teacherCount !== '') setTeacherCount(String(info.teacherCount));
          if (info.teacherIn != null && info.teacherIn !== '') setTeacherIn(String(info.teacherIn));
          if (info.teacherOut != null && info.teacherOut !== '') setTeacherOut(String(info.teacherOut));
          if (info.studentOut != null && info.studentOut !== '') setStudentOut(String(info.studentOut));
          if (Array.isArray(info.picInfos) && info.picInfos.length > 0) {
            const urls = info.picInfos.map((p) => p?.url || p?.id || '').filter(Boolean);
            if (urls.length > 0) setPics(urls.join(','));
          }
          if (info.rejectInfo?.reason || info.rejectInfo?.msg) {
            setRejectReason(info.rejectInfo.reason || info.rejectInfo.msg);
          }
        }
      } catch (error) {
        if (error?.code !== 'AUTH_EXPIRED') {
          console.warn('加载完结配置失败:', error);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authFetchJson, activityId]);

  const handleSubmit = async () => {
    if (!activityId) {
      Alert.alert('提示', '缺少活动 ID');
      return;
    }
    if (!content.trim()) {
      Alert.alert('提示', '请填写活动完结总结');
      return;
    }
    if (mapping?.reportMin && content.trim().length < Number(mapping.reportMin)) {
      Alert.alert('字数不足', `学校要求完结总结不少于 ${mapping.reportMin} 字`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitActivityFinish(
        authFetchJson,
        token,
        sid,
        {
          activityId,
          content: content.trim(),
          pay: pay.trim() || '0',
          pics: pics.trim(),
          teacherCount,
          teacherIn,
          teacherOut,
          studentOut,
          isMatch,
          isSz,
        },
        isEditMode
      );
      if (res?.code === 0) {
        Alert.alert('提交成功', res?.message || '完结申请已提交审核', [
          { text: '查看完结进度', onPress: () => navigation.replace('ActivityFinishView', { activityId, activityName }) },
          { text: '返回', onPress: () => navigation.goBack() },
        ]);
      } else {
        Alert.alert('提交未通过', res?.message || '请检查完结总结与图片材料是否符合学校要求');
      }
    } catch (error) {
      if (error?.code !== 'AUTH_EXPIRED') {
        Alert.alert('提交失败', error?.message || '网络异常，请稍后重试');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0f8f58" />
        <Text style={styles.loadingText}>正在加载完结要求...</Text>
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
              <Ionicons name="checkmark-done-outline" size={20} color="#d67b14" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle} numberOfLines={1}>{activityName || `活动 #${activityId}`}</Text>
              <Text style={styles.bannerSub}>
                活动 ID: {activityId} · {isEditMode ? '编辑已提交完结材料' : '提交活动完结申请'}
              </Text>
            </View>
          </View>
        </View>

        {rejectReason ? (
          <View style={styles.rejectBanner}>
            <Ionicons name="alert-circle-outline" size={16} color="#c0392b" />
            <Text style={styles.rejectText}>上次驳回原因：{rejectReason}</Text>
          </View>
        ) : null}

        {mapping && (mapping.reportTip || mapping.picTip) ? (
          <View style={styles.tipBanner}>
            <Ionicons name="information-circle-outline" size={16} color="#2980b9" />
            <View style={{ flex: 1 }}>
              {mapping.reportTip ? <Text style={styles.tipText}>总结要求：{mapping.reportTip}</Text> : null}
              {mapping.picTip ? <Text style={styles.tipText}>图片要求：{mapping.picTip}</Text> : null}
            </View>
          </View>
        ) : null}

        <View style={styles.card}>
          <GlassFill radius={20} isInteractive={false} />
          <Text style={styles.sectionTitle}>活动完结总结 *</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            value={content}
            onChangeText={setContent}
            placeholder="请填写活动开展情况、参与效果与总结"
            placeholderTextColor="#9aa7b0"
            multiline
            textAlignVertical="top"
          />
          <Text style={styles.counterText}>
            已输入 {content.trim().length} 字
            {mapping?.reportMin ? `（不少于 ${mapping.reportMin} 字）` : ''}
          </Text>
        </View>

        <View style={styles.card}>
          <GlassFill radius={20} isInteractive={false} />
          <Text style={styles.sectionTitle}>经费与参与统计</Text>

          <Text style={styles.label}>活动实际经费（元）</Text>
          <TextInput style={styles.input} value={pay} onChangeText={setPay} keyboardType="decimal-pad" placeholder="0" />

          <View style={styles.inlineGrid}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>指导教师数</Text>
              <TextInput style={styles.input} value={teacherCount} onChangeText={setTeacherCount} keyboardType="numeric" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>校内教师数</Text>
              <TextInput style={styles.input} value={teacherIn} onChangeText={setTeacherIn} keyboardType="numeric" />
            </View>
          </View>

          <View style={styles.inlineGrid}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>校外教师数</Text>
              <TextInput style={styles.input} value={teacherOut} onChangeText={setTeacherOut} keyboardType="numeric" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>校外学生数</Text>
              <TextInput style={styles.input} value={studentOut} onChangeText={setStudentOut} keyboardType="numeric" />
            </View>
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchTitle}>竞赛类活动 (isMatch)</Text>
            <Switch
              value={isMatch}
              onValueChange={setIsMatch}
              trackColor={{ false: '#dce3e8', true: '#7fd1ae' }}
              thumbColor={isMatch ? '#0f8f58' : '#ffffff'}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchTitle}>思政类活动 (isSz)</Text>
            <Switch
              value={isSz}
              onValueChange={setIsSz}
              trackColor={{ false: '#dce3e8', true: '#7fd1ae' }}
              thumbColor={isSz ? '#0f8f58' : '#ffffff'}
            />
          </View>
        </View>

        <View style={styles.card}>
          <GlassFill radius={20} isInteractive={false} />
          <Text style={styles.sectionTitle}>活动图片材料</Text>
          <View style={styles.uploadActionRow}>
            <TouchableOpacity
              style={styles.uploadBtn}
              disabled={uploadingPic}
              onPress={handleUploadFinishPic}
            >
              {uploadingPic ? (
                <ActivityIndicator size="small" color="#0f8f58" />
              ) : (
                <>
                  <Ionicons name="image-outline" size={16} color="#0f8f58" />
                  <Text style={styles.uploadBtnText}>上传完结图片</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
          {uploadedPics.map((p, idx) => (
            <View key={`${p.id}-${idx}`} style={styles.attachRow}>
              <Ionicons name="image-outline" size={15} color="#0f8f58" />
              <Text style={styles.attachName} numberOfLines={1}>{p.name} (ID: {p.id})</Text>
              <TouchableOpacity
                onPress={() => {
                  setUploadedPics((prev) => prev.filter((_, i) => i !== idx));
                  setPics((prev) => prev.split(',').map((s) => s.trim()).filter((id) => id && id !== p.id).join(','));
                }}
              >
                <Ionicons name="close-circle" size={18} color="#9aa7b0" />
              </TouchableOpacity>
            </View>
          ))}
          <Text style={[styles.helperText, { marginTop: 10 }]}>图片 ID 列表（可自动填入或手动逗号分隔）</Text>
          <TextInput
            style={[styles.input, { minHeight: 62 }]}
            value={pics}
            onChangeText={setPics}
            placeholder="例如 picId1,picId2"
            placeholderTextColor="#9aa7b0"
            multiline
            textAlignVertical="top"
          />
        </View>
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <GlassFill isInteractive={false} />
        <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} disabled={submitting}>
          {submitting ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.submitBtnText}>{isEditMode ? '更新完结申请' : '提交完结申请'}</Text>
          )}
        </TouchableOpacity>
      </View>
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
    backgroundColor: '#fff3e0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: '#2c3e50' },
  bannerSub: { fontSize: 12, color: '#7f8c8d', marginTop: 2 },
  rejectBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fdecea',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  rejectText: { flex: 1, fontSize: 12, color: '#c0392b', lineHeight: 18 },
  tipBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#eef8ff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  tipText: { fontSize: 12, color: '#2980b9', lineHeight: 18 },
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
  sectionTitle: { fontSize: 15, fontWeight: '800', color: '#2c3e50', marginBottom: 8 },
  helperText: { fontSize: 12, color: '#7f8c8d', marginBottom: 8 },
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
  textarea: { minHeight: 120 },
  counterText: { fontSize: 12, color: '#8c9ba5', textAlign: 'right', marginTop: 6 },
  inlineGrid: { flexDirection: 'row', gap: 10 },
  uploadActionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#e8f8f0',
  },
  uploadBtnText: { fontSize: 13, fontWeight: '700', color: '#0f8f58' },
  attachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#f5f8f9',
  },
  attachName: { flex: 1, fontSize: 13, color: '#2c3e50' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5ecef',
  },
  switchTitle: { fontSize: 14, fontWeight: '600', color: '#2c3e50' },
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
  submitBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#0f8f58',
  },
  submitBtnText: { fontSize: 15, fontWeight: '700', color: '#ffffff' },
});
