import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

export default function AppAlert() {
  const [queue, setQueue] = useState([]);
  const [reduceMotion, setReduceMotion] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const closingRef = useRef(false);
  const current = queue[0];

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduceMotion);
    return () => sub?.remove?.();
  }, []);

  useEffect(() => {
    const previous = Alert.alert;
    Alert.alert = (title, message, buttons, options) => {
      setQueue((items) => [
        ...items,
        {
          title: title ?? '',
          message: message ?? '',
          options,
          buttons: buttons?.length ? buttons : [{ text: '知道了' }],
        },
      ]);
    };
    return () => {
      Alert.alert = previous;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    closingRef.current = false;
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [current, progress, reduceMotion]);

  const finish = useCallback(
    (button, dismissed = false) => {
      if (!current || closingRef.current) return;
      closingRef.current = true;
      const done = () => {
        setQueue((items) => items.slice(1));
        closingRef.current = false;
        if (dismissed) current.options?.onDismiss?.();
        else button?.onPress?.();
      };
      if (reduceMotion) {
        done();
        return;
      }
      Animated.timing(progress, {
        toValue: 0,
        duration: 130,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(done);
    },
    [current, progress, reduceMotion]
  );

  const dismiss = useCallback(() => {
    if (!current || current.options?.cancelable === false) return;
    const cancel = current.buttons.find((button) => button.style === 'cancel');
    finish(cancel, !cancel);
  }, [current, finish]);

  if (!current) return null;

  const hasDestructive = current.buttons.some((button) => button.style === 'destructive');
  const stacked = current.buttons.length > 2;

  const backdropStyle = {
    opacity: progress,
  };
  const cardStyle = {
    opacity: progress,
    transform: [
      {
        scale: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0.94, 1],
        }),
      },
      {
        translateY: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [10, 0],
        }),
      },
    ],
  };

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        </Animated.View>

        <Animated.View style={[styles.card, cardStyle]}>
          <View style={styles.header}>
            <View style={[styles.iconBadge, hasDestructive && styles.iconBadgeDestructive]}>
              <Ionicons
                name={hasDestructive ? 'alert-circle-outline' : 'information-circle-outline'}
                size={22}
                color={hasDestructive ? '#c74a49' : '#12814e'}
              />
            </View>
            <Text style={styles.title}>{current.title}</Text>
            {current.options?.cancelable !== false ? (
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={dismiss}
                activeOpacity={0.7}
                accessibilityLabel="关闭"
              >
                <Ionicons name="close" size={16} color="#71857b" />
              </TouchableOpacity>
            ) : null}
          </View>

          {current.message ? <Text style={styles.message}>{current.message}</Text> : null}

          <View style={[styles.actions, stacked && styles.actionsStacked]}>
            {current.buttons.map((button, index) => {
              const kind = button.style || 'default';
              return (
                <TouchableOpacity
                  key={index}
                  activeOpacity={0.82}
                  onPress={() => finish(button)}
                  style={[
                    styles.actionBtn,
                    !stacked && styles.actionBtnFlex,
                    kind === 'cancel' && styles.actionCancel,
                    kind === 'destructive' && styles.actionDestructive,
                  ]}
                >
                  <Text
                    style={[
                      styles.actionText,
                      kind === 'cancel' && styles.actionCancelText,
                      kind === 'destructive' && styles.actionDestructiveText,
                    ]}
                  >
                    {button.text || '确定'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 35, 27, 0.38)',
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#ffffff',
    borderRadius: 28,
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    shadowColor: '#0e2d20',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.2,
    shadowRadius: 32,
    elevation: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: '#e9f8ef',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBadgeDestructive: {
    backgroundColor: '#fdecec',
  },
  title: {
    flex: 1,
    fontSize: 19,
    fontWeight: '700',
    color: '#243c34',
    lineHeight: 26,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f2f6f3',
    justifyContent: 'center',
    alignItems: 'center',
  },
  message: {
    marginTop: 14,
    fontSize: 15,
    lineHeight: 24,
    color: '#61736a',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  actionsStacked: {
    flexDirection: 'column',
  },
  actionBtn: {
    minHeight: 46,
    borderRadius: 15,
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: '#148554',
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionBtnFlex: {
    flex: 1,
  },
  actionCancel: {
    backgroundColor: '#eff4f0',
  },
  actionDestructive: {
    backgroundColor: '#c74a49',
  },
  actionText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },
  actionCancelText: {
    color: '#51685d',
  },
  actionDestructiveText: {
    color: '#ffffff',
  },
});
