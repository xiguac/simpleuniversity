import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useHeaderHeight } from '@react-navigation/elements';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import GlassFill, { nativeGlass } from '../ui/GlassFill';
import CachedImage from '../components/CachedImage';
import SearchPickerModal from '../components/SearchPickerModal';
import DateTimePickerModal, { formatDateTimeStr } from '../components/DateTimePickerModal';
import {
  createActivity,
  fetchActivityCovers,
  fetchAllTribes,
  fetchAuditorList,
  fetchCanCreateActivity,
  fetchCollegeList,
  fetchEventAddConfig,
  fetchMyTribes,
  uploadPuAttachment,
} from '../api/puManage';

const IMAGE_HEADERS = { Referer: 'https://class.pocketuni.net/', 'User-Agent': 'Mozilla/5.0' };

const STEPS = [
  { key: 0, label: '1. 基本信息' },
  { key: 1, label: '2. 时间与报名' },
  { key: 2, label: '3. 签到与联系' },
];

const JOIN_TYPES = [
  { value: 1, label: '直接报名' },
  { value: 2, label: '需审核报名' },
];

const DRAFT_KEY = 'create_activity_draft_v1';

const ALLOW_USER_TYPES = [
  { value: 0, label: '全校不限' },
  { value: 1, label: '本学院' },
  { value: 2, label: '本部落' },
];

const SIGN_TYPES = [
  { value: 1, label: '扫码签到' },
  { value: 2, label: '定位签到' },
  { value: 0, label: '自由签到' },
];

function normalizeImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  return url.replace(/([^:]\/)\/+/g, '$1');
}

const CoverImage = CachedImage;

function parseDateTimeToSec(str) {
  const clean = String(str || '').trim().replace(/\//g, '-');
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

const COVER_NAME_MAP = {
  activity_ddxy: '道德修养',
  activity_xscx: '学术创新',
  activity_sxcy: '实习创业',
  activity_sxfz: '身心发展',
  activity_jnpx: '技能培训',
  activity_shgz: '社会工作',
  activity_zyfw: '志愿服务',
  activity_wtys: '文体艺术',
  activity_other: '通用其他',
};

function guessCoverLabel(url, fallbackName, idx) {
  if (fallbackName) return fallbackName;
  const match = String(url || '').match(/\/(activity_[a-z]+)\./i);
  if (match && COVER_NAME_MAP[match[1].toLowerCase()]) {
    return COVER_NAME_MAP[match[1].toLowerCase()];
  }
  return `默认封面 ${idx + 1}`;
}

// 解析 ActivityCoversModel: { defaultCovers: CommonFileEntity[], list: CoversModel[] }
function extractCovers(res) {
  const d = res?.data || {};
  const result = [];
  const seen = new Set();

  const pushItem = (raw, groupName = '') => {
    if (!raw) return;
    const url = normalizeImageUrl(typeof raw === 'string' ? raw : raw.url || raw.path || raw.cover || raw.pic || '');
    if (!url || seen.has(url)) return;
    seen.add(url);
    const name = typeof raw === 'object' ? String(raw.name || '') : '';
    result.push({
      id: typeof raw === 'object' ? String(raw.id ?? raw.fileId ?? '') : '',
      url,
      label: guessCoverLabel(url, name || groupName, result.length),
      group: groupName,
    });
  };

  if (Array.isArray(d)) {
    d.forEach((it) => pushItem(it));
  } else {
    if (Array.isArray(d.defaultCovers)) {
      d.defaultCovers.forEach((it) => pushItem(it, '默认'));
    }
    if (Array.isArray(d.list)) {
      d.list.forEach((grp) => {
        if (Array.isArray(grp?.covers)) {
          grp.covers.forEach((c) => pushItem(c, grp.name || grp.title || ''));
        } else if (Array.isArray(grp?.list)) {
          grp.list.forEach((c) => pushItem(c, grp.name || grp.title || ''));
        } else {
          pushItem(grp);
        }
      });
    }
  }
  return result;
}

function toPickerOptions(list, subKey = '') {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const value = String(item.id ?? item.value ?? item.code ?? '');
    const label = String(item.name ?? item.title ?? item.label ?? value);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    const sub = subKey && item[subKey] ? String(item[subKey]) : `ID: ${value}`;
    out.push({ value, label, subLabel: sub });
  }
  return out;
}

export default function CreateActivityScreen() {
  const navigation = useNavigation();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { authFetchJson } = useAuth();

  const now = new Date();
  const defaultJoinStart = new Date(now.getTime() + 10 * 60 * 1000);
  const defaultJoinEnd = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const defaultStart = new Date(now.getTime() + 25 * 60 * 60 * 1000);
  const defaultEnd = new Date(now.getTime() + 27 * 60 * 60 * 1000);

  const [token, setToken] = useState('');
  const [sid, setSid] = useState(null);
  const [step, setStep] = useState(0);
  const [canCreateMsg, setCanCreateMsg] = useState('');
  const [covers, setCovers] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  // 下拉选项池
  const [orgOptions, setOrgOptions] = useState([]);
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [collegeOptions, setCollegeOptions] = useState([]);
  const [auditorOptions, setAuditorOptions] = useState([]);

  // 当前打开的选择器弹窗
  const [pickerType, setPickerType] = useState(null); // 'org' | 'category' | 'subCategory' | 'college' | 'auditor' | null
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [timePickerField, setTimePickerField] = useState(null); // 'joinStart' | 'joinEnd' | 'start' | 'end' | null

  // Step 1
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoId, setLogoId] = useState('');
  const [orgSel, setOrgSel] = useState({ value: '', label: '' });
  const [categorySel, setCategorySel] = useState({ value: '', label: '' });
  const [subCategorySel, setSubCategorySel] = useState({ value: '', label: '' });
  const [collegeSel, setCollegeSel] = useState({ value: '', label: '' });
  const [auditorSel, setAuditorSel] = useState({ value: '', label: '' });
  const [attachments, setAttachments] = useState([]);
  const [uploadingAttach, setUploadingAttach] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  // Step 2
  const [joinStartStr, setJoinStartStr] = useState(formatDateTimeStr(defaultJoinStart));
  const [joinEndStr, setJoinEndStr] = useState(formatDateTimeStr(defaultJoinEnd));
  const [startStr, setStartStr] = useState(formatDateTimeStr(defaultStart));
  const [endStr, setEndStr] = useState(formatDateTimeStr(defaultEnd));
  const [joinType, setJoinType] = useState(1);
  const [allowUserType, setAllowUserType] = useState(0);
  const [allowUserCount, setAllowUserCount] = useState('100');
  const [draftReady, setDraftReady] = useState(false);

  // Step 3
  const [address, setAddress] = useState('');
  const [signType, setSignType] = useState(1);
  const [needSignOut, setNeedSignOut] = useState(false);
  const [signPlace, setSignPlace] = useState('');
  const [signLat, setSignLat] = useState('');
  const [signLong, setSignLong] = useState('');
  const [signRadius, setSignRadius] = useState('200');
  const [contact, setContact] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('user_data');
        if (!saved || !active) return;
        const { token: t, baseUserInfo } = JSON.parse(saved);
        setToken(t);
        setSid(baseUserInfo.sid);
        if (baseUserInfo?.realname) setContact(baseUserInfo.realname);
        if (baseUserInfo?.mobile) setContactPhone(baseUserInfo.mobile);

        const [canRes, coverRes, cfgRes, myTribeRes, collegeRes, auditorRes, draftRaw] = await Promise.allSettled([
          fetchCanCreateActivity(authFetchJson, t, baseUserInfo.sid),
          fetchActivityCovers(authFetchJson, t, baseUserInfo.sid),
          fetchEventAddConfig(authFetchJson, t, baseUserInfo.sid),
          fetchMyTribes(authFetchJson, t, baseUserInfo.sid),
          fetchCollegeList(authFetchJson, t, baseUserInfo.sid),
          fetchAuditorList(authFetchJson, t, baseUserInfo.sid, '1'),
          AsyncStorage.getItem(DRAFT_KEY),
        ]);
        if (!active) return;

        if (canRes.status === 'fulfilled') {
          const msg = canRes.value?.data?.tips || canRes.value?.data?.msg || '';
          if (msg) setCanCreateMsg(msg);
        }

        if (coverRes.status === 'fulfilled') {
          const list = extractCovers(coverRes.value);
          setCovers(list);
          if (list[0]?.url) {
            setLogoUrl(list[0].url);
            setLogoId(list[0].id || '');
          }
        }

        const cfg = cfgRes.status === 'fulfilled'
          ? (cfgRes.value?.data?.list || cfgRes.value?.data || {})
          : {};

        // 归属组织 + 我的部落合并（标记 kind 区分组织与部落）
        const mergedOrg = [
          ...toPickerOptions(cfg.org).map((x) => ({ ...x, kind: 'org', subLabel: `学校组织 · ID: ${x.value}` })),
          ...toPickerOptions(cfg.st).map((x) => ({ ...x, kind: 'tribe', subLabel: `社团/部落 · ID: ${x.value}` })),
          ...toPickerOptions(cfg.canJoinTribe).map((x) => ({ ...x, kind: 'tribe', subLabel: `可发活动部落 · ID: ${x.value}` })),
        ];
        if (myTribeRes.status === 'fulfilled') {
          const myTribes = myTribeRes.value?.data?.list || myTribeRes.value?.data || [];
          for (const opt of toPickerOptions(myTribes, 'org')) {
            if (!mergedOrg.some((x) => x.value === opt.value)) {
              mergedOrg.push({ ...opt, kind: 'tribe' });
            }
          }
        }
        setOrgOptions(mergedOrg);

        // 活动分类（保留二级 infoList 子分类）
        const rawCats = cfg.activity_category || cfg.category_group || cfg.jsnmActivityCategory || [];
        const cats = Array.isArray(rawCats)
          ? rawCats
              .filter((c) => c && c.id != null)
              .map((c) => ({
                value: String(c.id),
                label: String(c.name || c.title || c.id),
                subLabel: Array.isArray(c.infoList) && c.infoList.length > 0
                  ? `${c.infoList.length} 个子分类 · ID: ${c.id}`
                  : `ID: ${c.id}`,
                subOptions: toPickerOptions(c.infoList || []),
              }))
          : [];
        setCategoryOptions(cats);

        // 归属学院
        let cols = toPickerOptions(cfg.college || cfg.jsnmCollege || []);
        if (cols.length === 0 && collegeRes.status === 'fulfilled') {
          const rawCols = collegeRes.value?.data?.list || collegeRes.value?.data || [];
          cols = toPickerOptions(rawCols);
        }
        setCollegeOptions(cols);

        // 活动审核人：apis/mapping/auditor-list/1 返回按学院/组织分组的 { id, name, isCid, auditors: [...] }
        const auditorFlat = [];
        const seenAud = new Set();
        if (auditorRes.status === 'fulfilled' && auditorRes.value?.code === 0) {
          const groups = auditorRes.value?.data?.list || [];
          for (const grp of groups) {
            if (Array.isArray(grp?.auditors)) {
              const grpName = grp.name || '';
              for (const aud of grp.auditors) {
                const val = String(aud?.id ?? '');
                if (!val) continue;
                const dedupKey = `${val}-${grp.id ?? ''}`;
                if (seenAud.has(dedupKey)) continue;
                seenAud.add(dedupKey);
                auditorFlat.push({
                  value: val,
                  label: String(aud.name || val),
                  subLabel: `${grpName || aud.collegeName || aud.orgName || '审核人'} · ID: ${val}`,
                  groupId: String(grp.id ?? ''),
                });
              }
            }
          }
        }
        if (auditorFlat.length === 0 && Array.isArray(cfg.jsnmAuditor)) {
          auditorFlat.push(...toPickerOptions(cfg.jsnmAuditor));
        }
        setAuditorOptions(auditorFlat);

        // 恢复草稿（避免热更新或重新进入重复填写）
        if (draftRaw.status === 'fulfilled' && draftRaw.value) {
          try {
            const d = JSON.parse(draftRaw.value);
            if (typeof d.step === 'number') setStep(d.step);
            if (d.title != null) setTitle(d.title);
            if (d.description != null) setDescription(d.description);
            if (d.logoUrl) setLogoUrl(d.logoUrl);
            if (d.logoId != null) setLogoId(String(d.logoId));
            if (d.orgSel?.value) setOrgSel(d.orgSel);
            if (d.categorySel?.value) setCategorySel(d.categorySel);
            if (d.subCategorySel?.value) setSubCategorySel(d.subCategorySel);
            if (d.collegeSel?.value) setCollegeSel(d.collegeSel);
            if (d.auditorSel?.value) setAuditorSel(d.auditorSel);
            if (Array.isArray(d.attachments)) setAttachments(d.attachments);
            if (d.joinStartStr) setJoinStartStr(d.joinStartStr);
            if (d.joinEndStr) setJoinEndStr(d.joinEndStr);
            if (d.startStr) setStartStr(d.startStr);
            if (d.endStr) setEndStr(d.endStr);
            if (d.joinType === 1 || d.joinType === 2) setJoinType(d.joinType);
            if (d.allowUserType != null) setAllowUserType(Number(d.allowUserType));
            if (d.allowUserCount != null) setAllowUserCount(String(d.allowUserCount));
            if (d.address != null) setAddress(d.address);
            if (d.signType != null) setSignType(Number(d.signType));
            if (d.needSignOut != null) setNeedSignOut(Boolean(d.needSignOut));
            if (d.signPlace != null) setSignPlace(d.signPlace);
            if (d.signLat != null) setSignLat(d.signLat);
            if (d.signLong != null) setSignLong(d.signLong);
            if (d.signRadius != null) setSignRadius(String(d.signRadius));
            if (d.contact != null) setContact(d.contact);
            if (d.contactPhone != null) setContactPhone(d.contactPhone);
          } catch (_) {
            // ignore corrupted draft
          }
        }
        setDraftReady(true);
      } catch (error) {
        if (error?.code !== 'AUTH_EXPIRED') {
          console.warn('初始化发起活动页面失败:', error);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [authFetchJson]);

  useEffect(() => {
    if (!draftReady) return;
    const draft = {
      step,
      title,
      description,
      logoUrl,
      logoId,
      orgSel,
      categorySel,
      subCategorySel,
      collegeSel,
      auditorSel,
      attachments,
      joinStartStr,
      joinEndStr,
      startStr,
      endStr,
      joinType,
      allowUserType,
      allowUserCount,
      address,
      signType,
      needSignOut,
      signPlace,
      signLat,
      signLong,
      signRadius,
      contact,
      contactPhone,
    };
    AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft)).catch(() => {});
  }, [
    draftReady, step, title, description, logoUrl, logoId, orgSel, categorySel,
    subCategorySel, collegeSel, auditorSel, attachments, joinStartStr, joinEndStr, startStr, endStr,
    joinType, allowUserType, allowUserCount, address, signType, needSignOut,
    signPlace, signLat, signLong, signRadius, contact, contactPhone,
  ]);

  const handleRemoteTribeSearch = useCallback(
    async (kw) => {
      if (!token || !sid) return [];
      const res = await fetchAllTribes(authFetchJson, token, sid, kw);
      const list = res?.data?.list || res?.data || [];
      return toPickerOptions(list, 'org');
    },
    [authFetchJson, token, sid]
  );

  const handleUploadAttachment = async (mode) => {
    if (!token || !sid) return;
    try {
      let asset = null;
      if (mode === 'image') {
        const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
        if (!res.canceled && res.assets?.[0]) asset = res.assets[0];
      } else {
        const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
        if (!res.canceled && res.assets?.[0]) asset = res.assets[0];
      }
      if (!asset) return;
      setUploadingAttach(true);
      const uploaded = await uploadPuAttachment(authFetchJson, token, sid, asset, 'event');
      setAttachments((prev) => [...prev, uploaded]);
    } catch (error) {
      if (error?.code !== 'AUTH_EXPIRED') {
        Alert.alert('上传失败', error?.message || '附件上传失败，请重试');
      }
    } finally {
      setUploadingAttach(false);
    }
  };

  const handleUploadCustomCover = async () => {
    if (!token || !sid) return;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
      if (res.canceled || !res.assets?.[0]) return;
      setUploadingCover(true);
      const uploaded = await uploadPuAttachment(authFetchJson, token, sid, res.assets[0], 'event');
      setLogoUrl(uploaded.url);
      setLogoId(uploaded.id);
      setCoverModalOpen(false);
    } catch (error) {
      if (error?.code !== 'AUTH_EXPIRED') {
        Alert.alert('上传失败', error?.message || '封面上传失败');
      }
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      Alert.alert('提示', '请填写活动名称');
      setStep(0);
      return;
    }
    const joinStartTime = parseDateTimeToSec(joinStartStr);
    const joinEndTime = parseDateTimeToSec(joinEndStr);
    const startTime = parseDateTimeToSec(startStr);
    const endTime = parseDateTimeToSec(endStr);
    if (!joinStartTime || !joinEndTime || !startTime || !endTime) {
      Alert.alert('时间格式错误', '请通过时间选择器设置完整的报名与活动时间');
      setStep(1);
      return;
    }
    if (joinEndTime <= joinStartTime || endTime <= startTime) {
      Alert.alert('时间逻辑有误', '结束时间必须晚于开始时间');
      setStep(1);
      return;
    }
    if (!address.trim()) {
      Alert.alert('提示', '请填写活动地点');
      setStep(2);
      return;
    }

    const toNum = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && v !== '' ? n : v;
    };

    const payload = {
      name: title.trim(),
      title: title.trim(),
      description: description.trim(),
      address: address.trim(),
      joinStartTime,
      joinEndTime,
      startTime,
      endTime,
      joinType: Number(joinType),
      allowUserType: Number(allowUserType),
      allowUserCount: Number(allowUserCount || 0),
      allowCollege: allowUserType === 1 && collegeSel.value ? [toNum(collegeSel.value)] : [],
      allowTribe: allowUserType === 2 && orgSel.value ? [toNum(orgSel.value)] : [],
      allowYear: [],
      allowBranch: [],
      puType: 0,
      isMatch: 0,
      isSz: 0,
      needVote: 0,
      multiSign: 0,
      signType: Number(signType),
      needSignOut: needSignOut ? 1 : 0,
      contact: contact.trim(),
      contactPhone: contactPhone.trim(),
      contact_phone: contactPhone.trim(),
    };
    if (logoUrl.trim()) payload.logo = logoUrl.trim();
    if (logoId) payload.logoId = toNum(logoId);
    const matchedOrgOpt = orgOptions.find((x) => x.value === orgSel.value);
    const isTribeSel = matchedOrgOpt?.kind === 'tribe' || orgSel.kind === 'tribe';
    if (orgSel.value) {
      if (isTribeSel) {
        payload.tribeId = toNum(orgSel.value);
        payload.tid = toNum(orgSel.value);
        payload.orgId = 0;
        payload.oid = 0;
      } else {
        payload.orgId = toNum(orgSel.value);
        payload.oid = toNum(orgSel.value);
        payload.attribution = 2;
      }
    }
    if (categorySel.value) {
      const matchedCat = categoryOptions.find((c) => c.value === categorySel.value);
      const resolvedSubId = subCategorySel.value || matchedCat?.subOptions?.[0]?.value || '';
      payload.categoryId = toNum(categorySel.value);
      payload.category_id = toNum(categorySel.value);
      if (resolvedSubId) {
        payload.subCategoryId = toNum(resolvedSubId);
        payload.sub_category_id = toNum(resolvedSubId);
        payload.categoryId2 = toNum(resolvedSubId);
      }
    }
    if (collegeSel.value) {
      payload.collegeId = toNum(collegeSel.value);
      payload.cid = toNum(collegeSel.value);
      if (!payload.attribution) payload.attribution = 1;
    }
    if (auditorSel.value) {
      payload.auditorId = toNum(auditorSel.value);
      payload.auditor = toNum(auditorSel.value);
    }
    if (attachments.length > 0) {
      const ids = attachments.map((a) => toNum(a.id));
      payload.attachIds = ids;
      payload.attaches = ids;
      payload.fileId = ids.join(',');
    }
    if (signType === 2) {
      if (signPlace.trim()) payload.signPlace = signPlace.trim();
      if (signLat.trim()) payload.signLat = signLat.trim();
      if (signLong.trim()) payload.signLong = signLong.trim();
      if (signRadius.trim()) payload.signRadius = toNum(signRadius.trim());
    }

    setSubmitting(true);
    try {
      const res = await createActivity(authFetchJson, token, sid, payload);
      if (res?.code === 0) {
        AsyncStorage.removeItem(DRAFT_KEY).catch(() => {});
        Alert.alert('发起成功', res?.message || '活动已提交审核', [
          { text: '返回管理中心', onPress: () => navigation.goBack() },
        ]);
      } else {
        Alert.alert('提交未通过', res?.message || '请根据学校活动规则核对必填项');
      }
    } catch (error) {
      if (error?.code !== 'AUTH_EXPIRED') {
        Alert.alert('请求失败', error?.message || '网络异常，请稍后重试');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const renderSelectField = (label, sel, placeholder, onPress) => (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity style={styles.selectRow} activeOpacity={0.75} onPress={onPress}>
        <Text style={[styles.selectText, !sel.value && styles.selectPlaceholder]} numberOfLines={1}>
          {sel.value ? sel.label : placeholder}
        </Text>
        <Ionicons name="chevron-down" size={17} color="#8c9ba5" />
      </TouchableOpacity>
    </View>
  );

  const renderTimeField = (label, value, fieldKey) => (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        style={styles.selectRow}
        activeOpacity={0.75}
        onPress={() => setTimePickerField(fieldKey)}
      >
        <View style={styles.timeLeft}>
          <Ionicons name="calendar-outline" size={16} color="#0f8f58" />
          <Text style={styles.selectText}>{value || '点击选择日期与时间'}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color="#9aa7b0" />
      </TouchableOpacity>
    </View>
  );

  const timeFieldMeta = {
    joinStart: { title: '报名开始时间', value: joinStartStr, setter: setJoinStartStr },
    joinEnd: { title: '报名截止时间', value: joinEndStr, setter: setJoinEndStr },
    start: { title: '活动开始时间', value: startStr, setter: setStartStr },
    end: { title: '活动结束时间', value: endStr, setter: setEndStr },
  }[timePickerField] || null;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: Math.max(headerHeight, 56) + 12,
          paddingBottom: Math.max(insets.bottom, 20) + 96,
          paddingHorizontal: 16,
          maxWidth: 720,
          width: '100%',
          alignSelf: 'center',
        }}
        keyboardShouldPersistTaps="handled"
      >
        {canCreateMsg ? (
          <View style={styles.tipBanner}>
            <Ionicons name="information-circle-outline" size={16} color="#d67b14" />
            <Text style={styles.tipText}>{canCreateMsg}</Text>
          </View>
        ) : null}

        <View style={styles.stepper}>
          {STEPS.map((s) => {
            const active = step === s.key;
            const done = step > s.key;
            return (
              <TouchableOpacity
                key={s.key}
                style={[styles.stepPill, active && styles.stepPillActive, done && styles.stepPillDone]}
                onPress={() => setStep(s.key)}
              >
                <Text style={[styles.stepText, active && styles.stepTextActive, done && styles.stepTextDone]}>
                  {s.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {step === 0 ? (
          <View style={styles.card}>
            <GlassFill radius={20} isInteractive={false} />
            <Text style={styles.cardTitle}>基本信息</Text>

            <Text style={styles.label}>活动名称 *</Text>
            <TextInput
              style={styles.input}
              placeholder="请输入活动标题"
              placeholderTextColor="#9aa7b0"
              value={title}
              onChangeText={setTitle}
            />

            <Text style={styles.label}>活动简介</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              placeholder="填写活动内容、面向对象与注意事项"
              placeholderTextColor="#9aa7b0"
              value={description}
              onChangeText={setDescription}
              multiline
              textAlignVertical="top"
            />

            <Text style={styles.label}>活动封面</Text>
            <TouchableOpacity
              style={styles.selectRow}
              activeOpacity={0.75}
              onPress={() => setCoverModalOpen(true)}
            >
              <View style={styles.coverSelectLeft}>
                {logoUrl ? (
                  <CoverImage uri={logoUrl} style={styles.coverMini} />
                ) : (
                  <View style={[styles.coverMini, styles.coverMiniEmpty]}>
                    <Ionicons name="image-outline" size={16} color="#8c9ba5" />
                  </View>
                )}
                <Text style={[styles.selectText, !logoUrl && styles.selectPlaceholder]} numberOfLines={1}>
                  {covers.find((c) => c.url === logoUrl)?.label || (logoUrl ? '自定义封面链接' : '点击选择默认封面')}
                </Text>
              </View>
              <Ionicons name="chevron-down" size={17} color="#8c9ba5" />
            </TouchableOpacity>

            {renderSelectField(
              '归属组织 / 部落',
              orgSel,
              '点击搜索并选择归属组织或部落',
              () => setPickerType('org')
            )}

            {renderSelectField(
              '活动分类',
              categorySel,
              '点击搜索并选择活动分类',
              () => setPickerType('category')
            )}

            {(categoryOptions.find((c) => c.value === categorySel.value)?.subOptions?.length || 0) > 1
              ? renderSelectField(
                  '活动子分类',
                  subCategorySel,
                  '点击选择子分类',
                  () => setPickerType('subCategory')
                )
              : null}

            {renderSelectField(
              '归属学院',
              collegeSel,
              '点击搜索并选择归属学院（选填）',
              () => setPickerType('college')
            )}

            {renderSelectField(
              '活动审核人',
              auditorSel,
              '点击搜索并选择活动审核人',
              () => setPickerType('auditor')
            )}

            <Text style={styles.label}>活动附件（选填）</Text>
            <View style={styles.uploadActionRow}>
              <TouchableOpacity
                style={styles.uploadBtn}
                disabled={uploadingAttach}
                onPress={() => handleUploadAttachment('doc')}
              >
                <Ionicons name="document-attach-outline" size={16} color="#0f8f58" />
                <Text style={styles.uploadBtnText}>选择文件</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.uploadBtn}
                disabled={uploadingAttach}
                onPress={() => handleUploadAttachment('image')}
              >
                <Ionicons name="image-outline" size={16} color="#0f8f58" />
                <Text style={styles.uploadBtnText}>选择图片</Text>
              </TouchableOpacity>
              {uploadingAttach ? <ActivityIndicator size="small" color="#0f8f58" /> : null}
            </View>
            {attachments.map((att, idx) => (
              <View key={`${att.id}-${idx}`} style={styles.attachRow}>
                <Ionicons name="attach-outline" size={16} color="#0f8f58" />
                <Text style={styles.attachName} numberOfLines={1}>{att.name}</Text>
                <TouchableOpacity onPress={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}>
                  <Ionicons name="close-circle" size={18} color="#9aa7b0" />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : null}

        {step === 1 ? (
          <View style={styles.card}>
            <GlassFill radius={20} isInteractive={false} />
            <Text style={styles.cardTitle}>时间与报名设置</Text>

            {renderTimeField('报名开始时间 *', joinStartStr, 'joinStart')}
            {renderTimeField('报名截止时间 *', joinEndStr, 'joinEnd')}
            {renderTimeField('活动开始时间 *', startStr, 'start')}
            {renderTimeField('活动结束时间 *', endStr, 'end')}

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

            <Text style={styles.label}>允许参与范围</Text>
            <View style={styles.pillGroup}>
              {ALLOW_USER_TYPES.map((opt) => (
                <TouchableOpacity
                  key={opt.value}
                  style={[styles.choicePill, allowUserType === opt.value && styles.choicePillActive]}
                  onPress={() => setAllowUserType(opt.value)}
                >
                  <Text style={[styles.choiceText, allowUserType === opt.value && styles.choiceTextActive]}>{opt.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>招募人数上限（0 为不限）</Text>
            <TextInput
              style={styles.input}
              value={allowUserCount}
              onChangeText={setAllowUserCount}
              keyboardType="numeric"
              placeholder="例如 100"
            />
          </View>
        ) : null}

        {step === 2 ? (
          <View style={styles.card}>
            <GlassFill radius={20} isInteractive={false} />
            <Text style={styles.cardTitle}>签到方式与联系人</Text>

            <Text style={styles.label}>活动地点 *</Text>
            <TextInput
              style={styles.input}
              placeholder="例如 大学生活动中心 201"
              placeholderTextColor="#9aa7b0"
              value={address}
              onChangeText={setAddress}
            />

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
              <View>
                <Text style={styles.switchTitle}>开启活动签退</Text>
                <Text style={styles.switchSub}>开启后参与成员需完成签到与签退</Text>
              </View>
              <Switch
                value={needSignOut}
                onValueChange={setNeedSignOut}
                trackColor={{ false: '#dce3e8', true: '#7fd1ae' }}
                thumbColor={needSignOut ? '#0f8f58' : '#ffffff'}
              />
            </View>

            {signType === 2 ? (
              <View style={styles.gpsBox}>
                <Text style={styles.label}>定位签到地点名称</Text>
                <TextInput style={styles.input} value={signPlace} onChangeText={setSignPlace} placeholder="签到位置名称" />
                <View style={styles.inlineGrid}>
                  <View style={styles.inlineCol}>
                    <Text style={styles.label}>纬度 (signLat)</Text>
                    <TextInput style={styles.input} value={signLat} onChangeText={setSignLat} keyboardType="decimal-pad" placeholder="如 31.2304" />
                  </View>
                  <View style={styles.inlineCol}>
                    <Text style={styles.label}>经度 (signLong)</Text>
                    <TextInput style={styles.input} value={signLong} onChangeText={setSignLong} keyboardType="decimal-pad" placeholder="如 121.4737" />
                  </View>
                </View>
                <Text style={styles.label}>签到半径（米）</Text>
                <TextInput style={styles.input} value={signRadius} onChangeText={setSignRadius} keyboardType="numeric" placeholder="200" />
              </View>
            ) : null}

            <View style={styles.inlineGrid}>
              <View style={styles.inlineCol}>
                <Text style={styles.label}>联系人姓名</Text>
                <TextInput style={styles.input} value={contact} onChangeText={setContact} placeholder="负责人姓名" />
              </View>
              <View style={styles.inlineCol}>
                <Text style={styles.label}>联系电话</Text>
                <TextInput style={styles.input} value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" placeholder="手机号" />
              </View>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <GlassFill isInteractive={false} />
        {step > 0 ? (
          <TouchableOpacity style={styles.prevBtn} onPress={() => setStep(step - 1)}>
            <Text style={styles.prevBtnText}>上一步</Text>
          </TouchableOpacity>
        ) : null}
        {step < 2 ? (
          <TouchableOpacity style={styles.nextBtn} onPress={() => setStep(step + 1)}>
            <Text style={styles.nextBtnText}>下一步</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.nextBtn} onPress={handleSubmit} disabled={submitting}>
            {submitting ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.nextBtnText}>提交发起活动</Text>}
          </TouchableOpacity>
        )}
      </View>

      <SearchPickerModal
        visible={pickerType === 'org'}
        title="选择归属组织 / 部落"
        options={orgOptions}
        selectedValue={orgSel.value}
        placeholder="输入部落或组织名称实时搜索"
        allowManual
        onRemoteSearch={handleRemoteTribeSearch}
        onSelect={setOrgSel}
        onClose={() => setPickerType(null)}
      />

      <SearchPickerModal
        visible={pickerType === 'category'}
        title="选择活动分类"
        options={categoryOptions}
        selectedValue={categorySel.value}
        placeholder="搜索活动分类"
        allowManual
        onSelect={(item) => {
          setCategorySel(item);
          const firstSub = item?.subOptions?.[0] || { value: '', label: '' };
          setSubCategorySel(firstSub);
        }}
        onClose={() => setPickerType(null)}
      />

      <SearchPickerModal
        visible={pickerType === 'subCategory'}
        title="选择活动子分类"
        options={categoryOptions.find((c) => c.value === categorySel.value)?.subOptions || []}
        selectedValue={subCategorySel.value}
        placeholder="搜索活动子分类"
        allowManual
        onSelect={setSubCategorySel}
        onClose={() => setPickerType(null)}
      />

      <SearchPickerModal
        visible={pickerType === 'college'}
        title="选择归属学院"
        options={collegeOptions}
        selectedValue={collegeSel.value}
        placeholder="搜索学院名称"
        allowManual
        onSelect={setCollegeSel}
        onClose={() => setPickerType(null)}
      />

      <SearchPickerModal
        visible={pickerType === 'auditor'}
        title="选择活动审核人"
        options={
          collegeSel.value || orgSel.value
            ? [
                ...auditorOptions.filter(
                  (a) => a.groupId === collegeSel.value || a.groupId === orgSel.value
                ),
                ...auditorOptions.filter(
                  (a) => a.groupId !== collegeSel.value && a.groupId !== orgSel.value
                ),
              ]
            : auditorOptions
        }
        selectedValue={auditorSel.value}
        placeholder="搜索审核人姓名、学院或组织"
        allowManual
        onSelect={setAuditorSel}
        onClose={() => setPickerType(null)}
      />

      <DateTimePickerModal
        visible={Boolean(timeFieldMeta)}
        title={timeFieldMeta?.title || '选择日期与时间'}
        value={timeFieldMeta?.value || ''}
        onConfirm={(val) => {
          if (timeFieldMeta?.setter) timeFieldMeta.setter(val);
        }}
        onClose={() => setTimePickerField(null)}
      />

      <Modal visible={coverModalOpen} transparent animationType="fade" onRequestClose={() => setCoverModalOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setCoverModalOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>选择活动封面</Text>
              <TouchableOpacity style={styles.modalClose} onPress={() => setCoverModalOpen(false)}>
                <Ionicons name="close" size={20} color="#63707a" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={styles.coverGrid}>
              {covers.map((c, idx) => {
                const selected = logoUrl === c.url;
                return (
                  <TouchableOpacity
                    key={c.url + idx}
                    style={[styles.coverGridItem, selected && styles.coverGridItemActive]}
                    onPress={() => {
                      setLogoUrl(c.url);
                      setLogoId(c.id || '');
                      setCoverModalOpen(false);
                    }}
                  >
                    <CoverImage uri={c.url} style={styles.coverGridImg} />
                    <Text style={[styles.coverGridLabel, selected && styles.coverGridLabelActive]} numberOfLines={1}>
                      {c.label}
                    </Text>
                    {selected ? (
                      <View style={styles.coverCheck}>
                        <Ionicons name="checkmark" size={12} color="#ffffff" />
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <View style={styles.coverUploadBar}>
              <TouchableOpacity
                style={styles.uploadCoverBtn}
                disabled={uploadingCover}
                onPress={handleUploadCustomCover}
              >
                {uploadingCover ? (
                  <ActivityIndicator size="small" color="#0f8f58" />
                ) : (
                  <>
                    <Ionicons name="cloud-upload-outline" size={16} color="#0f8f58" />
                    <Text style={styles.uploadBtnText}>上传本地图片作为封面</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
            <Text style={[styles.label, { marginTop: 8 }]}>自定义封面链接（选填）</Text>
            <TextInput
              style={styles.input}
              placeholder="粘贴图片 URL"
              placeholderTextColor="#9aa7b0"
              value={logoUrl}
              onChangeText={(v) => {
                setLogoUrl(v);
                setLogoId('');
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7f6' },
  tipBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff6e8',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  tipText: { flex: 1, fontSize: 12, color: '#b96d12', lineHeight: 18 },
  stepper: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  stepPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: '#ffffff',
  },
  stepPillActive: { backgroundColor: '#0f8f58' },
  stepPillDone: { backgroundColor: '#e8f8f0' },
  stepText: { fontSize: 12, fontWeight: '700', color: '#7f8c8d' },
  stepTextActive: { color: '#ffffff' },
  stepTextDone: { color: '#0f8f58' },
  card: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.55)' : '#ffffff',
    borderRadius: 20,
    padding: 18,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 2,
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: '#2c3e50', marginBottom: 10 },
  label: { fontSize: 13, fontWeight: '600', color: '#53626c', marginTop: 12, marginBottom: 6 },
  helperText: { fontSize: 12, color: '#95a5a6', marginBottom: 4 },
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
  textarea: { minHeight: 96 },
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
  coverSelectLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  coverMini: { width: 42, height: 30, borderRadius: 7, backgroundColor: '#e9eff2' },
  coverMiniEmpty: { alignItems: 'center', justifyContent: 'center' },
  selectText: { fontSize: 14, color: '#2c3e50', fontWeight: '500', flex: 1 },
  selectPlaceholder: { color: '#9aa7b0', fontWeight: '400' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 28, 34, 0.38)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 24,
    maxHeight: '80%',
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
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
  coverGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 6 },
  coverGridItem: {
    flexBasis: '30%',
    flexGrow: 1,
    maxWidth: '33%',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#eef2f5',
    overflow: 'hidden',
    backgroundColor: '#f8fafb',
    position: 'relative',
  },
  coverGridItemActive: { borderColor: '#0f8f58', backgroundColor: '#e8f8f0' },
  coverGridImg: { width: '100%', height: 64, backgroundColor: '#e9eff2' },
  coverGridLabel: { fontSize: 11, fontWeight: '600', color: '#53626c', textAlign: 'center', paddingVertical: 5 },
  coverGridLabelActive: { color: '#0f8f58', fontWeight: '700' },
  coverCheck: {
    position: 'absolute',
    right: 4,
    top: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#0f8f58',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineGrid: { flexDirection: 'row', gap: 10 },
  inlineCol: { flex: 1 },
  uploadActionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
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
  coverUploadBar: { marginTop: 10 },
  uploadCoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#e8f8f0',
  },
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
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5ecef',
  },
  switchTitle: { fontSize: 14, fontWeight: '700', color: '#2c3e50' },
  switchSub: { fontSize: 12, color: '#7f8c8d', marginTop: 2 },
  gpsBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#f7faf9',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.75)' : '#ffffff',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5ecef',
  },
  prevBtn: {
    flex: 0.45,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#eef2f5',
  },
  prevBtnText: { fontSize: 15, fontWeight: '700', color: '#53626c' },
  nextBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#0f8f58',
  },
  nextBtnText: { fontSize: 15, fontWeight: '700', color: '#ffffff' },
});
