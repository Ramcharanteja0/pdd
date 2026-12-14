import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, Share, Alert, StyleSheet } from 'react-native';
import { fetchPortfolio, savePortfolioEvent, deletePortfolioEvent, computeEventMargin, generateComparisonInsights, formatCurrency } from '../services/eventOpsService';
import { ScreenHeader, Card, StatCard, SectionTitle, SegmentedControl, ModalCard, FormField, OpsInput, PrimaryButton, GhostButton, EmptyState } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const blankEvent = () => ({ name: '', date: new Date().toISOString().slice(0, 10), location: '', attendees: '0', checkin_rate: '0', revenue: '0', expenses: '0', case_study: '', coverImage: '' });

export default function PortfolioScreen() {
  const [events, setEvents] = useState([]);
  const [tab, setTab] = useState('Compare');
  const [selected, setSelected] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(blankEvent());
  const [caseStudy, setCaseStudy] = useState(null);

  const load = useCallback(async () => { setEvents(await fetchPortfolio()); }, []);
  useEffect(() => { load().catch((error) => Alert.alert('Load failed', error.message)); }, [load]);

  const revenue = events.reduce((s, e) => s + (Number(e.revenue) || 0), 0);
  const avgCheckin = events.length ? Math.round(events.reduce((s, e) => s + (Number(e.checkin_rate) || 0), 0) / events.length) : 0;
  const avgMargin = events.length ? Math.round(events.reduce((s, e) => s + computeEventMargin(e).margin, 0) / events.length) : 0;
  const compared = events.filter((e) => selected.includes(e.id));
  const maxRevenue = Math.max(1, ...events.map((e) => Number(e.revenue) || 0));

  const toggleSelect = (id) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const addEvent = async () => {
    if (!form.name.trim()) { Alert.alert('Validation', 'Enter an event name.'); return; }
    const row = {
      ...form,
      attendees: Number(form.attendees) || 0,
      checkin_rate: Number(form.checkin_rate) || 0,
      revenue: Number(form.revenue) || 0,
      expenses: Number(form.expenses) || 0,
      coverImage: form.coverImage.trim() || null,
    };
    try {
      const saved = await savePortfolioEvent(row);
      setEvents((prev) => [saved, ...prev]);
      setShowAdd(false);
      setForm(blankEvent());
    } catch (error) {
      Alert.alert('Save failed', error.message);
    }
  };

  const remove = (id) => Alert.alert('Delete Event', 'Remove this event from the portfolio?', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try {
        await deletePortfolioEvent(id);
        setEvents((prev) => prev.filter((event) => event.id !== id));
        setSelected((prev) => prev.filter((eventId) => eventId !== id));
      } catch (error) { Alert.alert('Delete failed', error.message); }
    } },
  ]);

  const shareCaseStudy = async (item) => {
    try { await Share.share({ message: `${item.name}\n\n${item.case_study || ''}\n\nCheck-in: ${item.checkin_rate}% · Margin: ${computeEventMargin(item).margin}%` }); } catch (_err) { /* ignore */ }
  };

  return (
    <ScrollView style={styles.container}>
      <ScreenHeader title="Portfolio" subtitle="Compare events and publish case studies" />
      <View style={styles.statRow}>
        <StatCard icon="📚" label="Events" value={String(events.length)} />
        <StatCard icon="💰" label="Revenue" value={formatCurrency(revenue, 'INR')} tone="green" />
        <StatCard icon="🎟️" label="Avg Check-in" value={`${avgCheckin}%`} tone="blue" />
        <StatCard icon="📈" label="Avg Margin" value={`${avgMargin}%`} tone="amber" />
      </View>

      <SegmentedControl options={['Compare', 'Public Gallery']} value={tab} onChange={setTab} />
      <TouchableOpacity style={styles.addBtn} onPress={() => setShowAdd(true)}><Text style={styles.addBtnText}>＋ Add Event to Portfolio</Text></TouchableOpacity>

      {tab === 'Compare' ? (
        <>
          <SectionTitle>Select Events</SectionTitle>
          <View style={styles.tagRow}>
            {events.map((e) => (
              <TouchableOpacity key={e.id} style={[styles.eventPill, selected.includes(e.id) && styles.eventPillActive]} onPress={() => toggleSelect(e.id)}>
                <Text style={[styles.eventPillText, selected.includes(e.id) && styles.eventPillTextActive]}>{selected.includes(e.id) ? '✓ ' : ''}{e.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Card style={styles.aiCard}>
            <Text style={styles.cardTitle}>✨ AI Comparative Intelligence</Text>
            <Text style={styles.bodyText}>{generateComparisonInsights(compared)}</Text>
          </Card>

          <SectionTitle>Side-by-side Metrics</SectionTitle>
          <Card>
            {compared.length ? compared.map((e) => {
              const m = computeEventMargin(e);
              return (
                <View key={e.id} style={styles.metricBlock}>
                  <View style={styles.metricTop}>
                    <Text style={styles.eventName}>{e.name}</Text>
                    <TouchableOpacity onPress={() => remove(e.id)}><Text style={styles.deleteText}>Delete</Text></TouchableOpacity>
                  </View>
                  <Text style={styles.muted}>{e.date} · {e.location} · {e.attendees} attendees</Text>
                  <View style={styles.metricGrid}>
                    <Text style={styles.metric}>Check-in: {e.checkin_rate}%</Text>
                    <Text style={styles.metric}>Revenue: {formatCurrency(e.revenue, 'INR')}</Text>
                    <Text style={styles.metric}>Expenses: {formatCurrency(e.expenses, 'INR')}</Text>
                    <Text style={styles.metric}>Margin: {m.margin}%</Text>
                  </View>
                  <TouchableOpacity onPress={() => setCaseStudy(e)}><Text style={styles.link}>View Case Study →</Text></TouchableOpacity>
                </View>
              );
            }) : <EmptyState icon="📊" title="Select events above" message="Choose at least one event to compare." />}
          </Card>

          <SectionTitle>Revenue Comparison</SectionTitle>
          <Card>
            <View style={styles.chart}>
              {events.slice(0, 7).map((e) => (
                <View key={e.id} style={styles.barCol}>
                  <View style={[styles.bar, { height: scaleSize(8 + Math.round(((Number(e.revenue) || 0) / maxRevenue) * 80)) }]} />
                  <Text style={styles.barLabel} numberOfLines={1}>{e.name.slice(0, 6)}</Text>
                </View>
              ))}
            </View>
          </Card>
        </>
      ) : (
        <>
          <SectionTitle>Public Portfolio</SectionTitle>
          {events.length ? events.map((e) => (
            <Card key={e.id} style={styles.galleryCard}>
              {e.coverImage ? <Image source={{ uri: e.coverImage }} style={styles.cover} resizeMode="cover" /> : <View style={styles.cover} />}
              <Text style={styles.eventName}>{e.name}</Text>
              <Text style={styles.muted}>{e.date} · {e.location}</Text>
              <Text style={styles.bodyText}>{e.case_study || 'No summary available.'}</Text>
              <View style={styles.metricGrid}>
                <Text style={styles.metric}>Check-in: {e.checkin_rate}%</Text>
                <Text style={styles.metric}>Margin: {computeEventMargin(e).margin}%</Text>
              </View>
              <View style={styles.rowActions}>
                <TouchableOpacity style={styles.action} onPress={() => setCaseStudy(e)}><Text style={styles.actionText}>Open Case Study</Text></TouchableOpacity>
                <TouchableOpacity style={styles.action} onPress={() => shareCaseStudy(e)}><Text style={styles.actionText}>Share</Text></TouchableOpacity>
              </View>
            </Card>
          )) : <EmptyState icon="📚" title="No portfolio events" />}
        </>
      )}
      <View style={{ height: scaleSize(20) }} />

      <ModalCard visible={showAdd} onClose={() => setShowAdd(false)} title="Add Event to Portfolio">
        <FormField label="Event Name"><OpsInput value={form.name} onChangeText={(t) => setForm({ ...form, name: t })} /></FormField>
        <View style={styles.twoCol}>
          <FormField label="Date"><OpsInput value={form.date} onChangeText={(t) => setForm({ ...form, date: t })} /></FormField>
          <FormField label="Location"><OpsInput value={form.location} onChangeText={(t) => setForm({ ...form, location: t })} /></FormField>
        </View>
        <View style={styles.twoCol}>
          <FormField label="Attendees"><OpsInput value={form.attendees} onChangeText={(t) => setForm({ ...form, attendees: t })} keyboardType="numeric" /></FormField>
          <FormField label="Check-in %"><OpsInput value={form.checkin_rate} onChangeText={(t) => setForm({ ...form, checkin_rate: t })} keyboardType="numeric" /></FormField>
        </View>
        <View style={styles.twoCol}>
          <FormField label="Revenue"><OpsInput value={form.revenue} onChangeText={(t) => setForm({ ...form, revenue: t })} keyboardType="numeric" /></FormField>
          <FormField label="Expenses"><OpsInput value={form.expenses} onChangeText={(t) => setForm({ ...form, expenses: t })} keyboardType="numeric" /></FormField>
        </View>
        <FormField label="Cover Image URL"><OpsInput value={form.coverImage || ''} onChangeText={(t) => setForm({ ...form, coverImage: t })} /></FormField>
        <FormField label="Case Study Summary"><OpsInput multiline style={styles.textarea} value={form.case_study} onChangeText={(t) => setForm({ ...form, case_study: t })} /></FormField>
        <Card style={{ backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }}>
          <Text style={styles.muted}>Net profit: {formatCurrency((Number(form.revenue) || 0) - (Number(form.expenses) || 0), 'INR')} · Margin: {computeEventMargin(form).margin}%</Text>
        </Card>
        <PrimaryButton title="Save Event" onPress={addEvent} />
        <GhostButton title="Cancel" onPress={() => setShowAdd(false)} />
      </ModalCard>

      <ModalCard visible={!!caseStudy} onClose={() => setCaseStudy(null)} title="Public Case Study">
        {caseStudy && (
          <>
            {caseStudy.coverImage ? <Image source={{ uri: caseStudy.coverImage }} style={styles.caseCover} resizeMode="cover" /> : null}
            <Text style={styles.docTitle}>{caseStudy.name}</Text>
            <Text style={styles.muted}>{caseStudy.date} · {caseStudy.location}</Text>
            <View style={styles.statRow}>
              <StatCard icon="🎟️" label="Check-in" value={`${caseStudy.checkin_rate}%`} />
              <StatCard icon="📈" label="Margin" value={`${computeEventMargin(caseStudy).margin}%`} tone="green" />
            </View>
            <SectionTitle>Executive Debrief</SectionTitle>
            <Text style={styles.bodyText}>{caseStudy.case_study || 'No debrief available.'}</Text>
            <SectionTitle>Key Milestones</SectionTitle>
            <Text style={styles.bodyText}>• Pre-event registration campaign launched\n• Entry gates staffed to forecast peaks\n• Zero major safety incidents recorded</Text>
            <View style={styles.rowActions}>
              <TouchableOpacity style={styles.action} onPress={() => shareCaseStudy(caseStudy)}><Text style={styles.actionText}>Share</Text></TouchableOpacity>
              <TouchableOpacity style={styles.action} onPress={() => setCaseStudy(null)}><Text style={styles.actionText}>Close</Text></TouchableOpacity>
            </View>
          </>
        )}
      </ModalCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  statRow: { flexDirection: 'row', marginBottom: scaleSize(8) },
  addBtn: { alignSelf: 'flex-start', backgroundColor: '#EEF2FF', paddingHorizontal: scaleSize(14), paddingVertical: scaleSize(9), borderRadius: scaleSize(8), marginVertical: scaleSize(8) },
  addBtnText: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(12) },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: scaleSize(10) },
  eventPill: { paddingHorizontal: scaleSize(12), paddingVertical: scaleSize(7), borderRadius: scaleSize(16), backgroundColor: '#E2E8F0', marginRight: scaleSize(6), marginBottom: scaleSize(6) },
  eventPillActive: { backgroundColor: '#4F46E5' },
  eventPillText: { fontSize: scaleFont(11), fontWeight: '700', color: '#475569' },
  eventPillTextActive: { color: '#FFFFFF' },
  aiCard: { backgroundColor: '#F5F3FF', borderColor: '#DDD6FE' },
  cardTitle: { fontSize: scaleFont(15), fontWeight: '800', color: '#0F172A', marginBottom: scaleSize(8) },
  bodyText: { fontSize: scaleFont(13), color: '#475569', lineHeight: scaleFont(19), marginVertical: scaleSize(4) },
  muted: { fontSize: scaleFont(12), color: '#64748B', marginTop: scaleSize(3) },
  metricBlock: { paddingVertical: scaleSize(10), borderBottomWidth: scaleSize(1), borderBottomColor: '#F1F5F9' },
  metricTop: { flexDirection: 'row', justifyContent: 'space-between' },
  eventName: { fontSize: scaleFont(15), fontWeight: '800', color: '#0F172A' },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: scaleSize(6) },
  metric: { fontSize: scaleFont(11), color: '#475569', marginRight: scaleSize(12), marginTop: scaleSize(3) },
  deleteText: { fontSize: scaleFont(11), color: '#DC2626', fontWeight: '700' },
  link: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(12), marginTop: scaleSize(8) },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', height: scaleSize(110) },
  barCol: { alignItems: 'center', flex: 1 },
  bar: { width: scaleSize(22), backgroundColor: '#6366F1', borderRadius: scaleSize(4) },
  barLabel: { fontSize: scaleFont(9), color: '#64748B', marginTop: scaleSize(6), maxWidth: scaleSize(46) },
  galleryCard: { padding: 0, overflow: 'hidden' },
  cover: { width: '100%', height: scaleSize(140), marginBottom: scaleSize(12) },
  galleryCardChild: { padding: scaleSize(16) },
  rowActions: { flexDirection: 'row', marginTop: scaleSize(10) },
  action: { paddingHorizontal: scaleSize(12), paddingVertical: scaleSize(7), backgroundColor: '#EEF2FF', borderRadius: scaleSize(7), marginRight: scaleSize(8) },
  actionText: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(11) },
  twoCol: { flexDirection: 'row' },
  textarea: { minHeight: scaleSize(80), textAlignVertical: 'top' },
  caseCover: { width: '100%', height: scaleSize(170), borderRadius: scaleSize(10), marginBottom: scaleSize(12) },
  docTitle: { fontSize: scaleFont(20), fontWeight: '900', color: '#0F172A', marginTop: scaleSize(6) },
});
