import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, StyleSheet, ToastAndroid, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import LoginScreen from './src/screens/LoginScreen';
import ActivityScreen from './src/screens/ActivityScreen';
import LiquidGlassTabBar from './src/LiquidGlassTabBarV2';
import AppAlert from './src/components/AppAlert';
import UpdateChecker from './src/components/UpdateChecker';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { ActivityOverlayProvider, ActivityNavigationBridge } from './src/context/ActivityOverlayContext';

function LazyFallback() {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color="#0f8f58" />
    </View>
  );
}

function withLazy(loader) {
  const LazyComp = lazy(loader);
  return function LazyScreen(props) {
    return (
      <Suspense fallback={<LazyFallback />}>
        <LazyComp {...props} />
      </Suspense>
    );
  };
}

const QRScreen = withLazy(() => import('./src/screens/QRScreen'));
const ProfileScreen = withLazy(() => import('./src/screens/ProfileScreen'));
const TribeListScreen = withLazy(() => import('./src/screens/TribeListScreen'));
const TribeDetailScreen = withLazy(() => import('./src/screens/TribeDetailScreen'));
const ActivityDetailScreen = withLazy(() => import('./src/screens/ActivityDetailScreen'));
const MyActivitiesScreen = withLazy(() => import('./src/screens/MyActivitiesScreen'));
const StaffSignScreen = withLazy(() => import('./src/screens/StaffSignScreen'));
const CreditScreen = withLazy(() => import('./src/screens/CreditScreen'));
const CreditDetailScreen = withLazy(() => import('./src/screens/CreditDetailScreen'));
const CreditRecognitionScreen = withLazy(() => import('./src/screens/CreditRecognitionScreen'));
const CreditRecognitionDetailScreen = withLazy(() =>
  import('./src/screens/CreditRecognitionScreen').then((m) => ({ default: m.CreditRecognitionDetailScreen }))
);
const MemberManageScreen = withLazy(() => import('./src/screens/MemberManageScreen'));
const ActivityFinishViewScreen = withLazy(() => import('./src/screens/ActivityFinishViewScreen'));
const ActivityManageScreen = withLazy(() => import('./src/screens/ActivityManageScreen'));
const CreateActivityScreen = withLazy(() => import('./src/screens/CreateActivityScreen'));
const ActivityPartialEditScreen = withLazy(() => import('./src/screens/ActivityPartialEditScreen'));
const ActivityApplyFinishScreen = withLazy(() => import('./src/screens/ActivityApplyFinishScreen'));
const AboutScreen = withLazy(() => import('./src/screens/AboutScreen'));

const Tab = createBottomTabNavigator();
// native-stack：页面切换和手势由原生（react-native-screens）驱动，
// 动画不占 JS 线程，列表再重过渡也不会掉帧
const Stack = createNativeStackNavigator();

// Android 返回键统一处理：
// 1. 导航栈内有页面 → 正常返回
// 2. 已到根部 → 第一次提示，2 秒内再按才退出
function BackHandlerBridge({ navigationRef }) {
  const lastBackPressRef = useRef(0);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return undefined;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigationRef.current?.canGoBack()) {
        return false;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        BackHandler.exitApp();
        return true;
      }
      lastBackPressRef.current = now;
      ToastAndroid.show('再按一次退出', ToastAndroid.SHORT);
      return true;
    });
    return () => sub.remove();
  }, [navigationRef]);

  return null;
}

function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <LiquidGlassTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#0f8f58',
        tabBarInactiveTintColor: '#73848d',
      }}
    >
      <Tab.Screen
        name="活动"
        component={ActivityScreen}
        options={{
          title: '活动',
          tabBarIcon: ({ color, size }) => <Ionicons name="calendar-outline" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="身份码"
        component={QRScreen}
        options={{
          title: '身份码',
          tabBarIcon: ({ color, size }) => <Ionicons name="qr-code-outline" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="我的"
        component={ProfileScreen}
        options={{
          title: '我的',
          tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" size={size} color={color} />,
        }}
      />
    </Tab.Navigator>
  );
}

// iOS 26 Liquid Glass 头部背景：内容从半透明玻璃下穿过；
// 低版本 iOS / Android 自动退回纯色，双端视觉统一。
class GlobalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // 把真实调用栈打到 Metro 日志，方便定位红屏问题
    console.error('BOUNDARY_MSG', String(error && error.message));
    console.error('BOUNDARY_STACK', String(error && error.stack).split('\n').slice(0, 15).join(' | '));
    console.error('BOUNDARY_COMP', String(error && error.componentStack || (info && info.componentStack)).split('\n').slice(0, 12).join(' | '));
  }

  render() {
    if (this.state.error) {
      return <View style={{ flex: 1 }} />;
    }
    return this.props.children;
  }
}

function LiquidGlassHeaderBackground() {
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#f4f7f6ee' }]} />;
}

function AddAccountScreen({ navigation }) {
  const { completeLogin } = useAuth();
  return (
    <LoginScreen
      isAddingAccount
      onCancel={() => {
        if (navigation.canGoBack()) navigation.goBack();
      }}
      onLogin={async (loginResponse, credentials) => {
        await completeLogin(loginResponse, credentials);
      }}
    />
  );
}

function AppShell() {
  const { isLoggedIn, setIsLoggedIn, accountKey, completeLogin } = useAuth();
  const [loading, setLoading] = useState(true);
  const navigationRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const savedUser = await AsyncStorage.getItem('user_data');
        if (savedUser) {
          setIsLoggedIn(true);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [setIsLoggedIn]);

  const handleLogin = async (loginResponse, credentials) => {
    try {
      await completeLogin(loginResponse, credentials);
    } catch (error) {
      console.error(error);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2ecc71" />
      </View>
    );
  }

  return (
    <ActivityOverlayProvider>
      <BackHandlerBridge navigationRef={navigationRef} />
      <NavigationContainer ref={navigationRef} documentTitle={{ formatter: (options, route) => options?.title ?? route?.name ?? '简校园' }}>
        <ActivityNavigationBridge />
        {isLoggedIn ? (
          <Stack.Navigator
            key={`account-stack-${accountKey}`}
            screenOptions={{
              headerTintColor: '#20323a',
              headerBackTitle: '返回',
              headerShadowVisible: false,
              headerTransparent: true,
              headerBackground: () => <LiquidGlassHeaderBackground />,
              gestureEnabled: true,
              contentStyle: { backgroundColor: '#f4f7f6' },
              // native-stack 原生水平滑入（等效原 forHorizontalIOS 的观感）
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false, title: '返回' }} />
            <Stack.Screen name="MyActivities" component={MyActivitiesScreen} options={{ title: '我的活动' }} />
            <Stack.Screen name="TribeList" component={TribeListScreen} options={{ title: '我的部落' }} />
            <Stack.Screen name="TribeDetail" component={TribeDetailScreen} options={{ title: '部落详情' }} />
            <Stack.Screen name="ActivityDetail" component={ActivityDetailScreen} options={{ title: '活动详情' }} />
            <Stack.Screen name="StaffSign" component={StaffSignScreen} options={{ title: '签到/签退', headerTransparent: false, statusBarStyle: 'dark' }} />
            <Stack.Screen name="Credit" component={CreditScreen} options={{ title: '实践学分' }} />
            <Stack.Screen name="CreditDetail" component={CreditDetailScreen} options={{ title: '学分明细' }} />
            <Stack.Screen name="CreditRecognition" component={CreditRecognitionScreen} options={{ title: '学分认定' }} />
            <Stack.Screen name="CreditRecognitionDetail" component={CreditRecognitionDetailScreen} options={{ title: '认定详情' }} />
            <Stack.Screen name="ActivityManage" component={ActivityManageScreen} options={{ title: '活动管理中心' }} />
            <Stack.Screen name="CreateActivity" component={CreateActivityScreen} options={{ title: '发起活动' }} />
            <Stack.Screen name="ActivityPartialEdit" component={ActivityPartialEditScreen} options={{ title: '修改活动时间' }} />
            <Stack.Screen name="ActivityApplyFinish" component={ActivityApplyFinishScreen} options={{ title: '申请完结' }} />
            <Stack.Screen name="MemberManage" component={MemberManageScreen} options={{ title: '成员与审核' }} />
            <Stack.Screen name="ActivityFinishView" component={ActivityFinishViewScreen} options={{ title: '完结查看' }} />
            <Stack.Screen name="About" component={AboutScreen} options={{ title: '关于' }} />
            <Stack.Screen name="AddAccount" component={AddAccountScreen} options={{ title: '添加账号', headerShown: false }} />
          </Stack.Navigator>
        ) : (
          <LoginScreen onLogin={handleLogin} />
        )}
      </NavigationContainer>
    </ActivityOverlayProvider>
  );
}

export default function App() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;

    const viewportContent = 'width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover';
    let meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'viewport';
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', viewportContent);

    let refMeta = document.querySelector('meta[name="referrer"]');
    if (!refMeta) {
      refMeta = document.createElement('meta');
      refMeta.name = 'referrer';
      document.head.appendChild(refMeta);
    }
    refMeta.setAttribute('content', 'no-referrer');

    const prevHtmlTouchAction = document.documentElement.style.touchAction;
    const prevBodyTouchAction = document.body.style.touchAction;
    const prevHtmlOverflowX = document.documentElement.style.overflowX;
    const prevBodyOverflowX = document.body.style.overflowX;
    document.documentElement.style.touchAction = 'pan-y';
    document.body.style.touchAction = 'pan-y';
    document.documentElement.style.overflowX = 'hidden';
    document.body.style.overflowX = 'hidden';

    let lockStyle = document.getElementById('su-scroll-lock');
    if (!lockStyle) {
      lockStyle = document.createElement('style');
      lockStyle.id = 'su-scroll-lock';
      lockStyle.textContent =
        'html,body,#root{overflow-x:hidden!important;overscroll-behavior-x:none!important;touch-action:pan-y!important;max-width:100vw!important;}';
      document.head.appendChild(lockStyle);
    }

    const preventGesture = (event) => event.preventDefault();
    const preventPinch = (event) => {
      if (event.touches?.length > 1) event.preventDefault();
    };
    const preventWheelZoom = (event) => {
      if (event.ctrlKey || event.metaKey) event.preventDefault();
    };
    let lastTouchEnd = 0;
    const preventDoubleTapZoom = (event) => {
      const now = Date.now();
      if (now - lastTouchEnd <= 300) {
        event.preventDefault();
      }
      lastTouchEnd = now;
    };

    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('gestureend', preventGesture, { passive: false });
    document.addEventListener('touchmove', preventPinch, { passive: false });
    document.addEventListener('touchend', preventDoubleTapZoom, { passive: false });
    window.addEventListener('wheel', preventWheelZoom, { passive: false });

    return () => {
      document.documentElement.style.touchAction = prevHtmlTouchAction;
      document.body.style.touchAction = prevBodyTouchAction;
      document.documentElement.style.overflowX = prevHtmlOverflowX;
      document.body.style.overflowX = prevBodyOverflowX;
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
      document.removeEventListener('touchmove', preventPinch);
      document.removeEventListener('touchend', preventDoubleTapZoom);
      window.removeEventListener('wheel', preventWheelZoom);
    };
  }, []);

  return (
    <SafeAreaProvider>
      <GlobalErrorBoundary>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
        <UpdateChecker />
        <AppAlert />
      </GlobalErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f4f7f6',
  },
});

