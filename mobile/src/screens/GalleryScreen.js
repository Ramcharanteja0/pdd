import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, Alert, Modal, StyleSheet, Dimensions } from 'react-native';
import { fetchGallery, saveGalleryItem, deleteGalleryItem } from '../services/eventOpsService';
import { ScreenHeader, StatCard, SegmentedControl, ModalCard, FormField, OpsInput, PrimaryButton, GhostButton, EmptyState, Pill } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const CATEGORIES = ['Stage', 'Crowd', 'Venue', 'Behind the Scenes', 'Food', 'Ceremony', 'Fireworks'];

export default function GalleryScreen() {
  const [items, setItems] = useState([]);
  const [event, setEvent] = useState('All');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [starredOnly, setStarredOnly] = useState(false);
  const [reportOnly, setReportOnly] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [form, setForm] = useState({ title: '', event: '', category: 'Stage', author: '', hashtag: '', caption: '', url: '', starred: false, in_report: false, type: 'photo' });

  const load = useCallback(async () => { setItems(await fetchGallery()); }, []);
  useEffect(() => { load().catch((error) => Alert.alert('Load failed', error.message)); }, [load]);

  const eventsList = ['All', ...new Set(items.map((i) => i.event).filter(Boolean))];
  const filtered = items.filter((i) => {
    if (event !== 'All' && i.event !== event) return false;
    if (category !== 'All' && i.category !== category) return false;
    if (starredOnly && !i.starred) return false;
    if (reportOnly && !i.in_report) return false;
    const needle = search.toLowerCase();
    return !needle || `${i.title} ${i.author} ${i.caption} ${i.hashtag}`.toLowerCase().includes(needle);
  });

  const toggleFlag = async (item, key) => {
    try {
      const updated = await saveGalleryItem({ ...item, [key]: !item[key] });
      setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      if (lightbox?.id === updated.id) setLightbox(updated);
    } catch (error) { Alert.alert('Update failed', error.message); }
  };

  const add = async () => {
    if (!form.title.trim() || !form.url.trim()) { Alert.alert('Validation', 'Title and image URL are required.'); return; }
    const row = { ...form, type: 'photo' };
    try {
      const saved = await saveGalleryItem(row);
      setItems((prev) => [saved, ...prev]);
      setShowAdd(false);
      setForm({ title: '', event: '', category: 'Stage', author: '', hashtag: '', caption: '', url: '', starred: false, in_report: false, type: 'photo' });
    } catch (error) {
      Alert.alert('Save failed', error.message);
    }
  };

  const remove = (id) => Alert.alert('Delete Media', 'Remove this item from the gallery?', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await deleteGalleryItem(id); setItems((prev) => prev.filter((item) => item.id !== id)); setLightbox(null); }
      catch (error) { Alert.alert('Delete failed', error.message); }
    } },
  ]);

  return (
    <ScrollView style={styles.container}>
      <ScreenHeader title="Media Gallery" subtitle="Event photos and report highlights" />
      <View style={styles.statRow}>
        <StatCard icon="🖼️" label="Total Media" value={String(items.length)} />
        <StatCard icon="⭐" label="Starred" value={String(items.filter((i) => i.starred).length)} tone="amber" />
        <StatCard icon="📄" label="In Report" value={String(items.filter((i) => i.in_report).length)} tone="green" />
      </View>

      <Text style={styles.muted}>Event</Text>
      <SegmentedControl options={eventsList} value={event} onChange={setEvent} />
      <OpsInput value={search} onChangeText={setSearch} placeholder="Search title, author, caption or tag" style={styles.search} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.chipRow}>
          {['All', ...CATEGORIES].map((c) => (
            <TouchableOpacity key={c} style={[styles.chip, category === c && styles.chipActive]} onPress={() => setCategory(c)}>
              <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
      <View style={styles.toggleRow}>
        <TouchableOpacity style={[styles.toggle, starredOnly && styles.toggleActive]} onPress={() => setStarredOnly(!starredOnly)}><Text style={[styles.toggleText, starredOnly && styles.toggleTextActive]}>⭐ Starred Only</Text></TouchableOpacity>
        <TouchableOpacity style={[styles.toggle, reportOnly && styles.toggleActive]} onPress={() => setReportOnly(!reportOnly)}><Text style={[styles.toggleText, reportOnly && styles.toggleTextActive]}>📄 In Report Only</Text></TouchableOpacity>
      </View>
      <TouchableOpacity style={styles.addBtn} onPress={() => setShowAdd(true)}><Text style={styles.addBtnText}>＋ Upload Media</Text></TouchableOpacity>

      {filtered.length ? (
        <View style={styles.grid}>
          {filtered.map((item) => (
            <TouchableOpacity key={item.id} style={styles.gridItem} onPress={() => setLightbox(item)}>
              <Image source={{ uri: item.url }} style={styles.thumb} resizeMode="cover" />
              <View style={styles.thumbOverlay}>
                <Pill label={item.type || 'photo'} tone="blue" />
                {item.in_report && <Pill label="IN REPORT" tone="green" />}
                {item.starred && <Text style={styles.star}>⭐</Text>}
              </View>
              <Text style={styles.thumbTitle} numberOfLines={2}>{item.title}</Text>
              <Text style={styles.muted} numberOfLines={1}>{item.author || '—'} · {item.event}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : <EmptyState icon="🖼️" title="No media found" message="Try different filters or upload an image." />}
      <View style={{ height: scaleSize(20) }} />

      <ModalCard visible={showAdd} onClose={() => setShowAdd(false)} title="Upload Media">
        <FormField label="Image URL"><OpsInput value={form.url} onChangeText={(t) => setForm({ ...form, url: t })} placeholder="https://images.unsplash.com/..." /></FormField>
        <FormField label="Title"><OpsInput value={form.title} onChangeText={(t) => setForm({ ...form, title: t })} /></FormField>
        <FormField label="Event"><OpsInput value={form.event} onChangeText={(t) => setForm({ ...form, event: t })} /></FormField>
        <FormField label="Category"><SegmentedControl options={CATEGORIES} value={form.category} onChange={(category) => setForm({ ...form, category })} /></FormField>
        <FormField label="Photographer"><OpsInput value={form.author} onChangeText={(t) => setForm({ ...form, author: t })} /></FormField>
        <FormField label="Hashtag"><OpsInput value={form.hashtag} onChangeText={(t) => setForm({ ...form, hashtag: t })} placeholder="#EventTag" /></FormField>
        <FormField label="Caption"><OpsInput multiline value={form.caption} onChangeText={(t) => setForm({ ...form, caption: t })} /></FormField>
        <View style={styles.checkRow}>
          <TouchableOpacity onPress={() => setForm({ ...form, in_report: !form.in_report })}><Text style={[styles.checkText, form.in_report && styles.checkTextActive]}>{form.in_report ? '☑' : '☐'} Include in Client Report</Text></TouchableOpacity>
        </View>
        <View style={styles.checkRow}>
          <TouchableOpacity onPress={() => setForm({ ...form, starred: !form.starred })}><Text style={[styles.checkText, form.starred && styles.checkTextActive]}>{form.starred ? '☑' : '☐'} Star as Highlight</Text></TouchableOpacity>
        </View>
        <PrimaryButton title="Upload" onPress={add} />
        <GhostButton title="Cancel" onPress={() => setShowAdd(false)} />
      </ModalCard>

      <Modal visible={!!lightbox} transparent animationType="fade" onRequestClose={() => setLightbox(null)}>
        <TouchableOpacity style={styles.lightboxBg} activeOpacity={1} onPress={() => setLightbox(null)}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={styles.lightboxCard}>
            {lightbox && (
              <ScrollView>
                <Image source={{ uri: lightbox.url }} style={{ width: '100%', height: Dimensions.get('window').height * 0.45 }} resizeMode="contain" />
                <View style={styles.lightboxBody}>
                  <Text style={styles.docTitle}>{lightbox.title}</Text>
                  <Text style={styles.muted}>{lightbox.author} · {lightbox.event} · {lightbox.category}</Text>
                  <Text style={styles.bodyText}>{lightbox.caption}</Text>
                  <Text style={styles.muted}>{lightbox.hashtag}</Text>
                  <View style={styles.rowActions}>
                    <TouchableOpacity style={styles.action} onPress={() => toggleFlag(lightbox, 'in_report')}><Text style={styles.actionText}>{lightbox.in_report ? 'Remove from Report' : 'Add to Report'}</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.action} onPress={() => toggleFlag(lightbox, 'starred')}><Text style={styles.actionText}>{lightbox.starred ? 'Unstar' : 'Star'}</Text></TouchableOpacity>
                    <TouchableOpacity style={[styles.action, { backgroundColor: '#FEE2E2' }]} onPress={() => remove(lightbox.id)}><Text style={[styles.actionText, { color: '#DC2626' }]}>Delete</Text></TouchableOpacity>
                  </View>
                </View>
              </ScrollView>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  statRow: { flexDirection: 'row', marginBottom: scaleSize(8) },
  muted: { fontSize: scaleFont(12), color: '#64748B', marginTop: scaleSize(3) },
  bodyText: { fontSize: scaleFont(13), color: '#475569', marginVertical: scaleSize(6) },
  search: { marginVertical: scaleSize(10) },
  chipRow: { flexDirection: 'row', marginBottom: scaleSize(8) },
  chip: { paddingHorizontal: scaleSize(11), paddingVertical: scaleSize(6), borderRadius: scaleSize(16), backgroundColor: '#E2E8F0', marginRight: scaleSize(6) },
  chipActive: { backgroundColor: '#4F46E5' },
  chipText: { fontSize: scaleFont(11), fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  toggleRow: { flexDirection: 'row', marginBottom: scaleSize(8) },
  toggle: { paddingHorizontal: scaleSize(10), paddingVertical: scaleSize(6), borderRadius: scaleSize(8), backgroundColor: '#E2E8F0', marginRight: scaleSize(8) },
  toggleActive: { backgroundColor: '#EEF2FF' },
  toggleText: { fontSize: scaleFont(11), fontWeight: '700', color: '#475569' },
  toggleTextActive: { color: '#4F46E5' },
  addBtn: { alignSelf: 'flex-start', backgroundColor: '#EEF2FF', paddingHorizontal: scaleSize(14), paddingVertical: scaleSize(9), borderRadius: scaleSize(8), marginBottom: scaleSize(12) },
  addBtnText: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(12) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  gridItem: { width: '48%', backgroundColor: '#FFFFFF', borderRadius: scaleSize(12), padding: scaleSize(8), marginBottom: scaleSize(12), borderWidth: scaleSize(1), borderColor: '#E2E8F0' },
  thumb: { width: '100%', height: scaleSize(100), borderRadius: scaleSize(8) },
  thumbOverlay: { flexDirection: 'row', position: 'absolute', top: scaleSize(14), left: scaleSize(14) },
  star: { fontSize: scaleFont(14) },
  thumbTitle: { fontSize: scaleFont(12), fontWeight: '800', color: '#0F172A', marginTop: scaleSize(8) },
  presetRow: { flexDirection: 'row', marginBottom: scaleSize(12) },
  preset: { marginRight: scaleSize(8), alignItems: 'center' },
  presetImage: { width: scaleSize(90), height: scaleSize(60), borderRadius: scaleSize(8) },
  presetLabel: { fontSize: scaleFont(10), color: '#64748B', marginTop: scaleSize(4) },
  checkRow: { marginBottom: scaleSize(10) },
  checkText: { fontSize: scaleFont(12), color: '#64748B' },
  checkTextActive: { color: '#4F46E5', fontWeight: '800' },
  lightboxBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: scaleSize(10) },
  lightboxCard: { backgroundColor: '#FFFFFF', borderRadius: scaleSize(14), overflow: 'hidden' },
  lightboxBody: { padding: scaleSize(16) },
  docTitle: { fontSize: scaleFont(18), fontWeight: '900', color: '#0F172A', marginTop: scaleSize(8) },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', marginTop: scaleSize(12) },
  action: { paddingHorizontal: scaleSize(10), paddingVertical: scaleSize(7), backgroundColor: '#EEF2FF', borderRadius: scaleSize(7), marginRight: scaleSize(8), marginBottom: scaleSize(6) },
  actionText: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(11) },
});
