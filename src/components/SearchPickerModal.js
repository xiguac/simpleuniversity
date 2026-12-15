import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

export default function SearchPickerModal({
  visible,
  title = '请选择',
  options = [],
  selectedValue = '',
  placeholder = '输入关键词搜索',
  allowManual = false,
  onRemoteSearch,
  onSelect,
  onClose,
}) {
  const [query, setQuery] = useState('');
  const [remoteOptions, setRemoteOptions] = useState(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!visible) {
      setQuery('');
      setRemoteOptions(null);
      setSearching(false);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible || !onRemoteSearch) return undefined;
    const trimmed = query.trim();
    if (!trimmed) {
      setRemoteOptions(null);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const list = await onRemoteSearch(trimmed);
        if (active && Array.isArray(list)) {
          setRemoteOptions(list);
        }
      } catch (_) {
        // 保持本地筛选结果
      } finally {
        if (active) setSearching(false);
      }
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, visible, onRemoteSearch]);

  const displayed = useMemo(() => {
    const base = remoteOptions ?? options;
    const kw = query.trim().toLowerCase();
    if (!kw || remoteOptions) return base;
    return base.filter(
      (item) =>
        String(item.label || '').toLowerCase().includes(kw) ||
        String(item.subLabel || '').toLowerCase().includes(kw) ||
        String(item.value || '').toLowerCase().includes(kw)
    );
  }, [options, remoteOptions, query]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <View style={styles.headerActions}>
              {selectedValue ? (
                <TouchableOpacity
                  style={styles.clearBtn}
                  onPress={() => {
                    onSelect({ value: '', label: '' });
                    onClose();
                  }}
                >
                  <Text style={styles.clearText}>清空</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                <Ionicons name="close" size={20} color="#63707a" />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={17} color="#8c9ba5" />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder={placeholder}
              placeholderTextColor="#9aa7b0"
              autoCorrect={false}
            />
            {searching ? (
              <ActivityIndicator size="small" color="#0f8f58" />
            ) : query ? (
              <TouchableOpacity onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={17} color="#b5c0c8" />
              </TouchableOpacity>
            ) : null}
          </View>

          <FlatList
            data={displayed}
            keyExtractor={(item, idx) => `${item.value}-${idx}`}
            style={styles.list}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const active = String(selectedValue) === String(item.value);
              return (
                <TouchableOpacity
                  style={[styles.optionRow, active && styles.optionRowActive]}
                  onPress={() => {
                    onSelect(item);
                    onClose();
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.optionLabel, active && styles.optionLabelActive]} numberOfLines={1}>
                      {item.label}
                    </Text>
                    {item.subLabel ? (
                      <Text style={styles.optionSub} numberOfLines={1}>{item.subLabel}</Text>
                    ) : null}
                  </View>
                  {active ? <Ionicons name="checkmark-circle" size={19} color="#0f8f58" /> : null}
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>未找到匹配项</Text>
                {allowManual && query.trim() ? (
                  <TouchableOpacity
                    style={styles.manualBtn}
                    onPress={() => {
                      onSelect({ value: query.trim(), label: `自定义 ID: ${query.trim()}` });
                      onClose();
                    }}
                  >
                    <Text style={styles.manualBtnText}>使用「{query.trim()}」作为 ID</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            }
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 28, 34, 0.38)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 24,
    maxHeight: '78%',
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: { fontSize: 16, fontWeight: '800', color: '#2c3e50' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#f2f5f7',
  },
  clearText: { fontSize: 12, fontWeight: '600', color: '#63707a' },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#f2f5f7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f5f8f9',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#2c3e50' },
  list: { maxHeight: 360 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 4,
  },
  optionRowActive: { backgroundColor: '#e8f8f0' },
  optionLabel: { fontSize: 14, fontWeight: '600', color: '#2c3e50' },
  optionLabelActive: { color: '#0f8f58', fontWeight: '700' },
  optionSub: { fontSize: 12, color: '#8c9ba5', marginTop: 2 },
  emptyBox: { alignItems: 'center', paddingVertical: 32, gap: 10 },
  emptyText: { fontSize: 13, color: '#95a5a6' },
  manualBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#e8f8f0',
  },
  manualBtnText: { fontSize: 13, fontWeight: '700', color: '#0f8f58' },
});
