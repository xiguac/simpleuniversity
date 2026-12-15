import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatDateTimeStr(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function parseDateTimeStr(str) {
  const clean = String(str || '').trim().replace(/\//g, '-');
  const m = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})/);
  if (!m) return new Date();
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

export default function DateTimePickerModal({
  visible,
  title = '选择日期与时间',
  value = '',
  onConfirm,
  onClose,
}) {
  const initial = useMemo(() => parseDateTimeStr(value), [value, visible]);

  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());
  const [selYear, setSelYear] = useState(initial.getFullYear());
  const [selMonth, setSelMonth] = useState(initial.getMonth());
  const [selDay, setSelDay] = useState(initial.getDate());
  const [selHour, setSelHour] = useState(initial.getHours());
  const [selMinute, setSelMinute] = useState(Math.floor(initial.getMinutes() / 5) * 5);

  useEffect(() => {
    if (visible) {
      const d = parseDateTimeStr(value);
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
      setSelYear(d.getFullYear());
      setSelMonth(d.getMonth());
      setSelDay(d.getDate());
      setSelHour(d.getHours());
      setSelMinute(Math.floor(d.getMinutes() / 5) * 5);
    }
  }, [visible, value]);

  const daysGrid = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const changeMonth = (delta) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const applyPreset = (date) => {
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth());
    setSelYear(date.getFullYear());
    setSelMonth(date.getMonth());
    setSelDay(date.getDate());
    setSelHour(date.getHours());
    setSelMinute(Math.floor(date.getMinutes() / 5) * 5);
  };

  const previewText = `${selYear}-${pad2(selMonth + 1)}-${pad2(selDay)} ${pad2(selHour)}:${pad2(selMinute)}`;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.preview}>{previewText}</Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={20} color="#63707a" />
            </TouchableOpacity>
          </View>

          <View style={styles.presetRow}>
            <TouchableOpacity
              style={styles.presetPill}
              onPress={() => applyPreset(new Date(Date.now() + 60 * 60 * 1000))}
            >
              <Text style={styles.presetText}>1小时后</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.presetPill}
              onPress={() => {
                const d = new Date();
                d.setDate(d.getDate() + 1);
                d.setHours(9, 0, 0, 0);
                applyPreset(d);
              }}
            >
              <Text style={styles.presetText}>明天 09:00</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.presetPill}
              onPress={() => {
                const d = new Date();
                d.setDate(d.getDate() + 1);
                d.setHours(14, 0, 0, 0);
                applyPreset(d);
              }}
            >
              <Text style={styles.presetText}>明天 14:00</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.presetPill}
              onPress={() => {
                const d = new Date();
                d.setDate(d.getDate() + 3);
                d.setHours(18, 0, 0, 0);
                applyPreset(d);
              }}
            >
              <Text style={styles.presetText}>3天后 18:00</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.monthBar}>
            <TouchableOpacity style={styles.monthBtn} onPress={() => changeMonth(-1)}>
              <Ionicons name="chevron-back" size={18} color="#2c3e50" />
            </TouchableOpacity>
            <Text style={styles.monthLabel}>{viewYear} 年 {viewMonth + 1} 月</Text>
            <TouchableOpacity style={styles.monthBtn} onPress={() => changeMonth(1)}>
              <Ionicons name="chevron-forward" size={18} color="#2c3e50" />
            </TouchableOpacity>
          </View>

          <View style={styles.weekRow}>
            {WEEKDAYS.map((w) => (
              <Text key={w} style={styles.weekText}>{w}</Text>
            ))}
          </View>

          <View style={styles.daysGrid}>
            {daysGrid.map((d, idx) => {
              const selected = d !== null && viewYear === selYear && viewMonth === selMonth && d === selDay;
              return (
                <TouchableOpacity
                  key={idx}
                  disabled={d === null}
                  style={[styles.dayCell, selected && styles.dayCellActive]}
                  onPress={() => {
                    if (d !== null) {
                      setSelYear(viewYear);
                      setSelMonth(viewMonth);
                      setSelDay(d);
                    }
                  }}
                >
                  <Text style={[styles.dayText, selected && styles.dayTextActive]}>
                    {d ?? ''}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.timeLabel}>小时</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeRow}>
            {HOURS.map((h) => {
              const active = h === selHour;
              return (
                <TouchableOpacity
                  key={h}
                  style={[styles.timePill, active && styles.timePillActive]}
                  onPress={() => setSelHour(h)}
                >
                  <Text style={[styles.timePillText, active && styles.timePillTextActive]}>{pad2(h)}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={styles.timeLabel}>分钟</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeRow}>
            {MINUTES.map((m) => {
              const active = m === selMinute;
              return (
                <TouchableOpacity
                  key={m}
                  style={[styles.timePill, active && styles.timePillActive]}
                  onPress={() => setSelMinute(m)}
                >
                  <Text style={[styles.timePillText, active && styles.timePillTextActive]}>{pad2(m)}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TouchableOpacity
            style={styles.confirmBtn}
            onPress={() => {
              onConfirm(previewText);
              onClose();
            }}
          >
            <Text style={styles.confirmText}>确定选择 {previewText}</Text>
          </TouchableOpacity>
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
  preview: { fontSize: 13, fontWeight: '700', color: '#0f8f58', marginTop: 2 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#f2f5f7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  presetPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#eef8f3',
  },
  presetText: { fontSize: 12, fontWeight: '600', color: '#0f8f58' },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  monthBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#f5f8f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: { fontSize: 15, fontWeight: '700', color: '#2c3e50' },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekText: { flex: 1, textAlign: 'center', fontSize: 12, color: '#95a5a6', fontWeight: '600' },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
  dayCell: {
    width: '14.285%',
    aspectRatio: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  dayCellActive: { backgroundColor: '#0f8f58' },
  dayText: { fontSize: 13, fontWeight: '600', color: '#2c3e50' },
  dayTextActive: { color: '#ffffff', fontWeight: '700' },
  timeLabel: { fontSize: 12, fontWeight: '700', color: '#7f8c8d', marginTop: 4, marginBottom: 6 },
  timeRow: { gap: 6, paddingBottom: 6 },
  timePill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#f4f7f8',
  },
  timePillActive: { backgroundColor: '#0f8f58' },
  timePillText: { fontSize: 13, fontWeight: '600', color: '#53626c' },
  timePillTextActive: { color: '#ffffff', fontWeight: '700' },
  confirmBtn: {
    marginTop: 12,
    backgroundColor: '#0f8f58',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  confirmText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
});
