import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { buildPuHeaders } from '../api/puApi';
import GlassFill, { nativeGlass } from '../ui/GlassFill';
import CachedImage from '../components/CachedImage';

const UniversalImage = CachedImage;

export default function ActivityDetailScreen({ route, navigation }) {
  const { activityId, previewItem } = route.params;
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [currentUid, setCurrentUid] = useState(null);
  const { authFetchJson } = useAuth();

  useEffect(() => {
    (async () => {
      try {
        const savedUser = await AsyncStorage.getItem('user_data');
        const { token, baseUserInfo } = JSON.parse(savedUser);
        const uidVal = baseUserInfo?.id ?? baseUserInfo?.uid;
        setCurrentUid(uidVal != null ? String(uidVal) : null);
        const json = await authFetchJson('https://apis.pocketuni.net/apis/activity/info', {
          method: 'POST',
          headers: buildPuHeaders(token, baseUserInfo.sid),
          body: JSON.stringify({ id: Number(activityId) }),
        });
        if (json.code === 0) {
          setDetail(json.data);
        }
      } catch (error) {
        if (error.code !== 'AUTH_EXPIRED') {
          Alert.alert('错误', '加载活动详情失败');
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [activityId, authFetchJson]);

  const confirmJoin = () => {
    const title = baseInfo?.name ? `「${baseInfo.name}」` : '该活动';
    Alert.alert('确认报名', `确定报名${title}吗？`, [
      { text: '取消', style: 'cancel' },
      { text: '确认报名', onPress: handleJoin },
    ]);
  };

  const handleJoin = async () => {
    setJoining(true);
    try {
      const savedUser = await AsyncStorage.getItem('user_data');
      const { token, baseUserInfo } = JSON.parse(savedUser);
      const resJson = await authFetchJson('https://apis.pocketuni.net/apis/activity/join', {
        method: 'POST',
        headers: buildPuHeaders(token, baseUserInfo.sid, { needSign: true }),
        body: JSON.stringify({ activityId }),
      });

      if (resJson.code === 0) {
        Alert.alert('报名成功', resJson.data?.msg || '请留意活动签到时间');
        setDetail((prev) => ({
          ...prev,
          userStatus: { ...prev.userStatus, hasJoin: 1 },
          baseInfo: { ...prev.baseInfo, joinUserCount: prev.baseInfo.joinUserCount + 1 },
        }));
      } else {
        Alert.alert('提示', resJson.message || '报名失败');
      }
    } catch (error) {
      if (error.code !== 'AUTH_EXPIRED') {
        Alert.alert('错误', `网络请求失败: ${error?.message || error}`);
      }
    } finally {
      setJoining(false);
    }
  };

  const handleCancel = async () => {
    setJoining(true);
    try {
      const savedUser = await AsyncStorage.getItem('user_data');
      const { token, baseUserInfo } = JSON.parse(savedUser);
      // 官方接口：取消报名无需 X-Sign
      const resJson = await authFetchJson('https://apis.pocketuni.net/apis/activity/cancel', {
        method: 'POST',
        headers: buildPuHeaders(token, baseUserInfo.sid),
        body: JSON.stringify({ activityId }),
      });

      if (resJson.code === 0) {
        Alert.alert('已取消报名', '如需再次报名请留意活动名额');
        setDetail((prev) => ({
          ...prev,
          userStatus: { ...prev.userStatus, hasJoin: 0 },
          baseInfo: { ...prev.baseInfo, joinUserCount: Math.max(0, (prev.baseInfo.joinUserCount || 1) - 1) },
        }));
      } else {
        Alert.alert('提示', resJson.message || '取消报名失败');
      }
    } catch (error) {
      if (error.code !== 'AUTH_EXPIRED') {
        Alert.alert('错误', `网络请求失败: ${error?.message || error}`);
      }
    } finally {
      setJoining(false);
    }
  };

  const renderParticipants = (baseInfo) => {
    let typeLabel = '参与对象';
    let content = '全校学生';

    if (baseInfo.allowUserType === 1) {
      const colleges = baseInfo.allowCollege?.map((item) => item.name).join('、') || '全校各院';
      const years = baseInfo.allowYear?.map((item) => item.name).join('、') || '各年级';
      typeLabel = '院系 / 年级';
      content = `学院：${colleges}\n年级：${years}`;
    } else if (baseInfo.allowUserType === 2) {
      typeLabel = '指定部落';
      content = baseInfo.allowTribe?.map((item) => item.name).join('、') || '不限部落';
    } else if (baseInfo.allowUserType === 3) {
      typeLabel = '指定分支';
      content = baseInfo.allowBranch?.map((item) => item.name).join('、') || '不限分支';
    }

    return (
      <View style={styles.infoRow}>
        <Ionicons name="school-outline" size={18} color="#9b59b6" />
        <View style={styles.infoTextContainer}>
          <Text style={styles.infoLabel}>{typeLabel}</Text>
          <Text style={styles.infoVal}>{content}</Text>
        </View>
      </View>
    );
  };

  const baseInfo = detail?.baseInfo || previewItem;
  const userStatus = detail?.userStatus;
  const isJoined = userStatus?.hasJoin === 1;
  const isFull = detail ? detail.baseInfo.joinUserCount >= detail.baseInfo.allowUserCount : false;
  const isEnded = detail?.baseInfo?.statusName === '已结束';

  // 报名 / 签到 / 签退 细分状态（来自 /apis/activity/info 的 userStatus）
  const signStatus = useMemo(() => {
    if (!userStatus) return null;
    if (userStatus.hasSignOut === 1) {
      return { text: '已签退', color: '#8e44ad', bg: '#f3e8fb' };
    }
    if (userStatus.hasSignIn === 1) {
      return userStatus.isVisibleSignOut
        ? { text: '已签到 · 待签退', color: '#2980b9', bg: '#e8f2fb' }
        : { text: '已签到', color: '#27ae60', bg: '#e8f8f0' };
    }
    if (userStatus.hasJoin === 1) {
      return { text: '已报名 · 未签到', color: '#e67e22', bg: '#fff3e0' };
    }
    return null;
  }, [userStatus]);

  if (loading && !baseInfo) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#2ecc71" size="large" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scrollContent, { paddingTop: headerHeight + 20 }]}>
        <View style={styles.heroCard}>
          <GlassFill radius={22} />
          <UniversalImage uri={baseInfo.logo} style={styles.detailLogo} />
          <View style={styles.headerRight}>
            <Text style={styles.detailTitle}>{baseInfo.name}</Text>
            <View style={styles.creditBadge}>
              <Ionicons name="ribbon-outline" size={14} color="#e67e22" />
              <Text style={styles.creditText}>+{baseInfo.credit} 学分</Text>
            </View>
            <Text style={styles.registeredCount}>
              已报 {baseInfo.joinUserCount || 0}/{baseInfo.allowUserCount || 0}
            </Text>
            {signStatus ? (
              <View style={[styles.signPill, { backgroundColor: signStatus.bg }]}>
                <Text style={[styles.signPillText, { color: signStatus.color }]}>{signStatus.text}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {detail ? (
          <>
            <View style={styles.contentCard}>
              <GlassFill radius={25} />
              <View style={styles.infoRow}>
                <Ionicons name="time-outline" size={18} color="#2ecc71" />
                <View style={styles.infoTextContainer}>
                  <Text style={styles.infoLabel}>活动时间</Text>
                  <Text style={styles.infoVal}>
                    {detail.baseInfo.startTime} 至 {detail.baseInfo.endTime}
                  </Text>
                </View>
              </View>

              <View style={styles.infoRow}>
                <Ionicons name="location-outline" size={18} color="#3498db" />
                <View style={styles.infoTextContainer}>
                  <Text style={styles.infoLabel}>活动地点</Text>
                  <Text style={styles.infoVal}>{detail.baseInfo.address || '暂无详细地点'}</Text>
                </View>
              </View>

              {renderParticipants(detail.baseInfo)}

              <View style={styles.infoRow}>
                <Ionicons name="person-outline" size={18} color="#e67e22" />
                <View style={styles.infoTextContainer}>
                  <Text style={styles.infoLabel}>发布人</Text>
                  <Text style={styles.infoVal}>{detail.baseInfo.creatorName}</Text>
                </View>
              </View>
            </View>

            <View style={styles.descSection}>
              <Text style={styles.sectionTitle}>活动简介</Text>
              <Text style={styles.description}>{detail.baseInfo.description || '暂无内容'}</Text>
            </View>

            {currentUid && detail.baseInfo?.creatorUID != null && String(detail.baseInfo.creatorUID) === currentUid ? (
              <View style={styles.manageCard}>
                <GlassFill radius={20} isInteractive={false} />
                <Text style={styles.manageCardTitle}>活动管理</Text>
                <View style={styles.manageGrid}>
                  <TouchableOpacity
                    style={styles.manageBtn}
                    onPress={() => navigation.navigate('MemberManage', {
                      activityId: detail.baseInfo.id ?? activityId,
                      activityName: detail.baseInfo.name,
                    })}
                  >
                    <Ionicons name="people-outline" size={16} color="#0f8f58" />
                    <Text style={styles.manageBtnText}>成员 / 审核</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.manageBtn, { backgroundColor: '#eef8ff' }]}
                    onPress={() => navigation.navigate('ActivityPartialEdit', {
                      activityId: detail.baseInfo.id ?? activityId,
                      activityName: detail.baseInfo.name,
                    })}
                  >
                    <Ionicons name="time-outline" size={16} color="#2980b9" />
                    <Text style={[styles.manageBtnText, { color: '#2980b9' }]}>修改时间</Text>
                  </TouchableOpacity>
                  {Number(detail.baseInfo?.status) === 5 ||
                  String(detail.baseInfo?.statusName || '').includes('已完结') ? (
                    <TouchableOpacity
                      style={[styles.manageBtn, { backgroundColor: '#f2f0fa' }]}
                      onPress={() => navigation.navigate('ActivityFinishView', {
                        activityId: detail.baseInfo.id ?? activityId,
                        activityName: detail.baseInfo.name,
                      })}
                    >
                      <Ionicons name="document-text-outline" size={16} color="#6b5ce7" />
                      <Text style={[styles.manageBtnText, { color: '#6b5ce7' }]}>完结记录</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.manageBtn, { backgroundColor: '#fff3e0' }]}
                      onPress={() => navigation.navigate('ActivityApplyFinish', {
                        activityId: detail.baseInfo.id ?? activityId,
                        activityName: detail.baseInfo.name,
                      })}
                    >
                      <Ionicons name="checkmark-done-outline" size={16} color="#d67b14" />
                      <Text style={[styles.manageBtnText, { color: '#d67b14' }]}>申请完结</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {detail ? (
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <GlassFill isInteractive={false} />
          <TouchableOpacity
            style={[styles.joinBtn, isJoined && styles.cancelBtn, !isJoined && (isEnded || isFull) && styles.joinBtnDisabled]}
            onPress={isJoined ? handleCancel : confirmJoin}
            disabled={joining || !isJoined && (isEnded || isFull)}
          >
            {joining ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.joinBtnText}>
                {isJoined ? '取消报名' : isEnded ? '已结束' : isFull ? '名额已满' : '立即报名'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 20, paddingBottom: 150 },
  heroCard: {
    flexDirection: 'row',
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.45)' : 'white',
    borderRadius: 22,
    padding: 12,
    marginBottom: 24,
    overflow: 'hidden',
  },
  detailLogo: {
    width: 100,
    height: 100,
    borderRadius: 15,
    backgroundColor: '#eef3f1',
  },
  headerRight: { flex: 1, marginLeft: 15, justifyContent: 'space-between' },
  detailTitle: { fontSize: 18, fontWeight: '800', color: '#2c3e50', lineHeight: 25 },
  creditBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff3e0',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 4,
  },
  creditText: { color: '#e67e22', fontWeight: 'bold', fontSize: 14 },
  registeredCount: { color: '#95a5a6', fontSize: 13 },
  signPill: { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, marginTop: 4 },
  signPillText: { fontSize: 11, fontWeight: '700' },
  contentCard: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.45)' : 'white',
    borderRadius: 25,
    padding: 20,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 20 },
  infoTextContainer: { marginLeft: 12, flex: 1 },
  infoLabel: { fontSize: 12, color: '#95a5a6', marginBottom: 4 },
  infoVal: { fontSize: 15, color: '#34495e', fontWeight: '500', lineHeight: 22 },
  descSection: { marginTop: 25, paddingHorizontal: 5 },
  manageCard: {
    marginTop: 20,
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.45)' : 'white',
    borderRadius: 20,
    padding: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  manageCardTitle: { fontSize: 15, fontWeight: '800', color: '#2c3e50', marginBottom: 12 },
  manageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  manageBtn: {
    flexBasis: '46%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#e8f8f0',
  },
  manageBtnText: { fontSize: 13, fontWeight: '700', color: '#0f8f58' },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#2c3e50', marginBottom: 12 },
  description: { fontSize: 15, color: '#7f8c8d', lineHeight: 26 },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
    backgroundColor: '#ffffff',
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5ecef',
  },
  joinBtn: { backgroundColor: '#2ecc71', borderRadius: 18, padding: 18, alignItems: 'center' },
  joinBtnDisabled: { backgroundColor: '#bdc3c7' },
  cancelBtn: { backgroundColor: '#e74c3c' },
  joinBtnText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
});
