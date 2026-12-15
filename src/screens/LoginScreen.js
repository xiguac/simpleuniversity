import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import GlassFill, { nativeGlass } from '../ui/GlassFill';
import CachedImage from '../components/CachedImage';
import { useAuth } from '../context/AuthContext';

// 记住登录信息的存储键
// 原生端使用系统安全存储，Web 仅保存于当前浏览器本地。
const REMEMBER_KEY = 'su_login_remember';

export default function LoginScreen({ onLogin, isAddingAccount = false, onCancel }) {
  const insets = useSafeAreaInsets();
  const { savedAccounts, switchAccount } = useAuth();
  const [schools, setSchools] = useState([]);
  const [filteredSchools, setFilteredSchools] = useState([]);
  const [selectedSchool, setSelectedSchool] = useState(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isFetchingSchools, setIsFetchingSchools] = useState(true);
  const [rememberMe, setRememberMe] = useState(isAddingAccount);
  const [switchingId, setSwitchingId] = useState('');

  useEffect(() => {
    // 恢复当前设备上记住的登录信息；添加新账号模式仅预选学校，方便输入新学号。
    (async () => {
      try {
        const raw = await (Platform.OS === 'web'
          ? AsyncStorage.getItem(REMEMBER_KEY)
          : SecureStore.getItemAsync(REMEMBER_KEY));
        if (!raw) {
          return;
        }
        const saved = JSON.parse(raw);
        if (saved.school?.go_id) {
          setSelectedSchool(saved.school);
        }
        if (!isAddingAccount) {
          if (saved.username) {
            setUsername(saved.username);
          }
          if (saved.password) {
            setPassword(saved.password);
          }
          setRememberMe(true);
        }
      } catch (error) {
        console.error('Failed to restore login info:', error);
      }
    })();
  }, [isAddingAccount]);

  useEffect(() => {
    fetch('https://pocketuni.net/index.php?app=api&mod=Sitelist&act=getSchools')
      .then((res) => res.json())
      .then((data) => {
        setSchools(data);
        setFilteredSchools(data);
      })
      .catch((err) => {
        console.error('Failed to fetch schools:', err);
        Alert.alert('网络提示', '获取学校列表失败，请检查网络');
      })
      .finally(() => {
        setIsFetchingSchools(false);
      });
  }, []);

  const handleSearch = (text) => {
    setSearchQuery(text);
    if (!text) {
      setFilteredSchools(schools);
      return;
    }
    setFilteredSchools(schools.filter((school) => school.name && school.name.includes(text)));
  };

  const toggleRemember = async () => {
    setRememberMe(!rememberMe);
    if (!rememberMe) return;
    try {
      if (Platform.OS === 'web') await AsyncStorage.removeItem(REMEMBER_KEY);
      else await SecureStore.deleteItemAsync(REMEMBER_KEY);
    } catch (error) {
      console.error('Failed to clear login info:', error);
      Alert.alert('清除失败', '无法清除本地登录凭据，请检查浏览器或设备的存储权限');
    }
  };

  const executeLogin = async () => {
    if (!selectedSchool || !username || !password) {
      Alert.alert('提示', '请选择学校并输入学号和密码');
      return;
    }

    setIsLoggingIn(true);
    try {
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
          sid: Number(selectedSchool.go_id),
          device: 'app',
          userName: username,
          password,
        }),
      });

      const resJson = await response.json();
      if (resJson.code === 0) {
        // 按勾选状态保存/清除本地登录信息。
        try {
          if (rememberMe) {
            const saved = JSON.stringify({ school: selectedSchool, username, password });
            if (Platform.OS === 'web') await AsyncStorage.setItem(REMEMBER_KEY, saved);
            else await SecureStore.setItemAsync(REMEMBER_KEY, saved);
          } else {
            if (Platform.OS === 'web') await AsyncStorage.removeItem(REMEMBER_KEY);
            else await SecureStore.deleteItemAsync(REMEMBER_KEY);
          }
        } catch (storeError) {
          console.error('Failed to save login info:', storeError);
          Alert.alert('保存失败', '无法保存本地登录凭据，下次打开时需要重新输入');
        }
        const credentials = rememberMe ? { school: selectedSchool, username, password } : null;
        await onLogin(resJson.data, credentials);
      } else {
        Alert.alert('登录失败', resJson.message || '账号或密码错误');
      }
    } catch (error) {
      console.error(error);
      Alert.alert('错误', '网络请求失败，请稍后再试');
    } finally {
      setIsLoggingIn(false);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.loginContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* ScrollView + keyboardShouldPersistTaps：修复 iOS 首次点击输入框无响应 */}
        <ScrollView
          style={{ flex: 1, width: '100%' }}
          contentContainerStyle={styles.loginContent}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
        <View style={styles.loginCard}>
          <GlassFill radius={30} />
          {isAddingAccount && onCancel ? (
            <TouchableOpacity style={styles.backRow} activeOpacity={0.7} onPress={onCancel}>
              <Ionicons name="arrow-back" size={18} color="#2c3e50" />
              <Text style={styles.backText}>返回</Text>
            </TouchableOpacity>
          ) : null}
          <Text style={styles.loginHeader}>{isAddingAccount ? '添加账号' : '简校园'}</Text>
          <Text style={styles.loginSubHeader}>
            {isAddingAccount ? '登录新账号后将自动保存并切换' : 'Simple University'}
          </Text>

          <TouchableOpacity style={styles.inputBox} activeOpacity={0.7} onPress={() => setModalVisible(true)}>
            <Text style={{ color: selectedSchool ? '#333' : '#999', flex: 1, fontSize: 16 }}>
              {selectedSchool ? selectedSchool.name : '点击选择你的学校'}
            </Text>
            <Ionicons name="chevron-down" size={20} color="#ccc" />
          </TouchableOpacity>

          <View style={styles.inputBox}>
            <TextInput
              style={styles.inputText}
              placeholder="请输入学号"
              value={username}
              onChangeText={setUsername}
              placeholderTextColor="#999"
              autoCapitalize="none"
            />
          </View>

          <View style={styles.inputBox}>
            <TextInput
              style={styles.inputText}
              placeholder="请输入密码"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              placeholderTextColor="#999"
            />
          </View>

          <TouchableOpacity style={styles.rememberRow} activeOpacity={0.7} onPress={toggleRemember} accessibilityRole="checkbox" accessibilityState={{ checked: rememberMe }} aria-checked={rememberMe}>
            <Ionicons
              name={rememberMe ? 'checkbox' : 'square-outline'}
              size={20}
              color={rememberMe ? '#2ecc71' : '#b2bec3'}
            />
            <Text style={styles.rememberText}>记住学校、账号与密码</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.loginBtn, isLoggingIn && { backgroundColor: '#7edfa5' }]}
            onPress={executeLogin}
            disabled={isLoggingIn}
          >
            {isLoggingIn ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.loginBtnText}>{isAddingAccount ? '登录并切换' : '立即登录'}</Text>
            )}
          </TouchableOpacity>

          {!isAddingAccount && savedAccounts.length > 0 ? (
            <View style={styles.savedSection}>
              <Text style={styles.savedTitle}>已保存账号（点击直接进入）</Text>
              {savedAccounts.map((acc) => (
                <TouchableOpacity
                  key={acc.id}
                  style={styles.savedRow}
                  activeOpacity={0.78}
                  disabled={Boolean(switchingId)}
                  onPress={async () => {
                    setSwitchingId(acc.id);
                    try {
                      await switchAccount(acc);
                    } finally {
                      setSwitchingId('');
                    }
                  }}
                >
                  <CachedImage uri={acc.avatar} style={styles.savedAvatar} />
                  <View style={styles.savedInfo}>
                    <Text style={styles.savedName} numberOfLines={1}>{acc.realname}</Text>
                    <Text style={styles.savedMeta} numberOfLines={1}>
                      {acc.school}{acc.username ? ` · ${acc.username}` : ''}
                    </Text>
                  </View>
                  {switchingId === acc.id ? (
                    <ActivityIndicator size="small" color="#0f8f58" />
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color="#9aa7b0" />
                  )}
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </View>

        {modalVisible && (
        <Modal visible={modalVisible} animationType="slide" transparent={false} onRequestClose={() => setModalVisible(false)}>
          <View style={styles.modalRoot}>
            <View style={[styles.modalHeader, { paddingTop: Math.max(insets.top, 18) + 12 }]}> 
              <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={28} color="#2c3e50" />
              </TouchableOpacity>
              <View style={styles.searchBox}>
                <Ionicons name="search" size={18} color="#95a5a6" />
                <TextInput
                  style={styles.modalSearchInput}
                  placeholder="搜索学校名称..."
                  placeholderTextColor="#9ca8af"
                  value={searchQuery}
                  onChangeText={handleSearch}
                  autoCorrect={false}
                />
              </View>
            </View>

            {isFetchingSchools ? (
              <View style={styles.loadingCenter}>
                <ActivityIndicator size="large" color="#2ecc71" />
                <Text style={styles.loadingText}>正在加载学校列表...</Text>
              </View>
            ) : (
              <FlatList
                data={filteredSchools}
                keyExtractor={(item, index) => (item.school ? item.school.toString() : index.toString())}
                keyboardShouldPersistTaps="handled"
                initialNumToRender={20}
                contentContainerStyle={styles.schoolListContent}
                ListEmptyComponent={<Text style={styles.emptyText}>未找到对应学校</Text>}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.schoolItem}
                    activeOpacity={0.6}
                    onPress={() => {
                      setSelectedSchool(item);
                      setModalVisible(false);
                      setSearchQuery('');
                      setFilteredSchools(schools);
                    }}
                  >
                    <Text style={styles.schoolName}>{item.name}</Text>
                    <Ionicons name="chevron-forward" size={16} color="#d4dbe0" />
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        </Modal>
        )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#2ecc71' },
  loginContainer: {
    flex: 1,
    backgroundColor: '#2ecc71',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 18,
  },
  loginContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  loginCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.5)' : 'white',
    borderRadius: 30,
    overflow: 'hidden',
    padding: 30,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
  },
  loginHeader: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#2ecc71',
    textAlign: 'center',
  },
  loginSubHeader: {
    fontSize: 14,
    color: '#bdc3c7',
    textAlign: 'center',
    marginBottom: 30,
    letterSpacing: 2,
  },
  inputBox: {
    backgroundColor: nativeGlass ? 'rgba(255,255,255,0.55)' : '#f5f6fa',
    borderRadius: 15,
    paddingHorizontal: 15,
    height: 55,
    marginBottom: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  inputText: {
    flex: 1,
    fontSize: 16,
    color: '#333',
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: -6,
    marginBottom: 8,
    paddingVertical: 6,
  },
  rememberText: {
    marginLeft: 8,
    fontSize: 14,
    color: '#61707a',
  },
  loginBtn: {
    backgroundColor: '#2ecc71',
    borderRadius: 15,
    height: 55,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  loginBtnText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 18,
    letterSpacing: 1,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f2f6',
  },
  closeBtn: {
    padding: 6,
    marginRight: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f6fa',
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  modalSearchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 16,
    color: '#2c3e50',
  },
  schoolListContent: {
    paddingBottom: 18,
  },
  schoolItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#f4f6f7',
  },
  schoolName: {
    fontSize: 16,
    color: '#2c3e50',
  },
  loadingCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    color: '#95a5a6',
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 40,
    color: '#bdc3c7',
    fontSize: 16,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    marginBottom: 10,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
  },
  savedSection: {
    marginTop: 22,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#edf1f4',
    gap: 8,
  },
  savedTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7f8c8d',
    marginBottom: 4,
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 14,
    backgroundColor: '#f6f8fa',
    borderWidth: 1,
    borderColor: '#edf1f4',
  },
  savedAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#e6ecef',
    marginRight: 10,
  },
  savedInfo: {
    flex: 1,
    minWidth: 0,
  },
  savedName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#20323a',
  },
  savedMeta: {
    fontSize: 12,
    color: '#73848d',
    marginTop: 2,
  },
});
