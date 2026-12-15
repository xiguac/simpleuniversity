import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  ScrollView,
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
import { fetchCanSignList } from '../api/puExtra';
import {
  checkManagePermissions,
  fetchMemberAuditList,
  fetchMemberList,
  memberCancelSignIn,
  memberCancelSignOut,
  memberSignIn,
  memberSignOut,
  passMemberAudit,
  rejectMemberAudit,
  removeActivityMember,
  setMemberSignManager,
} from '../api/puManage';

const TABS = [
  { key: 'members', label: '成员管理' },
  { key: 'audit', label: '报名审核' },
];

export default function MemberManageScreen({ route }) {
  const navigation = useNavigation();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { authFetchJson } = useAuth();

  const initialActivityId = route?.params?.activityId ? String(route.params.activityId) : '';
  const initialTitle = route?.params?.activityName || '';

  const [token, setToken] = useState('');
  const [sid, setSid] = useState(null);

  const [permInfo, setPermInfo] = useState(null);
  const [permLoading, setPermLoading] = useState(true);
  const [manageableList, setManageableList] = useState([]);

  const [activityId, setActivityId] = useState(initialActivityId);
  const [activityInput, setActivityInput] = useState(initialActivityId);
  const [activityName, setActivityName] = useState(initialTitle);

  const [activeTab, setActiveTab] = useState('members');
  const [searchText, setSearchText] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('user_data');
        if (!saved || !active) return;
        const { token: t, baseUserInfo } = JSON.parse(saved);
        setToken(t);
        setSid(baseUserInfo.sid);

        const [perm, signList] = await Promise.allSettled([
          checkManagePermissions(authFetchJson, t, baseUserInfo.sid),
          fetchCanSignList(authFetchJson, t, baseUserInfo.sid),
        ]);
        if (!active) return;
        if (perm.status === 'fulfilled') {
          setPermInfo(perm.value);
        } else if (perm.reason?.code === 'AUTH_EXPIRED') {
          throw perm.reason;
        }
        if (signList.status === 'fulfilled') {
          setManageableList(Array.isArray(signList.value) ? signList.value : []);
        }
      } catch (error) {
        if (error.code !== 'AUTH_EXPIRED') {
          console.warn('加载管理权限信息失败:', error);
        }
      } finally {
        if (active) setPermLoading(false);
      }
    })();
    return () => { active = false; };
  }, [authFetchJson]);

  const loadList = useCallback(async (targetPage = 1, isRefresh = false) => {
    if (!token || sid == null || !activityId) return;
    if (isRefresh) setRefreshing(true);
    setLoading(true);
    try {
      const fetcher = activeTab === 'members' ? fetchMemberList : fetchMemberAuditList;
      const json = await fetcher(authFetchJson, token, sid, {
        activityId,
        realname: appliedSearch,
        page: targetPage,
        limit: 15,
      });
      if (json?.code !== 0) {
        Alert.alert('提示', json?.message || '获取列表失败');
        return;
      }
      const list = json?.data?.list || [];
      setHasMore(list.length >= 15);
      setPage(targetPage);
      if (targetPage === 1) {
        setItems(list);
      } else {
        setItems((prev) => {
          const seen = new Set(prev.map((x) => String(x.id)));
          return [...prev, ...list.filter((x) => !seen.has(String(x.id)))];
        });
      }
    } catch (error) {
      if (error.code !== 'AUTH_EXPIRED') {
        Alert.alert('错误', error?.message || '请求失败');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activityId, activeTab, appliedSearch, authFetchJson, sid, token]);

  useEffect(() => {
    if (token && sid != null && activityId) {
      setSelectedIds([]);
      setBatchMode(false);
      loadList(1, true);
    }
  }, [activeTab, activityId, appliedSearch, loadList, sid, token]);

  const runAction = async (idKey, fn, successText) => {
    setBusyId(idKey);
    try {
      const json = await fn();
      if (json?.code === 0) {
        if (successText) Alert.alert('完成', successText);
        setSelectedIds([]);
        setBatchMode(false);
        await loadList(1, true);
      } else {
        Alert.alert('提示', json?.message || '操作失败');
      }
    } catch (error) {
      if (error.code !== 'AUTH_EXPIRED') {
        Alert.alert('错误', error?.message || '网络请求失败');
      }
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemove = (member) => {
    Alert.alert('移除成员', `确认将「${member.realname || '该成员'}」移出活动吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '确认移除',
        style: 'destructive',
        onPress: () => runAction(
          member.id,
          () => removeActivityMember(authFetchJson, token, sid, { activityId, ids: [member.id] }),
          '已移除成员'
        ),
      },
    ]);
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === items.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((x) => x.id));
    }
  };

  const applyActivityId = () => {
    const trimmed = activityInput.trim();
    if (!trimmed || !/^\d+$/.test(trimmed)) {
      Alert.alert('提示', '请输入有效的数字活动 ID');
      return;
    }
    setActivityName('');
    setActivityId(trimmed);
  };

  const renderActivitySelector = () => (
    <View style={styles.card}>
      <GlassFill radius={20} />
      <Text style={styles.sectionTitle}>选择要管理的活动</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.idInput}
          value={activityInput}
          onChangeText={setActivityInput}
          placeholder="输入活动 ID（如 5912345）"
          placeholderTextColor="#95a5a6"
          keyboardType="numeric"
        />
        <TouchableOpacity style={styles.primaryBtn} onPress={applyActivityId}>
          <Text style={styles.primaryBtnText}>进入</Text>
        </TouchableOpacity>
      </View>

      {manageableList.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickList}>
          {manageableList.map((act) => {
            const selected = String(act.id) === String(activityId);
            return (
              <TouchableOpacity
                key={String(act.id)}
                style={[styles.quickChip, selected && styles.quickChipActive]}
                onPress={() => {
                  setActivityInput(String(act.id));
                  setActivityName(act.name || '');
                  setActivityId(String(act.id));
                }}
              >
                <Text style={[styles.quickChipText, selected && styles.quickChipTextActive]} numberOfLines={1}>
                  {act.name || `活动 ${act.id}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {activityId ? (
        <View style={styles.currentActBar}>
          <Text style={styles.currentActText} numberOfLines={1}>
            当前：{activityName ? `${activityName} (#${activityId})` : `活动 #${activityId}`}
          </Text>
          <TouchableOpacity
            style={styles.linkBtn}
            onPress={() => navigation.navigate('ActivityFinishView', { activityId, activityName })}
          >
            <Ionicons name="document-text-outline" size={14} color="#0f8f58" />
            <Text style={styles.linkBtnText}>完结查看</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );

  const renderMemberItem = ({ item }) => {
    const isCreator = Number(item.isAdd) === 1;
    const isSigner = item.isSignManager === '是';
    const isBusy = busyId === item.id;
    const isSelected = selectedIds.includes(item.id);

    if (activeTab === 'audit') {
      return (
        <View style={styles.itemCard}>
          <GlassFill radius={18} />
          <View style={styles.itemTop}>
            {batchMode ? (
              <TouchableOpacity style={styles.checkbox} onPress={() => toggleSelect(item.id)}>
                <Ionicons
                  name={isSelected ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={isSelected ? '#0f8f58' : '#95a5a6'}
                />
              </TouchableOpacity>
            ) : null}
            <View style={styles.itemMain}>
              <View style={styles.nameRow}>
                <Text style={styles.itemName}>{item.realname || '未知用户'}</Text>
                {item.isTemp ? (
                  <View style={styles.tagAmber}><Text style={styles.tagAmberText}>替补</Text></View>
                ) : null}
              </View>
              <Text style={styles.itemMeta}>
                {[item.username, item.year ? `${20 + Number(item.year)}级` : '', item.college].filter(Boolean).join(' · ')}
              </Text>
              {item.createdAt ? (
                <Text style={styles.itemSub}>报名时间：{String(item.createdAt).slice(0, 16)}</Text>
              ) : null}
            </View>
          </View>

          {!batchMode ? (
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.opBtn, styles.opBtnDanger]}
                disabled={isBusy}
                onPress={() => runAction(item.id, () => rejectMemberAudit(authFetchJson, token, sid, { activityId, ids: [item.id] }))}
              >
                <Text style={styles.opBtnDangerText}>拒绝</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.opBtn, styles.opBtnPrimary]}
                disabled={isBusy}
                onPress={() => runAction(item.id, () => passMemberAudit(authFetchJson, token, sid, { activityId, ids: [item.id] }))}
              >
                <Text style={styles.opBtnPrimaryText}>同意</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      );
    }

    return (
      <View style={styles.itemCard}>
        <GlassFill radius={18} />
        <View style={styles.itemTop}>
          <View style={styles.itemMain}>
            <View style={styles.nameRow}>
              <Text style={styles.itemName}>{item.realname || '未知用户'}</Text>
              {isCreator ? <View style={styles.tagGreen}><Text style={styles.tagGreenText}>管理员</Text></View> : null}
              {!isCreator && isSigner ? <View style={styles.tagBlue}><Text style={styles.tagBlueText}>签到员</Text></View> : null}
              {item.isSignIn ? (
                <View style={styles.tagNeutral}><Text style={styles.tagNeutralText}>{item.isSignIn}</Text></View>
              ) : null}
              {item.isSignOut && item.isSignOut !== '无需签退' ? (
                <View style={styles.tagNeutral}><Text style={styles.tagNeutralText}>{item.isSignOut}</Text></View>
              ) : null}
            </View>
            <Text style={styles.itemMeta}>
              {[item.username, item.year ? `${20 + Number(item.year)}级` : '', item.college].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>

        {!isCreator ? (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.opBtn}
              disabled={isBusy}
              onPress={() => runAction(
                item.id,
                () => setMemberSignManager(authFetchJson, token, sid, {
                  activityId,
                  id: item.id,
                  isManager: isSigner ? 0 : 1,
                })
              )}
            >
              <Text style={styles.opBtnText}>{isSigner ? '取消签到员' : '设签到员'}</Text>
            </TouchableOpacity>

            {Number(item.showSignInOut) === 1 && item.isSignIn === '未签到' ? (
              <TouchableOpacity
                style={[styles.opBtn, styles.opBtnPrimary]}
                disabled={isBusy}
                onPress={() => runAction(item.id, () => memberSignIn(authFetchJson, token, sid, { activityId, ids: [item.id] }))}
              >
                <Text style={styles.opBtnPrimaryText}>签到</Text>
              </TouchableOpacity>
            ) : null}

            {Number(item.showSignInOut) === 1 && item.isSignIn === '已签到' ? (
              <TouchableOpacity
                style={styles.opBtn}
                disabled={isBusy}
                onPress={() => runAction(item.id, () => memberCancelSignIn(authFetchJson, token, sid, { activityId, id: item.id }))}
              >
                <Text style={styles.opBtnText}>取消签到</Text>
              </TouchableOpacity>
            ) : null}

            {Number(item.showSignInOut) === 1 && item.isSignIn === '已签到' && item.isSignOut === '未签退' ? (
              <TouchableOpacity
                style={[styles.opBtn, styles.opBtnPrimary]}
                disabled={isBusy}
                onPress={() => runAction(item.id, () => memberSignOut(authFetchJson, token, sid, { activityId, ids: [item.id] }))}
              >
                <Text style={styles.opBtnPrimaryText}>签退</Text>
              </TouchableOpacity>
            ) : null}

            {Number(item.showSignInOut) === 1 && item.isSignOut === '已签退' ? (
              <TouchableOpacity
                style={styles.opBtn}
                disabled={isBusy}
                onPress={() => runAction(item.id, () => memberCancelSignOut(authFetchJson, token, sid, { activityId, id: item.id }))}
              >
                <Text style={styles.opBtnText}>取消签退</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[styles.opBtn, styles.opBtnDanger]}
              disabled={isBusy}
              onPress={() => confirmRemove(item)}
            >
              <Text style={styles.opBtnDangerText}>移除</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    );
  };

  const topPad = Math.max(headerHeight, 56) + 12;

  return (
    <View style={styles.container}>
      <FlatList
        data={activityId ? items : []}
        keyExtractor={(item, index) => `${item.id ?? index}`}
        renderItem={renderMemberItem}
        contentContainerStyle={[
          styles.listContent,
          { paddingTop: topPad, paddingBottom: insets.bottom + 90, maxWidth: 720, width: '100%', alignSelf: 'center' },
        ]}
        refreshing={refreshing}
        onRefresh={() => loadList(1, true)}
        onEndReached={() => {
          if (!loading && hasMore && activityId) loadList(page + 1);
        }}
        onEndReachedThreshold={0.25}
        ListHeaderComponent={
          <View>
            {renderActivitySelector()}
            {activityId ? (
              <View style={styles.toolbar}>
                <View style={styles.tabRow}>
                  {TABS.map((t) => {
                    const active = activeTab === t.key;
                    return (
                      <TouchableOpacity
                        key={t.key}
                        style={[styles.tabBtn, active && styles.tabBtnActive]}
                        onPress={() => setActiveTab(t.key)}
                      >
                        <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.searchRow}>
                  <TextInput
                    style={styles.searchInput}
                    value={searchText}
                    onChangeText={setSearchText}
                    placeholder="按姓名筛选成员"
                    placeholderTextColor="#95a5a6"
                    returnKeyType="search"
                    onSubmitEditing={() => setAppliedSearch(searchText.trim())}
                  />
                  <TouchableOpacity style={styles.searchBtn} onPress={() => setAppliedSearch(searchText.trim())}>
                    <Ionicons name="search" size={16} color="#fff" />
                  </TouchableOpacity>
                  {activeTab === 'audit' && items.length > 0 ? (
                    <TouchableOpacity
                      style={[styles.batchBtn, batchMode && styles.batchBtnActive]}
                      onPress={() => {
                        setBatchMode((v) => !v);
                        setSelectedIds([]);
                      }}
                    >
                      <Text style={[styles.batchBtnText, batchMode && styles.batchBtnTextActive]}>
                        {batchMode ? '退出批量' : '批量审核'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {activeTab === 'audit' && batchMode ? (
                  <View style={styles.batchBar}>
                    <TouchableOpacity onPress={toggleSelectAll}>
                      <Text style={styles.batchSelectText}>
                        {selectedIds.length === items.length ? '取消全选' : '全选当前页'}（已选 {selectedIds.length}）
                      </Text>
                    </TouchableOpacity>
                    <View style={styles.batchActions}>
                      <TouchableOpacity
                        style={[styles.opBtn, styles.opBtnDanger]}
                        disabled={selectedIds.length === 0 || busyId === 'batch'}
                        onPress={() => runAction(
                          'batch',
                          () => rejectMemberAudit(authFetchJson, token, sid, { activityId, ids: selectedIds }),
                          '已完成批量拒绝'
                        )}
                      >
                        <Text style={styles.opBtnDangerText}>批量拒绝</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.opBtn, styles.opBtnPrimary]}
                        disabled={selectedIds.length === 0 || busyId === 'batch'}
                        onPress={() => runAction(
                          'batch',
                          () => passMemberAudit(authFetchJson, token, sid, { activityId, ids: selectedIds }),
                          '已完成批量通过'
                        )}
                      >
                        <Text style={styles.opBtnPrimaryText}>批量通过</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          activityId ? (
            <View style={styles.emptyBox}>
              {loading ? (
                <ActivityIndicator size="small" color="#0f8f58" />
              ) : (
                <Text style={styles.mutedText}>{activeTab === 'members' ? '暂无活动成员' : '暂无待审核报名'}</Text>
              )}
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  listContent: { paddingHorizontal: 16 },
  card: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.55)' : '#fff',
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#20323a', marginBottom: 8 },
  permGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  permChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  permChipText: { fontSize: 12, fontWeight: '600' },
  chipOk: { backgroundColor: '#e8f8f0' },
  chipOkText: { color: '#0f8f58' },
  chipWarn: { backgroundColor: '#fff3e0' },
  chipWarnText: { color: '#d35400' },
  chipNeutral: { backgroundColor: '#eef2f3' },
  chipNeutralText: { color: '#5d6d7e' },
  tipText: { marginTop: 8, fontSize: 12, color: '#7f8c8d' },
  mutedText: { fontSize: 13, color: '#95a5a6' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  idInput: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#f4f7f6',
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#20323a',
  },
  primaryBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#0f8f58',
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  quickList: { marginTop: 10 },
  quickChip: {
    maxWidth: 180,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: '#eef2f3',
    marginRight: 8,
  },
  quickChipActive: { backgroundColor: '#e8f8f0', borderWidth: 1, borderColor: '#0f8f58' },
  quickChipText: { fontSize: 12, color: '#4f5d66' },
  quickChipTextActive: { color: '#0f8f58', fontWeight: '700' },
  currentActBar: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e1e8ea',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  currentActText: { flex: 1, fontSize: 13, color: '#2c3e50', fontWeight: '600' },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#e8f8f0',
  },
  linkBtnText: { fontSize: 12, color: '#0f8f58', fontWeight: '700' },
  toolbar: { marginBottom: 10 },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#e9eff0',
    alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: '#0f8f58' },
  tabText: { fontSize: 14, fontWeight: '600', color: '#5d6d7e' },
  tabTextActive: { color: '#fff' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    fontSize: 13,
    color: '#20323a',
  },
  searchBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#0f8f58',
    justifyContent: 'center',
    alignItems: 'center',
  },
  batchBtn: {
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  batchBtnActive: { backgroundColor: '#20323a' },
  batchBtnText: { fontSize: 12, fontWeight: '600', color: '#20323a' },
  batchBtnTextActive: { color: '#fff' },
  batchBar: {
    marginTop: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  batchSelectText: { fontSize: 13, fontWeight: '600', color: '#0f8f58' },
  batchActions: { flexDirection: 'row', gap: 8 },
  itemCard: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.6)' : '#fff',
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
  },
  itemTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  checkbox: { paddingTop: 2 },
  itemMain: { flex: 1 },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  itemName: { fontSize: 15, fontWeight: '700', color: '#20323a' },
  itemMeta: { fontSize: 12, color: '#73848d', marginTop: 4 },
  itemSub: { fontSize: 12, color: '#95a5a6', marginTop: 2 },
  tagGreen: { backgroundColor: '#e8f8f0', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  tagGreenText: { fontSize: 11, color: '#0f8f58', fontWeight: '700' },
  tagBlue: { backgroundColor: '#eef6fc', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  tagBlueText: { fontSize: 11, color: '#2980b9', fontWeight: '700' },
  tagAmber: { backgroundColor: '#fff3e0', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  tagAmberText: { fontSize: 11, color: '#e67e22', fontWeight: '700' },
  tagNeutral: { backgroundColor: '#f1f4f5', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  tagNeutralText: { fontSize: 11, color: '#5d6d7e' },
  actionRow: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e8eef0',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  opBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#eef2f3',
  },
  opBtnText: { fontSize: 12, fontWeight: '600', color: '#2c3e50' },
  opBtnPrimary: { backgroundColor: '#e8f8f0' },
  opBtnPrimaryText: { fontSize: 12, fontWeight: '700', color: '#0f8f58' },
  opBtnDanger: { backgroundColor: '#fdecec' },
  opBtnDangerText: { fontSize: 12, fontWeight: '700', color: '#d63031' },
  emptyBox: { paddingVertical: 32, alignItems: 'center' },
});
