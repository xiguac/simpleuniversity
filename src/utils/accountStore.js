import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const SAVED_ACCOUNTS_KEY = 'su_saved_accounts_v1';
const ACCOUNT_CREDS_KEY = 'su_account_creds_v1';

export function getAccountId(userData) {
  if (!userData) return '';
  const sid = userData?.baseUserInfo?.sid ?? userData?.fullProfile?.sid ?? '';
  const uid =
    userData?.baseUserInfo?.uid ??
    userData?.oldUserInfo?.uid ??
    userData?.fullProfile?.uid ??
    userData?.fullProfile?.sno ??
    userData?.username ??
    '';
  if (!sid && !uid) return '';
  return `${sid}:${uid}`;
}

export function buildAccountSummary(userData, extra = {}) {
  const id = getAccountId(userData);
  const avatar =
    userData?.baseUserInfo?.avatar?.url ||
    userData?.fullProfile?.face ||
    'https://img.pocketuni.net/data/lzlg/sys_pic/boydefault.png';
  const realname =
    userData?.fullProfile?.realname ||
    userData?.baseUserInfo?.realname ||
    userData?.baseUserInfo?.nickname ||
    extra.username ||
    '未命名账号';
  const school =
    userData?.fullProfile?.school ||
    extra.schoolName ||
    '未知学校';
  const username =
    extra.username ||
    userData?.fullProfile?.sno ||
    userData?.baseUserInfo?.username ||
    '';

  return {
    id,
    realname,
    school,
    username,
    avatar,
    sid: userData?.baseUserInfo?.sid ?? null,
    lastUsedAt: Date.now(),
    userData,
  };
}

async function readCredsMap() {
  try {
    const raw = await (Platform.OS === 'web'
      ? AsyncStorage.getItem(ACCOUNT_CREDS_KEY)
      : SecureStore.getItemAsync(ACCOUNT_CREDS_KEY));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

async function writeCredsMap(map) {
  try {
    const serialized = JSON.stringify(map || {});
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(ACCOUNT_CREDS_KEY, serialized);
    } else {
      await SecureStore.setItemAsync(ACCOUNT_CREDS_KEY, serialized);
    }
  } catch (error) {
    console.warn('保存多账号凭据失败:', error);
  }
}

export async function loadSavedAccounts() {
  let list = [];
  try {
    const raw = await AsyncStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed.filter((item) => item && item.id && item.userData);
      }
    }
  } catch (_) {
    list = [];
  }

  // 自动将当前已登录但尚未收录的 user_data 迁入账号列表
  try {
    const currentRaw = await AsyncStorage.getItem('user_data');
    if (currentRaw) {
      const currentData = JSON.parse(currentRaw);
      const currentId = getAccountId(currentData);
      if (currentId && !list.some((item) => item.id === currentId)) {
        const summary = buildAccountSummary(currentData);
        list = [summary, ...list];
        await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(list));
      }
    }
  } catch (_) {
    // 忽略迁移异常
  }

  return list.sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
}

export async function upsertSavedAccount(userData, credentials = null) {
  const id = getAccountId(userData);
  if (!id) return [];

  const list = await loadSavedAccounts();
  const prev = list.find((item) => item.id === id);
  const entry = buildAccountSummary(userData, {
    username: credentials?.username || prev?.username || '',
    schoolName: credentials?.school?.name || prev?.school || '',
  });

  const next = [entry, ...list.filter((item) => item.id !== id)];
  await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));

  if (credentials?.school?.go_id && credentials?.username && credentials?.password) {
    const credsMap = await readCredsMap();
    credsMap[id] = {
      school: credentials.school,
      username: credentials.username,
      password: credentials.password,
    };
    await writeCredsMap(credsMap);
  }

  return next;
}

export async function touchSavedAccount(accountId, userData = null) {
  const list = await loadSavedAccounts();
  const next = list.map((item) => {
    if (item.id !== accountId) return item;
    return {
      ...item,
      ...(userData ? buildAccountSummary(userData, { username: item.username, schoolName: item.school }) : {}),
      lastUsedAt: Date.now(),
    };
  });
  await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  return next.sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
}

export async function removeSavedAccount(accountId) {
  const list = await loadSavedAccounts();
  const next = list.filter((item) => item.id !== accountId);
  await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));

  const credsMap = await readCredsMap();
  if (credsMap[accountId]) {
    delete credsMap[accountId];
    await writeCredsMap(credsMap);
  }

  return next;
}

export async function getAccountCredentials(accountId) {
  if (!accountId) return null;
  const credsMap = await readCredsMap();
  return credsMap[accountId] || null;
}

export async function fetchFullUserDataFromLogin(loginResponse) {
  const { oauth_token, oauth_token_secret } = loginResponse.oldUserInfo || {};
  let profileData = {};
  if (oauth_token && oauth_token_secret) {
    const profileUrl =
      `https://pocketuni.net/index.php?app=api&mod=User&act=selfhome&oauth_token=${oauth_token}&oauth_token_secret=${oauth_token_secret}`;
    const profileRes = await fetch(profileUrl);
    const profileText = await profileRes.text();
    profileData = JSON.parse(profileText);
  }
  return { ...loginResponse, fullProfile: profileData };
}

export async function reloginWithCredentials({ school, username, password }) {
  const response = await fetch('https://apis.pocketuni.net/uc/user/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      ...(Platform.OS !== 'web' ? {
        DNT: '1',
        Origin: 'https://class.pocketuni.net',
        Referer: 'https://class.pocketuni.net/',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
      } : {}),
    },
    body: JSON.stringify({
      sid: Number(school.go_id),
      device: 'app',
      userName: username,
      password,
    }),
  });

  const resJson = await response.json();
  if (resJson?.code !== 0 || !resJson?.data) {
    throw new Error(resJson?.message || '自动重新登录失败');
  }
  return fetchFullUserDataFromLogin(resJson.data);
}
