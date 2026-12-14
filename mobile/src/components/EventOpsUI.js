import {
  View, Text, TouchableOpacity, TextInput, StyleSheet, Modal, ScrollView, ActivityIndicator,
} from 'react-native';
import { scaleFont, scaleSize, responsivePadding } from '../utils/responsive';

export function ScreenHeader({ title, subtitle, right }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>{title}</Text>
        {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function SectionTitle({ children }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function Card({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function StatCard({ icon, label, value, tone = 'indigo' }) {
  const tones = {
    indigo: ['#EEF2FF', '#4F46E5'], green: ['#DCFCE7', '#16A34A'],
    amber: ['#FEF3C7', '#D97706'], red: ['#FEE2E2', '#DC2626'], blue: ['#DBEAFE', '#2563EB'],
  };
  const [bg, fg] = tones[tone] || tones.indigo;
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: bg }]}>
        <Text style={{ fontSize: scaleFont(18) }}>{icon}</Text>
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
      <View style={[styles.statAccent, { backgroundColor: fg }]} />
    </View>
  );
}

export function Pill({ label, tone = 'slate' }) {
  const tones = {
    slate: ['#F1F5F9', '#475569'], green: ['#DCFCE7', '#15803D'], red: ['#FEE2E2', '#B91C1C'],
    amber: ['#FEF3C7', '#B45309'], indigo: ['#EEF2FF', '#4338CA'], blue: ['#DBEAFE', '#1D4ED8'],
  };
  const [bg, fg] = tones[tone] || tones.slate;
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function FormField({ label, children, hint }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function OpsInput(props) {
  return <TextInput {...props} style={[styles.input, props.style]} placeholderTextColor="#94A3B8" />;
}

export function PrimaryButton({ title, onPress, disabled, loading, tone = '#4F46E5' }) {
  return (
    <TouchableOpacity
      style={[styles.primaryBtn, { backgroundColor: disabled ? '#CBD5E1' : tone }]}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
    >
      {loading ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.primaryBtnText}>{title}</Text>}
    </TouchableOpacity>
  );
}

export function GhostButton({ title, onPress, tone = '#4F46E5' }) {
  return (
    <TouchableOpacity style={[styles.ghostBtn, { borderColor: tone }]} onPress={onPress} activeOpacity={0.8}>
      <Text style={[styles.ghostBtnText, { color: tone }]}>{title}</Text>
    </TouchableOpacity>
  );
}

export function SegmentedControl({ options, value, onChange }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.segmentScroll}>
      <View style={styles.segmentRow}>
        {options.map((opt) => {
          const key = typeof opt === 'string' ? opt : opt.value;
          const label = typeof opt === 'string' ? opt : opt.label;
          const active = value === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.segment, active && styles.segmentActive]}
              onPress={() => onChange(key)}
            >
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </ScrollView>
  );
}

export function ProgressBar({ percent, color = '#4F46E5', height = 8 }) {
  const safe = Math.max(0, Math.min(100, Number(percent) || 0));
  return (
    <View style={[styles.progressTrack, { height: scaleSize(height) }]}>
      <View style={[styles.progressFill, { width: `${safe}%`, backgroundColor: color }]} />
    </View>
  );
}

export function ModalCard({ visible, onClose, title, children, scroll = true }) {
  const Body = scroll ? ScrollView : View;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose} />
      <View style={styles.modalCard}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{title}</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
        </View>
        <Body style={styles.modalBody} contentContainerStyle={scroll ? styles.modalBodyContent : undefined}>
          {children}
        </Body>
      </View>
    </Modal>
  );
}

export function EmptyState({ icon = '📭', title, message }) {
  return (
    <View style={styles.empty}>
      <Text style={{ fontSize: scaleFont(32) }}>{icon}</Text>
      <Text style={styles.emptyTitle}>{title}</Text>
      {message ? <Text style={styles.emptyText}>{message}</Text> : null}
    </View>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: scaleSize(16), marginTop: scaleSize(4) },
  headerTitle: { fontSize: scaleFont(24), fontWeight: '800', color: '#0F172A' },
  headerSubtitle: { fontSize: scaleFont(13), color: '#64748B', marginTop: scaleSize(2) },
  sectionTitle: { fontSize: scaleFont(17), fontWeight: '800', color: '#0F172A', marginBottom: scaleSize(10), marginTop: scaleSize(10) },
  card: { backgroundColor: '#FFFFFF', borderRadius: scaleSize(14), padding: scaleSize(16), marginBottom: scaleSize(12), borderWidth: scaleSize(1), borderColor: '#E2E8F0' },
  statCard: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: scaleSize(14), padding: scaleSize(12), marginRight: scaleSize(8), borderWidth: scaleSize(1), borderColor: '#E2E8F0', overflow: 'hidden' },
  statIcon: { width: scaleSize(34), height: scaleSize(34), borderRadius: scaleSize(9), alignItems: 'center', justifyContent: 'center', marginBottom: scaleSize(8) },
  statValue: { fontSize: scaleFont(18), fontWeight: '900', color: '#0F172A' },
  statLabel: { fontSize: scaleFont(11), color: '#64748B', marginTop: scaleSize(2) },
  statAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: scaleSize(3) },
  pill: { paddingHorizontal: scaleSize(9), paddingVertical: scaleSize(4), borderRadius: scaleSize(20), marginRight: scaleSize(6), marginBottom: scaleSize(6) },
  pillText: { fontSize: scaleFont(10), fontWeight: '800' },
  field: { marginBottom: scaleSize(12) },
  fieldLabel: { fontSize: scaleFont(13), fontWeight: '700', color: '#334155', marginBottom: scaleSize(6) },
  input: { borderWidth: scaleSize(1), borderColor: '#E2E8F0', borderRadius: scaleSize(8), paddingHorizontal: scaleSize(12), paddingVertical: scaleSize(10), fontSize: scaleFont(14), color: '#0F172A', backgroundColor: '#F8FAFC' },
  hint: { fontSize: scaleFont(11), color: '#94A3B8', marginTop: scaleSize(4) },
  primaryBtn: { borderRadius: scaleSize(10), paddingVertical: scaleSize(13), alignItems: 'center', marginBottom: scaleSize(10) },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: scaleFont(14) },
  ghostBtn: { borderRadius: scaleSize(10), paddingVertical: scaleSize(10), alignItems: 'center', borderWidth: scaleSize(1), marginBottom: scaleSize(10) },
  ghostBtnText: { fontWeight: '800', fontSize: scaleFont(13) },
  segmentScroll: { maxHeight: scaleSize(48), marginBottom: scaleSize(12) },
  segmentRow: { flexDirection: 'row' },
  segment: { paddingHorizontal: scaleSize(14), paddingVertical: scaleSize(8), borderRadius: scaleSize(20), backgroundColor: '#E2E8F0', marginRight: scaleSize(8) },
  segmentActive: { backgroundColor: '#4F46E5' },
  segmentText: { color: '#475569', fontWeight: '700', fontSize: scaleFont(12) },
  segmentTextActive: { color: '#FFFFFF' },
  progressTrack: { backgroundColor: '#EEF2FF', borderRadius: scaleSize(4), overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: scaleSize(4) },
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)' },
  modalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: scaleSize(20), borderTopRightRadius: scaleSize(20), maxHeight: '90%', paddingHorizontal: responsivePadding(), paddingTop: scaleSize(14) },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: scaleSize(12) },
  modalTitle: { fontSize: scaleFont(18), fontWeight: '800', color: '#0F172A', flex: 1 },
  closeBtn: { padding: scaleSize(6) },
  closeText: { fontSize: scaleFont(16), color: '#64748B' },
  modalBody: { flexGrow: 0 },
  modalBodyContent: { paddingBottom: scaleSize(28) },
  empty: { alignItems: 'center', paddingVertical: scaleSize(36) },
  emptyTitle: { fontSize: scaleFont(15), fontWeight: '800', color: '#334155', marginTop: scaleSize(8) },
  emptyText: { fontSize: scaleFont(12), color: '#94A3B8', textAlign: 'center', marginTop: scaleSize(4) },
  divider: { height: scaleSize(1), backgroundColor: '#E2E8F0', marginVertical: scaleSize(12) },
});

export const pageStyle = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', padding: responsivePadding() },
  row: { flexDirection: 'row' },
});
