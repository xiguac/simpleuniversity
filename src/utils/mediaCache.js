// 全局 Hash 媒体/文件缓存（图片 / 视频 / 通用文件）
// - 规范化 URL（消除双斜杠等异常路径）
// - 全局确定性 Hash 索引 + 并发请求去重（in-flight dedupe）
// - L1 内存缓存（同步 0ms 命中）+ L2 持久化缓存（Native: FileSystem cacheDirectory + AsyncStorage 索引；Web: Cache Storage + ObjectURL）

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const IMAGE_HEADERS = {
  Referer: 'https://class.pocketuni.net/',
  'User-Agent': 'Mozilla/5.0',
};

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 小时
const MAX_CACHE_ENTRIES = 250;
const INDEX_KEY = 'su_media_cache_index_v1';
const WEB_CACHE_NAME = 'su-media-cache-v1';

// L1 内存表: hash -> { uri, url, expiresAt, updatedAt }
const memoryCache = new Map();
// 并发去重表: hash -> Promise<string>
const inflightMap = new Map();

let nativeIndexLoaded = false;
let nativeIndex = {};
let nativeDirReady = false;
let indexSaveTimer = null;

function getNativeFS() {
  if (Platform.OS === 'web') return null;
  try {
    return require('expo-file-system/legacy');
  } catch (_) {
    try {
      return require('expo-file-system');
    } catch (__) {
      return null;
    }
  }
}

export function normalizeMediaUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('file://') || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  return trimmed.replace(/([^:]\/)\/+/g, '$1');
}

// 确定性 64-bit 双路 FNV-1a Hash（同步、无依赖、跨端一致）
export function hashMediaUrl(url) {
  const normalized = normalizeMediaUrl(url);
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function guessExtension(url) {
  const clean = String(url || '').split('?')[0].split('#')[0];
  const m = clean.match(/\.([a-zA-Z0-9]{2,5})$/);
  return m ? `.${m[1].toLowerCase()}` : '.bin';
}

function isRemoteHttpUrl(url) {
  return /^https?:\/\//i.test(url);
}

// 同步查询 L1 内存缓存（命中则 0ms 直接返回本地 URI）
export function getCachedMediaSync(url) {
  const normalized = normalizeMediaUrl(url);
  if (!normalized) return '';
  if (!isRemoteHttpUrl(normalized)) return normalized;
  const hash = hashMediaUrl(normalized);
  const entry = memoryCache.get(hash);
  if (entry && entry.expiresAt > Date.now()) {
    entry.updatedAt = Date.now();
    return entry.uri;
  }
  if (entry && entry.expiresAt <= Date.now()) {
    memoryCache.delete(hash);
  }
  return null;
}

function setMemoryEntry(hash, uri, url, ttlMs) {
  const now = Date.now();
  memoryCache.set(hash, {
    uri,
    url,
    expiresAt: now + ttlMs,
    updatedAt: now,
  });
  if (memoryCache.size > MAX_CACHE_ENTRIES) {
    let oldestKey = null;
    let oldestTime = Infinity;
    for (const [k, v] of memoryCache.entries()) {
      if (v.updatedAt < oldestTime) {
        oldestTime = v.updatedAt;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      const removed = memoryCache.get(oldestKey);
      if (Platform.OS === 'web' && removed?.uri?.startsWith('blob:') && typeof URL !== 'undefined') {
        try {
          URL.revokeObjectURL(removed.uri);
        } catch (_) {}
      }
      memoryCache.delete(oldestKey);
    }
  }
}

async function ensureNativeIndex() {
  if (nativeIndexLoaded) return;
  nativeIndexLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(INDEX_KEY);
    if (raw) {
      nativeIndex = JSON.parse(raw) || {};
    }
  } catch (_) {
    nativeIndex = {};
  }
}

function scheduleSaveNativeIndex() {
  if (indexSaveTimer) clearTimeout(indexSaveTimer);
  indexSaveTimer = setTimeout(async () => {
    try {
      const keys = Object.keys(nativeIndex);
      if (keys.length > MAX_CACHE_ENTRIES) {
        const fs = getNativeFS();
        keys.sort((a, b) => (nativeIndex[a]?.updatedAt || 0) - (nativeIndex[b]?.updatedAt || 0));
        const removeCount = keys.length - MAX_CACHE_ENTRIES;
        for (let i = 0; i < removeCount; i++) {
          const k = keys[i];
          const old = nativeIndex[k];
          delete nativeIndex[k];
          if (fs && old?.localUri) {
            fs.deleteAsync(old.localUri, { idempotent: true }).catch(() => {});
          }
        }
      }
      await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(nativeIndex));
    } catch (_) {}
  }, 500);
}

async function resolveNativeMedia(normalized, hash, ttlMs, forceRefresh) {
  const fs = getNativeFS();
  if (!fs || !fs.cacheDirectory) return normalized;

  await ensureNativeIndex();
  const cacheDir = `${fs.cacheDirectory}su_media_cache/`;
  if (!nativeDirReady) {
    try {
      await fs.makeDirectoryAsync(cacheDir, { intermediates: true });
    } catch (_) {}
    nativeDirReady = true;
  }

  const now = Date.now();
  const indexed = nativeIndex[hash];
  if (!forceRefresh && indexed && indexed.expiresAt > now && indexed.localUri) {
    try {
      const info = await fs.getInfoAsync(indexed.localUri);
      if (info?.exists) {
        indexed.updatedAt = now;
        setMemoryEntry(hash, indexed.localUri, normalized, indexed.expiresAt - now);
        return indexed.localUri;
      }
    } catch (_) {}
  }

  const targetUri = `${cacheDir}${hash}${guessExtension(normalized)}`;
  try {
    const result = await fs.downloadAsync(normalized, targetUri, { headers: IMAGE_HEADERS });
    if (result?.status >= 200 && result?.status < 400 && result?.uri) {
      nativeIndex[hash] = {
        localUri: result.uri,
        url: normalized,
        expiresAt: now + ttlMs,
        updatedAt: now,
      };
      scheduleSaveNativeIndex();
      setMemoryEntry(hash, result.uri, normalized, ttlMs);
      return result.uri;
    }
  } catch (_) {
    // 下载失败回退原始 URL
  }
  return normalized;
}

async function resolveWebMedia(normalized, hash, ttlMs, forceRefresh) {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return normalized;
  }
  const hasCacheApi = typeof window.caches !== 'undefined';
  const cacheKey = `https://su-media-cache.local/${hash}`;

  try {
    if (hasCacheApi && !forceRefresh) {
      const cache = await window.caches.open(WEB_CACHE_NAME);
      const cachedResp = await cache.match(cacheKey);
      if (cachedResp) {
        const expHeader = Number(cachedResp.headers.get('X-SU-Expires') || 0);
        if (!expHeader || expHeader > Date.now()) {
          const blob = await cachedResp.blob();
          const objUrl = URL.createObjectURL(blob);
          setMemoryEntry(hash, objUrl, normalized, expHeader ? Math.max(expHeader - Date.now(), 60000) : ttlMs);
          return objUrl;
        }
        await cache.delete(cacheKey);
      }
    }

    const resp = await fetch(normalized, { mode: 'cors', referrerPolicy: 'no-referrer' });
    if (!resp.ok) {
      setMemoryEntry(hash, normalized, normalized, Math.min(ttlMs, 5 * 60 * 1000));
      return normalized;
    }
    const blob = await resp.blob();
    if (hasCacheApi) {
      try {
        const cache = await window.caches.open(WEB_CACHE_NAME);
        const headers = new Headers();
        if (blob.type) headers.set('Content-Type', blob.type);
        headers.set('X-SU-Expires', String(Date.now() + ttlMs));
        await cache.put(cacheKey, new Response(blob, { headers }));
      } catch (_) {}
    }
    const objUrl = URL.createObjectURL(blob);
    setMemoryEntry(hash, objUrl, normalized, ttlMs);
    return objUrl;
  } catch (_) {
    // 目标图床未开放 CORS 时，缓存规范化后的 URL 直接交由 <img referrerPolicy="no-referrer"> 加载
    setMemoryEntry(hash, normalized, normalized, Math.min(ttlMs, 10 * 60 * 1000));
    return normalized;
  }
}

/**
 * 解析并缓存任意图片 / 视频 / 文件 URL。
 * 短时间内同 URL（命中全局 Hash）直接返回本地缓存 URI，不重复请求服务器。
 */
export async function resolveCachedMedia(url, { ttlMs = DEFAULT_TTL_MS, forceRefresh = false } = {}) {
  const normalized = normalizeMediaUrl(url);
  if (!normalized) return '';
  if (!isRemoteHttpUrl(normalized)) return normalized;

  const hash = hashMediaUrl(normalized);
  if (!forceRefresh) {
    const syncHit = getCachedMediaSync(normalized);
    if (syncHit) return syncHit;
  }

  if (inflightMap.has(hash)) {
    return inflightMap.get(hash);
  }

  const task = (Platform.OS === 'web'
    ? resolveWebMedia(normalized, hash, ttlMs, forceRefresh)
    : resolveNativeMedia(normalized, hash, ttlMs, forceRefresh)
  ).finally(() => {
    inflightMap.delete(hash);
  });

  inflightMap.set(hash, task);
  return task;
}

export function prefetchMedia(urls = [], options) {
  if (!Array.isArray(urls)) return;
  for (const url of urls) {
    if (url) {
      resolveCachedMedia(url, options).catch(() => {});
    }
  }
}

export async function clearMediaCache() {
  for (const entry of memoryCache.values()) {
    if (Platform.OS === 'web' && entry?.uri?.startsWith('blob:') && typeof URL !== 'undefined') {
      try {
        URL.revokeObjectURL(entry.uri);
      } catch (_) {}
    }
  }
  memoryCache.clear();
  inflightMap.clear();

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.caches !== 'undefined') {
      await window.caches.delete(WEB_CACHE_NAME).catch(() => {});
    }
    return;
  }

  const fs = getNativeFS();
  nativeIndex = {};
  await AsyncStorage.removeItem(INDEX_KEY).catch(() => {});
  if (fs?.cacheDirectory) {
    await fs.deleteAsync(`${fs.cacheDirectory}su_media_cache/`, { idempotent: true }).catch(() => {});
    nativeDirReady = false;
  }
}
