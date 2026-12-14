import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, Share, Alert, StyleSheet } from 'react-native';
import { fetchCheckins, fetchSocialPosts, fetchGallery, fetchReports, fetchInvoices, fetchExpenses, saveReport, computeSocialMetrics, generateReportNarrative, formatCurrency } from '../services/eventOpsService';
import { fetchEventInfo } from '../services/dataService';
import { ScreenHeader, Card, SectionTitle, OpsInput, ProgressBar, Divider } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const SECTIONS = [
  { id: 'summary', label: 'Summary' },
  { id: 'numbers', label: 'Numbers' },
  { id: 'buzz', label: 'Buzz' },
  { id: 'sentiment', label: 'Sentiment' },
  { id: 'voices', label: 'Voices' },
  { id: 'media', label: 'Media' },
  { id: 'lessons', label: 'Lessons' },
];

export default function ReportBuilderScreen() {
  const [event, setEvent] = useState({ name: '', venue: '' });
  const [checkins, setCheckins] = useState([]);
  const [posts, setPosts] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [expenseRows, setExpenseRows] = useState([]);
  const [reports, setReports] = useState([]);
  const [enabled, setEnabled] = useState(SECTIONS.map((s) => s.id));
  const [summary, setSummary] = useState('');

  const load = useCallback(async () => {
    try {
      const [e, c, p, g, r, invoiceRows, expenses] = await Promise.all([
        fetchEventInfo(), fetchCheckins(), fetchSocialPosts(), fetchGallery(),
        fetchReports(), fetchInvoices(), fetchExpenses(),
      ]);
      if (e) setEvent(e);
      setCheckins(c || []); setPosts(p || []); setGallery(g || []);
      setReports(r || []); setInvoices(invoiceRows || []); setExpenseRows(expenses || []);
      const attended = (c || []).filter((x) => x.checked_in).length;
      const checkRate = (c || []).length ? Math.round((attended / c.length) * 100) : 0;
      const metrics = computeSocialMetrics(p || []);
      setSummary(generateReportNarrative({ attendees: attended, total: (c || []).length, checkinRate: checkRate, mentions: metrics.mentions, positivePct: metrics.positivePct }));
    } catch (error) {
      Alert.alert('Report data load failed', error.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const checkedIn = checkins.filter((c) => c.checked_in);
  const rate = checkins.length ? Math.round((checkedIn.length / checkins.length) * 100) : 0;
  const social = computeSocialMetrics(posts);
  const reportPhotos = gallery.filter((g) => g.in_report);
  const revenue = invoices.reduce((sum, invoice) => sum + (Number(invoice.amount) || 0), 0);
  const expensesTotal = expenseRows.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0);
  const hourCounts = checkedIn.reduce((counts, attendee) => {
    if (!attendee.check_in_time) return counts;
    const hour = new Date(attendee.check_in_time).getHours();
    if (Number.isNaN(hour)) return counts;
    counts[hour] = (counts[hour] || 0) + 1;
    return counts;
  }, {});
  const peakHourEntry = Object.entries(hourCounts).sort((a, b) => Number(b[1]) - Number(a[1]))[0];
  const peakHour = peakHourEntry ? `${String(peakHourEntry[0]).padStart(2, '0')}:00` : '—';

  const regenerate = () => {
    setSummary(generateReportNarrative({ attendees: checkedIn.length, total: checkins.length, checkinRate: rate, mentions: social.mentions, positivePct: social.positivePct }));
    Alert.alert('Report Regenerated', 'The AI narrative has been refreshed.');
  };

  const toggleSection = (id) => setEnabled((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const buildText = () => {
    const lines = [`EVENBUZZ — CLIENT REPORT`, `${event.name || 'Event'} · ${event.venue || 'Venue'}`, ''];
    if (enabled.includes('summary')) lines.push('EXECUTIVE SUMMARY', summary, '');
    if (enabled.includes('numbers')) lines.push('HEADLINE NUMBERS', `Attendees: ${checkedIn.length}`, `Check-in rate: ${rate}%`, `Peak ingress hour: ${peakHour}`, `Revenue invoiced: ${formatCurrency(revenue, 'INR')}`, `Expenses recorded: ${formatCurrency(expensesTotal, 'INR')}`, '');
    if (enabled.includes('buzz')) lines.push('BUZZ & VIRALITY', `${social.mentions} posts · ${social.interactions} interactions`, `${(posts[0]?.content || '').slice(0, 120)}`, '');
    if (enabled.includes('sentiment')) lines.push('SENTIMENT', `${social.positivePct}% positive · ${social.negative} negative posts`, '');
    if (enabled.includes('voices')) lines.push('ATTENDEE VOICES', ...posts.slice(0, 3).map((p) => `“${p.content}” — ${p.author}`), '');
    if (enabled.includes('media')) lines.push('PHOTO HIGHLIGHTS', ...reportPhotos.map((p) => `• ${p.title} (${p.author})`), '');
    if (enabled.includes('lessons')) lines.push('LESSONS & RECOMMENDATIONS', 'No operational lessons were recorded for this report.');
    return lines.join('\n');
  };

  const save = async () => {
    const report = { title: `${event.name || 'Event'} — Client Report`, event_name: event.name, sections: enabled, summary, text: buildText() };
    try {
      const saved = await saveReport(report);
      setReports((prev) => [saved, ...prev]);
      Alert.alert('Saved', 'Report stored successfully.');
    } catch (error) {
      Alert.alert('Save failed', error.message);
    }
  };

  const share = async () => {
    try { await Share.share({ message: buildText(), title: 'Client Report' }); } catch (_err) { Alert.alert('Share failed', 'Sharing is not available on this device.'); }
  };

  const arrival = [...new Set(checkedIn.map((attendee) => attendee.check_in_time ? new Date(attendee.check_in_time).getHours() : null).filter((hour) => Number.isInteger(hour)))].sort((a, b) => a - b).map((hour) => ({
    hour,
    count: checkedIn.filter((attendee) => attendee.check_in_time && new Date(attendee.check_in_time).getHours() === hour).length,
  }));
  const maxArrival = Math.max(1, ...arrival.map((a) => a.count));

  return (
    <ScrollView style={styles.container}>
      <ScreenHeader title="Report Builder" subtitle="Generate a branded client report" />
      <View style={styles.actionRow}>
        <TouchableOpacity style={styles.actionBtn} onPress={regenerate}><Text style={styles.actionBtnText}>✨ Regenerate</Text></TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={save}><Text style={styles.actionBtnText}>💾 Save</Text></TouchableOpacity>
        <TouchableOpacity style={styles.actionBtn} onPress={share}><Text style={styles.actionBtnText}>📤 Share</Text></TouchableOpacity>
      </View>
      <Text style={styles.muted}>{reports.length} saved report(s) · Select the sections to include:</Text>
      <View style={styles.tagRow}>
        {SECTIONS.map((s) => (
          <TouchableOpacity key={s.id} style={[styles.sectionPill, enabled.includes(s.id) && styles.sectionPillActive]} onPress={() => toggleSection(s.id)}>
            <Text style={[styles.sectionPillText, enabled.includes(s.id) && styles.sectionPillTextActive]}>{enabled.includes(s.id) ? '✓ ' : ''}{s.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Card style={styles.doc}>
        <Text style={styles.docBrand}>EVENBUZZ · CLIENT REPORT</Text>
        <Text style={styles.docTitle}>{event.name || 'Event'}</Text>
        <Text style={styles.docMeta}>{event.venue || 'Venue'} · {event.date || new Date().toLocaleDateString()}</Text>
        <Divider />

        {enabled.includes('summary') && (
          <>
            <SectionTitle>1. Executive Summary</SectionTitle>
            <OpsInput multiline style={styles.textarea} value={summary} onChangeText={setSummary} />
          </>
        )}

        {enabled.includes('numbers') && (
          <>
            <SectionTitle>2. Headline Numbers</SectionTitle>
            <View style={styles.statRow}>
              <View style={styles.stat}><Text style={styles.statValue}>{checkedIn.length}</Text><Text style={styles.statLabel}>Attendees</Text></View>
              <View style={styles.stat}><Text style={styles.statValue}>{rate}%</Text><Text style={styles.statLabel}>Check-in</Text></View>
              <View style={styles.stat}><Text style={styles.statValue}>{peakHour}</Text><Text style={styles.statLabel}>Peak ingress</Text></View>
            </View>
            <View style={styles.chart}>
              {arrival.map((a) => (
                <View key={a.hour} style={styles.barCol}>
                  <View style={[styles.bar, { height: scaleSize(8 + Math.round((a.count / maxArrival) * 60)) }]} />
                  <Text style={styles.barLabel}>{a.hour}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.bodyText}>Revenue invoiced {formatCurrency(revenue, 'INR')} · Expenses recorded {formatCurrency(expensesTotal, 'INR')} · Difference {formatCurrency(revenue - expensesTotal, 'INR')}</Text>
          </>
        )}

        {enabled.includes('buzz') && (
          <>
            <SectionTitle>3. Buzz & Virality</SectionTitle>
            <Text style={styles.bodyText}>{social.mentions} posts with {social.interactions} total interactions. Top post: “{(posts[0]?.content || 'No posts').slice(0, 140)}”</Text>
          </>
        )}

        {enabled.includes('sentiment') && (
          <>
            <SectionTitle>4. Sentiment Distribution</SectionTitle>
            <View style={styles.sentRow}><Text style={styles.bodyText}>Positive</Text><Text style={styles.bold}>{social.positivePct}%</Text></View>
            <ProgressBar percent={social.positivePct} color="#16A34A" />
            <View style={styles.sentRow}><Text style={styles.bodyText}>Needs attention</Text><Text style={styles.bold}>{social.negative}</Text></View>
            <ProgressBar percent={social.mentions ? (social.negative / social.mentions) * 100 : 0} color="#DC2626" />
          </>
        )}

        {enabled.includes('voices') && (
          <>
            <SectionTitle>5. Attendee Voices</SectionTitle>
            {posts.slice(0, 3).map((p, i) => (
              <View key={i} style={styles.quote}><Text style={styles.bodyText}>“{p.content}”</Text><Text style={styles.muted}>— {p.author}</Text></View>
            ))}
          </>
        )}

        {enabled.includes('media') && (
          <>
            <SectionTitle>6. Photo & Video Highlights</SectionTitle>
            <View style={styles.photoRow}>
              {reportPhotos.slice(0, 4).map((photo) => (
                <Image key={photo.id} source={{ uri: photo.url }} style={styles.photo} resizeMode="cover" />
              ))}
            </View>
            {!reportPhotos.length && <Text style={styles.muted}>No media marked for the client report.</Text>}
          </>
        )}

        {enabled.includes('lessons') && (
          <>
            <SectionTitle>7. Lessons & Recommendations</SectionTitle>
            <Text style={styles.bodyText}>No operational lessons have been recorded for this report.</Text>
          </>
        )}

        <Divider />
        <Text style={styles.certified}>Generated {new Date().toLocaleDateString()}</Text>
      </Card>
      <View style={{ height: scaleSize(24) }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  actionRow: { flexDirection: 'row', marginBottom: scaleSize(10) },
  actionBtn: { flex: 1, backgroundColor: '#EEF2FF', paddingVertical: scaleSize(10), alignItems: 'center', borderRadius: scaleSize(8), marginRight: scaleSize(6) },
  actionBtnText: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(11) },
  muted: { fontSize: scaleFont(12), color: '#64748B', marginBottom: scaleSize(8) },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: scaleSize(12) },
  sectionPill: { paddingHorizontal: scaleSize(10), paddingVertical: scaleSize(6), borderRadius: scaleSize(16), backgroundColor: '#E2E8F0', marginRight: scaleSize(6), marginBottom: scaleSize(6) },
  sectionPillActive: { backgroundColor: '#4F46E5' },
  sectionPillText: { fontSize: scaleFont(11), fontWeight: '700', color: '#475569' },
  sectionPillTextActive: { color: '#FFFFFF' },
  doc: { backgroundColor: '#FFFFFF' },
  docBrand: { fontSize: scaleFont(10), fontWeight: '900', color: '#6366F1', letterSpacing: 1 },
  docTitle: { fontSize: scaleFont(22), fontWeight: '900', color: '#0F172A', marginTop: scaleSize(4) },
  docMeta: { fontSize: scaleFont(12), color: '#64748B' },
  textarea: { minHeight: scaleSize(100), textAlignVertical: 'top' },
  statRow: { flexDirection: 'row', marginVertical: scaleSize(8) },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: scaleFont(18), fontWeight: '900', color: '#4F46E5' },
  statLabel: { fontSize: scaleFont(10), color: '#64748B' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', height: scaleSize(90), marginVertical: scaleSize(8) },
  barCol: { alignItems: 'center', flex: 1 },
  bar: { width: scaleSize(20), backgroundColor: '#6366F1', borderRadius: scaleSize(4) },
  barLabel: { fontSize: scaleFont(9), color: '#64748B', marginTop: scaleSize(4) },
  bodyText: { fontSize: scaleFont(13), color: '#475569', lineHeight: scaleFont(19), marginVertical: scaleSize(4) },
  sentRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: scaleSize(8), marginBottom: scaleSize(4) },
  bold: { fontWeight: '800', color: '#4F46E5' },
  quote: { borderLeftWidth: scaleSize(3), borderLeftColor: '#8B5CF6', paddingLeft: scaleSize(10), marginVertical: scaleSize(8) },
  photoRow: { flexDirection: 'row', flexWrap: 'wrap' },
  photo: { width: '47%', height: scaleSize(90), borderRadius: scaleSize(8), marginRight: scaleSize(6), marginBottom: scaleSize(6) },
  certified: { fontSize: scaleFont(10), color: '#94A3B8', textAlign: 'center' },
});
