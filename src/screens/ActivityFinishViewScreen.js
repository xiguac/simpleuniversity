import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import GlassFill, { nativeGlass } from '../ui/GlassFill';
import { fetchActivityDetail } from '../api/puExtra';
import { fetchActivityAuditInfo, fetchActivityFinishInfo } from '../api/puManage';

function Row({ label, value }) {
  if (value === undefined || value === null || value === '') return null;
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{String(value)}</Text>
    </View>
  );
}

export default function ActivityFinishViewScreen({ route }) {
  const { activityId, activityName } = route.params || {};
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { authFetchJson } = useAuth();

  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [finishInfo, setFinishInfo] = useState(null);
  const [auditInfo, setAuditInfo] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('user_data');
        if (!saved || !active) return;
        const { token, baseUserInfo } = JSON.parse(saved);

        const [detailRes, finishRes, auditRes] = await Promise.allSettled([
          fetchActivityDetail(authFetchJson, token, baseUserInfo.sid, activityId),
          fetchActivityFinishInfo(authFetchJson, token, baseUserInfo.sid, activityId),
          fetchActivityAuditInfo(authFetchJson, token, baseUserInfo.sid, activityId),
        ]);

        for (const r of [detailRes, finishRes, auditRes]) {
          if (r.status === 'rejected' && r.reason?.code === 'AUTH_EXPIRED') {
            throw r.reason;
          }
        }
        if (!active) return;
        if (detailRes.status === 'fulfilled' && detailRes.value?.code === 0) {
          setDetail(detailRes.value.data);
        }
        if (finishRes.status === 'fulfilled' && finishRes.value?.code === 0) {
          setFinishInfo(finishRes.value.data);
        }
        if (auditRes.status === 'fulfilled' && auditRes.value?.code === 0) {
          setAuditInfo(auditRes.value.data);
        }
      } catch (error) {
        if (error.code !== 'AUTH_EXPIRED') {
          Alert.alert('错误', '加载完结详情失败');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [activityId, authFetchJson]);

  const topPad = Math.max(headerHeight, 56) + 12;
  const baseInfo = detail?.baseInfo;
  const auditNodes = Array.isArray(auditInfo?.info) ? auditInfo.info : [];

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0f8f58" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingTop: topPad, paddingBottom: insets.bottom + 40, maxWidth: 720, width: '100%', alignSelf: 'center' },
      ]}
    >
      <View style={styles.card}>
        <GlassFill radius={20} />
        <Text style={styles.title}>{baseInfo?.name || activityName || `活动 #${activityId}`}</Text>
        <Row label="活动状态" value={baseInfo?.statusName} />
        <Row label="活动时间" value={baseInfo?.startTime && baseInfo?.endTime ? `${baseInfo.startTime} ~ ${baseInfo.endTime}` : ''} />
        <Row label="参与人数" value={baseInfo ? `${baseInfo.joinUserCount ?? 0} / ${baseInfo.allowUserCount ?? 0}` : ''} />
      </View>

      <View style={styles.card}>
        <GlassFill radius={20} />
        <Text style={styles.sectionTitle}>完结信息</Text>
        {finishInfo ? (
          <>
            <Row label="提交时间" value={finishInfo.createdAt} />
            <Row label="活动经费" value={finishInfo.pay} />
            <Row label="心得填写人数" value={finishInfo.workUserCount} />
            <Row label="心得通过人数" value={finishInfo.workPassCount} />
            <Text style={styles.summaryLabel}>活动总结</Text>
            <Text style={styles.summaryText}>{finishInfo.content || '暂无总结内容'}</Text>
          </>
        ) : (
          <Text style={styles.emptyText}>暂无完结提交记录（活动可能尚未申请完结）</Text>
        )}
      </View>

      <View style={styles.card}>
        <GlassFill radius={20} />
        <Text style={styles.sectionTitle}>审批流程</Text>
        {auditNodes.length > 0 ? (
          auditNodes.map((node, idx) => (
            <View key={`${node.name || 'node'}-${idx}`} style={styles.auditNode}>
              <Text style={styles.nodeTitle}>{node.name || `节点 ${idx + 1}`}</Text>
              {Array.isArray(node.audit) && node.audit.length > 0 ? (
                node.audit.map((person, pIdx) => (
                  <Text key={`${person.username || pIdx}`} style={styles.nodePerson}>
                    {[person.realname || person.name || person.username, person.statusName, person.auditTime]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ))
              ) : (
                <Text style={styles.emptyText}>暂无审批人信息</Text>
              )}
            </View>
          ))
        ) : (
          <Text style={styles.emptyText}>暂无审批流程信息</Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  content: { paddingHorizontal: 16 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f4f7f6' },
  card: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.6)' : '#fff',
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
  },
  title: { fontSize: 17, fontWeight: '700', color: '#20323a', marginBottom: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#20323a', marginBottom: 10 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, gap: 12 },
  rowLabel: { fontSize: 13, color: '#73848d' },
  rowValue: { flex: 1, textAlign: 'right', fontSize: 13, color: '#20323a', fontWeight: '600' },
  summaryLabel: { marginTop: 10, fontSize: 13, color: '#73848d', marginBottom: 4 },
  summaryText: { fontSize: 14, color: '#2c3e50', lineHeight: 21 },
  emptyText: { fontSize: 13, color: '#95a5a6' },
  auditNode: {
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e8eef0',
  },
  nodeTitle: { fontSize: 14, fontWeight: '700', color: '#20323a' },
  nodePerson: { fontSize: 13, color: '#5d6d7e', marginTop: 3 },
});
