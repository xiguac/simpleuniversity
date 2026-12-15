import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearManagePermCache } from '../api/puManage';
import {
  fetchFullUserDataFromLogin,
  getAccountCredentials,
  getAccountId,
  loadSavedAccounts,
  reloginWithCredentials,
  removeSavedAccount,
  touchSavedAccount,
  upsertSavedAccount,
} from '../utils/accountStore';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [accountKey, setAccountKey] = useState(0);
  const [activeAccountId, setActiveAccountId] = useState('');
  const [savedAccounts, setSavedAccounts] = useState([]);
  const reloginPromiseRef = useRef(null);

  const refreshSavedAccounts = useCallback(async () => {
    const list = await loadSavedAccounts();
    setSavedAccounts(list);
    return list;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem('user_data');
        if (raw) {
          const parsed = JSON.parse(raw);
          setActiveAccountId(getAccountId(parsed));
        }
      } catch (_) {
        // ignore
      }
      await refreshSavedAccounts();
    })();
  }, [refreshSavedAccounts]);

  const clearAccountScopedCaches = useCallback(async () => {
    clearManagePermCache();
    try {
      await AsyncStorage.removeItem('su_home_activities_v1');
    } catch (_) {
      // ignore
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await AsyncStorage.removeItem('user_data');
      await clearAccountScopedCaches();
    } finally {
      setActiveAccountId('');
      setIsLoggedIn(false);
      await refreshSavedAccounts();
    }
  }, [clearAccountScopedCaches, refreshSavedAccounts]);

  const completeLogin = useCallback(
    async (loginResponse, credentials = null) => {
      const fullUserData = await fetchFullUserDataFromLogin(loginResponse);
      await clearAccountScopedCaches();
      await AsyncStorage.setItem('user_data', JSON.stringify(fullUserData));
      const nextList = await upsertSavedAccount(fullUserData, credentials);
      setSavedAccounts(nextList);
      setActiveAccountId(getAccountId(fullUserData));
      setAccountKey((k) => k + 1);
      setIsLoggedIn(true);
      return fullUserData;
    },
    [clearAccountScopedCaches]
  );

  const switchAccount = useCallback(
    async (accountRecord) => {
      if (!accountRecord?.userData) return;
      await clearAccountScopedCaches();
      await AsyncStorage.setItem('user_data', JSON.stringify(accountRecord.userData));
      const nextList = await touchSavedAccount(accountRecord.id);
      setSavedAccounts(nextList);
      setActiveAccountId(accountRecord.id);
      setAccountKey((k) => k + 1);
      setIsLoggedIn(true);
    },
    [clearAccountScopedCaches]
  );

  const removeAccount = useCallback(
    async (accountId) => {
      const nextList = await removeSavedAccount(accountId);
      setSavedAccounts(nextList);
      if (accountId && accountId === activeAccountId) {
        if (nextList.length > 0) {
          await switchAccount(nextList[0]);
        } else {
          await logout();
        }
      }
      return nextList;
    },
    [activeAccountId, logout, switchAccount]
  );

  const trySilentRelogin = useCallback(async () => {
    if (reloginPromiseRef.current) {
      return reloginPromiseRef.current;
    }

    const promise = (async () => {
      let currentId = activeAccountId;
      if (!currentId) {
        try {
          const raw = await AsyncStorage.getItem('user_data');
          if (raw) currentId = getAccountId(JSON.parse(raw));
        } catch (_) {
          // ignore
        }
      }
      if (!currentId) return null;

      const creds = await getAccountCredentials(currentId);
      if (!creds) return null;

      const freshUserData = await reloginWithCredentials(creds);
      await AsyncStorage.setItem('user_data', JSON.stringify(freshUserData));
      const nextList = await touchSavedAccount(currentId, freshUserData);
      setSavedAccounts(nextList);
      return freshUserData;
    })().finally(() => {
      reloginPromiseRef.current = null;
    });

    reloginPromiseRef.current = promise;
    return promise;
  }, [activeAccountId]);

  const authFetchJson = useCallback(
    async (url, options = {}, _retried = false) => {
      const response = await fetch(url, options);
      const text = await response.text();

      let json;
      let isExpired = false;
      try {
        json = JSON.parse(text);
        if (json?.code === 401 || json?.msg === 'Please Login') {
          isExpired = true;
        }
      } catch (error) {
        isExpired = true;
      }

      if (isExpired) {
        if (!_retried) {
          try {
            const freshUserData = await trySilentRelogin();
            if (freshUserData?.token && freshUserData?.baseUserInfo?.sid != null) {
              const nextHeaders = {
                ...(options.headers || {}),
                Authorization: `Bearer ${freshUserData.token}:${freshUserData.baseUserInfo.sid}`,
              };
              return authFetchJson(url, { ...options, headers: nextHeaders }, true);
            }
          } catch (_) {
            // 静默重登失败，回退至退出登录
          }
        }
        await logout();
        const authError = new Error('AUTH_EXPIRED');
        authError.code = 'AUTH_EXPIRED';
        throw authError;
      }

      if (json?.code && json.code !== 0) {
        console.warn('[PU API]', url, '->', text.slice(0, 400));
      }

      return json;
    },
    [logout, trySilentRelogin]
  );

  const value = useMemo(
    () => ({
      isLoggedIn,
      setIsLoggedIn,
      accountKey,
      activeAccountId,
      savedAccounts,
      refreshSavedAccounts,
      completeLogin,
      switchAccount,
      removeAccount,
      logout,
      authFetchJson,
    }),
    [
      isLoggedIn,
      accountKey,
      activeAccountId,
      savedAccounts,
      refreshSavedAccounts,
      completeLogin,
      switchAccount,
      removeAccount,
      logout,
      authFetchJson,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
