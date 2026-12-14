import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, RefreshControl, StyleSheet } from 'react-native';
import { fetchEventInfo } from '../services/dataService';
import { fetchCheckins, fetchSessions, fetchQuotes, fetchPortfolio, saveSession, deleteSession, fetchSocialPosts, computeSocialMetrics, computeQuoteFinancials, formatCurrency } from '../services/eventOpsService';
import { ScreenHeader, Card, StatCard, SectionTitle, Pill, ProgressBar, ModalCard, FormField, OpsInput, PrimaryButton, GhostButton, SegmentedControl, EmptyState } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const CATEGORIES = ['Operations', 'Talk', 'Music', 'Ceremony', 'Safety'];
const STAGES = ['Main Stage', 'Stage 2', 'VIP Pavilion', 'Food Court', 'North Gate', 'South Exit'];

function statusOf(session) {
  if (session.status && session.status !== 'auto') return session.status;
  const now = new Date();
  const start = new Date(`${session.date}T${session.start_time || '00:00'}`);
  const end = new Date(`${session.date}T${session.end_time || '23:59'}`);
  if (now >= start && now <= end) return 'live';
  return now > end ? 'done' : 'upcoming';
}

export default function DashboardScreen() {
  const [event, setEvent] = useState({ name: '', venue: '' });
  const [checkins, setCheckins] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [portfolio, setPortfolio] = useState([]);
  const [posts, setPosts] = useState([]);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [refreshing, setRefreshing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ title: '', speaker: '', stage: STAGES[0], date: new Date().toISOString().slice(0, 10), start_time: '18:00', end_time: '19:00', category: 'Music', status: 'upcoming', description: '' });

  const load = useCallback(async () => {
    try {
      const [e, c, s, q, p, social] = await Promise.all([
        fetchEventInfo(), fetchCheckins(), fetchSessions(), fetchQuotes(), fetchPortfolio(), fetchSocialPosts(),
      ]);
      if (e) setEvent(e);
      setCheckins(c || []);
      setSessions(s || []);
      setQuotes(q || []);
      setPortfolio(p || []);
      setPosts(social || []);
    } catch (error) {
      Alert.alert('Dashboard load failed', error.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const checkedIn = checkins.filter((c) => c.checked_in).length;
  const rate = checkins.length ? Math.round((checkedIn / checkins.length) * 100) : 0;
  const social = computeSocialMetrics(posts);
  const revenue = portfolio.reduce((sum, p) => sum + (Number(p.revenue) || 0), 0);
  const avgMargin = portfolio.length
    ? Math.round(portfolio.reduce((sum, p) => sum + ((Number(p.revenue) - Number(p.expenses)) / (Number(p.revenue) || 1)) * 100, 0) / portfolio.length)
    : 0;
  const daySessions = sessions.filter((s) => s.date === selectedDate);
  const liveSession = daySessions.find((s) => statusOf(s) === 'live');
  const upcoming = daySessions.filter((s) => statusOf(s) === 'upcoming');
  const dates = [...new Set(sessions.map((s) => s.date))].sort();
  const acceptedValue = quotes.filter((q) => q.status === 'Accepted').reduce((sum, q) => sum + computeQuoteFinancials(q).grandTotal, 0);

  const addSession = async () => {
    if (!form.title.trim()) { Alert.alert('Validation', 'Please enter a session title.'); return; }
    try {
      const saved = await saveSession(form);
      setSessions((prev) => [saved, ...prev]);
      setSelectedDate(form.date);
      setShowAdd(false);
      setForm({ ...form, title: '', speaker: '', description: '' });
      Alert.alert('Event Added', 'The production schedule has been updated.');
    } catch (error) {
      Alert.alert('Save failed', error.message);
    }
  };

  const removeSession = (id) => {
    Alert.alert('Delete Session', 'Are you sure you want to remove this session?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try { await deleteSession(id); setSessions((prev) => prev.filter((session) => session.id !== id)); }
        catch (error) { Alert.alert('Delete failed', error.message); }
      } },
    ]);
  };

  const changeStatus = async (session, status) => {
    try {
      const updated = await saveSession({ ...session, status });
      setSessions((prev) => prev.map((row) => (row.id === session.id ? updated : row)));
    } catch (error) {
      Alert.alert('Update failed', error.message);
    }
  };

  const revenueBars = portfolio.slice(0, 7);
  const maxRevenue = Math.max(1, ...revenueBars.map((p) => Number(p.revenue) || 0));

  return (
    <ScrollView style={styles.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <ScreenHeader title="Dashboard" subtitle={`${event.name || 'Event'} · ${event.venue || 'Venue'}`} />

      <Card style={styles.hero}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: scaleSize(8) }}>
          <Pill label={liveSession ? 'HAPPENING NOW' : upcoming.length ? `NEXT UPCOMING · ${upcoming[0].start_time}` : 'ON SCHEDULE'} tone={liveSession ? 'red' : 'green'} />
        </View>
        <Text style={styles.heroTitle}>{liveSession?.title || upcoming[0]?.title || 'No session scheduled'}</Text>
        <Text style={styles.heroMeta}>{liveSession?.stage || upcoming[0]?.stage || '—'} · {liveSession?.speaker || upcoming[0]?.speaker || '—'}</Text>
        <Text style={styles.heroCheckins}>{checkedIn} / {checkins.length} guests checked in</Text>
        <View style={styles.heroActions}>
          <TouchableOpacity style={styles.heroBtn} onPress={() => Alert.alert('Check-in', 'Open the Check-in Desk tab to process guests.')}>
            <Text style={styles.heroBtnText}>Open check-in</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.heroBtn, styles.heroBtnGhost]} onPress={() => Alert.alert('Report Builder', 'Open the Report Builder tab to generate the client report.')}>
            <Text style={[styles.heroBtnText, { color: '#4F46E5' }]}>Build report</Text>
          </TouchableOpacity>
        </View>
      </Card>

      <Card>
        <View style={styles.gaugeRow}>
          <View style={styles.gauge}>
            <Text style={styles.gaugeValue}>{rate}%</Text>
            <Text style={styles.gaugeLabel}>CHECKED IN</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Check-in Progress</Text>
            <ProgressBar percent={rate} color={rate >= 70 ? '#16A34A' : '#4F46E5'} height={10} />
            <Text style={styles.muted}>{Math.max(0, checkins.length - checkedIn)} guests still to arrive</Text>
          </View>
        </View>
      </Card>

      <SectionTitle>Key Metrics</SectionTitle>
      <View style={styles.statRow}>
        <StatCard icon="💰" label="Total Revenue" value={formatCurrency(revenue, 'INR')} tone="green" />
        <StatCard icon="🎟️" label="Check-in Rate" value={`${rate}%`} tone="blue" />
      </View>
      <View style={styles.statRow}>
        <StatCard icon="📣" label="Social Reach" value={`${social.mentions} posts`} tone="amber" />
        <StatCard icon="📈" label="Profit Margin" value={`${avgMargin}%`} tone="indigo" />
      </View>
      <View style={styles.statRow}>
        <StatCard icon="📄" label="Quotations" value={String(quotes.length)} tone="indigo" />
        <StatCard icon="✅" label="Accepted Value" value={formatCurrency(acceptedValue, 'INR')} tone="green" />
      </View>

      <SectionTitle>Today's Timeline</SectionTitle>
      <Card>
        {daySessions.length ? daySessions.slice(0, 6).map((s) => {
          const st = statusOf(s);
          return (
            <View key={s.id} style={styles.timelineRow}>
              <View style={styles.timelineTime}><Text style={styles.timelineTimeText}>{s.start_time}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.timelineTitle}>{s.title}</Text>
                <Text style={styles.muted}>{s.category} · {s.stage}</Text>
              </View>
              <Pill label={st.toUpperCase()} tone={st === 'live' ? 'red' : st === 'done' ? 'green' : 'slate'} />
            </View>
          );
        }) : <EmptyState icon="🗓️" title="No sessions yet" message="Add an event from the production calendar below." />}
      </Card>

      <SectionTitle>Portfolio Revenue</SectionTitle>
      <Card>
        {revenueBars.length ? (
          <View style={styles.chart}>
            {revenueBars.map((p) => {
              const h = Math.max(6, Math.round(((Number(p.revenue) || 0) / maxRevenue) * 90));
              return (
                <View key={p.id} style={styles.barCol}>
                  <View style={[styles.bar, { height: scaleSize(h) }]} />
                  <Text style={styles.barLabel} numberOfLines={1}>{p.name.slice(0, 6)}</Text>
                </View>
              );
            })}
          </View>
        ) : <EmptyState icon="📊" title="No revenue data" />}
      </Card>

      <SectionTitle>Production Calendar</SectionTitle>
      <SegmentedControl options={['Today', ...dates.filter((d) => d !== new Date().toISOString().slice(0, 10)).slice(0, 6)]} value={selectedDate} onChange={setSelectedDate} />
      <TouchableOpacity style={styles.addBtn} onPress={() => { setForm({ ...form, date: selectedDate }); setShowAdd(true); }}>
        <Text style={styles.addBtnText}>＋ Add Event</Text>
      </TouchableOpacity>
      <Card>
        {daySessions.length ? daySessions.map((s) => (
          <View key={s.id} style={styles.sessionRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.timelineTitle}>{s.title}</Text>
              <Text style={styles.muted}>{s.start_time}–{s.end_time} · {s.stage} · {s.speaker}</Text>
              <View style={styles.statusBtns}>
                {['upcoming', 'live', 'done'].map((opt) => (
                  <TouchableOpacity key={opt} onPress={() => changeStatus(s, opt)} style={[styles.statusBtn, statusOf(s) === opt && styles.statusBtnActive]}>
                    <Text style={[styles.statusBtnText, statusOf(s) === opt && styles.statusBtnTextActive]}>{opt}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity onPress={() => removeSession(s.id)} style={styles.deleteBtn}>
                  <Text style={styles.deleteText}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )) : <EmptyState icon="🗓️" title="No events on this date" message="Use Add Event to schedule a session." />}
      </Card>
      <View style={{ height: scaleSize(30) }} />

      <ModalCard visible={showAdd} onClose={() => setShowAdd(false)} title="Add Event">
        <FormField label="Title"><OpsInput value={form.title} onChangeText={(t) => setForm({ ...form, title: t })} placeholder="Session title" /></FormField>
        <FormField label="Speaker"><OpsInput value={form.speaker} onChangeText={(t) => setForm({ ...form, speaker: t })} placeholder="Speaker" /></FormField>
        <FormField label="Stage">
          <SegmentedControl options={STAGES} value={form.stage} onChange={(stage) => setForm({ ...form, stage })} />
        </FormField>
        <FormField label="Date (YYYY-MM-DD)"><OpsInput value={form.date} onChangeText={(t) => setForm({ ...form, date: t })} placeholder="2026-12-18" /></FormField>
        <View style={styles.twoCol}>
          <FormField label="Start"><OpsInput value={form.start_time} onChangeText={(t) => setForm({ ...form, start_time: t })} placeholder="18:00" /></FormField>
          <FormField label="End"><OpsInput value={form.end_time} onChangeText={(t) => setForm({ ...form, end_time: t })} placeholder="19:00" /></FormField>
        </View>
        <FormField label="Category">
          <SegmentedControl options={CATEGORIES} value={form.category} onChange={(category) => setForm({ ...form, category })} />
        </FormField>
        <FormField label="Description"><OpsInput value={form.description} onChangeText={(t) => setForm({ ...form, description: t })} multiline placeholder="Details" /></FormField>
        <PrimaryButton title="Save Event" onPress={addSession} />
        <GhostButton title="Cancel" onPress={() => setShowAdd(false)} />
      </ModalCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  hero: { backgroundColor: '#312E81', borderColor: '#312E81' },
  heroTitle: { color: '#FFFFFF', fontSize: scaleFont(20), fontWeight: '800' },
  heroMeta: { color: '#C7D2FE', fontSize: scaleFont(12), marginTop: scaleSize(4) },
  heroCheckins: { color: '#FFFFFF', fontSize: scaleFont(13), fontWeight: '700', marginTop: scaleSize(12) },
  heroActions: { flexDirection: 'row', marginTop: scaleSize(12) },
  heroBtn: { backgroundColor: '#6366F1', paddingHorizontal: scaleSize(14), paddingVertical: scaleSize(9), borderRadius: scaleSize(8), marginRight: scaleSize(8) },
  heroBtnGhost: { backgroundColor: '#FFFFFF' },
  heroBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: scaleFont(12) },
  gaugeRow: { flexDirection: 'row', alignItems: 'center' },
  gauge: { width: scaleSize(84), height: scaleSize(84), borderRadius: scaleSize(42), backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center', marginRight: scaleSize(16) },
  gaugeValue: { fontSize: scaleFont(22), fontWeight: '900', color: '#4F46E5' },
  gaugeLabel: { fontSize: scaleFont(9), color: '#6366F1', fontWeight: '800' },
  cardTitle: { fontSize: scaleFont(15), fontWeight: '800', color: '#0F172A', marginBottom: scaleSize(8) },
  muted: { fontSize: scaleFont(12), color: '#64748B', marginTop: scaleSize(6) },
  statRow: { flexDirection: 'row', marginBottom: scaleSize(8) },
  timelineRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: scaleSize(8), borderBottomWidth: scaleSize(1), borderBottomColor: '#F1F5F9' },
  timelineTime: { width: scaleSize(46), alignItems: 'center' },
  timelineTimeText: { fontSize: scaleFont(12), fontWeight: '800', color: '#4F46E5' },
  timelineTitle: { fontSize: scaleFont(13), fontWeight: '700', color: '#334155' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', height: scaleSize(120) },
  barCol: { alignItems: 'center', flex: 1 },
  bar: { width: scaleSize(22), backgroundColor: '#6366F1', borderRadius: scaleSize(4) },
  barLabel: { fontSize: scaleFont(9), color: '#64748B', marginTop: scaleSize(6), maxWidth: scaleSize(46) },
  addBtn: { alignSelf: 'flex-start', backgroundColor: '#EEF2FF', paddingHorizontal: scaleSize(14), paddingVertical: scaleSize(9), borderRadius: scaleSize(8), marginBottom: scaleSize(8) },
  addBtnText: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(12) },
  sessionRow: { paddingVertical: scaleSize(10), borderBottomWidth: scaleSize(1), borderBottomColor: '#F1F5F9' },
  statusBtns: { flexDirection: 'row', marginTop: scaleSize(8) },
  statusBtn: { paddingHorizontal: scaleSize(8), paddingVertical: scaleSize(4), borderRadius: scaleSize(6), backgroundColor: '#F1F5F9', marginRight: scaleSize(6) },
  statusBtnActive: { backgroundColor: '#4F46E5' },
  statusBtnText: { fontSize: scaleFont(10), color: '#64748B', fontWeight: '700' },
  statusBtnTextActive: { color: '#FFFFFF' },
  deleteBtn: { paddingHorizontal: scaleSize(8), paddingVertical: scaleSize(4) },
  deleteText: { fontSize: scaleFont(10), color: '#DC2626', fontWeight: '700' },
  twoCol: { flexDirection: 'row' },
});
