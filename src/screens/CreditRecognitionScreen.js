import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Linking,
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
import { useHeaderHeight } from '@react-navigation/elements';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  PU_API,
  fetchApplyAuditorList,
  fetchOssToken,
  registerAttachment,
  submitApplyForm,
} from '../api/puExtra';
import { useAuth } from '../context/AuthContext';
import GlassFill, { nativeGlass } from '../ui/GlassFill';

const STATUSES = ['待审核', '已通过', '已驳回'];
const PAGE_SIZE = 10;
const CATEGORIES = [
  { label: '二课类', value: 0 },
  { label: '劳育类', value: 1, feature: 'labor' },
  { label: '青马类', value: 3, feature: 'young_marx' },
];

const STATUS_BADGE_MAP = {
  0: { label: '待审核', bg: '#fff3e0', color: '#e67e22' },
  1: { label: '已通过', bg: '#e8f8f0', color: '#2ecc71' },
  '-1': { label: '已驳回', bg: '#fdecea', color: '#e74c3c' },
};

const IMAGE_EXT_RE = /\.(jpg|jpeg|jfif|png|gif|bmp|webp|svg)(\?.*)?$/i;

function isImageUrl(url, name = '') {
  return IMAGE_EXT_RE.test(String(name || '')) || IMAGE_EXT_RE.test(String(url || ''));
}

function useRecognitionQuery(path, body, fallbackPath) {
  const { authFetchJson } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const request = body === undefined ? undefined : JSON.stringify(body);
  const requestKey = JSON.stringify([path, fallbackPath || '', request, attempt]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const savedUser = await AsyncStorage.getItem('user_data');
        const { token, baseUserInfo } = JSON.parse(savedUser) || {};
        if (!token || baseUserInfo?.sid == null) throw new Error('登录信息缺失，请重新登录。');

        const headers = { Authorization: `Bearer ${token}:${baseUserInfo.sid}` };
        if (request !== undefined) headers['Content-Type'] = 'application/json';
        const doFetch = (targetPath) => authFetchJson(PU_API + targetPath, {
          method: request === undefined ? 'GET' : 'POST',
          headers,
          body: request,
        });

        let response = await doFetch(path);
        if (response?.code !== 0 && fallbackPath) {
          const fallbackRes = await doFetch(fallbackPath);
          if (fallbackRes?.code === 0) response = fallbackRes;
        }
        if (response?.code !== 0) throw new Error(response?.message || response?.msg || '加载失败，请重试。');
        if (active) setResult({ requestKey, data: response.data });
      } catch (error) {
        if (active && error.code !== 'AUTH_EXPIRED') setResult({ requestKey, error: error.message });
      }
    })();
    return () => { active = false; };
  }, [authFetchJson, path, fallbackPath, request, requestKey]);

  return {
    ...(result?.requestKey === requestKey ? result : { loading: true }),
    retry: () => setAttempt((value) => value + 1),
  };
}

function QueryStatus({ query, empty }) {
  if (query.loading) {
    return (
      <View style={styles.feedback}>
        <ActivityIndicator size="large" color="#2ecc71" />
      </View>
    );
  }
  if (query.error) {
    return (
      <View style={styles.card}>
        <GlassFill radius={22} />
        <Text style={styles.emptyText}>{query.error}</Text>
        <TouchableOpacity accessibilityRole="button" style={styles.retryBtn} onPress={query.retry} activeOpacity={0.8}>
          <Text style={styles.retryBtnText}>重试</Text>
        </TouchableOpacity>
      </View>
    );
  }
  return empty ? <Text style={styles.emptyText}>{empty}</Text> : null;
}

function useContentPadding() {
  const headerHeight = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  return { paddingTop: headerHeight + 12, paddingBottom: bottom + 24 };
}

function AttachmentPreviewModal({ file, onClose }) {
  const [downloading, setDownloading] = useState(false);
  if (!file) return null;

  const isImg = isImageUrl(file.path, file.name);

  const handleDownloadShare = async () => {
    try {
      setDownloading(true);
      if (Platform.OS === 'web') {
        Linking.openURL(file.path);
        return;
      }
      const extMatch = String(file.name || file.path).match(/\.[a-zA-Z0-9]+$/);
      const ext = extMatch ? extMatch[0] : '.bin';
      const localPath = `${FileSystem.cacheDirectory}pu_attach_${Date.now()}${ext}`;
      const result = await FileSystem.downloadAsync(file.path, localPath);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri);
      } else {
        await Linking.openURL(file.path);
      }
    } catch (error) {
      Alert.alert('查看失败', error?.message || '无法打开附件');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.previewBackdrop}>
        <View style={styles.previewHeader}>
          <Text style={styles.previewTitle} numberOfLines={1}>{file.name || '附件预览'}</Text>
          <TouchableOpacity style={styles.previewClose} onPress={onClose} activeOpacity={0.75}>
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
        <View style={styles.previewBody}>
          {isImg ? (
            <Image source={{ uri: file.path }} style={styles.previewImage} resizeMode="contain" />
          ) : Platform.OS === 'web' ? (
            <iframe
              src={file.path}
              title={file.name || '附件'}
              style={{ width: '100%', height: '100%', border: 'none', backgroundColor: '#fff', borderRadius: 12 }}
            />
          ) : (
            <View style={styles.previewDocCard}>
              <Ionicons name="document-text-outline" size={48} color="#2ecc71" />
              <Text style={styles.previewDocName}>{file.name || '附件文档'}</Text>
              <Text style={styles.caption}>该文档类型暂不支持直接渲染，可下载到本机应用内查看</Text>
              <TouchableOpacity
                style={[styles.submitBtn, { marginTop: 16, paddingHorizontal: 24 }]}
                onPress={handleDownloadShare}
                disabled={downloading}
                activeOpacity={0.8}
              >
                {downloading ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>下载并在本机查看</Text>}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

function containsForm(group) {
  return Boolean(group.formList?.length || group.children?.some(containsForm));
}

function CatalogGroup({ group, parents, onOpen }) {
  const hierarchy = [...parents, group.name];
  const isTopLevel = parents.length === 0;
  return (
    <View style={isTopLevel ? styles.card : styles.subGroup}>
      {isTopLevel ? <GlassFill radius={22} /> : null}
      <Text style={isTopLevel ? styles.listTitle : styles.subCategory}>{group.name}</Text>
      {group.formList?.map((form) => (
        <Pressable
          key={form.id}
          accessibilityRole="button"
          style={({ pressed }) => [styles.catalogRow, pressed && styles.rowPressed]}
          onPress={() => onOpen(form, hierarchy)}
        >
          <Text style={styles.rowTitle}>{form.name}</Text>
          <Ionicons name="chevron-forward" size={16} color="#b2c0c6" />
        </Pressable>
      ))}
      {group.children?.filter(containsForm).map((child) => (
        <CatalogGroup key={child.id} group={child} parents={hierarchy} onOpen={onOpen} />
      ))}
    </View>
  );
}

function Catalog({ navigation, puType }) {
  const query = useRecognitionQuery(`/apis/apply/list?puType=${puType}`);
  const groups = query.data?.list?.filter(containsForm) || [];
  return (
    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <QueryStatus query={query} empty={query.data && !groups.length ? '暂无认定项目' : ''} />
      {groups.map((group) => (
        <CatalogGroup
          key={group.id}
          group={group}
          parents={[]}
          onOpen={(form, hierarchy) => navigation.navigate('CreditRecognitionDetail', {
            id: form.id, title: form.name, hierarchy, puType,
          })}
        />
      ))}
    </ScrollView>
  );
}

function ApplicationList({ navigation, puType, type }) {
  const [page, setPage] = useState(1);
  const query = useRecognitionQuery('/apis/apply/myList', { type, page, limit: PAGE_SIZE, puType });
  const list = query.data?.list || [];
  const totalPages = Number(query.data?.pageInfo?.total);
  const badge = STATUS_BADGE_MAP[type === 1 ? 0 : type === 2 ? 1 : '-1'] || STATUS_BADGE_MAP[0];

  return (
    <FlatList
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      data={list}
      keyExtractor={(item) => String(item.id)}
      ListEmptyComponent={<QueryStatus query={query} empty={query.data ? '暂无申请记录' : ''} />}
      renderItem={({ item }) => (
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.75}
          accessibilityRole="button"
          onPress={() => navigation.navigate('CreditRecognitionDetail', {
            id: item.id,
            title: item.name,
            application: true,
            summary: item,
          })}
        >
          <GlassFill radius={22} />
          <View style={styles.cardHeader}>
            <Text style={[styles.rowTitle, { flex: 1 }]}>{item.name}</Text>
            <View style={[styles.badge, { backgroundColor: badge.bg }]}>
              <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
            </View>
          </View>
          <Text style={styles.meta}>{[item.categoryName, item.subCategoryName, item.formName].filter(Boolean).join(' / ')}</Text>
          <View style={styles.cardFooter}>
            <Text style={styles.caption}>{item.createdAt}</Text>
            <Ionicons name="chevron-forward" size={16} color="#b2c0c6" />
          </View>
          {type === 3 && item.deleteReason ? (
            <Text style={styles.rejectReason}>驳回理由：{item.deleteReason}</Text>
          ) : null}
        </TouchableOpacity>
      )}
      ListFooterComponent={page > 1 || totalPages > 1 ? (
        <View style={styles.pager}>
          {page > 1 ? (
            <TouchableOpacity style={styles.pagerBtn} onPress={() => setPage(page - 1)} activeOpacity={0.75}>
              <Text style={styles.pagerBtnText}>上一页</Text>
            </TouchableOpacity>
          ) : null}
          <Text style={styles.caption}>第 {page} 页</Text>
          {page < totalPages ? (
            <TouchableOpacity style={styles.pagerBtn} onPress={() => setPage(page + 1)} activeOpacity={0.75}>
              <Text style={styles.pagerBtnText}>下一页</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    />
  );
}

export default function CreditRecognitionScreen({ navigation, route }) {
  const padding = useContentPadding();
  const modules = useRecognitionQuery('/apis/mapping/module', {});
  const [application, setApplication] = useState(Boolean(route?.params?.initialTab === 'apply'));
  const [puType, setPuType] = useState(0);
  const [type, setType] = useState(1);
  const categories = CATEGORIES.filter(({ feature }) => (
    !feature || modules.data?.list?.some((item) => item.short === feature && Number(item.status) === 1)
  ));
  const selectedType = categories.some((category) => category.value === puType) ? puType : 0;

  return (
    <View style={[styles.screen, padding]}>
      <View style={styles.headerControls}>
        <View style={styles.tabBar}>
          <Pressable
            accessibilityRole="button"
            style={[styles.tabBtn, !application && styles.tabBtnActive]}
            onPress={() => setApplication(false)}
          >
            <Text style={[styles.tabText, !application && styles.tabTextActive]}>认定目录</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={[styles.tabBtn, application && styles.tabBtnActive]}
            onPress={() => setApplication(true)}
          >
            <Text style={[styles.tabText, application && styles.tabTextActive]}>我的申请</Text>
          </Pressable>
        </View>

        {modules.error ? <QueryStatus query={modules} /> : null}

        {categories.length > 1 ? (
          <View style={styles.chipRow}>
            {categories.map(({ label, value }) => {
              const active = selectedType === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setPuType(value)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {application ? (
          <View style={styles.chipRow}>
            {STATUSES.map((label, index) => {
              const value = index + 1;
              const active = type === value;
              return (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setType(value)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      {application ? (
        <ApplicationList key={`${selectedType}:${type}`} navigation={navigation} puType={selectedType} type={type} />
      ) : (
        <Catalog key={selectedType} navigation={navigation} puType={selectedType} />
      )}
    </View>
  );
}

function Info({ label, value }) {
  if (value == null || value === '') return null;
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{String(value)}</Text>
    </View>
  );
}

function fieldValue(field) {
  if (field.value != null && field.value !== '') return field.value;
  if ((field.type === 5 || field.type === 6) && Array.isArray(field.timeRange)) {
    return field.timeRange
      .filter((seconds) => seconds != null && Number.isFinite(Number(seconds)))
      .map((seconds) => {
        const date = new Date(Number(seconds) * 1000);
        return field.type === 6 ? date.toLocaleDateString() : date.toLocaleString();
      })
      .join(' ~ ');
  }
  return '';
}

function parseDateSeconds(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\//g, '-').replace(' ', 'T');
  const ts = Date.parse(normalized);
  if (!Number.isFinite(ts)) return null;
  return Math.floor(ts / 1000);
}

function ApplyFormContent({ detail, hierarchy, navigation }) {
  const { authFetchJson } = useAuth();
  const [titleValue, setTitleValue] = useState('');
  const [semValue, setSemValue] = useState(() => {
    const firstSem = detail?.semList?.[0];
    return firstSem ? (firstSem.id ?? firstSem.value ?? firstSem.name ?? '') : '';
  });
  const [fieldValues, setFieldValues] = useState({});
  const [uploadedFiles, setUploadedFiles] = useState({});
  const [uploadingId, setUploadingId] = useState(null);
  const [orgList, setOrgList] = useState([]);
  const [selectedOrgId, setSelectedOrgId] = useState(null);
  const [selectedAuditorId, setSelectedAuditorId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const savedUser = await AsyncStorage.getItem('user_data');
        const { token, baseUserInfo } = JSON.parse(savedUser) || {};
        if (!token || baseUserInfo?.sid == null) return;
        const res = await fetchApplyAuditorList(
          authFetchJson,
          token,
          baseUserInfo.sid,
          detail?.puType ?? 0,
          detail?.formId ?? detail?.id
        );
        if (active && res?.code === 0 && Array.isArray(res.data?.list)) {
          setOrgList(res.data.list);
          if (res.data.list.length === 1) {
            setSelectedOrgId(res.data.list[0].id);
            if (res.data.list[0].auditors?.length === 1) {
              setSelectedAuditorId(res.data.list[0].auditors[0].id);
            }
          }
        }
      } catch (e) {
        if (e.code !== 'AUTH_EXPIRED') console.warn('加载审核人失败', e);
      }
    })();
    return () => { active = false; };
  }, [authFetchJson, detail]);

  const currentOrg = orgList.find((o) => o.id === selectedOrgId);
  const auditors = currentOrg?.auditors || [];

  const uploadLocalAsset = async (fieldId, asset) => {
    try {
      setUploadingId(fieldId);
      const savedUser = await AsyncStorage.getItem('user_data');
      const { token, baseUserInfo } = JSON.parse(savedUser) || {};
      if (!token || baseUserInfo?.sid == null) throw new Error('登录信息缺失');

      const ossRes = await fetchOssToken(authFetchJson, token, baseUserInfo.sid);
      if (ossRes?.code !== 0 || !ossRes.data?.token) {
        throw new Error(ossRes?.message || '获取上传凭证失败');
      }
      const { token: uploadToken, object = '' } = ossRes.data;
      const fileName = asset.name || asset.fileName || `attach_${Date.now()}.jpg`;
      const ext = fileName.includes('.') ? fileName.split('.').pop() : 'jpg';
      const key = `${object}${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

      const formData = new FormData();
      formData.append('token', uploadToken);
      formData.append('key', key);
      formData.append('fname', key);
      if (Platform.OS === 'web' && asset.file) {
        formData.append('file', asset.file);
      } else {
        formData.append('file', {
          uri: asset.uri,
          name: fileName,
          type: asset.mimeType || 'application/octet-stream',
        });
      }

      const qiniuResp = await fetch('https://upload.qiniup.com', {
        method: 'POST',
        body: formData,
      });
      if (!qiniuResp.ok) throw new Error(`上传文件失败 (${qiniuResp.status})`);
      const qiniuJson = await qiniuResp.json();
      const uploadedKey = qiniuJson?.key || key;
      const fileUrl = `https://img.pocketuni.net/${uploadedKey}`;

      const regRes = await registerAttachment(authFetchJson, token, baseUserInfo.sid, {
        name: fileName,
        path: uploadedKey,
        attchType: 'college-green',
      });
      if (regRes?.code !== 0 || !regRes.data?.ids?.length) {
        throw new Error(regRes?.message || '登记附件失败');
      }
      const attachId = regRes.data.ids[0];
      setUploadedFiles((prev) => ({
        ...prev,
        [fieldId]: [...(prev[fieldId] || []), { id: attachId, name: fileName, path: fileUrl }],
      }));
    } catch (error) {
      Alert.alert('上传失败', error?.message || '文件上传失败');
    } finally {
      setUploadingId(null);
    }
  };

  const pickImageForField = async (fieldId) => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (!res.canceled && res.assets?.[0]) {
      await uploadLocalAsset(fieldId, res.assets[0]);
    }
  };

  const pickDocForField = async (fieldId) => {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (!res.canceled && res.assets?.[0]) {
      await uploadLocalAsset(fieldId, res.assets[0]);
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (uploadingId != null) {
      Alert.alert('提示', '请等待附件上传完成');
      return;
    }
    const titleLabel = detail?.defaultTitle || '申请名称';
    if (!titleValue.trim()) {
      Alert.alert('提示', `请填写${titleLabel}`);
      return;
    }
    if (detail?.semList?.length && (semValue === '' || semValue == null)) {
      Alert.alert('提示', `请选择${detail?.defaultSem || '学期/时间范围'}`);
      return;
    }
    if (!selectedAuditorId) {
      Alert.alert('提示', '请选择审核人');
      return;
    }

    const inputs = detail?.inputs || [];
    const formOpt = [];
    for (const field of inputs) {
      const originType = Number(field.type);
      const raw = fieldValues[field.id];
      const files = uploadedFiles[field.id] || [];
      const must = Number(field.must) === 1 || Boolean(field.need);

      if (originType === 1 || originType === 2) {
        const val = String(raw || '').trim();
        if (must && !val) {
          Alert.alert('提示', `请填写${field.name}`);
          return;
        }
        if (originType === 2 && field.min > 0 && val.length < field.min) {
          Alert.alert('提示', `【${field.name}】字数不少于 ${field.min} 字`);
          return;
        }
        formOpt.push({ ...field, type: originType, value: val, opt: 0, rat: 0, credit: 0, attaches: [] });
      } else if (originType === 3) {
        const idx = raw;
        const optItem = idx != null ? field.opt?.[idx] : null;
        if (must && !optItem) {
          Alert.alert('提示', `请选择${field.name}`);
          return;
        }
        formOpt.push({
          ...field,
          type: originType,
          opt: idx ?? 0,
          rat: optItem?.rat ?? 0,
          value: optItem?.name ?? '',
          credit: optItem?.credit ?? 0,
          attaches: [],
        });
      } else if (originType === 4) {
        if (must && files.length === 0) {
          Alert.alert('提示', `请上传${field.name}`);
          return;
        }
        formOpt.push({
          ...field,
          type: originType,
          attaches: files.map((f) => f.id),
          value: '',
          opt: 0,
          rat: 0,
          credit: 0,
        });
      } else if (originType === 5) {
        const startSec = parseDateSeconds(raw?.start);
        const endSec = parseDateSeconds(raw?.end);
        if (must && (!startSec || !endSec)) {
          Alert.alert('提示', `请填写完整的${field.name}（格式 YYYY-MM-DD HH:mm）`);
          return;
        }
        formOpt.push({
          ...field,
          type: originType,
          timeRange: startSec && endSec ? [startSec, endSec] : [],
          value: startSec && endSec ? `${raw.start.trim()} ~ ${raw.end.trim()}` : '',
          opt: 0,
          rat: 0,
          credit: 0,
          attaches: [],
        });
      } else if (originType === 6) {
        const sec = parseDateSeconds(raw);
        if (must && !sec) {
          Alert.alert('提示', `请填写${field.name}（格式 YYYY-MM-DD）`);
          return;
        }
        formOpt.push({
          ...field,
          type: originType,
          timeRange: sec ? [sec] : [],
          value: raw ? String(raw).trim() : '',
          opt: 0,
          rat: 0,
          credit: 0,
          attaches: [],
        });
      } else {
        formOpt.push({ ...field, type: originType, value: String(raw || ''), attaches: [] });
      }
    }

    try {
      setSubmitting(true);
      const savedUser = await AsyncStorage.getItem('user_data');
      const { token, baseUserInfo } = JSON.parse(savedUser) || {};
      const payload = {
        formId: detail.formId ?? detail.id,
        name: titleValue.trim(),
        sem: semValue || 0,
        auditor1: selectedAuditorId,
        formOpt,
      };
      if (Number(detail?.isZyfw) === 1) {
        payload.sem = 0;
        payload.zyfw = Number(semValue || 0);
      }
      const res = await submitApplyForm(authFetchJson, token, baseUserInfo.sid, payload);
      if (res?.code !== 0) {
        throw new Error(res?.message || res?.msg || '提交失败');
      }
      Alert.alert('提交成功', '已提交认定申请，可在「我的申请」中查看审核进度。', [
        { text: '确定', onPress: () => navigation.goBack() },
      ]);
    } catch (error) {
      Alert.alert('提交失败', error?.message || '请检查填写内容后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <View style={styles.card}>
        <GlassFill radius={22} />
        <Text style={styles.heroTitle}>{detail.name}</Text>
        <View style={styles.infoList}>
          <Info label="归属" value={hierarchy.join(' / ')} />
          <Info label="基础得分" value={detail.credit} />
          <Info label="申请要求" value={detail.desc} />
        </View>
      </View>

      <View style={styles.card}>
        <GlassFill radius={22} />
        <Text style={styles.listTitle}>填写申请</Text>

        <View style={styles.field}>
          <Text style={styles.fieldName}>
            {detail.defaultTitle || '申请名称'}
            <Text style={styles.requiredTag}>（必填）</Text>
          </Text>
          <TextInput
            style={styles.textInput}
            placeholder={`请输入${detail.defaultTitle || '申请名称'}`}
            placeholderTextColor="#97a6ad"
            value={titleValue}
            onChangeText={setTitleValue}
          />
        </View>

        {Array.isArray(detail.semList) && detail.semList.length > 0 ? (
          <View style={styles.field}>
            <Text style={styles.fieldName}>
              {detail.defaultSem || '学期/时间范围'}
              <Text style={styles.requiredTag}>（必填）</Text>
            </Text>
            <View style={styles.chipRow}>
              {detail.semList.map((semItem, idx) => {
                const val = semItem.id ?? semItem.value ?? semItem.name ?? idx;
                const label = semItem.name ?? semItem.label ?? String(val);
                const active = semValue === val;
                return (
                  <Pressable
                    key={String(val)}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setSemValue(val)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {detail.inputs?.map((field) => {
          const originType = Number(field.type);
          const must = Number(field.must) === 1 || Boolean(field.need);
          const files = uploadedFiles[field.id] || [];
          return (
            <View key={field.id} style={styles.field}>
              <Text style={styles.fieldName}>
                {field.name}
                {must ? <Text style={styles.requiredTag}>（必填）</Text> : null}
              </Text>
              {field.desc ? <Text style={styles.caption}>{field.desc}</Text> : null}

              {originType === 1 || originType === 2 ? (
                <TextInput
                  style={[styles.textInput, originType === 2 && styles.textArea]}
                  multiline={originType === 2}
                  placeholder={`请输入${field.name}`}
                  placeholderTextColor="#97a6ad"
                  value={String(fieldValues[field.id] || '')}
                  onChangeText={(txt) => setFieldValues((prev) => ({ ...prev, [field.id]: txt }))}
                />
              ) : null}

              {originType === 3 ? (
                <View style={styles.chipRow}>
                  {field.opt?.map((opt, idx) => {
                    const active = fieldValues[field.id] === idx;
                    const suffix = opt.credit > 0 ? ` (${opt.credit}分)` : opt.rat ? ` (${opt.rat}%)` : '';
                    return (
                      <Pressable
                        key={idx}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => setFieldValues((prev) => ({ ...prev, [field.id]: idx }))}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.name}{suffix}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              {originType === 4 ? (
                <View style={styles.uploadBox}>
                  <View style={styles.uploadActions}>
                    <TouchableOpacity
                      style={styles.uploadBtn}
                      onPress={() => pickImageForField(field.id)}
                      disabled={uploadingId === field.id}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="image-outline" size={16} color="#2ecc71" />
                      <Text style={styles.uploadBtnText}>选择图片</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.uploadBtn}
                      onPress={() => pickDocForField(field.id)}
                      disabled={uploadingId === field.id}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="document-outline" size={16} color="#2ecc71" />
                      <Text style={styles.uploadBtnText}>选择文件</Text>
                    </TouchableOpacity>
                    {uploadingId === field.id ? <ActivityIndicator size="small" color="#2ecc71" /> : null}
                  </View>
                  {files.map((f, fIdx) => (
                    <View key={f.id ?? fIdx} style={styles.uploadedRow}>
                      <TouchableOpacity style={{ flex: 1 }} onPress={() => setPreviewFile(f)}>
                        <Text style={styles.attachLinkText} numberOfLines={1}>{f.name}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => setUploadedFiles((prev) => ({
                          ...prev,
                          [field.id]: (prev[field.id] || []).filter((_, i) => i !== fIdx),
                        }))}
                      >
                        <Ionicons name="close-circle" size={18} color="#92a2a9" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              ) : null}

              {originType === 5 ? (
                <View style={{ gap: 8 }}>
                  <TextInput
                    style={styles.textInput}
                    placeholder="开始时间，如 2026-12-01 09:00"
                    placeholderTextColor="#97a6ad"
                    value={fieldValues[field.id]?.start || ''}
                    onChangeText={(txt) => setFieldValues((prev) => ({
                      ...prev,
                      [field.id]: { ...(prev[field.id] || {}), start: txt },
                    }))}
                  />
                  <TextInput
                    style={styles.textInput}
                    placeholder="结束时间，如 2026-12-01 17:00"
                    placeholderTextColor="#97a6ad"
                    value={fieldValues[field.id]?.end || ''}
                    onChangeText={(txt) => setFieldValues((prev) => ({
                      ...prev,
                      [field.id]: { ...(prev[field.id] || {}), end: txt },
                    }))}
                  />
                </View>
              ) : null}

              {originType === 6 ? (
                <TextInput
                  style={styles.textInput}
                  placeholder="日期，如 2026-12-01"
                  placeholderTextColor="#97a6ad"
                  value={String(fieldValues[field.id] || '')}
                  onChangeText={(txt) => setFieldValues((prev) => ({ ...prev, [field.id]: txt }))}
                />
              ) : null}
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <GlassFill radius={22} />
        <Text style={styles.listTitle}>选择审核人</Text>
        {orgList.length === 0 ? (
          <Text style={styles.caption}>暂无可选审核组织</Text>
        ) : (
          <>
            <Text style={[styles.caption, { marginTop: 10, marginBottom: 6 }]}>审核组织/院系</Text>
            <View style={styles.chipRow}>
              {orgList.map((org) => {
                const active = selectedOrgId === org.id;
                return (
                  <Pressable
                    key={org.id}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => {
                      setSelectedOrgId(org.id);
                      setSelectedAuditorId(org.auditors?.length === 1 ? org.auditors[0].id : null);
                    }}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{org.name}</Text>
                  </Pressable>
                );
              })}
            </View>
            {auditors.length > 0 ? (
              <>
                <Text style={[styles.caption, { marginTop: 4, marginBottom: 6 }]}>审核人</Text>
                <View style={styles.chipRow}>
                  {auditors.map((aud) => {
                    const active = selectedAuditorId === aud.id;
                    return (
                      <Pressable
                        key={aud.id}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => setSelectedAuditorId(aud.id)}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{aud.name || aud.realname || String(aud.id)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
          </>
        )}
      </View>

      <TouchableOpacity
        style={[styles.submitBtn, submitting && { opacity: 0.7 }]}
        onPress={handleSubmit}
        disabled={submitting}
        activeOpacity={0.85}
      >
        {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>提交申请</Text>}
      </TouchableOpacity>

      <AttachmentPreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </>
  );
}

export function CreditRecognitionDetailScreen({ route, navigation }) {
  const { id, title, hierarchy = [], application = false, summary = null } = route.params;
  const padding = useContentPadding();
  const numericId = Number(id);
  const query = useRecognitionQuery(
    application ? '/apis/apply/detail' : '/apis/apply/form',
    { id: Number.isSafeInteger(numericId) ? numericId : id },
    application ? '/apis/apply/info' : undefined
  );
  const detail = query.data || (application && query.error && summary ? summary : null);
  const statusBadge = detail ? (STATUS_BADGE_MAP[detail.status] || STATUS_BADGE_MAP[0]) : null;
  const [previewFile, setPreviewFile] = useState(null);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.scrollContent, padding]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <QueryStatus query={query} />
      {detail ? (
        application ? (
          <>
            <View style={styles.card}>
              <GlassFill radius={22} />
              <View style={styles.cardHeader}>
                <Text style={[styles.heroTitle, { flex: 1 }]}>{detail.name || title}</Text>
                {statusBadge ? (
                  <View style={[styles.badge, { backgroundColor: statusBadge.bg }]}>
                    <Text style={[styles.badgeText, { color: statusBadge.color }]}>{statusBadge.label}</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.infoList}>
                <Info label="归属" value={[detail.categoryName, detail.subCategoryName, detail.formName].filter(Boolean).join(' / ')} />
                <Info label="申请时间" value={detail.createdAt} />
                <Info label="学期/时间范围" value={detail.semName} />
              </View>
            </View>

            <View style={styles.card}>
              <GlassFill radius={22} />
              <Text style={styles.listTitle}>申请内容</Text>
              {detail.formOpt?.map((field, index) => (
                <View key={field.id ?? index} style={styles.field}>
                  <Text style={styles.fieldName}>{field.name}</Text>
                  <Text style={styles.meta}>{String(fieldValue(field) || '无')}</Text>
                  {field.attachInfo?.filter((file) => /^https?:\/\//i.test(file.path)).map((file, fileIndex) => (
                    <TouchableOpacity
                      key={file.id ?? fileIndex}
                      accessibilityRole="button"
                      style={styles.attachLink}
                      onPress={() => setPreviewFile(file)}
                    >
                      <Ionicons name="document-attach-outline" size={15} color="#2ecc71" />
                      <Text style={styles.attachLinkText}>{file.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <GlassFill radius={22} />
              <Text style={styles.listTitle}>审核情况</Text>
              {detail.auditInfo?.filter((audit) => audit.name).map((audit, index) => (
                <View key={index} style={styles.field}>
                  <Text style={styles.fieldName}>{audit.name}</Text>
                  <Text style={styles.meta}>{[audit.auditStep, audit.statusName, audit.AuditorTime].filter(Boolean).join(' / ')}</Text>
                  {audit.reason ? <Text style={styles.caption}>审核意见：{audit.reason}</Text> : null}
                </View>
              ))}
            </View>

            <AttachmentPreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
          </>
        ) : (
          <ApplyFormContent detail={detail} hierarchy={hierarchy} navigation={navigation} />
        )
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f4f7f6' },
  headerControls: { paddingHorizontal: 16 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#eaf1ef',
    borderRadius: 16,
    padding: 4,
    marginBottom: 12,
  },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 13 },
  tabBtnActive: { backgroundColor: 'white' },
  tabText: { fontSize: 14, fontWeight: '600', color: '#799097' },
  tabTextActive: { color: '#20323a', fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 13, backgroundColor: '#eaf1ef' },
  chipActive: { backgroundColor: '#20323a' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#6c8188' },
  chipTextActive: { color: 'white' },
  card: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.5)' : 'white',
    borderRadius: 22,
    padding: 16,
    marginBottom: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  subGroup: { marginTop: 10 },
  listTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#20323a',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eef3f1',
  },
  subCategory: { fontSize: 13, fontWeight: '700', color: '#799097', marginBottom: 4, marginTop: 4 },
  catalogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#f2f6f5',
  },
  rowPressed: { opacity: 0.65 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: '#2c3e50', flexShrink: 1 },
  heroTitle: { fontSize: 18, fontWeight: '800', color: '#20323a' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 6 },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  meta: { fontSize: 13, color: '#5d7278', lineHeight: 20 },
  caption: { fontSize: 12, color: '#92a2a9' },
  rejectReason: { fontSize: 12, color: '#e74c3c', marginTop: 6 },
  infoList: { marginTop: 8, gap: 6 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  infoLabel: { fontSize: 13, color: '#92a2a9', fontWeight: '600' },
  infoValue: { fontSize: 13, color: '#2c3e50', fontWeight: '600', flex: 1, textAlign: 'right' },
  field: { borderTopWidth: 1, borderTopColor: '#f2f6f5', paddingTop: 10, marginTop: 10, gap: 6 },
  fieldName: { fontSize: 14, fontWeight: '700', color: '#2c3e50' },
  requiredTag: { fontSize: 12, color: '#e67e22', fontWeight: '700' },
  textInput: {
    backgroundColor: '#f6f9f8',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#20323a',
  },
  textArea: { minHeight: 88, textAlignVertical: 'top' },
  uploadBox: { gap: 8 },
  uploadActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#e8f8f0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  uploadBtnText: { fontSize: 13, fontWeight: '700', color: '#2ecc71' },
  uploadedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#f6f9f8',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  submitBtn: {
    backgroundColor: '#2ecc71',
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 16,
    shadowColor: '#2ecc71',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  submitBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  attachLink: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  attachLinkText: { fontSize: 13, color: '#2ecc71', fontWeight: '700' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 6, marginBottom: 12 },
  pagerBtn: { backgroundColor: 'white', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, elevation: 1 },
  pagerBtnText: { fontSize: 13, fontWeight: '700', color: '#20323a' },
  feedback: { paddingVertical: 32, alignItems: 'center' },
  emptyText: { fontSize: 13, color: '#92a2a9', textAlign: 'center', marginVertical: 20 },
  retryBtn: { alignSelf: 'center', backgroundColor: '#2ecc71', borderRadius: 12, paddingHorizontal: 18, paddingVertical: 9 },
  retryBtnText: { color: 'white', fontSize: 13, fontWeight: '700' },
  previewBackdrop: { flex: 1, backgroundColor: 'rgba(15, 25, 22, 0.92)', paddingTop: 44, paddingBottom: 24, paddingHorizontal: 16 },
  previewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  previewTitle: { color: '#fff', fontSize: 15, fontWeight: '700', flex: 1, marginRight: 12 },
  previewClose: { padding: 6, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)' },
  previewBody: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  previewImage: { width: '100%', height: '100%' },
  previewDocCard: { backgroundColor: '#fff', borderRadius: 22, padding: 24, alignItems: 'center', width: '100%', maxWidth: 340, gap: 8 },
  previewDocName: { fontSize: 15, fontWeight: '700', color: '#20323a', textAlign: 'center' },
});
