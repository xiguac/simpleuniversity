import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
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
import CachedImage from '../components/CachedImage';
import { fetchCanSignList } from '../api/puExtra';
import { checkManagePermissions, fetchMyManageEvents } from '../api/puManage';

const STATUS_TABS = [
  { key: 0, label: '全部' },
  { key: 1, label: '待审核' },
  { key: 2, label: '未开始' },
  { key: 3, label: '进行中' },
  { key: 4, label: '待完结' },
  { key: 5, label: '已完结' },
];

function extractList(res) {
  const d = res?.data;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.list)) return d.list;
  if (Array.isArray(d?.rows)) return d.rows;
  return [];
}

function getActivityId(item) {
  return String(item?.id ?? item?.activityId ?? item?.eventId ?? '');
}

function getActivityTitle(item) {
  return item?.name || item?.title || `活动 #${getActivityId(item)}`;
}

const ThumbImage = CachedImage;

function normalizeImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  return url.replace(/([^:]\/)\/+/g, '$1');
}

function getActivityCover(item) {
  if (typeof item?.logo === 'string' && item.logo) return normalizeImageUrl(item.logo);
  if (typeof item?.logo?.url === 'string' && item.logo.url) return normalizeImageUrl(item.logo.url);
  if (typeof item?.cover === 'string' && item.cover) return normalizeImageUrl(item.cover);
  return '';
}

function isActivityFinished(item) {
  const code = Number(item?.status);
  const text = String(item?.statusName || item?.statusText || item?.statusStr || '');
  if (code === 5 || code === 4 || code === 24) return true;
  if (text.includes('已完结') || text.includes('完结审核')) return true;
  return false;
}

function getStatusBadge(item) {
  const text = item?.statusName || item?.statusText || item?.statusStr || '';
  if (text) {
    const isGreen = text.includes('进行') || text.includes('报名') || text.includes('通过');
    const isOrange = text.includes('审') || text.includes('待完结');
    return {
      text,
      bg: isGreen ? '#e8f8f0' : isOrange ? '#fff3e0' : '#eef2f5',
      color: isGreen ? '#0f8f58' : isOrange ? '#d67b14' : '#63707a',
    };
  }
  const code = Number(item?.status);
  if (code === 1 || code === 20) return { text: '待审核', bg: '#fff3e0', color: '#d67b14' };
  if (code === 21) return { text: '报名中', bg: '#e8f8f0', color: '#0f8f58' };
  if (code === 2 || code === 22) return { text: '进行中', bg: '#e8f8f0', color: '#0f8f58' };
  if (code === 3 || code === 23) return { text: '待完结', bg: '#fff3e0', color: '#d67b14' };
  if (code === 4 || code === 24) return { text: '完结审核中', bg: '#eef8ff', color: '#2980b9' };
  if (code === 5) return { text: '已完结', bg: '#eef2f5', color: '#63707a' };
  return null;
}

export default function ActivityManageScreen() {
  const navigation = useNavigation();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { authFetchJson } = useAuth();

  const [token, setToken] = useState('');
  const [sid, setSid] = useState(null);

  const [permInfo, setPermInfo] = useState(null);
  const [permLoading, setPermLoading] = useState(true);

  const [activeStatus, setActiveStatus] = useState(0);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fallbackNote, setFallbackNote] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('user_data');
        if (!saved || !active) return;
        const { token: t, baseUserInfo } = JSON.parse(saved);
        setToken(t);
        setSid(baseUserInfo.sid);

        const perm = await checkManagePermissions(authFetchJson, t, baseUserInfo.sid);
        if (active) setPermInfo(perm);
      } catch (error) {
        if (error?.code !== 'AUTH_EXPIRED') {
          console.warn('加载活动管理权限失败:', error);
        }
      } finally {
        if (active) setPermLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authFetchJson]);

  const loadList = useCallback(
    async (targetPage = 1, isRefresh = false) => {
      if (!token || !sid) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const res = await fetchMyManageEvents(authFetchJson, token, sid, {
          page: targetPage,
          limit: 15,
          status: activeStatus,
          keyword: appliedSearch,
        });

        let list = extractList(res);
        let note = '';

        if (targetPage === 1 && list.length === 0 && (res?.code !== 0 || activeStatus === 0)) {
          try {
            const signList = await fetchCanSignList(authFetchJson, token, sid);
            if (Array.isArray(signList) && signList.length > 0) {
              const kw = appliedSearch.trim().toLowerCase();
              list = kw
                ? signList.filter((it) => getActivityTitle(it).toLowerCase().includes(kw))
                : signList;
              note = res?.code !== 0
                ? `管理列表接口返回「${res?.message || '暂无数据'}」，已自动展示可签到管理活动`
                : '我管理的活动为空，已展示当前可签到管理的活动';
            } else if (res?.code !== 0 && res?.message) {
              note = res.message;
            }
          } catch (_) {
            if (res?.code !== 0 && res?.message) note = res.message;
          }
        }

        setFallbackNote(note);
        if (targetPage === 1) {
          setItems(list);
        } else {
          setItems((prev) => {
            const seen = new Set(prev.map(getActivityId));
            const merged = [...prev];
            for (const it of list) {
              const id = getActivityId(it);
              if (!seen.has(id)) {
                seen.add(id);
                merged.push(it);
              }
            }
            return merged;
          });
        }
        setPage(targetPage);
        setHasMore(!note && list.length >= 15);
      } catch (error) {
        if (error?.code !== 'AUTH_EXPIRED') {
          setFallbackNote(error?.message || '加载管理活动失败');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authFetchJson, token, sid, activeStatus, appliedSearch]
  );

  useEffect(() => {
    if (token && sid) {
      loadList(1, false);
    }
  }, [token, sid, activeStatus, appliedSearch, loadList]);

  const renderHeader = () => (
    <View style={styles.headerWrap}>
      <View style={styles.heroCard}>
        <GlassFill radius={22} isInteractive={false} />
        <View style={styles.heroTop}>
          <View style={styles.heroTitleBox}>
            <Text style={styles.heroTitle}>活动管理中心</Text>
            <Text style={styles.heroSub}>
              {permInfo?.canCreateTip || '集中管理我发起与负责的校园活动'}
            </Text>
          </View>
        </View>

        {permInfo?.canCreate ? (
          <View style={styles.heroActions}>
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.82}
              onPress={() => navigation.navigate('CreateActivity')}
            >
              <Ionicons name="add-circle-outline" size={18} color="#ffffff" />
              <Text style={styles.primaryBtnText}>发起新活动</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryBtn}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('MemberManage')}
            >
              <Ionicons name="people-outline" size={16} color="#0f8f58" />
              <Text style={styles.secondaryBtnText}>按 ID 管成员</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <View style={styles.searchRow}>
        <TouchableOpacity
          style={styles.statusTrigger}
          activeOpacity={0.78}
          onPress={() => setStatusModalOpen(true)}
        >
          <Text style={styles.statusTriggerText} numberOfLines={1}>
            {STATUS_TABS.find((t) => t.key === activeStatus)?.label || '全部'}
          </Text>
          <Ionicons name="chevron-down" size={14} color="#0f8f58" />
        </TouchableOpacity>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={17} color="#8c9ba5" />
          <TextInput
            style={styles.searchInput}
            placeholder="搜索活动名称"
            placeholderTextColor="#9aa7b0"
            value={searchText}
            onChangeText={setSearchText}
            onSubmitEditing={() => setAppliedSearch(searchText)}
            returnKeyType="search"
          />
          {searchText ? (
            <TouchableOpacity
              onPress={() => {
                setSearchText('');
                setAppliedSearch('');
              }}
            >
              <Ionicons name="close-circle" size={17} color="#b5c0c8" />
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity style={styles.searchBtn} onPress={() => setAppliedSearch(searchText)}>
          <Text style={styles.searchBtnText}>搜索</Text>
        </TouchableOpacity>
      </View>

      {fallbackNote ? (
        <View style={styles.noteBanner}>
          <Ionicons name="information-circle-outline" size={15} color="#2980b9" />
          <Text style={styles.noteBannerText}>{fallbackNote}</Text>
        </View>
      ) : null}
    </View>
  );

  const renderCard = ({ item }) => {
    const id = getActivityId(item);
    const numId = Number(id);
    const title = getActivityTitle(item);
    const cover = getActivityCover(item);
    const badge = getStatusBadge(item);
    const finished = isActivityFinished(item);
    const timeText = item?.startTimeStr || item?.time || item?.startTime || '';
    const hasCount = Number(item?.joinUserCount || 0) > 0 || Number(item?.allowUserCount || 0) > 0;
    const countText = hasCount
      ? `已报名 ${item.joinUserCount ?? 0}${item?.allowUserCount ? `/${item.allowUserCount}` : ''}`
      : '';
    const metaParts = [];
    if (item?.credit != null && Number(item.credit) > 0) metaParts.push(`+${item.credit} 学分`);
    if (item?.address) metaParts.push(String(item.address));
    if (countText) metaParts.push(countText);

    return (
      <View style={styles.card}>
        <GlassFill radius={20} isInteractive={false} />
        <TouchableOpacity
          style={styles.cardBody}
          activeOpacity={0.78}
          onPress={() => navigation.navigate('ActivityDetail', {
            activityId: Number.isFinite(numId) ? numId : id,
            previewItem: item,
          })}
        >
          {cover ? (
            <ThumbImage uri={cover} style={styles.thumb} />
          ) : (
            <View style={[styles.thumb, styles.thumbPlaceholder]}>
              <Ionicons name="calendar-outline" size={24} color="#8fb8a5" />
            </View>
          )}
          <View style={styles.cardInfo}>
            <View style={styles.cardTitleRow}>
              <Text style={styles.cardTitle} numberOfLines={2}>{title}</Text>
              {badge ? (
                <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                  <Text style={[styles.statusBadgeText, { color: badge.color }]}>{badge.text}</Text>
                </View>
              ) : null}
            </View>
            {metaParts.length > 0 ? (
              <Text style={styles.cardMeta} numberOfLines={1}>{metaParts.join(' · ')}</Text>
            ) : null}
            {timeText ? (
              <Text style={styles.cardMeta} numberOfLines={1}>{String(timeText)}</Text>
            ) : null}
          </View>
        </TouchableOpacity>

        {permInfo?.canCreate ? (
          <>
            <View style={styles.cardDivider} />
            <View style={styles.actionGrid}>
              <TouchableOpacity
                style={styles.actionItem}
                onPress={() => navigation.navigate('MemberManage', { activityId: id, activityName: title })}
              >
                <Ionicons name="people-outline" size={15} color="#0f8f58" />
                <Text style={styles.actionText}>成员/审核</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionItem}
                onPress={() => navigation.navigate('ActivityPartialEdit', { activityId: id, activityName: title })}
              >
                <Ionicons name="time-outline" size={15} color="#2980b9" />
                <Text style={[styles.actionText, { color: '#2980b9' }]}>修改时间</Text>
              </TouchableOpacity>
              {finished ? (
                <TouchableOpacity
                  style={styles.actionItem}
                  onPress={() => navigation.navigate('ActivityFinishView', { activityId: id, activityName: title })}
                >
                  <Ionicons name="document-text-outline" size={15} color="#6b5ce7" />
                  <Text style={[styles.actionText, { color: '#6b5ce7' }]}>完结记录</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.actionItem}
                  onPress={() => navigation.navigate('ActivityApplyFinish', { activityId: id, activityName: title })}
                >
                  <Ionicons name="checkmark-done-outline" size={15} color="#d67b14" />
                  <Text style={[styles.actionText, { color: '#d67b14' }]}>申请完结</Text>
                </TouchableOpacity>
              )}
            </View>
          </>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item, idx) => getActivityId(item) || String(idx)}
        renderItem={renderCard}
        ListHeaderComponent={renderHeader}
        contentContainerStyle={{
          paddingTop: Math.max(headerHeight, 56) + 12,
          paddingBottom: Math.max(insets.bottom, 24) + 20,
          paddingHorizontal: 16,
          maxWidth: 720,
          width: '100%',
          alignSelf: 'center',
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadList(1, true)}
            tintColor="#0f8f58"
            colors={['#0f8f58']}
          />
        }
        onEndReached={() => {
          if (!loading && hasMore && items.length > 0) {
            loadList(page + 1, false);
          }
        }}
        onEndReachedThreshold={0.35}
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator color="#0f8f58" />
              <Text style={styles.emptyText}>正在加载活动...</Text>
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="albums-outline" size={38} color="#c3cfd6" />
              <Text style={styles.emptyTitle}>暂无管理的活动</Text>
              <Text style={styles.emptyText}>
                {permInfo?.canCreate
                  ? '可点击上方「发起新活动」或「按 ID 管成员」进入'
                  : '当前账号暂无发起活动权限'}
              </Text>
            </View>
          )
        }
      />

      <Modal
        visible={statusModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setStatusModalOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setStatusModalOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>筛选活动状态</Text>
              <TouchableOpacity style={styles.modalClose} onPress={() => setStatusModalOpen(false)}>
                <Ionicons name="close" size={19} color="#63707a" />
              </TouchableOpacity>
            </View>
            {STATUS_TABS.map((tab) => {
              const active = activeStatus === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.modalOption, active && styles.modalOptionActive]}
                  onPress={() => {
                    setActiveStatus(tab.key);
                    setStatusModalOpen(false);
                  }}
                >
                  <Text style={[styles.modalOptionText, active && styles.modalOptionTextActive]}>
                    {tab.label}
                  </Text>
                  {active ? <Ionicons name="checkmark-circle" size={19} color="#0f8f58" /> : null}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  headerWrap: { marginBottom: 8 },
  heroCard: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.52)' : '#ffffff',
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 14,
    elevation: 3,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroTitleBox: { flex: 1 },
  heroTitle: { fontSize: 19, fontWeight: '800', color: '#2c3e50', marginBottom: 4 },
  heroSub: { fontSize: 13, color: '#7f8c8d', lineHeight: 19 },
  permRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  permChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  chipOk: { backgroundColor: '#e8f8f0' },
  chipOkText: { color: '#0f8f58', fontSize: 12, fontWeight: '600' },
  chipInfo: { backgroundColor: '#eef8ff' },
  chipInfoText: { color: '#2980b9', fontSize: 12, fontWeight: '600' },
  chipMuted: { backgroundColor: '#eef2f5' },
  chipMutedText: { color: '#6b7b86', fontSize: 12, fontWeight: '600' },
  permChipText: { fontSize: 12, fontWeight: '600' },
  heroActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  primaryBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0f8f58',
    paddingVertical: 11,
    borderRadius: 14,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#e8f8f0',
    paddingVertical: 11,
    borderRadius: 14,
  },
  secondaryBtnText: { color: '#0f8f58', fontSize: 14, fontWeight: '700' },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  statusTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#e8f8f0',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 42,
    minWidth: 74,
  },
  statusTriggerText: { fontSize: 13, fontWeight: '700', color: '#0f8f58' },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#2c3e50' },
  searchBtn: {
    backgroundColor: '#0f8f58',
    borderRadius: 14,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 28, 34, 0.36)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 24,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#2c3e50' },
  modalClose: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#f2f5f7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginBottom: 4,
  },
  modalOptionActive: { backgroundColor: '#e8f8f0' },
  modalOptionText: { fontSize: 14, fontWeight: '600', color: '#2c3e50' },
  modalOptionTextActive: { color: '#0f8f58', fontWeight: '700' },
  noteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#eef8ff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 6,
  },
  noteBannerText: { flex: 1, fontSize: 12, color: '#2980b9', lineHeight: 18 },
  card: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.52)' : '#ffffff',
    borderRadius: 20,
    marginBottom: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  cardBody: { flexDirection: 'row', padding: 14, gap: 12 },
  thumb: { width: 68, height: 68, borderRadius: 14, backgroundColor: '#eaf2ee' },
  thumbPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  cardInfo: { flex: 1, justifyContent: 'space-between' },
  cardTitleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: '#2c3e50', lineHeight: 21 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  cardMeta: { fontSize: 12, color: '#7f8c8d', marginTop: 3 },
  cardDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#e9eff2', marginHorizontal: 14 },
  actionGrid: { flexDirection: 'row', paddingVertical: 10, paddingHorizontal: 8 },
  actionItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  actionText: { fontSize: 12, fontWeight: '600', color: '#0f8f58' },
  emptyBox: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#5c6b73' },
  emptyText: { fontSize: 13, color: '#95a5a6', textAlign: 'center' },
});
