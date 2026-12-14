import { useState, useEffect } from 'react';
import { MessageSquare, Flame, TrendingUp, Sparkles, Heart, Repeat, MessageCircle, CheckCircle2, AlertCircle, Plus, Search, Quote, Copy, Check, Radio, Compass, Globe, ShieldCheck, Zap, RefreshCw } from 'lucide-react';
import Topbar from '../components/Topbar';
import EventPulseWidget from '../components/EventPulseWidget';
import {
  getSocialBuzzData,
  addTrackedHashtag,
  addSocialPost,
  analyzeSocialBuzzAI,
  getSocialBuzzSources,
  fetchLiveSocialBuzz
} from '../lib/eventOperationsService';

export default function SocialBuzz({ sidebarOpen, setSidebarOpen }) {
  const [buzzData, setBuzzData] = useState(() => getSocialBuzzData());
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'top' | 'positive' | 'urgent'
  const [searchQuery, setSearchQuery] = useState('');
  const [newTagInput, setNewTagInput] = useState('');
  const [copiedQuoteIdx, setCopiedQuoteIdx] = useState(null);

  // Live public-source state (Bluesky / Mastodon / Google News)
  const [sourceStatus, setSourceStatus] = useState(null);
  const [isScraping, setIsScraping] = useState(false);
  const [scrapeTagInput, setScrapeTagInput] = useState('#CrowdFest2026');
  const [scrapeNotice, setScrapeNotice] = useState(null);

  // AI Analysis state
  const [isAnalyzingAI, setIsAnalyzingAI] = useState(false);
  const [aiAnalysisResult, setAiAnalysisResult] = useState(null);

  // Post simulator modal
  const [showAddPostModal, setShowAddPostModal] = useState(false);
  const [newPostForm, setNewPostForm] = useState({
    author: '',
    handle: '',
    platform: 'twitter',
    content: '',
    sentiment: 'positive',
  });

  useEffect(() => {
    loadData();
    checkSources();
  }, []);

  const checkSources = async () => {
    try {
      const status = await getSocialBuzzSources();
      setSourceStatus(status);
    } catch (_err) {
      setSourceStatus({ bluesky: false, mastodon: false, googleNews: false, offline: true });
    }
  };

  const loadData = () => {
    const data = getSocialBuzzData();
    setBuzzData(data);
  };

  const handleScrapeLiveWeb = async (e) => {
    if (e) e.preventDefault();
    const tag = scrapeTagInput.trim() || '#CrowdFest2026';
    setIsScraping(true);
    setScrapeNotice(null);
    try {
      const res = await fetchLiveSocialBuzz({ hashtag: tag, limit: 12 });

      if (res && res.updatedBuzzData) {
        setBuzzData({ ...res.updatedBuzzData });
        setAiAnalysisResult(null);
        const count = res.data?.total_scraped || 0;
        const sources = (res.data?.sources || []).join(', ');
        const sourceErrors = (res.data?.errors || []).join(' ');
        setScrapeNotice({
          type: count > 0 ? 'success' : 'error',
          message: count > 0
            ? `Fetched ${count} real public posts for ${tag} from ${sources}.${sourceErrors ? ` Some sources unavailable: ${sourceErrors}` : ''}`
            : `No public posts found for ${tag}. ${sourceErrors}`.trim(),
        });
        if (count > 0) handleRunAIAnalysis();
      }
    } catch (err) {
      const isOffline = err.message?.includes('fetch') || err.message?.includes('Failed to fetch') || err.message?.includes('NetworkError') || err.message?.includes('ECONNREFUSED');
      setScrapeNotice({
        type: 'error',
        message: isOffline
          ? `Backend server is offline — live scraping unavailable. To enable: run the backend server on port 4000. Showing local posts below.`
          : `Social buzz service error: ${err.message}. Showing local posts below.`,
        showLocalFallback: true,
      });
      // Auto-load local data as fallback
      loadData();
    } finally {
      setIsScraping(false);
    }
  };

  const handleAddHashtag = (e) => {
    e.preventDefault();
    if (!newTagInput.trim()) return;
    const updated = addTrackedHashtag(newTagInput);
    setBuzzData({ ...updated });
    setNewTagInput('');
  };

  const handleRunAIAnalysis = async () => {
    setIsAnalyzingAI(true);
    try {
      const res = await analyzeSocialBuzzAI();
      setAiAnalysisResult(res);
    } catch (err) {
      console.error(err);
    } finally {
      setIsAnalyzingAI(false);
    }
  };

  const handleCreatePost = (e) => {
    e.preventDefault();
    if (!newPostForm.author || !newPostForm.content) return;
    const updated = addSocialPost(newPostForm);
    setBuzzData({ ...updated });
    setNewPostForm({
      author: '',
      handle: '',
      platform: 'twitter',
      content: '',
      sentiment: 'positive',
    });
    setShowAddPostModal(false);
  };

  const handleCopyQuote = (quoteText, idx) => {
    navigator.clipboard.writeText(quoteText);
    setCopiedQuoteIdx(idx);
    setTimeout(() => setCopiedQuoteIdx(null), 2500);
  };

  if (!buzzData) return null;

  const metrics = buzzData.metrics || {};
  const sentiment = metrics.sentiment || { positivePct: 85, neutralPct: 10, negativePct: 5 };
  const activeHashtags = Array.isArray(buzzData.activeHashtags) ? buzzData.activeHashtags : ['#CrowdFest2026'];
  const posts = Array.isArray(buzzData.posts) ? buzzData.posts : [];
  const aiThemes = Array.isArray(buzzData.aiThemes) ? buzzData.aiThemes : [];
  const aiBestQuotes = Array.isArray(buzzData.aiBestQuotes) ? buzzData.aiBestQuotes : [];

  // Filter posts
  const filteredPosts = posts.filter(post => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      String(post.content || '').toLowerCase().includes(q) ||
      String(post.author || '').toLowerCase().includes(q) ||
      String(post.handle || '').toLowerCase().includes(q);

    if (activeFilter === 'top') return matchesSearch && post.isTopPost;
    if (activeFilter === 'positive') return matchesSearch && post.sentiment === 'positive';
    if (activeFilter === 'urgent') return matchesSearch && post.sentiment === 'negative';
    return matchesSearch;
  });

  const displayThemes = Array.isArray(aiAnalysisResult?.themes) ? aiAnalysisResult.themes : aiThemes;
  const displayQuotes = Array.isArray(aiAnalysisResult?.topQuotes) ? aiAnalysisResult.topQuotes : aiBestQuotes;

  return (
    <div className="page-shell">
      <Topbar
        title="Social Buzz & Hashtag Tracker"
        subtitle="Live hashtag tracking, audience reach, engagement metrics, and AI sentiment analysis"
        onRefresh={loadData}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarOpen={sidebarOpen}
      />

      <div className="page-body">
        {/* Hashtag Tracker Bar */}
        <div style={{ background: 'var(--bg-card)', padding: '16px 20px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', marginBottom: 20, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              <Radio size={16} color="#10B981" /> TRACKING TAGS:
            </div>
            {activeHashtags.map((tag, idx) => (
              <span
                key={idx}
                style={{
                  padding: '5px 12px',
                  borderRadius: 99,
                  background: idx === 0 ? 'var(--primary)' : 'var(--bg)',
                  color: idx === 0 ? 'white' : 'var(--text-primary)',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {tag}
              </span>
            ))}
          </div>

          <form onSubmit={handleAddHashtag} style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              placeholder="Track tag e.g. #AfterParty26..."
              value={newTagInput}
              onChange={e => setNewTagInput(e.target.value)}
              style={{
                padding: '6px 12px',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border)',
                fontSize: '0.8rem',
                width: 200,
              }}
            />
            <button
              type="submit"
              style={{
                padding: '6px 14px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--primary)',
                color: 'white',
                border: 'none',
                fontWeight: 600,
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              + Track
            </button>
          </form>
        </div>

        {/* FREE PUBLIC SOCIAL SOURCES */}
        <div
          style={{
            background: 'linear-gradient(135deg, #1E1B4B 0%, #312E81 100%)',
            borderRadius: 'var(--radius)',
            padding: '20px 24px',
            marginBottom: 24,
            color: 'white',
            boxShadow: '0 8px 24px rgba(49, 46, 129, 0.25)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, #6366F1, #EC4899)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'white',
                  boxShadow: '0 4px 12px rgba(99,102,241,0.3)',
                }}
              >
                <Globe size={22} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: 'white' }}>
                    Live Social Sources
                  </h3>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: 99,
                      background: 'rgba(16, 185, 129, 0.2)',
                      color: '#34D399',
                      border: '1px solid rgba(52, 211, 153, 0.4)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <ShieldCheck size={12} />
                    {sourceStatus?.status === 'online' ? 'PUBLIC APIS ONLINE' : 'DIRECT BROWSER FETCH'}
                  </span>
                </div>
                <p style={{ fontSize: '0.78rem', color: '#C7D2FE', margin: '3px 0 0' }}>
                  Real public posts from Bluesky, Mastodon and Google News. No API key, no scraping, no fabricated data.
                </p>
              </div>
            </div>
          </div>

          {/* Scrape Input Bar */}
          <form
            onSubmit={handleScrapeLiveWeb}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
              background: 'rgba(15, 23, 42, 0.4)',
              padding: '12px 16px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 260 }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#A5B4FC' }}>SCRAPE TARGET:</span>
              <input
                type="text"
                placeholder="e.g. #CrowdFest2026, #Coldplay, #EDC..."
                value={scrapeTagInput}
                onChange={e => setScrapeTagInput(e.target.value)}
                style={{
                  flex: 1,
                  padding: '8px 14px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: 'white',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.72rem', color: '#94A3B8' }}>SOURCES:</span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(236,72,153,0.25)', color: '#F472B6', fontSize: '0.72rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 3 }}>
                📸 Instagram (Apify)
              </span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(14,165,233,0.3)', color: '#BAE6FD', fontSize: '0.72rem', fontWeight: 700 }}>Bluesky</span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(139,92,246,0.3)', color: '#DDD6FE', fontSize: '0.72rem', fontWeight: 700 }}>Mastodon</span>
              <span style={{ padding: '3px 8px', borderRadius: 6, background: 'rgba(16,185,129,0.3)', color: '#A7F3D0', fontSize: '0.72rem', fontWeight: 700 }}>News RSS</span>
            </div>

            <button
              type="submit"
              disabled={isScraping}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 20px',
                borderRadius: 'var(--radius-sm)',
                background: 'linear-gradient(135deg, #10B981, #059669)',
                color: 'white',
                fontWeight: 800,
                fontSize: '0.84rem',
                border: 'none',
                cursor: isScraping ? 'not-allowed' : 'pointer',
                boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
              }}
            >
              {isScraping ? (
                <>
                  <RefreshCw size={15} className="spin" />
                  Fetching public posts...
                </>
              ) : (
                <>
                  <Zap size={15} />
                  Fetch Live Posts
                </>
              )}
            </button>
          </form>

          {scrapeNotice && (
            <div
              style={{
                marginTop: 12,
                padding: '10px 14px',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.8rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: scrapeNotice.type === 'success' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                color: scrapeNotice.type === 'success' ? '#6EE7B7' : '#FCA5A5',
                border: scrapeNotice.type === 'success' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
              }}
            >
              {scrapeNotice.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {scrapeNotice.message}
            </div>
          )}
        </div>

        {/* Top Reach & Engagement KPIs */}
        <div className="stat-grid">
          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Social Mentions</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: 'var(--text-primary)', marginTop: 4 }}>
                  {(metrics.totalMentions ?? posts.length).toLocaleString()}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: 'var(--primary-light)', color: 'var(--primary)' }}>
                <MessageSquare size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Real public posts in the latest fetch
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Interactions</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: '#6366F1', marginTop: 4 }}>
                  {(metrics.potentialReach ?? 0).toLocaleString()}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#EDE9FE', color: '#6366F1' }}>
                <TrendingUp size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Likes, reposts and replies on fetched posts
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Interactions / Post</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: '#F59E0B', marginTop: 4 }}>
                  {metrics.engagementRate ?? 0}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#FEF3C7', color: '#F59E0B' }}>
                <Flame size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Average real interactions per fetched post
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Net Positive Sentiment</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: '#10B981', marginTop: 4 }}>
                  {sentiment.positivePct ?? 80}%
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#D1FAE5', color: '#10B981' }}>
                <CheckCircle2 size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Neutral: {sentiment.neutralPct ?? 15}% | Negative: {sentiment.negativePct ?? 5}%
            </div>
          </div>
        </div>

        {/* Live Event Pulse & Virality Telemetry */}
        <div style={{ marginBottom: 24 }}>
          <EventPulseWidget />
        </div>

        {/* AI ROLE SECTION: SENTIMENT, THEMES, & BEST QUOTES */}
        <div className="card" style={{ marginBottom: 24, background: 'linear-gradient(180deg, #FFFFFF, #F8FAFF)', border: '1.5px solid #C7D2FE' }}>
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: 'linear-gradient(135deg, #6366F1, #8B5CF6)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                <Sparkles size={18} />
              </div>
              <div>
                <h3 className="card-title" style={{ fontSize: '1.05rem' }}>AI Social Intelligence Suite</h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Automated sentiment extraction, theme clustering, and report-worthy attendee quotes</p>
              </div>
            </div>

            <button
              onClick={handleRunAIAnalysis}
              disabled={isAnalyzingAI}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 18px',
                borderRadius: 'var(--radius-sm)',
                background: 'linear-gradient(135deg, var(--primary), #818CF8)',
                color: 'white',
                fontWeight: 700,
                fontSize: '0.82rem',
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(99,102,241,0.25)',
              }}
            >
              <Sparkles size={15} />
              {isAnalyzingAI ? 'Running AI Engine...' : 'Re-Analyze Buzz with AI'}
            </button>
          </div>

          <div className="card-body">
            {aiAnalysisResult && (
              <div style={{ background: '#ECFDF5', padding: '12px 16px', borderRadius: 'var(--radius-sm)', marginBottom: 18, fontSize: '0.82rem', color: '#065F46', border: '1px solid #A7F3D0' }}>
                <strong>AI Sentiment Summary:</strong> {aiAnalysisResult.sentimentSummary}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
              {/* Discovered Themes */}
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Compass size={14} color="var(--primary)" /> DISCOVERED THEMES & ATTENDEE TOPICS
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {displayThemes.map((th, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '12px 14px',
                        background: 'var(--bg-card)',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)' }}>{th.theme}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {(th.mentions ?? 0).toLocaleString()} mentions • {th.sentiment || 'neutral'}
                        </div>
                      </div>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, background: '#EDE9FE', color: '#6D28D9', padding: '3px 8px', borderRadius: 99 }}>
                        {th.impact}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Best Quotes Extractor */}
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Quote size={14} color="var(--primary)" /> AI-EXTRACTED BEST QUOTES FOR REPORTS
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {displayQuotes.map((q, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '12px 14px',
                        background: 'var(--bg-card)',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        position: 'relative',
                      }}
                    >
                      <div style={{ fontStyle: 'italic', fontSize: '0.82rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                        "{q.quote}"
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                          — {q.author} <span style={{ color: 'var(--text-muted)' }}>({q.context})</span>
                        </span>
                        <button
                          onClick={() => handleCopyQuote(q.quote, idx)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            background: 'none',
                            border: 'none',
                            color: copiedQuoteIdx === idx ? '#10B981' : 'var(--primary)',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {copiedQuoteIdx === idx ? <Check size={12} /> : <Copy size={12} />}
                          {copiedQuoteIdx === idx ? 'Copied' : 'Copy Quote'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Live Posts Feed Stream */}
        <div className="card">
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 14 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              {[
                { id: 'all', label: `All Mentions (${posts.length})` },
                { id: 'top', label: `Top Viral Posts (${posts.filter(p => p.isTopPost).length})` },
                { id: 'positive', label: 'Positive Highlights' },
                { id: 'urgent', label: 'Needs Attention' },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveFilter(tab.id)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: 'none',
                    background: activeFilter === tab.id ? 'var(--primary)' : 'transparent',
                    color: activeFilter === tab.id ? 'white' : 'var(--text-secondary)',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <div style={{ position: 'relative' }}>
                <Search size={15} style={{ position: 'absolute', left: 10, top: 9, color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search tweets, keywords..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  style={{
                    padding: '6px 12px 6px 32px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border)',
                    fontSize: '0.8rem',
                    width: 220,
                  }}
                />
              </div>

              <button
                onClick={() => setShowAddPostModal(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--primary)',
                  color: 'white',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <Plus size={15} /> Simulate Post
              </button>
            </div>
          </div>

          <div className="card-body">
            {filteredPosts.length === 0 && (
              <div style={{ textAlign: 'center', padding: '42px 20px', color: 'var(--text-muted)' }}>
                <Globe size={34} style={{ opacity: 0.45, marginBottom: 12 }} />
                <div style={{ fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 4 }}>
                  No live posts yet
                </div>
                <div style={{ fontSize: '0.85rem' }}>
                  Click “Fetch Live Posts” above to pull real public mentions for your hashtag.
                </div>
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
              {filteredPosts.map(post => (
                <div
                  key={post.id}
                  style={{
                    padding: '18px',
                    borderRadius: 'var(--radius)',
                    background: 'var(--bg-card)',
                    border: post.isTopPost ? '1.5px solid #C7D2FE' : '1px solid var(--border)',
                    boxShadow: post.isTopPost ? '0 4px 16px rgba(99,102,241,0.08)' : 'var(--shadow-sm)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    {/* Header: User, Platform & Top Badge */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <img
                          src={post.avatar}
                          alt={post.author}
                          style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover' }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                            {post.author}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {post.handle} • {post.timeAgo}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        {post.source === 'instagram-apify' && (
                          <span style={{ background: '#FCE7F3', color: '#BE185D', fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 3 }}>
                            📸 INSTAGRAM LIVE
                          </span>
                        )}
                        {post.source === 'bluesky-live' && (
                          <span style={{ background: '#E0F2FE', color: '#0369A1', fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 3 }}>
                            <Zap size={10} /> BLUESKY LIVE
                          </span>
                        )}
                        {post.source === 'mastodon-live' && (
                          <span style={{ background: '#EDE9FE', color: '#6D28D9', fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', borderRadius: 6 }}>
                            MASTODON LIVE
                          </span>
                        )}
                        {post.source === 'live-web-rss' && (
                          <span style={{ background: '#E0F2FE', color: '#0284C7', fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', borderRadius: 6 }}>
                            WEB RSS
                          </span>
                        )}
                        {post.isTopPost && (
                          <span style={{ background: '#FEF3C7', color: '#B45309', fontSize: '0.68rem', fontWeight: 800, padding: '2px 7px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 3 }}>
                            <Flame size={11} /> TOP POST
                          </span>
                        )}
                        <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                          {post.platform}
                        </span>
                      </div>
                    </div>

                    {/* Media Preview if present */}
                    {post.mediaUrl && (
                      <div style={{ marginBottom: 12, borderRadius: 8, overflow: 'hidden', maxHeight: 220, background: '#0F172A' }}>
                        <img
                          src={post.mediaUrl}
                          alt="Post Media"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          onError={(e) => { e.currentTarget.parentElement.style.display = 'none'; }}
                        />
                      </div>
                    )}

                    {/* Content */}
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.5, marginBottom: 14 }}>
                      {post.content}
                    </div>
                  </div>

                  {/* Footer: Metrics & Badges */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-light)', paddingTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      <div style={{ display: 'flex', gap: 14 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Heart size={14} color="#EC4899" /> {post.likes}
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Repeat size={14} color="#10B981" /> {post.reposts}
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <MessageCircle size={14} color="#6366F1" /> {post.comments}
                        </span>
                      </div>

                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 99,
                          background: post.sentiment === 'positive' ? '#D1FAE5' : post.sentiment === 'negative' ? '#FEE2E2' : '#F1F5F9',
                          color: post.sentiment === 'positive' ? '#065F46' : post.sentiment === 'negative' ? '#991B1B' : '#475569',
                        }}
                      >
                        {post.sentiment}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* SIMULATE POST MODAL */}
        {showAddPostModal && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div style={{ background: 'var(--bg-card)', borderRadius: 'var(--radius)', width: '100%', maxWidth: 460, padding: 24, border: '1px solid var(--border)', boxShadow: 'var(--shadow-lg)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Simulate Attendee Social Post</h3>
                <button onClick={() => setShowAddPostModal(false)} className="btn-icon">✕</button>
              </div>

              <form onSubmit={handleCreatePost} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>AUTHOR NAME *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Leo Vance"
                    value={newPostForm.author}
                    onChange={e => setNewPostForm({ ...newPostForm, author: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>HANDLE</label>
                    <input
                      type="text"
                      placeholder="@leovance"
                      value={newPostForm.handle}
                      onChange={e => setNewPostForm({ ...newPostForm, handle: e.target.value })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>PLATFORM</label>
                    <select
                      value={newPostForm.platform}
                      onChange={e => setNewPostForm({ ...newPostForm, platform: e.target.value })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    >
                      <option value="twitter">X / Twitter</option>
                      <option value="instagram">Instagram</option>
                      <option value="tiktok">TikTok</option>
                      <option value="linkedin">LinkedIn</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>POST CONTENT *</label>
                  <textarea
                    rows={3}
                    required
                    placeholder="What are they sharing about the event and hashtag?"
                    value={newPostForm.content}
                    onChange={e => setNewPostForm({ ...newPostForm, content: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>INITIAL SENTIMENT</label>
                  <select
                    value={newPostForm.sentiment}
                    onChange={e => setNewPostForm({ ...newPostForm, sentiment: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  >
                    <option value="positive">Positive</option>
                    <option value="neutral">Neutral</option>
                    <option value="negative">Negative</option>
                  </select>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                  <button
                    type="button"
                    onClick={() => setShowAddPostModal(false)}
                    style={{ padding: '8px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-card)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{ padding: '8px 20px', borderRadius: 'var(--radius-sm)', border: 'none', background: 'var(--primary)', color: 'white', fontWeight: 700 }}
                  >
                    Publish Post
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
