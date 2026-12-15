import React, { useEffect, useState } from 'react';
import { buildPuHeaders } from '../api/puApi';
import { fetchPersonalCredit } from '../api/puExtra';
import { ActivityIndicator, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import GlassFill, { nativeGlass } from '../ui/GlassFill';
import CachedImage from '../components/CachedImage';
import AccountSwitcherModal from '../components/AccountSwitcherModal';

const UniversalImage = CachedImage;

export default function ProfileScreen() {
  const navigation = useNavigation();
  const { authFetchJson, savedAccounts } = useAuth();
  const [userInfo, setUserInfo] = useState(null);
  const [creditData, setCreditData] = useState({ totalCredit: '0.00', cx: '100%' });
  const [laborSummary, setLaborSummary] = useState(null);
  const [laborAttempt, setLaborAttempt] = useState(0);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const token = userInfo?.token;
  const sid = userInfo?.baseUserInfo?.sid;

  useEffect(() => {
    const loadData = async () => {
      try {
        const savedData = await AsyncStorage.getItem('user_data');
        if (savedData) {
          const userData = JSON.parse(savedData);
          setUserInfo(userData);

          const resJson = await authFetchJson('https://apis.pocketuni.net/apis/user/pc-info', {
            method: 'POST',
            headers: buildPuHeaders(userData.token, userData.baseUserInfo.sid),
            body: JSON.stringify({}),
          });

          // pc-info 返回：{credit, cx, event, tribe, ...}；cx 即诚信度
          if (resJson.code === 0 && resJson.data) {
            setCreditData({
              totalCredit: resJson.data.credit ?? '0.00',
              cx: resJson.data.cx ?? '100%',
            });
          }
        }
      } catch (error) {
        if (error.code !== 'AUTH_EXPIRED') {
          console.error('Failed to load profile data:', error);
        }
      }
    };

    loadData();
  }, [authFetchJson]);

  useEffect(() => {
    if (!token || sid == null) return undefined;

    let active = true;
    setLaborSummary(null);
    (async () => {
      try {
        const response = await fetchPersonalCredit(authFetchJson, token, sid);
        if (response?.code !== 0 || !response.data) {
          throw new Error(response?.message || response?.msg || '加载失败');
        }
        const { showLabor, creditLabor } = response.data;
        if (active && Number(showLabor) === 1) {
          const score = Number(creditLabor);
          setLaborSummary({
            value: creditLabor != null && creditLabor !== '' && Number.isFinite(score)
              ? score.toFixed(2)
              : '暂无成绩',
          });
        }
      } catch (error) {
        if (active && error.code !== 'AUTH_EXPIRED') {
          setLaborSummary({ error: true });
        }
      }
    })();
    return () => { active = false; };
  }, [authFetchJson, laborAttempt, sid, token]);

  if (!userInfo) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2ecc71" />
      </View>
    );
  }

  const avatarUrl =
    userInfo.baseUserInfo?.avatar?.url ||
    userInfo.fullProfile?.face ||
    'https://img.pocketuni.net/data/lzlg/sys_pic/boydefault.png';

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.userCard}>
          <GlassFill radius={25} />
          <UniversalImage uri={avatarUrl} style={styles.avatarImage} />
          <View style={styles.userTextContent}>
            <Text style={styles.userName} numberOfLines={1}>{userInfo.fullProfile?.realname || '未登录'}</Text>
            <Text style={styles.schoolName} numberOfLines={1}>{userInfo.fullProfile?.school || '未知学校'}</Text>
          </View>
          <TouchableOpacity
            style={styles.switchPill}
            activeOpacity={0.78}
            onPress={() => setSwitcherOpen(true)}
          >
            <Ionicons name="swap-horizontal-outline" size={15} color="#0f8f58" />
            <Text style={styles.switchPillText}>
              切换{savedAccounts.length > 1 ? `(${savedAccounts.length})` : ''}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.row}>
          <TouchableOpacity
            style={[styles.smallCard, laborSummary && styles.smallCardCompact]}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('Credit', { puType: 0, title: '实践学分' })}
          >
            <GlassFill radius={20} />
            <View style={styles.smallCardHeader}>
              <Text style={styles.cardLabel}>实践学分</Text>
              <Ionicons name="chevron-forward" size={14} color="#b2c0c6" />
            </View>
            <Text style={[styles.cardValue, laborSummary && styles.cardValueCompact]}>{creditData.totalCredit}</Text>
          </TouchableOpacity>
          <View style={[styles.smallCard, laborSummary && styles.smallCardCompact]}>
            <GlassFill radius={20} />
            <Text style={styles.cardLabel}>诚信度</Text>
            <Text style={[styles.cardValue, laborSummary && styles.cardValueCompact, { color: '#3498db' }]}>{creditData.cx}</Text>
          </View>
          {laborSummary ? (
            <TouchableOpacity
              style={[styles.smallCard, styles.smallCardCompact]}
              activeOpacity={0.7}
              onPress={() => {
                if (laborSummary.error) {
                  setLaborAttempt((value) => value + 1);
                } else {
                  navigation.navigate('Credit', { puType: 1, title: '劳育成绩' });
                }
              }}
            >
              <GlassFill radius={20} />
              <View style={styles.smallCardHeader}>
                <Text style={styles.cardLabel}>劳育成绩</Text>
                <Ionicons name="chevron-forward" size={14} color="#b2c0c6" />
              </View>
              <Text style={[styles.cardValue, styles.cardValueCompact, laborSummary.error && styles.laborRetryText]}>
                {laborSummary.error ? '重试' : laborSummary.value}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity style={styles.listCard} activeOpacity={0.7} onPress={() => navigation.navigate('MyActivities')}>
          <GlassFill radius={20} />
          <View style={styles.listLeft}>
            <View style={[styles.listIconBg, { backgroundColor: '#eef8ff' }]}>
              <Ionicons name="reader-outline" size={20} color="#3498db" />
            </View>
            <Text style={styles.listCardText}>我的活动</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#ccc" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.listCard} activeOpacity={0.7} onPress={() => navigation.navigate('TribeList')}>
          <GlassFill radius={20} />
          <View style={styles.listLeft}>
            <View style={[styles.listIconBg, { backgroundColor: '#e8f8f0' }]}>
              <Ionicons name="people-outline" size={20} color="#2ecc71" />
            </View>
            <Text style={styles.listCardText}>我的部落</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#ccc" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.listCard} activeOpacity={0.7} onPress={() => navigation.navigate('StaffSign')}>
          <GlassFill radius={20} />
          <View style={styles.listLeft}>
            <View style={[styles.listIconBg, { backgroundColor: '#fff3e0' }]}>
              <Ionicons name="qr-code-outline" size={20} color="#e67e22" />
            </View>
            <View>
              <Text style={styles.listCardText}>签到/签退</Text>
              <Text style={styles.listCardSub}>扫码、相册识别与用户库</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#ccc" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.listCard} activeOpacity={0.7} onPress={() => navigation.navigate('CreditRecognition')}>
          <GlassFill radius={20} />
          <View style={styles.listLeft}>
            <View style={[styles.listIconBg, { backgroundColor: '#e8f8f0' }]}>
              <Ionicons name="ribbon-outline" size={20} color="#0f8f58" />
            </View>
            <View>
              <Text style={styles.listCardText}>学分认定</Text>
              <Text style={styles.listCardSub}>学分认定申请与进度查询</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#ccc" />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.listCard}
          activeOpacity={0.7}
          onPress={() => Linking.openURL('https://github.com/xiguac/simpleuniversity')}
        >
          <GlassFill radius={20} />
          <View style={styles.listLeft}>
            <View style={[styles.listIconBg, { backgroundColor: '#f2f0fa' }]}>
              <Ionicons name="logo-github" size={20} color="#7d6ee0" />
            </View>
            <View>
              <Text style={styles.listCardText}>开源地址</Text>
              <Text style={styles.listCardSub}>xiguac/simpleuniversity</Text>
            </View>
          </View>
          <Ionicons name="open-outline" size={18} color="#ccc" />
        </TouchableOpacity>
      </ScrollView>
      <AccountSwitcherModal
        visible={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
        onAddAccount={() => navigation.navigate('AddAccount')}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f8f9fa' },
  container: { flex: 1, backgroundColor: '#f8f9fa' },
  content: { paddingTop: 18, paddingBottom: 130 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  userCard: {
    flexDirection: 'row',
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.45)' : 'white',
    marginHorizontal: 20,
    marginTop: 8,
    padding: 25,
    borderRadius: 25,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 15,
    elevation: 3,
  },
  avatarImage: { width: 74, height: 74, borderRadius: 37, marginRight: 20, backgroundColor: '#f0f0f0' },
  userTextContent: { flex: 1, justifyContent: 'center', minWidth: 0 },
  switchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#e8f7ef',
    marginLeft: 8,
  },
  switchPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0f8f58',
  },
  userName: { fontSize: 22, fontWeight: 'bold', color: '#2c3e50', marginBottom: 4 },
  schoolName: { color: '#7f8c8d', fontSize: 14 },
  row: { flexDirection: 'row', paddingHorizontal: 10, marginTop: 10, marginBottom: 12 },
  smallCard: {
    flex: 1,
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.45)' : 'white',
    margin: 10,
    paddingVertical: 24,
    paddingHorizontal: 18,
    borderRadius: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  smallCardCompact: { marginHorizontal: 5, paddingHorizontal: 8, paddingVertical: 20 },
  smallCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardLabel: { color: '#95a5a6', fontSize: 13, marginBottom: 8 },
  cardValue: { fontSize: 22, fontWeight: 'bold', color: '#2ecc71' },
  cardValueCompact: { fontSize: 19 },
  listCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.45)' : 'white',
    marginHorizontal: 20,
    marginTop: 10,
    padding: 20,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 10,
    elevation: 2,
  },
  laborLabel: { flexShrink: 1 },
  laborValue: { flexShrink: 1, color: '#2ecc71', fontSize: 20, fontWeight: '800', textAlign: 'right' },
  laborRetry: { justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6 },
  laborRetryText: { color: '#2ecc71', fontSize: 14, fontWeight: '700' },
  listLeft: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  listIconBg: { width: 36, height: 36, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 15 },
  listCardText: { fontSize: 16, fontWeight: '600', color: '#2c3e50' },
  listCardSub: { fontSize: 12, color: '#95a5a6', marginTop: 2 },
});
