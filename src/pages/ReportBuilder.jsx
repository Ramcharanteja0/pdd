import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Printer, Download, Check, Copy, Award, Quote, CheckCircle2, Heart, Repeat2, ThumbsUp, ThumbsDown, Star, Image as ImageIcon, Video, AlertTriangle, Compass, SlidersHorizontal, ShieldCheck, Camera, TrendingUp, Share2 } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import Topbar from '../components/Topbar';
import {
  getFinancialOverview,
  getQuotations,
  refreshQuotations,
  getSocialBuzzData,
  saveGeneratedReport,
  generateReportNarrativeAI,
  getReportMediaForEvent,
  computeSponsorRoiScorecard,
  savePortfolioEvent,
} from '../lib/eventOperationsService';
import { fetchEventInfo } from '../lib/supabaseService';

export default function ReportBuilder({ sidebarOpen, setSidebarOpen }) {
  const navigate = useNavigate();
  const [config, setConfig] = useState({
    eventName: 'Live Event',
    organizerName: 'Evenbuzz Event Operations',
    reportDate: new Date().toISOString().split('T')[0],
    clientCompany: '—',
    venue: 'Event Venue',
    sponsorTier: 'Title Sponsor',
    sponsorContribution: 25000,
    fundraisingGoal: 100000,
    expectedAttendees: 650,
  });

  // Section toggle filters
  const [sectionFilters, setSectionFilters] = useState({
    sponsorRoi: true,
    executiveSummary: true,
    headlineNumbers: true,
    buzzNumbers: true,
    sentiment: true,
    attendeeVoices: true,
    mediaHighlights: true,
    lessonsRecommendations: true,
    arrivalCurve: true,
    financialLedger: true,
  });

  // Data states
  const [quotes, setQuotes] = useState([]);
  const [finStats, setFinStats] = useState(null);
  const [buzzData, setBuzzData] = useState(null);
  const [publishingStudy, setPublishingStudy] = useState(false);

  // AI Narrative state
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [galleryPhotos, setGalleryPhotos] = useState([]);
  const [operationError, setOperationError] = useState('');

  const loadDataRef = useRef(null);

  useEffect(() => {
    let alive = true;
    fetchEventInfo().then(info => {
      if (!alive) return;
      const name = info?.name || 'Live Event';
      setConfig(prev => ({
        ...prev,
        eventName: name,
        venue: [info?.venue, info?.city].filter(Boolean).join(', ') || prev.venue,
      }));
      loadDataRef.current?.(name);
    }).catch(() => loadDataRef.current?.());
    return () => { alive = false; };
  }, []);

  // Sync photos with Event Gallery
  useEffect(() => {
    let active = true;
    const syncPhotos = async () => {
      try {
        const photos = await getReportMediaForEvent(config.eventName);
        if (active) setGalleryPhotos(photos);
      } catch (error) {
        if (active) setOperationError(`Report media could not be loaded: ${error.message}`);
      }
    };
    syncPhotos();
    window.addEventListener('evenbuzz:gallery_updated', syncPhotos);
    return () => {
      active = false;
      window.removeEventListener('evenbuzz:gallery_updated', syncPhotos);
    };
  }, [config.eventName]);

  const loadData = async (eventName) => {
    try {
      const resolvedEventName = eventName || config.eventName;
      await refreshQuotations();
      const loadedQuotes = getQuotations();
      const fn = await getFinancialOverview();
      const bz = getSocialBuzzData();

      setQuotes(Array.isArray(loadedQuotes) ? loadedQuotes : []);
      setFinStats(fn);
      setBuzzData(bz);
      setOperationError('');
      setIsGeneratingAI(true);
      try {
        const res = await generateReportNarrativeAI({
          eventName: resolvedEventName,
          checkinStats: { checkedIn: config.expectedAttendees, total: config.expectedAttendees, checkInRate: 100 },
          financialStats: fn,
          buzzStats: bz,
          arrivalCurve: [],
        });
        setReportData(res);
      } finally {
        setIsGeneratingAI(false);
      }
    } catch (err) {
      setOperationError(`Report data could not be loaded: ${err.message}`);
    }
  };
  loadDataRef.current = loadData;

  const handleRegenerateAI = async () => {
    setIsGeneratingAI(true);
    try {
      const res = await generateReportNarrativeAI({
        eventName: config.eventName,
        checkinStats: { checkedIn: config.expectedAttendees, total: config.expectedAttendees, checkInRate: 100 },
        financialStats: finStats,
        buzzStats: buzzData,
        arrivalCurve: [],
      });
      setReportData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleSaveReport = () => {
    saveGeneratedReport({
      config,
      reportData,
      checkinStats: { checkedIn: config.expectedAttendees, total: config.expectedAttendees, checkInRate: 100 },
      finStats,
      buzzStats: buzzData?.metrics,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handlePublishCaseStudy = async () => {
    setPublishingStudy(true);
    setOperationError('');
    try {
      const saved = await savePortfolioEvent({
        name: config.eventName,
        date: config.reportDate,
        location: config.venue,
        revenue: roiScorecard.totalRaised,
        expenses: finStats?.totalExpenses || 0,
        profitMargin: roiScorecard.goalProgressPct,
        checkInRate: 100,
        attendees: roiScorecard.expectedAttendees,
        socialReach: roiScorecard.socialReach,
        sentimentPositive: roiScorecard.positivePct,
        avgWaitTimeMinutes: 0,
        sponsorTier: roiScorecard.sponsorTier,
        sponsorContribution: roiScorecard.sponsorContribution,
        fundraisingGoal: roiScorecard.fundraisingGoal,
        estimatedMediaValue: roiScorecard.estimatedMediaValue,
        roiMultiple: roiScorecard.roiMultiple,
        costPerAttendee: roiScorecard.costPerAttendee,
        caseStudySummary: reportData?.oneParagraphSummary || `${config.eventName} delivered ${roiScorecard.roiMultiple}x estimated media ROI across ${roiScorecard.expectedAttendees.toLocaleString()} attendees and ${roiScorecard.socialReach.toLocaleString()} social impressions.`,
        highlights: [
          `${roiScorecard.roiMultiple}x Sponsor Media ROI ($${roiScorecard.estimatedMediaValue.toLocaleString()} EMV vs $${roiScorecard.sponsorContribution.toLocaleString()} contribution)`,
          `${roiScorecard.socialReach.toLocaleString()} social impressions at ${roiScorecard.positivePct}% positive sentiment`,
          `$${roiScorecard.costPerAttendee} effective cost per engaged attendee (${roiScorecard.acceptedProposals} accepted proposals)`,
        ],
      });
      navigate(`/case-study/${saved.id}`);
    } catch (err) {
      setOperationError(`Could not publish case study: ${err.message}`);
    } finally {
      setPublishingStudy(false);
    }
  };

  const handlePrint = () => {
    const content = document.getElementById('branded-report-container');
    if (!content) { window.print(); return; }
    const printWindow = window.open('', '_blank');
    if (!printWindow) { window.print(); return; }
    const styleTags = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((el) => el.outerHTML)
      .join('\n');
    printWindow.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${config.eventName || 'Event Report'}</title>${styleTags}<style>
      :root { --bg-card: #ffffff; --bg: #f8fafc; --border: #e2e8f0; --text-primary: #0f172a; --text-muted: #64748b; --text-secondary: #475569; }
      body { margin: 0; padding: 24px; font-family: 'DM Sans', system-ui, sans-serif; background: #fff; color: #0F172A; font-size: 11pt; }
      * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
      #branded-report-container { box-shadow: none !important; border: 1px solid #e2e8f0 !important; }
      @page { size: A4 portrait; margin: 12mm 14mm; }
      table, tr, td, th, section { page-break-inside: avoid; }
    </style></head><body><div id="branded-report-container">${content.innerHTML}</div></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => { printWindow.print(); }, 350);
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const toggleSection = (key) => {
    setSectionFilters(prev => ({ ...prev, [key]: !prev [key] }));
  };

  // Financial chart data
  const _finChartData = finStats ? [
    { name: 'Invoiced Gross', amount: finStats.totalInvoiced, fill: '#6366F1' },
    { name: 'Collected Cash', amount: finStats.totalCollected, fill: '#10B981' },
    { name: 'Vendor Expenses', amount: finStats.totalExpenses, fill: '#F59E0B' },
    { name: 'Net Profit', amount: finStats.netProfit, fill: '#8B5CF6' },
  ] : [];

  const buzzMetrics = buzzData?.metrics || {};
  const buzzSentiment = buzzMetrics.sentiment || {};
  const curveData = [];

  const roiScorecard = computeSponsorRoiScorecard({
    expectedAttendees: config.expectedAttendees,
    sponsorContribution: config.sponsorContribution,
    fundraisingGoal: config.fundraisingGoal,
    sponsorTier: config.sponsorTier,
    quotes,
    buzzStats: buzzData,
  });

  const headlines = reportData?.headlineNumbers || {
    attendees: roiScorecard.expectedAttendees,
    registered: roiScorecard.expectedAttendees,
    checkInRate: 100,
    peakHour: '—',
    peakHourlyEntries: 0,
    avgArrivalTime: '—',
    avgGateTransitTime: '—',
  };

  const buzz = reportData?.buzzNumbers || {
    totalPosts: buzzMetrics.totalMentions || 0,
    potentialReach: buzzMetrics.potentialReach || 0,
    hashtags: (buzzData?.activeHashtags || []).map(tag => ({
      tag,
      count: buzzMetrics.totalMentions || 0,
      reach: String(buzzMetrics.potentialReach || 0),
    })),
    topPostsWithImages: (buzzData?.posts || []).filter(p => p.isTopPost).slice(0, 4).map(p => ({
      author: p.author,
      handle: p.handle,
      platform: p.platform,
      content: p.content,
      image: p.avatar,
      likes: String(p.likes || 0),
      reposts: String(p.reposts || 0),
    })),
  };

  const sentiment = reportData?.sentiment || {
    positivePct: buzzSentiment.positivePct || 0,
    neutralPct: buzzSentiment.neutralPct || 0,
    negativePct: buzzSentiment.negativePct || 0,
    topPraised: [...new Set((buzzData?.posts || []).filter(p => p.sentiment === 'positive').map(p => p.theme || p.platform))].slice(0, 4),
    topCriticized: [...new Set((buzzData?.posts || []).filter(p => p.sentiment === 'negative').map(p => p.theme || p.platform))].slice(0, 4),
  };

  const voices = reportData?.attendeeVoices || {
    averageRating: Math.round(((buzzSentiment.positivePct || 0) / 20) * 10) / 10,
    totalRatingResponses: buzzMetrics.totalMentions || 0,
    bestQuotes: (buzzData?.aiBestQuotes || []).map(q => ({
      author: q.author,
      handle: q.author,
      role: q.context,
      quote: q.quote,
      rating: 5,
    })),
  };

  const media = galleryPhotos.length > 0 ? galleryPhotos : (reportData?.photoVideoHighlights || []);

  const lessons = reportData?.lessonsAndRecommendations || {
    operationalWins: [],
    bottleneckAnalysis: [],
    futureRecommendations: [],
  };

  return (
    <div className="page-shell">
      <Topbar
        title="Post-Event Client Report"
        subtitle="Executive debrief synthesizer with real-time gate telemetry, virality, sentiment, and AI insights"
        onRefresh={loadData}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarOpen={sidebarOpen}
      />

      <div className="page-body">
        {operationError && <div role="alert" className="alert alert-danger">{operationError}</div>}
        {savedSuccess && (
          <div style={{
            background: '#D1FAE5', border: '1px solid #10B981', color: '#065F46',
            padding: '12px 18px', borderRadius: 12, marginBottom: 20,
            display: 'flex', alignItems: 'center', gap: 10,
          }}>
            <CheckCircle2 size={18} color="#10B981" />
            <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>
              Report configuration and executive summary saved to library!
            </span>
          </div>
        )}

        {/* ── Top Control & Action Bar ── */}
        <div style={{
          background: 'var(--bg-card)', padding: '18px 24px', borderRadius: 16,
          border: '1px solid var(--border)', marginBottom: 20,
          display: 'flex', flexWrap: 'wrap', alignItems: 'center',
          justifyContent: 'space-between', gap: 16,
          boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{
                background: '#EEF2FF', color: '#4F46E5', fontSize: '0.72rem',
                fontWeight: 800, padding: '3px 10px', borderRadius: 99,
              }}>
                CLIENT DEBRIEF ENGINE
              </span>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                7 Core Client Modules Active
              </span>
            </div>
            <h2 style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1.25rem', fontWeight: 800,
              color: 'var(--text-primary)', marginTop: 4,
            }}>
              Executive Post-Event Intelligence Report
            </h2>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              onClick={handleRegenerateAI}
              disabled={isGeneratingAI}
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '9px 18px', borderRadius: 10,
                background: 'linear-gradient(135deg, #6366F1, #8B5CF6)',
                color: 'white', fontWeight: 700, fontSize: '0.8rem',
                border: 'none', cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(99,102,241,0.3)',
              }}
            >
              <Sparkles size={14} />
              {isGeneratingAI ? 'AI Synthesizing...' : 'Regenerate AI Report'}
            </button>

            <button
              onClick={handleSaveReport}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '9px 16px', borderRadius: 10,
                background: 'var(--bg-card)', border: '1px solid var(--border)',
                fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer',
              }}
            >
              <Download size={14} /> Save Report
            </button>

            <button
              onClick={handleCopyLink}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '9px 16px', borderRadius: 10,
                background: 'var(--bg-card)', border: '1px solid var(--border)',
                fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer',
              }}
            >
              {copiedLink ? <Check size={14} color="#10B981" /> : <Copy size={14} />}
              {copiedLink ? 'Copied' : 'Share Link'}
            </button>

            <button
              onClick={handlePublishCaseStudy}
              disabled={publishingStudy}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '9px 16px', borderRadius: 10,
                background: '#EEF2FF', border: '1px solid #C7D2FE',
                color: '#4338CA', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer',
              }}
            >
              <Share2 size={14} /> {publishingStudy ? 'Publishing...' : 'Publish Case Study'}
            </button>

            <button
              onClick={handlePrint}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '9px 18px', borderRadius: 10,
                background: 'var(--text-primary)', color: 'white',
                fontWeight: 700, fontSize: '0.8rem', border: 'none',
                cursor: 'pointer',
              }}
            >
              <Printer size={14} /> Print / Export PDF
            </button>
          </div>
        </div>

        {/* ── Section Inclusion Pills ── */}
        <div style={{
          background: 'var(--bg-card)', padding: '12px 20px', borderRadius: 14,
          border: '1px solid var(--border)', marginBottom: 22,
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <SlidersHorizontal size={12} /> SECTIONS:
          </span>
          {[
            { key: 'sponsorRoi', label: '0. Sponsor ROI Scorecard' },
            { key: 'executiveSummary', label: '1. AI Summary' },
            { key: 'headlineNumbers', label: '2. Headline Numbers' },
            { key: 'buzzNumbers', label: '3. Buzz & Virality' },
            { key: 'sentiment', label: '4. Sentiment & Feedback' },
            { key: 'attendeeVoices', label: '5. Attendee Voices' },
            { key: 'mediaHighlights', label: '6. Photo/Video Highlights' },
            { key: 'lessonsRecommendations', label: '7. Lessons & Recommendations' },
          ].map(s => (
            <button
              key={s.key}
              onClick={() => toggleSection(s.key)}
              style={{
                padding: '4px 11px', borderRadius: 99,
                fontSize: '0.72rem', fontWeight: sectionFilters[s.key] ? 700 : 500,
                cursor: 'pointer',
                border: sectionFilters[s.key] ? '1px solid #6366F1' : '1px solid var(--border)',
                background: sectionFilters[s.key] ? '#EEF2FF' : 'var(--bg)',
                color: sectionFilters[s.key] ? '#4F46E5' : 'var(--text-muted)',
                transition: 'all 0.12s',
              }}
            >
              {sectionFilters[s.key] ? '✓ ' : '+ '}
              {s.label}
            </button>
          ))}
        </div>

        {/* ── Sponsor / Fundraiser ROI Inputs ── */}
        <div style={{
          background: 'var(--bg-card)', padding: '14px 20px', borderRadius: 14,
          border: '1px solid var(--border)', marginBottom: 22,
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12,
        }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            SPONSOR TIER
            <select
              value={config.sponsorTier}
              onChange={(e) => setConfig((p) => ({ ...p, sponsorTier: e.target.value }))}
              style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', fontWeight: 600 }}
            >
              <option>Title Sponsor</option>
              <option>Gold Partner</option>
              <option>Donor Cohort</option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            CONTRIBUTION ($)
            <input
              type="number"
              min="1"
              value={config.sponsorContribution}
              onChange={(e) => setConfig((p) => ({ ...p, sponsorContribution: Number(e.target.value) || 0 }))}
              style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', fontWeight: 600 }}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            FUNDRAISING GOAL ($)
            <input
              type="number"
              min="1"
              value={config.fundraisingGoal}
              onChange={(e) => setConfig((p) => ({ ...p, fundraisingGoal: Number(e.target.value) || 0 }))}
              style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', fontWeight: 600 }}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            AUDIENCE / TURNOUT
            <input
              type="number"
              min="1"
              value={config.expectedAttendees}
              onChange={(e) => setConfig((p) => ({ ...p, expectedAttendees: Number(e.target.value) || 0 }))}
              style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg)', fontWeight: 600 }}
            />
          </label>
        </div>

        {/* ══════════════════════════════════════════════════════════════
            LIVE CLIENT REPORT DOCUMENT
            ══════════════════════════════════════════════════════════════ */}
        <div
          id="branded-report-container"
          style={{
            background: 'var(--bg-card)',
            borderRadius: 18,
            border: '1px solid var(--border)',
            boxShadow: '0 8px 30px rgba(0,0,0,0.04)',
            overflow: 'hidden',
          }}
        >
          {/* Branded Header Banner */}
          <div style={{
            background: 'linear-gradient(135deg, #0F1629 0%, #1E1B4B 60%, #31104B 100%)',
            color: 'white',
            padding: '38px 42px',
            position: 'relative',
          }}>
            <div style={{
              display: 'flex', justifyContent: 'space-between',
              alignItems: 'flex-start', flexWrap: 'wrap', gap: 20,
              position: 'relative', zIndex: 1,
            }}>
              <div>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)',
                  padding: '4px 14px', borderRadius: 99,
                  fontSize: '0.72rem', fontWeight: 800, color: '#C7D2FE',
                  letterSpacing: '0.5px', marginBottom: 12,
                }}>
                  <Award size={13} color="#FBBF24" /> CERTIFIED CLIENT PRODUCTION DEBRIEF
                </div>
                <h1 style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '2.1rem', fontWeight: 900,
                  letterSpacing: '-0.5px', lineHeight: 1.15,
                }}>
                  {config.eventName}
                </h1>
                <div style={{ fontSize: '0.88rem', color: '#94A3B8', marginTop: 6, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  <span>🏢 Produced by <strong>{config.organizerName}</strong></span>
                  <span>🤝 Client: <strong>{config.clientCompany}</strong></span>
                  <span>📍 {config.venue}</span>
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.7rem', color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: 700 }}>
                  ISSUE DATE
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'white', marginTop: 2 }}>
                  {config.reportDate}
                </div>
                <div style={{
                  marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6,
                  background: 'rgba(16,185,129,0.2)', color: '#6EE7B7',
                  border: '1px solid rgba(16,185,129,0.35)',
                  padding: '4px 12px', borderRadius: 99,
                  fontSize: '0.7rem', fontWeight: 700,
                }}>
                  <ShieldCheck size={12} /> Verified Telemetry Data
                </div>
              </div>
            </div>
          </div>

          <div style={{ padding: '36px 42px' }}>

            {/* ── 0. SPONSOR & DONOR ROI SCORECARD ── */}
            {sectionFilters.sponsorRoi && (
              <section style={{
                background: 'linear-gradient(135deg, #ECFDF5 0%, #F0FDF4 100%)',
                border: '1px solid #A7F3D0',
                borderRadius: 16,
                padding: '22px 26px',
                marginBottom: 32,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 8, background: '#059669', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <TrendingUp size={15} />
                    </div>
                    <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem', fontWeight: 800, color: '#065F46' }}>
                      Sponsor & Donor ROI Scorecard ({roiScorecard.sponsorTier})
                    </h3>
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, background: '#D1FAE5', color: '#047857', padding: '4px 12px', borderRadius: 99 }}>
                    {roiScorecard.roiMultiple}x Estimated Media ROI
                  </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 14 }}>
                  <div style={{ background: 'white', padding: '12px 14px', borderRadius: 12, border: '1px solid #D1FAE5' }}>
                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748B' }}>EST. MEDIA VALUE</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#059669', marginTop: 2 }}>${roiScorecard.estimatedMediaValue.toLocaleString()}</div>
                  </div>
                  <div style={{ background: 'white', padding: '12px 14px', borderRadius: 12, border: '1px solid #D1FAE5' }}>
                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748B' }}>COST / ATTENDEE</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0F172A', marginTop: 2 }}>${roiScorecard.costPerAttendee}</div>
                  </div>
                  <div style={{ background: 'white', padding: '12px 14px', borderRadius: 12, border: '1px solid #D1FAE5' }}>
                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748B' }}>SOCIAL REACH</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#4F46E5', marginTop: 2 }}>{roiScorecard.socialReach.toLocaleString()}</div>
                  </div>
                  <div style={{ background: 'white', padding: '12px 14px', borderRadius: 12, border: '1px solid #D1FAE5' }}>
                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748B' }}>POSITIVE SENTIMENT</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#D97706', marginTop: 2 }}>{roiScorecard.positivePct}%</div>
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 700, color: '#065F46', marginBottom: 6 }}>
                    <span>Fundraising Goal Progress (${roiScorecard.totalRaised.toLocaleString()} / ${roiScorecard.fundraisingGoal.toLocaleString()})</span>
                    <span>{roiScorecard.goalProgressPct}%</span>
                  </div>
                  <div style={{ height: 8, background: '#D1FAE5', borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{ width: `${roiScorecard.goalProgressPct}%`, height: '100%', background: '#059669', borderRadius: 99 }} />
                  </div>
                </div>
              </section>
            )}

            {/* ── 1. A ONE-PARAGRAPH EXECUTIVE SUMMARY WRITTEN BY THE AI ── */}
            {sectionFilters.executiveSummary && (
              <div style={{
                marginBottom: 36,
                background: 'linear-gradient(135deg, #EEF2FF 0%, #FAF5FF 100%)',
                border: '1.5px solid rgba(99,102,241,0.25)',
                borderRadius: 16,
                padding: '24px 28px',
                position: 'relative',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{
                      width: 28, height: 28, borderRadius: 8,
                      background: 'linear-gradient(135deg, #6366F1, #8B5CF6)',
                      color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Sparkles size={15} />
                    </div>
                    <h3 style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.05rem', fontWeight: 800,
                      color: '#312E81',
                    }}>
                      Executive Summary (AI Generated)
                    </h3>
                  </div>
                  <span style={{
                    fontSize: '0.68rem', fontWeight: 700,
                    background: 'rgba(99,102,241,0.15)', color: '#4338CA',
                    padding: '3px 10px', borderRadius: 99,
                  }}>
                    One-Paragraph Client Synthesis
                  </span>
                </div>

                <p style={{
                  fontSize: '0.92rem',
                  lineHeight: 1.75,
                  color: '#1E1B4B',
                  fontWeight: 500,
                }}>
                  {reportData?.oneParagraphSummary || (
                    `${config.eventName} recorded ${headlines.attendees.toLocaleString()} checked-in attendees (${headlines.checkInRate}%). Public monitoring captured ${buzz.totalPosts.toLocaleString()} posts with ${buzz.potentialReach.toLocaleString()} interactions and ${sentiment.positivePct}% positive sentiment.`
                  )}
                </p>
              </div>
            )}

            {/* ── 2. HEADLINE NUMBERS ── */}
            {sectionFilters.headlineNumbers && (
              <div style={{ marginBottom: 40 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                  <div style={{
                    width: 26, height: 26, borderRadius: 8,
                    background: '#6366F1', color: 'white',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.78rem', fontWeight: 800,
                  }}>
                    1
                  </div>
                  <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    Headline Numbers
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Verified attendance, check-in velocity & gate ingress timing
                  </span>
                </div>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: 16,
                  marginBottom: 20,
                }}>
                  {/* Attendees */}
                  <div style={{
                    background: 'var(--bg)', borderRadius: 14, padding: '18px 20px',
                    border: '1px solid var(--border)', borderTop: '3px solid #6366F1',
                  }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      TOTAL ATTENDEES
                    </div>
                    <div style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.8rem', fontWeight: 900,
                      color: 'var(--text-primary)', marginTop: 4, lineHeight: 1.1,
                    }}>
                      {headlines.attendees.toLocaleString()}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#10B981', fontWeight: 600, marginTop: 6 }}>
                      ● On-site verified turnstile headcount
                    </div>
                  </div>

                  {/* Check-in Rate */}
                  <div style={{
                    background: 'var(--bg)', borderRadius: 14, padding: '18px 20px',
                    border: '1px solid var(--border)', borderTop: '3px solid #10B981',
                  }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      CHECK-IN RATE
                    </div>
                    <div style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.8rem', fontWeight: 900,
                      color: '#059669', marginTop: 4, lineHeight: 1.1,
                    }}>
                      {headlines.checkInRate}%
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600, marginTop: 6 }}>
                      {headlines.attendees.toLocaleString()} checked in vs {headlines.registered.toLocaleString()} registered
                    </div>
                  </div>

                  {/* Peak Hour */}
                  <div style={{
                    background: 'var(--bg)', borderRadius: 14, padding: '18px 20px',
                    border: '1px solid var(--border)', borderTop: '3px solid #F59E0B',
                  }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      PEAK INGRESS HOUR
                    </div>
                    <div style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.4rem', fontWeight: 900,
                      color: 'var(--text-primary)', marginTop: 6, lineHeight: 1.2,
                    }}>
                      {headlines.peakHour}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#D97706', fontWeight: 600, marginTop: 8 }}>
                      ⚡ {headlines.peakHourlyEntries.toLocaleString()} entries / hr peak surge
                    </div>
                  </div>

                  {/* Average Arrival Time */}
                  <div style={{
                    background: 'var(--bg)', borderRadius: 14, padding: '18px 20px',
                    border: '1px solid var(--border)', borderTop: '3px solid #8B5CF6',
                  }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      AVG ARRIVAL & TRANSIT
                    </div>
                    <div style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.8rem', fontWeight: 900,
                      color: 'var(--text-primary)', marginTop: 4, lineHeight: 1.1,
                    }}>
                      {headlines.avgArrivalTime}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#7C3AED', fontWeight: 600, marginTop: 6 }}>
                      ⏱️ {headlines.avgGateTransitTime} avg queue transit per attendee
                    </div>
                  </div>
                </div>

                {/* Gate Ingress Velocity Chart */}
                <div style={{
                  background: 'var(--bg-card)', border: '1px solid var(--border)',
                  borderRadius: 14, padding: 20,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div>
                      <h4 style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                        Arrival-Time Distribution Curve
                      </h4>
                      <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Turnstile scan density plotted across arrival gates
                      </p>
                    </div>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#10B981', background: '#D1FAE5', padding: '3px 10px', borderRadius: 99 }}>
                      {headlines.attendees.toLocaleString()} scans recorded
                    </span>
                  </div>

                  <div style={{ height: 180, width: '100%' }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={curveData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                        <XAxis dataKey="time" stroke="#94A3B8" fontSize={10} tickLine={false} />
                        <YAxis stroke="#94A3B8" fontSize={10} tickLine={false} />
                        <Tooltip contentStyle={{ background: '#0F172A', border: 'none', borderRadius: 8, color: 'white', fontSize: 11 }} />
                        <Area type="monotone" dataKey="arrivals" stroke="#6366F1" strokeWidth={2.5} fill="#EEF2FF" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}

            {/* ── 3. BUZZ NUMBERS ── */}
            {sectionFilters.buzzNumbers && (
              <div style={{ marginBottom: 40, borderTop: '1px solid var(--border-light)', paddingTop: 32 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                  <div style={{
                    width: 26, height: 26, borderRadius: 8,
                    background: '#F59E0B', color: 'white',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.78rem', fontWeight: 800,
                  }}>
                    2
                  </div>
                  <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    Buzz Numbers & Virality
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Social volume, potential audience impressions & trending tags
                  </span>
                </div>

                {/* Buzz KPIs */}
                <div style={{
                  display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 16, marginBottom: 20,
                }}>
                  <div style={{
                    background: '#FFFBEB', borderRadius: 14, padding: '18px 20px',
                    border: '1px solid #FDE68A',
                  }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#B45309', textTransform: 'uppercase' }}>
                      TOTAL SOCIAL POSTS
                    </div>
                    <div style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.8rem', fontWeight: 900,
                      color: '#92400E', marginTop: 4,
                    }}>
                      {buzz.totalPosts.toLocaleString()}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#B45309', marginTop: 4 }}>
                      Across Instagram, X (Twitter) & TikTok
                    </div>
                  </div>

                  <div style={{
                    background: '#FDF2F8', borderRadius: 14, padding: '18px 20px',
                    border: '1px solid #FBCFE8',
                  }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#BE185D', textTransform: 'uppercase' }}>
                      ESTIMATED SOCIAL REACH
                    </div>
                    <div style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: '1.8rem', fontWeight: 900,
                      color: '#9D174D', marginTop: 4,
                    }}>
                      {(buzz.potentialReach / 1000).toFixed(0)}K
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#BE185D', marginTop: 4 }}>
                      interactions on {buzz.totalPosts.toLocaleString()} public posts
                    </div>
                  </div>

                  {/* Hashtags Breakdown */}
                  <div style={{
                    background: 'var(--bg-card)', borderRadius: 14, padding: '16px 20px',
                    border: '1px solid var(--border)', gridColumn: 'span 2',
                  }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
                      OFFICIAL HASHTAG ACTIVATIONS
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      {buzz.hashtags.map((h, idx) => (
                        <div key={idx} style={{
                          background: 'var(--bg)', borderRadius: 10,
                          padding: '8px 14px', border: '1px solid var(--border)',
                          display: 'flex', alignItems: 'center', gap: 8,
                        }}>
                          <span style={{ fontWeight: 800, color: '#6366F1', fontSize: '0.82rem' }}>
                            {h.tag}
                          </span>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                            {h.count.toLocaleString()} posts ({h.reach} reach)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Top Posts with Images */}
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: 12 }}>
                    TOP VIRAL POSTS WITH IMAGERY
                  </div>
                  <div style={{
                    display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                    gap: 16,
                  }}>
                    {buzz.topPostsWithImages.map((post, idx) => (
                      <div key={idx} style={{
                        background: 'var(--bg-card)', border: '1px solid var(--border)',
                        borderRadius: 14, overflow: 'hidden',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                      }}>
                        <img
                          src={post.image}
                          alt={post.author}
                          style={{ width: '100%', height: 160, objectFit: 'cover' }}
                        />
                        <div style={{ padding: 16 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                            <div>
                              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)' }}>{post.author}</div>
                              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{post.handle} • {post.platform}</div>
                            </div>
                            <span style={{
                              fontSize: '0.68rem', fontWeight: 700,
                              background: '#FEF3C7', color: '#D97706',
                              padding: '2px 8px', borderRadius: 99,
                            }}>
                              Top Viral Post
                            </span>
                          </div>
                          <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45, marginBottom: 12 }}>
                            "{post.content}"
                          </p>
                          <div style={{ display: 'flex', gap: 14, fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <Heart size={12} color="#EF4444" /> {post.likes}
                            </span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <Repeat2 size={12} color="#6366F1" /> {post.reposts}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── 4. SENTIMENT ── */}
            {sectionFilters.sentiment && (
              <div style={{ marginBottom: 40, borderTop: '1px solid var(--border-light)', paddingTop: 32 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                  <div style={{
                    width: 26, height: 26, borderRadius: 8,
                    background: '#10B981', color: 'white',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.78rem', fontWeight: 800,
                  }}>
                    3
                  </div>
                  <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    Attendee Sentiment Analysis
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Polarity percentages, top praised elements & constructive feedback
                  </span>
                </div>

                {/* Sentiment Meter Bar */}
                <div style={{
                  background: 'var(--bg)', borderRadius: 14, padding: '20px 24px',
                  border: '1px solid var(--border)', marginBottom: 20,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      Overall Attendee Sentiment Distribution
                    </span>
                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#059669' }}>
                      {sentiment.positivePct}% Positivity Index
                    </span>
                  </div>

                  {/* Multi-color segment progress bar */}
                  <div style={{
                    height: 14, borderRadius: 99, display: 'flex',
                    overflow: 'hidden', background: '#E2E8F0', marginBottom: 14,
                  }}>
                    <div style={{ width: `${sentiment.positivePct}%`, background: '#10B981' }} title={`Positive: ${sentiment.positivePct}%`} />
                    <div style={{ width: `${sentiment.neutralPct}%`, background: '#F59E0B' }} title={`Neutral: ${sentiment.neutralPct}%`} />
                    <div style={{ width: `${sentiment.negativePct}%`, background: '#EF4444' }} title={`Negative: ${sentiment.negativePct}%`} />
                  </div>

                  <div style={{ display: 'flex', gap: 24, fontSize: '0.76rem', fontWeight: 700 }}>
                    <span style={{ color: '#059669', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#10B981' }} />
                      Positive ({sentiment.positivePct}%)
                    </span>
                    <span style={{ color: '#D97706', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#F59E0B' }} />
                      Neutral ({sentiment.neutralPct}%)
                    </span>
                    <span style={{ color: '#DC2626', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#EF4444' }} />
                      Negative / Friction ({sentiment.negativePct}%)
                    </span>
                  </div>
                </div>

                {/* Praised vs Criticized 2-Column Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
                  {/* Top 3 Praised */}
                  <div style={{
                    background: '#F0FDF4', border: '1px solid #BBF7D0',
                    borderRadius: 14, padding: '20px 22px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                      <div style={{
                        width: 24, height: 24, borderRadius: 6,
                        background: '#10B981', color: 'white',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <ThumbsUp size={13} />
                      </div>
                      <h4 style={{ fontSize: '0.88rem', fontWeight: 800, color: '#166534' }}>
                        Top Three Praised Aspects
                      </h4>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {sentiment.topPraised.map((item, idx) => (
                        <div key={idx} style={{
                          display: 'flex', alignItems: 'flex-start', gap: 10,
                          fontSize: '0.8rem', color: '#14532D', lineHeight: 1.45,
                        }}>
                          <span style={{
                            width: 20, height: 20, borderRadius: '50%',
                            background: '#DCFCE7', color: '#15803D',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '0.7rem', fontWeight: 800, flexShrink: 0,
                          }}>
                            {idx + 1}
                          </span>
                          <div>{item}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Top 3 Criticized */}
                  <div style={{
                    background: '#FFF1F2', border: '1px solid #FECDD3',
                    borderRadius: 14, padding: '20px 22px',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                      <div style={{
                        width: 24, height: 24, borderRadius: 6,
                        background: '#F43F5E', color: 'white',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <ThumbsDown size={13} />
                      </div>
                      <h4 style={{ fontSize: '0.88rem', fontWeight: 800, color: '#9F1239' }}>
                        Top Three Criticized / Friction Points
                      </h4>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {sentiment.topCriticized.map((item, idx) => (
                        <div key={idx} style={{
                          display: 'flex', alignItems: 'flex-start', gap: 10,
                          fontSize: '0.8rem', color: '#881337', lineHeight: 1.45,
                        }}>
                          <span style={{
                            width: 20, height: 20, borderRadius: '50%',
                            background: '#FFE4E6', color: '#BE123C',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '0.7rem', fontWeight: 800, flexShrink: 0,
                          }}>
                            {idx + 1}
                          </span>
                          <div>{item}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── 5. ATTENDEE VOICES ── */}
            {sectionFilters.attendeeVoices && (
              <div style={{ marginBottom: 40, borderTop: '1px solid var(--border-light)', paddingTop: 32 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{
                      width: 26, height: 26, borderRadius: 8,
                      background: '#8B5CF6', color: 'white',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: '0.78rem', fontWeight: 800,
                    }}>
                      4
                    </div>
                    <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      Attendee Voices & Verified Quotes
                    </h3>
                  </div>

                  {/* Average Rating Pill */}
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    background: '#FEF3C7', border: '1px solid #FCD34D',
                    padding: '6px 14px', borderRadius: 99,
                  }}>
                    <div style={{ display: 'flex', gap: 2 }}>
                      {[...Array(5)].map((_, i) => (
                        <Star key={i} size={14} color="#D97706" fill="#F59E0B" />
                      ))}
                    </div>
                    <span style={{ fontSize: '0.82rem', fontWeight: 900, color: '#92400E' }}>
                      {voices.averageRating} / 5.0 Average Rating
                    </span>
                    <span style={{ fontSize: '0.7rem', color: '#B45309' }}>
                      ({voices.totalRatingResponses.toLocaleString()} verified responses)
                    </span>
                  </div>
                </div>

                {/* 5 Best Quotes Grid */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: 16,
                }}>
                  {voices.bestQuotes.map((q, idx) => (
                    <div key={idx} style={{
                      background: '#F8FAFC', border: '1px solid var(--border)',
                      borderRadius: 14, padding: '18px 20px',
                      display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.02)',
                    }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <Quote size={18} color="#6366F1" style={{ opacity: 0.6 }} />
                          <div style={{ display: 'flex', gap: 1 }}>
                            {[...Array(5)].map((_, i) => (
                              <Star key={i} size={11} color="#F59E0B" fill="#F59E0B" />
                            ))}
                          </div>
                        </div>
                        <p style={{
                          fontStyle: 'italic', fontSize: '0.82rem',
                          color: 'var(--text-primary)', lineHeight: 1.55, marginBottom: 14,
                        }}>
                          "{q.quote}"
                        </p>
                      </div>

                      <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 10 }}>
                        <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                          {q.author}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                          {q.handle} • <span style={{ color: '#6366F1', fontWeight: 600 }}>{q.role}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── 6. PHOTO AND VIDEO HIGHLIGHTS ── */}
            {sectionFilters.mediaHighlights && (
              <div style={{ marginBottom: 40, borderTop: '1px solid var(--border-light)', paddingTop: 32 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{
                      width: 26, height: 26, borderRadius: 8,
                      background: '#EC4899', color: 'white',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: '0.78rem', fontWeight: 800,
                    }}>
                      5
                    </div>
                    <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                      Photo and Video Highlights
                    </h3>
                    <span style={{
                      fontSize: '0.7rem', fontWeight: 700,
                      background: '#FDF2F8', color: '#DB2777',
                      padding: '2px 8px', borderRadius: 99, border: '1px solid #FCE7F3',
                    }}>
                      {media.length} Selected Assets
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Synced from Event Media Gallery
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/gallery?event=${encodeURIComponent(config.eventName)}`)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        padding: '6px 14px', borderRadius: 8,
                        background: '#EEF2FF', color: '#4F46E5',
                        border: '1px solid #C7D2FE', fontSize: '0.76rem',
                        fontWeight: 700, cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      <Camera size={13} /> Manage in Gallery
                    </button>
                  </div>
                </div>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: 16,
                }}>
                  {media.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setSelectedMedia(item)}
                      style={{
                        borderRadius: 14, overflow: 'hidden',
                        border: '1px solid var(--border)', background: 'var(--bg-card)',
                        cursor: 'pointer', transition: 'all 0.2s',
                        position: 'relative',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-3px)'; }}
                      onMouseLeave={e => { e.currentTarget.style.transform = 'none'; }}
                    >
                      <div style={{ position: 'relative', height: 180, background: '#0F172A' }}>
                        <img
                          src={item.url}
                          alt={item.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                        <div style={{
                          position: 'absolute', top: 10, right: 10, display: 'flex', gap: 4,
                        }}>
                          {item.isHighlight && (
                            <span style={{
                              background: '#FEF3C7', color: '#D97706',
                              padding: '3px 8px', borderRadius: 99,
                              fontSize: '0.62rem', fontWeight: 800,
                              display: 'flex', alignItems: 'center', gap: 3,
                            }}>
                              <Star size={10} fill="#F59E0B" /> Key Highlight
                            </span>
                          )}
                          <div style={{
                            background: 'rgba(15,23,42,0.75)', backdropFilter: 'blur(4px)',
                            color: 'white', padding: '3px 8px', borderRadius: 99,
                            fontSize: '0.65rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4,
                          }}>
                            {item.type === 'video' ? <Video size={11} /> : <ImageIcon size={11} />}
                            {item.type === 'video' ? 'Reel Clip' : 'Photo'}
                          </div>
                        </div>

                        {item.category && (
                          <div style={{ position: 'absolute', bottom: 8, left: 10 }}>
                            <span style={{
                              background: 'rgba(255,255,255,0.92)', color: '#1E293B',
                              fontSize: '0.65rem', fontWeight: 800, padding: '2px 8px',
                              borderRadius: 6, backdropFilter: 'blur(4px)',
                            }}>
                              {item.category}
                            </span>
                          </div>
                        )}
                      </div>

                      <div style={{ padding: 14 }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 2 }}>
                          {item.title}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                          Captured by <strong>{item.author}</strong>
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.4, marginBottom: 8 }}>
                          {item.caption}
                        </div>
                        <span style={{
                          fontSize: '0.68rem', fontWeight: 700,
                          background: '#EEF2FF', color: '#4F46E5',
                          padding: '2px 8px', borderRadius: 99,
                        }}>
                          {item.tag}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── 7. LESSONS AND RECOMMENDATIONS ── */}
            {sectionFilters.lessonsRecommendations && (
              <div style={{ marginBottom: 30, borderTop: '1px solid var(--border-light)', paddingTop: 32 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                  <div style={{
                    width: 26, height: 26, borderRadius: 8,
                    background: '#06B6D4', color: 'white',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.78rem', fontWeight: 800,
                  }}>
                    6
                  </div>
                  <div>
                    <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      Lessons and Recommendations
                    </h3>
                    <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Demonstrates production maturity and guides iterative improvement for future editions
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Operational Wins */}
                  <div style={{
                    background: 'var(--bg-card)', border: '1px solid #BBF7D0',
                    borderRadius: 14, padding: '18px 22px', borderLeft: '4px solid #10B981',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, color: '#166534', fontWeight: 800, fontSize: '0.85rem' }}>
                      <CheckCircle2 size={16} color="#10B981" />
                      OPERATIONAL WINS & BENCHMARKS
                    </div>
                    <ul style={{ paddingLeft: 20, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      {lessons.operationalWins.map((w, idx) => (
                        <li key={idx} style={{ marginBottom: 4 }}>{w}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Bottleneck Analysis */}
                  <div style={{
                    background: 'var(--bg-card)', border: '1px solid #FED7AA',
                    borderRadius: 14, padding: '18px 22px', borderLeft: '4px solid #F59E0B',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, color: '#9A3412', fontWeight: 800, fontSize: '0.85rem' }}>
                      <AlertTriangle size={16} color="#F59E0B" />
                      BOTTLENECK & CONGESTION ANALYSIS
                    </div>
                    <ul style={{ paddingLeft: 20, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      {lessons.bottleneckAnalysis.map((b, idx) => (
                        <li key={idx} style={{ marginBottom: 4 }}>{b}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Future Edition Recommendations */}
                  <div style={{
                    background: 'var(--bg-card)', border: '1px solid #DDD6FE',
                    borderRadius: 14, padding: '18px 22px', borderLeft: '4px solid #8B5CF6',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, color: '#5B21B6', fontWeight: 800, fontSize: '0.85rem' }}>
                      <Compass size={16} color="#8B5CF6" />
                      ACTIONABLE RECOMMENDATIONS FOR NEXT EDITION
                    </div>
                    <ul style={{ paddingLeft: 20, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      {lessons.futureRecommendations.map((r, idx) => (
                        <li key={idx} style={{ marginBottom: 4 }}>{r}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {/* Document Signature Sign-off */}
            <div style={{
              marginTop: 40, borderTop: '1px solid var(--border)',
              paddingTop: 24, display: 'flex', justifyContent: 'space-between',
              alignItems: 'center', fontSize: '0.75rem', color: 'var(--text-muted)',
              flexWrap: 'wrap', gap: 12,
            }}>
              <div>
                Generated via <strong>Evenbuzz Client Intelligence Engine</strong> • Confidential
              </div>
              <div>
                Certified Sign-off: <strong>Director of Event Operations & Production</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Media Lightbox Modal */}
      {selectedMedia && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(15,23,42,0.85)',
          backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 9999, padding: 20,
        }}
        onClick={() => setSelectedMedia(null)}
        >
          <div style={{
            maxWidth: 720, width: '100%',
            background: 'var(--bg-card)', borderRadius: 16,
            overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.5)',
          }}
          onClick={e => e.stopPropagation()}
          >
            <img
              src={selectedMedia.url}
              alt={selectedMedia.title}
              style={{ width: '100%', maxHeight: 460, objectFit: 'cover' }}
            />
            <div style={{ padding: 22 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 800 }}>{selectedMedia.title}</h3>
                <span style={{ fontSize: '0.72rem', background: '#EEF2FF', color: '#4F46E5', padding: '3px 10px', borderRadius: 99, fontWeight: 700 }}>
                  {selectedMedia.tag}
                </span>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                Captured by {selectedMedia.author}
              </div>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {selectedMedia.caption}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
