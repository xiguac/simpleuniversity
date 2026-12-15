import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../context/AuthContext';
import CachedImage from './CachedImage';

export default function AccountSwitcherModal({ visible, onClose, onAddAccount }) {
  const {
    activeAccountId,
    savedAccounts,
    refreshSavedAccounts,
    switchAccount,
    removeAccount,
    logout,
  } = useAuth();
  const [switchingId, setSwitchingId] = useState('');

  useEffect(() => {
    if (visible) {
      refreshSavedAccounts();
    }
  }, [visible, refreshSavedAccounts]);

  const handleSelect = async (account) => {
    if (!account || account.id === activeAccountId || switchingId) {
      onClose?.();
      return;
    }
    setSwitchingId(account.id);
    try {
      await switchAccount(account);
      onClose?.();
    } catch (error) {
      Alert.alert('切换失败', error?.message || '请稍后重试');
    } finally {
      setSwitchingId('');
    }
  };

  const handleDelete = (account) => {
    const isCurrent = account.id === activeAccountId;
    Alert.alert(
      '移除账号',
      isCurrent
        ? `确定移除当前账号「${account.realname}」？移除后将自动切换至其他已保存账号或退出登录。`
        : `确定从已保存列表中移除「${account.realname}」？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '移除',
          style: 'destructive',
          onPress: async () => {
            await removeAccount(account.id);
            if (isCurrent) {
              onClose?.();
            }
          },
        },
      ]
    );
  };

  const handleLogout = () => {
    Alert.alert('退出当前账号', '退出后可在登录页重新选择已保存账号或登录其他账号。', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出',
        style: 'destructive',
        onPress: async () => {
          onClose?.();
          await logout();
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>切换账号</Text>
              <Text style={styles.subtitle}>已保存 {savedAccounts.length} 个账号，点击即可切换</Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.7}>
              <Ionicons name="close" size={20} color="#63707a" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {savedAccounts.map((acc) => {
              const isCurrent = acc.id === activeAccountId;
              const isBusy = switchingId === acc.id;
              return (
                <TouchableOpacity
                  key={acc.id}
                  style={[styles.accountRow, isCurrent && styles.accountRowActive]}
                  activeOpacity={0.78}
                  onPress={() => handleSelect(acc)}
                  disabled={Boolean(switchingId)}
                >
                  <CachedImage uri={acc.avatar} style={styles.avatar} />
                  <View style={styles.accountInfo}>
                    <View style={styles.nameRow}>
                      <Text style={styles.realname} numberOfLines={1}>
                        {acc.realname}
                      </Text>
                      {isCurrent ? (
                        <View style={styles.currentBadge}>
                          <Text style={styles.currentBadgeText}>当前</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.meta} numberOfLines={1}>
                      {acc.school}
                      {acc.username ? ` · ${acc.username}` : ''}
                    </Text>
                  </View>

                  {isBusy ? (
                    <ActivityIndicator size="small" color="#0f8f58" style={{ marginRight: 6 }} />
                  ) : (
                    <TouchableOpacity
                      style={styles.deleteBtn}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      onPress={() => handleDelete(acc)}
                    >
                      <Ionicons name="trash-outline" size={17} color="#9aa7b0" />
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.addBtn}
              activeOpacity={0.82}
              onPress={() => {
                onClose?.();
                onAddAccount?.();
              }}
            >
              <Ionicons name="person-add-outline" size={17} color="#ffffff" />
              <Text style={styles.addBtnText}>添加新账号</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.logoutBtn} activeOpacity={0.8} onPress={handleLogout}>
              <Ionicons name="log-out-outline" size={17} color="#d64545" />
              <Text style={styles.logoutBtnText}>退出当前</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 25, 32, 0.42)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '80%',
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: '#20323a',
  },
  subtitle: {
    fontSize: 12,
    color: '#7f8c8d',
    marginTop: 3,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f2f5f7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  list: {
    maxHeight: 340,
  },
  listContent: {
    gap: 10,
    paddingBottom: 6,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#f6f8fa',
    borderWidth: 1,
    borderColor: '#edf1f4',
  },
  accountRowActive: {
    backgroundColor: '#eefaf4',
    borderColor: '#b7e6ce',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#e6ecef',
    marginRight: 12,
  },
  accountInfo: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  realname: {
    fontSize: 15,
    fontWeight: '700',
    color: '#20323a',
    flexShrink: 1,
  },
  currentBadge: {
    backgroundColor: '#0f8f58',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  currentBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#ffffff',
  },
  meta: {
    fontSize: 12,
    color: '#73848d',
    marginTop: 3,
  },
  deleteBtn: {
    padding: 6,
    marginLeft: 6,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  addBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#0f8f58',
  },
  addBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 16,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#fdeeee',
  },
  logoutBtnText: {
    color: '#d64545',
    fontSize: 14,
    fontWeight: '600',
  },
});
