import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, Alert, RefreshControl, StyleSheet } from 'react-native';
import { fetchLiveSocialBuzz, fetchSocialPosts, saveSocialPost, computeSocialMetrics, getPreference, savePreference } from '../services/eventOpsService';
import { ScreenHeader, Card, StatCard, SectionTitle, Pill, SegmentedControl, ModalCard, FormField, OpsInput, PrimaryButton, GhostButton, EmptyState, ProgressBar } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const PLATFORMS = ['Instagram', 'Bluesky', 'Mastodon', 'News'];

export default function SocialBuzzScreen() {
  const [posts, setPosts] = useState([]);
  const [hashtags, setHashtags] = useState([]);
  const [newTag, setNewTag] = useState('');
  const [tab, setTab] = useState('All');
  const [search, setSearch] = useState('');
  const [analysis, setAnalysis] = useState(null);
  const [showAddPost, setShowAddPost] = useState(false);
  const [sim, setSim] = useState({ author: '', handle: '', platform: 'Instagram', content: '', sentiment: 'positive' });
  const [refreshing, setRefreshing] = useState(false);
  const [liveSources, setLiveSources] = useState(null);
  const [feedNotice, setFeedNotice] = useState('');

  const load = useCallback(async () => {
    const [savedPosts, savedHashtags] = await Promise.all([
      fetchSocialPosts(),
      getPreference('social_hashtags', []),
    ]);
    const trackedHashtags = hashtags.length ? hashtags : savedHashtags;
    if (!hashtags.length && Array.isArray(savedHashtags) && savedHashtags.length) setHashtags(savedHashtags);
    if (!trackedHashtags?.length) {
      setPosts(savedPosts);
      setLiveSources([]);
      setFeedNotice('Add a hashtag to query the public feed.');
      return;
    }
    try {
      const live = await fetchLiveSocialBuzz({ hashtag: trackedHashtags[0], limit: 12 });
      setPosts(live.posts.concat(savedPosts.filter((post) => !live.posts.some((item) => item.id === post.id))));
      setLiveSources(live.sources);
      setFeedNotice(live.errors.join(' '));
    } catch (error) {
      setPosts(savedPosts);
      setLiveSources([]);
      setFeedNotice(`Live Social Buzz API unavailable (${error.message}). Showing saved posts.`);
    }
  }, [hashtags]);
  useEffect(() => { load().catch((error) => Alert.alert('Social Buzz load failed', error.message)); }, [load]);
  const onRefresh = async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  };

  const metrics = computeSocialMetrics(posts);
  const filtered = posts.filter((p) => {
    const matchesTab = tab === 'All'
      || (tab === 'Top Viral' && (p.likes || 0) + (p.reposts || 0) > 1000)
      || (tab === 'Positive' && p.sentiment === 'positive')
      || (tab === 'Needs Attention' && p.sentiment === 'negative');
    const needle = search.toLowerCase();
    return matchesTab && (!needle || `${p.author} ${p.content} ${p.platform}`.toLowerCase().includes(needle));
  });

  const addTag = async () => {
    const value = newTag.trim();
    if (!value) return;
    const tag = value.startsWith('#') ? value : `#${value}`;
    const updated = [tag, ...hashtags.filter((current) => current !== tag)];
    try {
      await savePreference('social_hashtags', updated);
      setHashtags(updated);
      setNewTag('');
    } catch (error) {
      Alert.alert('Hashtag save failed', error.message);
    }
  };

  const analyze = () => {
    const themes = {};
    posts.forEach((p) => {
      const words = (p.content || '').toLowerCase().split(/\s+/).filter((w) => w.length > 5);
      words.forEach((w) => { themes[w] = (themes[w] || 0) + 1; });
    });
    const topThemes = Object.entries(themes).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([word, count]) => ({ word, count }));
    const quotes = posts.filter((p) => p.sentiment !== 'negative').slice(0, 3).map((p) => ({ author: p.author, text: p.content }));
    setAnalysis({
      summary: `Text analysis of ${metrics.mentions} loaded posts found ${metrics.positivePct}% positive sentiment and ${metrics.negative} negative posts.`,
      themes: topThemes,
      quotes,
      engine: 'on-device text analysis',
      analyzedAt: new Date().toLocaleString(),
    });
  };

  const addPost = async () => {
    if (!sim.content.trim()) { Alert.alert('Validation', 'Enter post content.'); return; }
    try {
      const post = await saveSocialPost({
        ...sim,
        hashtag: hashtags[0] || null,
        likes: 0,
        reposts: 0,
        comments: 0,
        source: 'manual-entry',
        created_at: new Date().toISOString(),
      });
      setPosts((prev) => [post, ...prev]);
      setShowAddPost(false);
      setSim({ author: '', handle: '', platform: 'Instagram', content: '', sentiment: 'neutral' });
    } catch (error) {
      Alert.alert('Post save failed', error.message);
    }
  };

  const sentimentTone = (s) => (s === 'positive' ? 'green' : s === 'negative' ? 'red' : 'slate');

  return (
    <ScrollView style={styles.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <ScreenHeader title="Social Buzz" subtitle="Hashtag tracking & audience sentiment" />

      <SectionTitle>Hashtag Tracker</SectionTitle>
      <Card>
        <View style={styles.tagRow}>
          {hashtags.map((tag, i) => <Pill key={tag} label={tag} tone={i === 0 ? 'indigo' : 'slate'} />)}
        </View>
        <View style={styles.tagInputRow}>
          <OpsInput style={{ flex: 1 }} value={newTag} onChangeText={setNewTag} onSubmitEditing={addTag} placeholder="Add hashtag" />
          <TouchableOpacity style={styles.smallBtn} onPress={addTag}><Text style={styles.smallBtnText}>Add</Text></TouchableOpacity>
        </View>
      </Card>

      <SectionTitle>Live Social Sources</SectionTitle>
      <Card>
        <View style={styles.sourceRow}>
          {(liveSources || []).map((s) => <Pill key={s} label={s} tone="green" />)}
        </View>
        <Text style={styles.muted}>
          {liveSources === null ? 'Connecting to the live feed...' : liveSources.length ? 'Live public sources for the tracked hashtag.' : 'No live sources returned; saved posts remain available.'}
        </Text>
        {!!feedNotice && <Text style={styles.warning}>{feedNotice}</Text>}
      </Card>

      <View style={styles.statRow}>
        <StatCard icon="💬" label="Mentions" value={String(metrics.mentions)} />
        <StatCard icon="❤️" label="Interactions" value={String(metrics.interactions)} tone="blue" />
        <StatCard icon="📊" label="Per Post" value={String(metrics.perPost)} tone="amber" />
        <StatCard icon="😊" label="Positive" value={`${metrics.positivePct}%`} tone="green" />
      </View>

      <Card>
        <Text style={styles.cardTitle}>Live Event Pulse</Text>
        <View style={styles.pulseRow}><Text style={styles.muted}>Positive sentiment</Text><Text style={styles.pulseValue}>{metrics.positivePct}%</Text></View>
        <ProgressBar percent={metrics.positivePct} color="#7C3AED" height={10} />
        <Text style={styles.muted}>Tracked topic: {hashtags[0] || 'None'} · {metrics.mentions} loaded posts</Text>
        {metrics.negative > 1 && <Text style={styles.warning}>⚠ Friction detected in {metrics.negative} posts — review "Needs Attention".</Text>}
      </Card>

      <PrimaryButton title="✨ Re-Analyze Buzz" onPress={analyze} />
      {analysis && (
        <Card style={styles.aiCard}>
          <Text style={styles.cardTitle}>Social Post Analysis</Text>
          <Text style={styles.bodyText}>{analysis.summary}</Text>
          <SectionTitle>Discovered Themes</SectionTitle>
          {analysis.themes.length ? analysis.themes.map((t) => (
            <View key={t.word} style={styles.summaryRow}><Text>{t.word}</Text><Text style={styles.bold}>{t.count} mentions</Text></View>
          )) : <Text style={styles.muted}>No themes detected yet.</Text>}
          <SectionTitle>Best Quotes</SectionTitle>
          {analysis.quotes.map((q, i) => (
            <View key={i} style={styles.quote}><Text style={styles.bodyText}>“{q.text}”</Text><Text style={styles.muted}>— {q.author}</Text></View>
          ))}
          <Text style={styles.muted}>Engine: {analysis.engine} · {analysis.analyzedAt}</Text>
        </Card>
      )}

      <SectionTitle>Posts Feed</SectionTitle>
      <SegmentedControl options={['All', 'Top Viral', 'Positive', 'Needs Attention']} value={tab} onChange={setTab} />
      <OpsInput value={search} onChangeText={setSearch} placeholder="Search posts" style={styles.search} />
      <TouchableOpacity style={styles.addBtn} onPress={() => setShowAddPost(true)}><Text style={styles.addBtnText}>＋ Add Manual Post</Text></TouchableOpacity>
      {filtered.length ? filtered.map((p) => (
        <Card key={p.id}>
          <View style={styles.postTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.author}>{p.author}</Text>
              <Text style={styles.muted}>{p.handle} · {p.platform}{p.source === 'instagram' ? ' · LIVE' : ''}</Text>
            </View>
            <Pill label={p.sentiment || 'neutral'} tone={sentimentTone(p.sentiment)} />
          </View>
          <Text style={styles.bodyText}>{p.content}</Text>
          {(p.media || p.mediaUrl) && <Image source={{ uri: p.media || p.mediaUrl }} style={styles.media} resizeMode="cover" />}
          <View style={styles.postStats}>
            <Text style={styles.muted}>❤️ {p.likes || 0}</Text>
            <Text style={styles.muted}>🔁 {p.reposts || 0}</Text>
            <Text style={styles.muted}>💬 {p.comments || 0}</Text>
            <Text style={styles.muted}>{p.created_at ? new Date(p.created_at).toLocaleDateString() : (p.timeAgo || '')}</Text>
          </View>
        </Card>
      )) : <EmptyState icon="📣" title="No posts found" message="Track a hashtag or refresh the feed." />}
      <View style={{ height: scaleSize(20) }} />

      <ModalCard visible={showAddPost} onClose={() => setShowAddPost(false)} title="Add Manual Post">
        <FormField label="Author"><OpsInput value={sim.author} onChangeText={(t) => setSim({ ...sim, author: t })} /></FormField>
        <FormField label="Handle"><OpsInput value={sim.handle} onChangeText={(t) => setSim({ ...sim, handle: t })} placeholder="@handle" /></FormField>
        <FormField label="Platform"><SegmentedControl options={PLATFORMS} value={sim.platform} onChange={(platform) => setSim({ ...sim, platform })} /></FormField>
        <FormField label="Content"><OpsInput multiline style={styles.textarea} value={sim.content} onChangeText={(t) => setSim({ ...sim, content: t })} /></FormField>
        <FormField label="Sentiment"><SegmentedControl options={['positive', 'neutral', 'negative']} value={sim.sentiment} onChange={(sentiment) => setSim({ ...sim, sentiment })} /></FormField>
        <PrimaryButton title="Save Manual Post" onPress={addPost} />
        <GhostButton title="Cancel" onPress={() => setShowAddPost(false)} />
      </ModalCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap' },
  tagInputRow: { flexDirection: 'row', alignItems: 'center', marginTop: scaleSize(8) },
  smallBtn: { backgroundColor: '#4F46E5', paddingHorizontal: scaleSize(14), paddingVertical: scaleSize(11), borderRadius: scaleSize(8), marginLeft: scaleSize(8) },
  smallBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: scaleFont(12) },
  sourceRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: scaleSize(8) },
  muted: { fontSize: scaleFont(12), color: '#64748B', marginTop: scaleSize(4) },
  statRow: { flexDirection: 'row', marginVertical: scaleSize(8) },
  cardTitle: { fontSize: scaleFont(15), fontWeight: '800', color: '#0F172A', marginBottom: scaleSize(8) },
  pulseRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pulseValue: { fontSize: scaleFont(22), fontWeight: '900', color: '#7C3AED' },
  warning: { color: '#B45309', fontSize: scaleFont(12), fontWeight: '700', marginTop: scaleSize(8) },
  aiCard: { backgroundColor: '#F5F3FF', borderColor: '#DDD6FE' },
  bodyText: { fontSize: scaleFont(13), color: '#475569', lineHeight: scaleFont(19), marginTop: scaleSize(6) },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: scaleSize(4) },
  bold: { fontWeight: '800', color: '#4F46E5' },
  quote: { borderLeftWidth: scaleSize(3), borderLeftColor: '#8B5CF6', paddingLeft: scaleSize(10), marginVertical: scaleSize(8) },
  search: { marginBottom: scaleSize(10) },
  addBtn: { alignSelf: 'flex-start', backgroundColor: '#EEF2FF', paddingHorizontal: scaleSize(14), paddingVertical: scaleSize(9), borderRadius: scaleSize(8), marginBottom: scaleSize(10) },
  addBtnText: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(12) },
  postTop: { flexDirection: 'row', alignItems: 'flex-start' },
  author: { fontSize: scaleFont(14), fontWeight: '800', color: '#0F172A' },
  media: { width: '100%', height: scaleSize(150), borderRadius: scaleSize(8), marginTop: scaleSize(10) },
  postStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: scaleSize(10) },
  textarea: { minHeight: scaleSize(80), textAlignVertical: 'top' },
});
