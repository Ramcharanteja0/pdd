import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, RefreshControl, StyleSheet } from 'react-native';
import { fetchCheckins, saveCheckin, toggleCheckin, deleteCheckin } from '../services/eventOpsService';
import { ScreenHeader, Card, StatCard, SectionTitle, Pill, SegmentedControl, ModalCard, FormField, OpsInput, PrimaryButton, GhostButton, EmptyState, ProgressBar, Divider } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const PASS_TYPES = ['VIP', 'General', 'Staff', 'Early Bird'];
const GATES = ['Gate 1', 'Gate 2', 'Gate 3', 'Gate 4'];

export default function CheckinDeskScreen() {
  const [checkins, setCheckins] = useState([]);
  const [tab, setTab] = useState('All');
  const [search, setSearch] = useState('');
  const [scanId, setScanId] = useState('');
  const [message, setMessage] = useState(null);
  const [showWalkIn, setShowWalkIn] = useState(false);
  const [walkIn, setWalkIn] = useState({ name: '', phone: '', pass_type: 'General', gate: GATES[0] });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => { setCheckins(await fetchCheckins()); }, []);
  useEffect(() => { load().catch((error) => Alert.alert('Load failed', error.message)); }, [load]);
  const onRefresh = async () => {
    setRefreshing(true);
    try { await load(); } catch (error) { Alert.alert('Refresh failed', error.message); }
    finally { setRefreshing(false); }
  };

  const checkedIn = checkins.filter((c) => c.checked_in);
  const pending = checkins.filter((c) => !c.checked_in);
  const walkIns = checkins.filter((c) => c.walk_in);
  const rate = checkins.length ? Math.round((checkedIn.length / checkins.length) * 100) : 0;

  const filtered = checkins.filter((c) => {
    const matchesTab = tab === 'All' || (tab === 'Checked In' && c.checked_in) || (tab === 'Pending' && !c.checked_in) || (tab === 'Walk-ins' && c.walk_in);
    const needle = search.toLowerCase();
    return matchesTab && (!needle || `${c.name} ${c.phone} ${c.ticket_id} ${c.pass_type}`.toLowerCase().includes(needle));
  });

  const handleScan = async () => {
    const id = scanId.trim().toUpperCase();
    if (!id) { setMessage({ type: 'error', text: 'Enter a QR code or ticket ID.' }); return; }
    const match = checkins.find((c) => (c.ticket_id || '').toUpperCase() === id || (c.name || '').toUpperCase() === id);
    if (!match) { setMessage({ type: 'error', text: `No attendee found for "${id}".` }); return; }
    if (match.checked_in) { setMessage({ type: 'error', text: `Already checked in at ${match.gate} — ${match.check_in_time ? new Date(match.check_in_time).toLocaleTimeString() : ''}.` }); return; }
    try {
      const updated = await toggleCheckin(match.id, true);
      setCheckins((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setMessage({ type: 'success', text: `${match.name} checked in successfully.` });
      setScanId('');
    } catch (error) {
      setMessage({ type: 'error', text: `Check-in failed: ${error.message}` });
    }
  };

  const toggle = async (item) => {
    try {
      const updated = await toggleCheckin(item.id, !item.checked_in);
      setCheckins((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
    } catch (error) {
      Alert.alert('Update failed', error.message);
    }
  };

  const addWalkIn = async () => {
    if (!walkIn.name.trim()) { Alert.alert('Validation', 'Enter the attendee name.'); return; }
    const row = {
      name: walkIn.name, phone: walkIn.phone, ticket_id: `WALK-${Date.now().toString().slice(-6)}`,
      pass_type: walkIn.pass_type, gate: walkIn.gate, checked_in: true,
      check_in_time: new Date().toISOString(), walk_in: true, paid: true,
    };
    try {
      const saved = await saveCheckin(row);
      setCheckins((prev) => [saved, ...prev]);
      setShowWalkIn(false);
      setWalkIn({ name: '', phone: '', pass_type: 'General', gate: GATES[0] });
      Alert.alert('Walk-in Registered', 'Attendee marked as paid and checked in.');
    } catch (error) {
      Alert.alert('Registration failed', error.message);
    }
  };

  const remove = (id) => Alert.alert('Delete Attendee', 'Remove this attendee from the directory?', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await deleteCheckin(id); setCheckins((prev) => prev.filter((item) => item.id !== id)); }
      catch (error) { Alert.alert('Delete failed', error.message); }
    } },
  ]);

  const hourly = [16, 17, 18, 19, 20, 21].map((hour) => ({
    hour: `${String(hour).padStart(2, '0')}:00`,
    count: checkedIn.filter((c) => c.check_in_time && new Date(c.check_in_time).getHours() === hour).length,
  }));
  const maxHour = Math.max(1, ...hourly.map((h) => h.count));

  return (
    <ScrollView style={styles.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <ScreenHeader title="Check-in Desk" subtitle="Verify tickets and manage arrivals" />
      <View style={styles.statRow}>
        <StatCard icon="✅" label="Checked In" value={String(checkedIn.length)} tone="green" />
        <StatCard icon="⏳" label="Pending" value={String(pending.length)} tone="amber" />
        <StatCard icon="🚶" label="Walk-ins" value={String(walkIns.length)} tone="blue" />
        <StatCard icon="⚡" label="Rate" value={`${rate}%`} />
      </View>
      <Card>
        <Text style={styles.cardTitle}>Check-in Completion</Text>
        <ProgressBar percent={rate} color={rate >= 70 ? '#16A34A' : '#4F46E5'} height={10} />
        <Text style={styles.muted}>{pending.length} guests still to arrive</Text>
      </Card>

      <SectionTitle>Arrival Flow</SectionTitle>
      <Card>
        <View style={styles.chart}>
          {hourly.map((h) => (
            <View key={h.hour} style={styles.barCol}>
              <View style={[styles.bar, { height: scaleSize(8 + Math.round((h.count / maxHour) * 70)) }]} />
              <Text style={styles.barLabel}>{h.hour.slice(0, 2)}</Text>
            </View>
          ))}
        </View>
      </Card>

      <SectionTitle>Quick Scan</SectionTitle>
      <Card>
        <OpsInput value={scanId} onChangeText={setScanId} onSubmitEditing={handleScan} placeholder="QR / Ticket ID (e.g. TKT-2041)" autoCapitalize="characters" />
        <TouchableOpacity style={styles.scanBtn} onPress={handleScan}><Text style={styles.scanBtnText}>Verify & Check In</Text></TouchableOpacity>
        {message && (
          <View style={[styles.message, message.type === 'error' ? styles.messageError : styles.messageSuccess]}>
            <Text style={[styles.messageText, message.type === 'error' ? styles.messageErrorText : styles.messageSuccessText]}>{message.text}</Text>
          </View>
        )}
      </Card>

      <TouchableOpacity style={styles.addBtn} onPress={() => setShowWalkIn(true)}><Text style={styles.addBtnText}>＋ Register Walk-in</Text></TouchableOpacity>

      <SectionTitle>Attendee Directory</SectionTitle>
      <SegmentedControl options={['All', 'Checked In', 'Pending', 'Walk-ins']} value={tab} onChange={setTab} />
      <OpsInput value={search} onChangeText={setSearch} placeholder="Search name, phone or ticket ID" style={styles.search} />
      {filtered.length ? filtered.map((c) => (
        <Card key={c.id}>
          <View style={styles.rowTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{c.name}</Text>
              <Text style={styles.muted}>{c.ticket_id} · {c.phone || '—'} · {c.pass_type}</Text>
              <Text style={styles.muted}>{c.gate}{c.walk_in ? ' · Walk-in' : ''}</Text>
            </View>
            <Pill label={c.checked_in ? 'Checked In' : 'Pending'} tone={c.checked_in ? 'green' : 'amber'} />
          </View>
          {c.check_in_time ? <Text style={styles.muted}>At {new Date(c.check_in_time).toLocaleTimeString()}</Text> : null}
          <Divider />
          <View style={styles.rowActions}>
            <TouchableOpacity style={styles.action} onPress={() => toggle(c)}>
              <Text style={styles.actionText}>{c.checked_in ? 'Undo Check-in' : 'Check In'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.action} onPress={() => remove(c.id)}><Text style={[styles.actionText, { color: '#DC2626' }]}>Delete</Text></TouchableOpacity>
          </View>
        </Card>
      )) : <EmptyState icon="🎟️" title="No attendees found" message="Try a different filter or register a walk-in." />}
      <View style={{ height: scaleSize(20) }} />

      <ModalCard visible={showWalkIn} onClose={() => setShowWalkIn(false)} title="Walk-in Registration">
        <FormField label="Name"><OpsInput value={walkIn.name} onChangeText={(t) => setWalkIn({ ...walkIn, name: t })} placeholder="Attendee name" /></FormField>
        <FormField label="Phone"><OpsInput value={walkIn.phone} onChangeText={(t) => setWalkIn({ ...walkIn, phone: t })} keyboardType="phone-pad" placeholder="+91 ..." /></FormField>
        <FormField label="Pass Tier"><SegmentedControl options={PASS_TYPES} value={walkIn.pass_type} onChange={(pass_type) => setWalkIn({ ...walkIn, pass_type })} /></FormField>
        <FormField label="Entry Gate"><SegmentedControl options={GATES} value={walkIn.gate} onChange={(gate) => setWalkIn({ ...walkIn, gate })} /></FormField>
        <Card style={{ backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }}>
          <Text style={styles.muted}>Walk-ins are marked as paid and checked in automatically.</Text>
        </Card>
        <PrimaryButton title="Register Walk-in" onPress={addWalkIn} />
        <GhostButton title="Cancel" onPress={() => setShowWalkIn(false)} />
      </ModalCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  statRow: { flexDirection: 'row', marginBottom: scaleSize(8) },
  cardTitle: { fontSize: scaleFont(15), fontWeight: '800', color: '#0F172A', marginBottom: scaleSize(8) },
  muted: { fontSize: scaleFont(12), color: '#64748B', marginTop: scaleSize(3) },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', height: scaleSize(100) },
  barCol: { alignItems: 'center', flex: 1 },
  bar: { width: scaleSize(22), backgroundColor: '#6366F1', borderRadius: scaleSize(4) },
  barLabel: { fontSize: scaleFont(10), color: '#64748B', marginTop: scaleSize(6) },
  scanBtn: { backgroundColor: '#4F46E5', borderRadius: scaleSize(9), paddingVertical: scaleSize(12), alignItems: 'center', marginTop: scaleSize(10) },
  scanBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: scaleFont(13) },
  message: { padding: scaleSize(10), borderRadius: scaleSize(8), marginTop: scaleSize(10) },
  messageError: { backgroundColor: '#FEE2E2' },
  messageSuccess: { backgroundColor: '#DCFCE7' },
  messageText: { fontSize: scaleFont(12), fontWeight: '700' },
  messageErrorText: { color: '#B91C1C' },
  messageSuccessText: { color: '#15803D' },
  addBtn: { alignSelf: 'flex-start', backgroundColor: '#EEF2FF', paddingHorizontal: scaleSize(14), paddingVertical: scaleSize(9), borderRadius: scaleSize(8), marginVertical: scaleSize(8) },
  addBtnText: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(12) },
  search: { marginBottom: scaleSize(10) },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: scaleSize(6) },
  name: { fontSize: scaleFont(15), fontWeight: '800', color: '#0F172A' },
  rowActions: { flexDirection: 'row' },
  action: { paddingHorizontal: scaleSize(10), paddingVertical: scaleSize(6), backgroundColor: '#EEF2FF', borderRadius: scaleSize(6), marginRight: scaleSize(8) },
  actionText: { fontSize: scaleFont(11), color: '#4F46E5', fontWeight: '800' },
});
