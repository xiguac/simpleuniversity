// 活动管理 / 成员管理 / 权限判断 / 完结查看 API 层
// 接口路径与请求体均来自 H5 源码 (auditNew) 与 7.1.97 反编译 Retrofit 接口定义

import { Platform } from 'react-native';
import { buildPuHeaders } from './puApi';
import { PU_API, fetchOssToken, registerAttachment } from './puExtra';

// ---------- 权限判断 ----------

// 1. 是否有发起活动资格（PunishEntity: { status/isPunish, msg/tips }）
export async function fetchCanCreateActivity(authFetchJson, token, sid) {
  return authFetchJson(`${PU_API}/activity/basic/can-create`, {
    method: 'GET',
    headers: buildPuHeaders(token, sid),
  });
}

// 2. 用户管理身份标识（StatusModel: { isAdmin, status, msg }）
export async function fetchUserIdentity(authFetchJson, token, sid) {
  return authFetchJson(`${PU_API}/apis/user/identity`, {
    method: 'GET',
    headers: buildPuHeaders(token, sid),
  });
}

// 3. 活动功能权限列表（List<String>，如 activity_exit_audit / midway_sign 等）
export async function fetchActivityAccessList(authFetchJson, token, sid) {
  return authFetchJson(`${PU_API}/da/access/list`, {
    method: 'GET',
    headers: buildPuHeaders(token, sid),
  });
}

// 4. 当前登录用户信息（含 roleType / username 等，H5 用于判断审核权限）
export async function fetchCurrentUserInfo(authFetchJson, token, sid) {
  return authFetchJson(`${PU_API}/uc/user/infocurr`, {
    method: 'GET',
    headers: buildPuHeaders(token, sid),
  });
}

const PERM_CACHE_TTL_MS = 5 * 60 * 1000;
let permCache = { key: '', value: null, expiresAt: 0 };
let permInflight = null;

export function clearManagePermCache() {
  permCache = { key: '', value: null, expiresAt: 0 };
  permInflight = null;
}

// 综合评估当前账号的发起与管理权限（带 5 分钟内存缓存与并发去重，不阻断单接口失败）
export async function checkManagePermissions(authFetchJson, token, sid, { forceRefresh = false } = {}) {
  const cacheKey = `${token}:${sid}`;
  if (!forceRefresh && permCache.key === cacheKey && permCache.value && permCache.expiresAt > Date.now()) {
    return permCache.value;
  }
  if (!forceRefresh && permInflight && permInflight.key === cacheKey) {
    return permInflight.promise;
  }

  const run = (async () => {
    const [canCreateRes, identityRes, currRes, accessRes] = await Promise.allSettled([
      fetchCanCreateActivity(authFetchJson, token, sid),
      fetchUserIdentity(authFetchJson, token, sid),
      fetchCurrentUserInfo(authFetchJson, token, sid),
      fetchActivityAccessList(authFetchJson, token, sid),
    ]);

    for (const r of [canCreateRes, identityRes, currRes, accessRes]) {
      if (r.status === 'rejected' && r.reason?.code === 'AUTH_EXPIRED') {
        throw r.reason;
      }
    }

    const canCreateJson = canCreateRes.status === 'fulfilled' ? canCreateRes.value : null;
    const identityJson = identityRes.status === 'fulfilled' ? identityRes.value : null;
    const currJson = currRes.status === 'fulfilled' ? currRes.value : null;
    const accessJson = accessRes.status === 'fulfilled' ? accessRes.value : null;

    const identityData = identityJson?.data;
    const isAdmin = Boolean(identityData?.isAdmin || Number(identityData?.status) === 1);

    const canCreateData = canCreateJson?.data;
    const canCreateStatus = Number(canCreateData?.status ?? -1);
    const accessList = Array.isArray(accessJson?.data) ? accessJson.data : [];
    // /activity/basic/can-create 返回 PunishEntity（仅校验是否被处罚禁发），必须结合 /da/access/list 的 createActivity 权限判断
    const hasCreateAccess = accessList.includes('createActivity') || isAdmin;
    const notPunished = canCreateJson?.code === 0 ? canCreateStatus === 1 : true;
    const canCreate = hasCreateAccess && notPunished;
    const canCreateTip = canCreateData?.tips || canCreateData?.msg || '';

    const currData = currJson?.data || {};
    const roleType = Number(currData?.roleType ?? 0);
    const isAuditorRole = roleType === 1 || roleType === 3;

    const result = {
      canCreate,
      canCreateTip,
      isAdmin,
      isAuditorRole,
      roleType,
      username: currData?.username || '',
      accessList,
    };
    permCache = { key: cacheKey, value: result, expiresAt: Date.now() + PERM_CACHE_TTL_MS };
    return result;
  })().finally(() => {
    if (permInflight?.key === cacheKey) permInflight = null;
  });

  permInflight = { key: cacheKey, promise: run };
  return run;
}

// ---------- 成员管理 / 签到员 / 报名审核 ----------

export async function fetchMemberList(authFetchJson, token, sid, { activityId, realname = '', page = 1, limit = 15 }) {
  return authFetchJson(`${PU_API}/activity/member/list`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      realname: String(realname || ''),
      page,
      limit,
    }),
  });
}

export async function fetchMemberAuditList(authFetchJson, token, sid, { activityId, realname = '', page = 1, limit = 15 }) {
  return authFetchJson(`${PU_API}/activity/member/auditList`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      realname: String(realname || ''),
      page,
      limit,
    }),
  });
}

export async function setMemberSignManager(authFetchJson, token, sid, { activityId, id, isManager }) {
  return authFetchJson(`${PU_API}/activity/member/setManager`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      id: Number(id),
      isManager: Number(isManager),
    }),
  });
}

export async function memberSignIn(authFetchJson, token, sid, { activityId, ids }) {
  return authFetchJson(`${PU_API}/activity/member/signin`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      ids: ids.map((v) => Number(v)),
    }),
  });
}

export async function memberSignOut(authFetchJson, token, sid, { activityId, ids }) {
  return authFetchJson(`${PU_API}/activity/member/signout`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      ids: ids.map((v) => Number(v)),
    }),
  });
}

export async function memberCancelSignIn(authFetchJson, token, sid, { activityId, id }) {
  return authFetchJson(`${PU_API}/activity/member/cancelSignin`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      id: Number(id),
    }),
  });
}

export async function memberCancelSignOut(authFetchJson, token, sid, { activityId, id }) {
  return authFetchJson(`${PU_API}/activity/member/cancelSignout`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      id: Number(id),
    }),
  });
}

export async function removeActivityMember(authFetchJson, token, sid, { activityId, ids }) {
  return authFetchJson(`${PU_API}/activity/member/del`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      ids: ids.map((v) => Number(v)),
    }),
  });
}

export async function passMemberAudit(authFetchJson, token, sid, { activityId, ids }) {
  return authFetchJson(`${PU_API}/activity/member/pass`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      ids: ids.map((v) => Number(v)),
    }),
  });
}

export async function rejectMemberAudit(authFetchJson, token, sid, { activityId, ids }) {
  return authFetchJson(`${PU_API}/activity/member/reject`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      ids: ids.map((v) => Number(v)),
    }),
  });
}

// ---------- 完结查看 ----------

export async function fetchActivityFinishInfo(authFetchJson, token, sid, activityId) {
  return authFetchJson(`${PU_API}/apis/todo/activityFinishInfo`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({ id: Number(activityId) }),
  });
}

export async function fetchActivityAuditInfo(authFetchJson, token, sid, activityId) {
  return authFetchJson(`${PU_API}/apis/todo/activityAuditInfo/`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({ id: Number(activityId) }),
  });
}

// ---------- 我管理的活动 / 发起活动 / 部分编辑 / 申请完结 ----------

// 我管理的活动列表（LutActivityInterface: POST apis/myManageEvent/list）
// 实测后端必填字段为 type（而非 status）
export async function fetchMyManageEvents(authFetchJson, token, sid, { page = 1, limit = 15, status = 0, keyword = '' } = {}) {
  const body = { page, limit, type: Number(status ?? 0) };
  if (keyword && String(keyword).trim()) {
    const kw = String(keyword).trim();
    body.keyword = kw;
    body.title = kw;
  }
  return authFetchJson(`${PU_API}/apis/myManageEvent/list`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify(body),
  });
}

// 获取活动可编辑详情（LutActivityInterface: GET activity/basic/info/{id}）
export async function fetchEditActivityInfo(authFetchJson, token, sid, activityId) {
  return authFetchJson(`${PU_API}/activity/basic/info/${encodeURIComponent(String(activityId))}`, {
    method: 'GET',
    headers: buildPuHeaders(token, sid),
  });
}

// 获取系统默认活动封面列表（LutActivityInterface: POST apis/activity/cover/list）
export async function fetchActivityCovers(authFetchJson, token, sid) {
  return authFetchJson(`${PU_API}/apis/activity/cover/list`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({}),
  });
}

// 获取发起活动配置字典（LutCommentInterface: POST apis/mapping/data -> ActivityConfigurationModel）
export async function fetchEventAddConfig(authFetchJson, token, sid) {
  return authFetchJson(`${PU_API}/apis/mapping/data`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({ module: 'eventAdd', key: 'eventAdd', type: 'eventAdd' }),
  });
}

// 获取我加入/管理的部落列表（LutTribeInterface: POST apis/tribe/myList）
export async function fetchMyTribes(authFetchJson, token, sid) {
  return authFetchJson(`${PU_API}/apis/tribe/myList`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({ type: 2, page: 1, limit: 50 }),
  });
}

// 搜索全校部落列表（LutTribeInterface: POST apis/tribe/list，与 ActivityScreen 对齐使用 title）
export async function fetchAllTribes(authFetchJson, token, sid, keyword = '') {
  const body = { page: 1, limit: 30 };
  if (keyword && keyword.trim()) {
    const kw = keyword.trim();
    body.title = kw;
    body.keyword = kw;
  }
  return authFetchJson(`${PU_API}/apis/tribe/list`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify(body),
  });
}

// 获取学院列表（LutMineInterface: GET uc/college/account-list）
export async function fetchCollegeList(authFetchJson, token, sid) {
  return authFetchJson(`${PU_API}/uc/college/account-list`, {
    method: 'GET',
    headers: buildPuHeaders(token, sid),
  });
}

// 获取活动审核人列表（LutCommentInterface: GET apis/mapping/auditor-list/{type} -> AuditorListModel）
export async function fetchAuditorList(authFetchJson, token, sid, type = '1') {
  return authFetchJson(`${PU_API}/apis/mapping/auditor-list/${encodeURIComponent(String(type))}`, {
    method: 'GET',
    headers: buildPuHeaders(token, sid),
  });
}

// 上传附件或图片（复用 uc/oss/token + 七牛直传 + uc/attach/upload）
export async function uploadPuAttachment(authFetchJson, token, sid, asset, attchType = 'event') {
  const ossRes = await fetchOssToken(authFetchJson, token, sid);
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
  } else if (Platform.OS === 'web' && asset.uri) {
    const blob = await fetch(asset.uri).then((r) => r.blob());
    formData.append('file', blob, fileName);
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
  const url = `https://img.pocketuni.net/${uploadedKey.replace(/^\/+/, '')}`;

  const regRes = await registerAttachment(authFetchJson, token, sid, {
    name: fileName,
    path: uploadedKey,
    attchType,
  });
  if (regRes?.code !== 0 || !regRes.data?.ids?.length) {
    throw new Error(regRes?.message || '登记附件失败');
  }
  return {
    id: String(regRes.data.ids[0]),
    name: fileName,
    url,
    path: uploadedKey,
  };
}

// 发起活动（LutActivityInterface: POST activity/basic/add）
export async function createActivity(authFetchJson, token, sid, payload) {
  return authFetchJson(`${PU_API}/activity/basic/add`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify(payload),
  });
}

// 部分编辑活动时间/地点/签到设置（LutActivityInterface: POST activity/basic/partEdit/{id}）
// 字段来自 ActivityPartialModel
export async function partEditActivity(authFetchJson, token, sid, activityId, payload) {
  return authFetchJson(`${PU_API}/activity/basic/partEdit/${encodeURIComponent(String(activityId))}`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: Number(activityId),
      ...payload,
    }),
  });
}

// 删除活动（LutActivityInterface: POST activity/basic/del）
export async function deleteActivity(authFetchJson, token, sid, activityId) {
  return authFetchJson(`${PU_API}/activity/basic/del`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({ activityId: Number(activityId), id: Number(activityId) }),
  });
}

// 完结申请配置提示（LutActivityInterface: GET activity/finish/mapping）
export async function fetchFinishMapping(authFetchJson, token, sid) {
  return authFetchJson(`${PU_API}/activity/finish/mapping`, {
    method: 'GET',
    headers: buildPuHeaders(token, sid),
  });
}

// 完结入口状态检查（LutActivityInterface: POST activity/finish/index）
export async function fetchFinishIndex(authFetchJson, token, sid, activityId) {
  return authFetchJson(`${PU_API}/activity/finish/index`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({ activityId: Number(activityId), id: Number(activityId) }),
  });
}

// 获取已填完结信息（LutActivityInterface: POST activity/finish/info）
export async function fetchFinishEventInfo(authFetchJson, token, sid, activityId) {
  return authFetchJson(`${PU_API}/activity/finish/info`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({ activityId: Number(activityId), id: Number(activityId) }),
  });
}

// 提交或修改活动完结申请（LutActivityInterface: POST activity/finish/add | edit）
// 字段来自 FinishBodyEntity
export async function submitActivityFinish(authFetchJson, token, sid, payload, isEdit = false) {
  const path = isEdit ? 'activity/finish/edit' : 'activity/finish/add';
  const numId = Number(payload.activityId);
  return authFetchJson(`${PU_API}/${path}`, {
    method: 'POST',
    headers: buildPuHeaders(token, sid),
    body: JSON.stringify({
      activityId: numId,
      id: numId,
      content: String(payload.content || ''),
      pay: String(payload.pay ?? '0'),
      pics: String(payload.pics || ''),
      studentOut: Number(payload.studentOut || 0),
      teacherCount: Number(payload.teacherCount || 0),
      teacherIn: Number(payload.teacherIn || 0),
      teacherOut: Number(payload.teacherOut || 0),
      isMatch: payload.isMatch ? 1 : 0,
      isSz: payload.isSz ? 1 : 0,
    }),
  });
}
