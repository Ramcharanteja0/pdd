import { useState, useEffect } from 'react';
import { Flame, Sparkles, MessageCircle, AlertCircle, RefreshCw, Zap, Compass, CheckCircle2, ThumbsUp, Bot } from 'lucide-react';
import { fetchEventPulse, updateEventPulse, analyzeEventPulseAI } from '../lib/supabaseService';
import { computeEventPulse } from '../lib/eventOperationsService';

export default function EventPulseWidget({ compact = false }) {
  const [pulse, setPulse] = useState(() => computeEventPulse());
  const [loading, setLoading] = useState(false);
  const [analyzingAI, setAnalyzingAI] = useState(false);
  const [aiReport, setAiReport] = useState(null);
  const [showAiModal, setShowAiModal] = useState(false);
  const [editing, setEditing] = useState(false);

  // Form states for manual or simulated tweaks
  const [simHype, setSimHype] = useState(() => computeEventPulse().hype_score);
  const [simTopic, setSimTopic] = useState(() => computeEventPulse().trending_topic);

  useEffect(() => {
    loadPulse();
    const intervalId = setInterval(loadPulse, 20_000);
    return () => clearInterval(intervalId);
  }, []);

  const loadPulse = async () => {
    setLoading(true);
    try {
      const data = await fetchEventPulse();
      if (data) {
        const derived = computeEventPulse();
        setPulse(data);
        setSimHype(data.hype_score ?? derived.hype_score);
        setSimTopic(data.trending_topic || derived.trending_topic);
      }
    } catch (err) {
      console.warn('Failed to load event pulse:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRunAI = async () => {
    setAnalyzingAI(true);
    setShowAiModal(true);
    try {
      const res = await analyzeEventPulseAI(pulse);
      setAiReport(res);
    } catch (err) {
      console.error('AI Pulse triage failed:', err);
    } finally {
      setAnalyzingAI(false);
    }
  };

  const handleSavePulse = async (e) => {
    e.preventDefault();
    const updated = {
      ...pulse,
      hype_score: Number(simHype),
      trending_topic: simTopic,
      social_mentions_count: pulse.social_mentions_count,
    };
    const res = await updateEventPulse(updated);
    setPulse(res);
    setEditing(false);
  };

  // Status calculation
  const getHypeColor = (score) => {
    if (score >= 80) return '#EF4444'; // Hot / Viral red-orange
    if (score >= 60) return '#F59E0B'; // Amber
    return '#10B981'; // Green
  };

  const getHypeBadge = (score) => {
    if (score >= 85) return { label: 'Viral Stage Surge', color: '#EF4444', bg: '#FEE2E2' };
    if (score >= 65) return { label: 'High Fest Energy', color: '#8B5CF6', bg: '#EDE9FE' };
    if (score >= 45) return { label: 'Steady Inflow', color: '#3B82F6', bg: '#DBEAFE' };
    return { label: 'Mellow Atmosphere', color: '#10B981', bg: '#D1FAE5' };
  };

  const badge = getHypeBadge(pulse.hype_score);

  return (
    <div
      className="card"
      style={{
        background: 'linear-gradient(145deg, #FFFFFF 0%, #FAF5FF 100%)',
        border: '1px solid #E9D5FF',
        borderRadius: 'var(--radius)',
        boxShadow: '0 8px 30px rgba(139, 92, 246, 0.08)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Top accent glow line */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 4,
          background: 'linear-gradient(90deg, #EC4899, #8B5CF6, #3B82F6)',
        }}
      />

      {/* Card Header */}
      <div className="card-header" style={{ padding: '18px 20px 14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #EC4899, #8B5CF6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'white',
              boxShadow: '0 4px 12px rgba(236, 72, 153, 0.25)',
            }}
          >
            <Flame size={20} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h3 className="card-title" style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>
                Live Event Pulse & Virality
              </h3>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 99,
                  background: badge.bg,
                  color: badge.color,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: badge.color,
                    animation: 'pulse-dot 1.5s infinite',
                  }}
                />
                {badge.label}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              Social velocity, crowd sentiment & instant pain point telemetry
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={loadPulse}
            disabled={loading}
            style={{
              background: '#F3F4F6',
              border: 'none',
              borderRadius: 8,
              padding: '6px 10px',
              cursor: 'pointer',
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: '0.75rem',
              fontWeight: 600,
            }}
            title="Refresh Pulse"
          >
            <RefreshCw size={13} className={loading ? 'spinning' : ''} />
          </button>
          <button
            onClick={handleRunAI}
            style={{
              background: 'linear-gradient(135deg, #7C3AED, #4F46E5)',
              color: 'white',
              border: 'none',
              borderRadius: 8,
              padding: '6px 12px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.75rem',
              fontWeight: 700,
              boxShadow: '0 4px 12px rgba(124, 58, 237, 0.25)',
              transition: 'transform 0.15s ease',
            }}
          >
            <Sparkles size={14} />
            Ollama AI Triage
          </button>
        </div>
      </div>

      {/* Card Body */}
      <div className="card-body" style={{ padding: '0 20px 20px' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: compact ? '1fr' : 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 16,
            marginTop: 8,
          }}
        >
          {/* 1. Hype Index Gauge Box */}
          <div
            style={{
              background: 'white',
              border: '1px solid #E2E8F0',
              borderRadius: 12,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Live Hype Index
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                  <span style={{ fontSize: '2.1rem', fontWeight: 900, color: getHypeColor(pulse.hype_score), letterSpacing: '-1px' }}>
                    {pulse.hype_score}
                  </span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>/ 100</span>
                </div>
              </div>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: '#FEF2F2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#EF4444',
                }}
              >
                <Flame size={20} />
              </div>
            </div>

            {/* Progress bar */}
            <div style={{ marginTop: 12 }}>
              <div
                style={{
                  height: 8,
                  borderRadius: 99,
                  background: '#F1F5F9',
                  overflow: 'hidden',
                  position: 'relative',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${pulse.hype_score}%`,
                    background: 'linear-gradient(90deg, #F59E0B, #EF4444)',
                    borderRadius: 99,
                    transition: 'width 0.6s cubic-bezier(0.4, 0, 0.2, 1)',
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                <span>Calm (0)</span>
                <span>Peak Euphoria (100)</span>
              </div>
            </div>
          </div>

          {/* 2. Sentiment Gauge Box */}
          <div
            style={{
              background: 'white',
              border: '1px solid #E2E8F0',
              borderRadius: 12,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  Audience Sentiment
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                  <span style={{ fontSize: '2.1rem', fontWeight: 900, color: '#10B981', letterSpacing: '-1px' }}>
                    {pulse.sentiment_positive_pct}%
                  </span>
                  <span style={{ fontSize: '0.78rem', color: '#10B981', fontWeight: 700 }}>Positive</span>
                </div>
              </div>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: '#D1FAE5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#10B981',
                }}
              >
                <ThumbsUp size={18} />
              </div>
            </div>

            {/* Split Bar */}
            <div style={{ marginTop: 12 }}>
              <div
                style={{
                  height: 8,
                  borderRadius: 99,
                  background: '#FEE2E2',
                  display: 'flex',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${pulse.sentiment_positive_pct}%`,
                    background: '#10B981',
                    borderRadius: '99px 0 0 99px',
                  }}
                />
                <div
                  style={{
                    width: `${100 - pulse.sentiment_positive_pct}%`,
                    background: '#EF4444',
                  }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                <span style={{ color: '#059669', fontWeight: 600 }}>{pulse.sentiment_positive_pct}% Satisfaction</span>
                <span style={{ color: '#DC2626', fontWeight: 600 }}>{100 - pulse.sentiment_positive_pct}% Friction</span>
              </div>
            </div>
          </div>

          {/* 3. Social Velocity & Trending Topics */}
          <div
            style={{
              background: 'white',
              border: '1px solid #E2E8F0',
              borderRadius: 12,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Viral Topic & Velocity
              </div>
              <div
                style={{
                  marginTop: 6,
                  display: 'inline-block',
                  background: '#EEF2FF',
                  color: '#4F46E5',
                  padding: '4px 10px',
                  borderRadius: 8,
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {pulse.trending_topic}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTop: '1px solid #F1F5F9' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <MessageCircle size={14} color="#6366F1" />
                <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>{pulse.social_mentions_count?.toLocaleString()}</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>mentions/hr</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: pulse.active_complaints_count > 3 ? '#DC2626' : '#D97706', fontSize: '0.72rem', fontWeight: 600 }}>
                <AlertCircle size={12} />
                <span>{pulse.active_complaints_count} friction alerts</span>
              </div>
            </div>
          </div>
        </div>

        {/* Tactical Stage Drift Warning Banner */}
        <div
          style={{
            marginTop: 14,
            padding: '10px 14px',
            background: pulse.hype_score >= 80 ? '#FEF2F2' : '#F0FDF4',
            border: `1px solid ${pulse.hype_score >= 80 ? '#FECACA' : '#BBF7D0'}`,
            borderRadius: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            fontSize: '0.78rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={16} color={pulse.hype_score >= 80 ? '#DC2626' : '#16A34A'} />
            <span style={{ fontWeight: 600, color: pulse.hype_score >= 80 ? '#991B1B' : '#166534' }}>
              {pulse.hype_score >= 80
                ? '⚡ High crowd energy detected in public mentions. Review Social Buzz for the active topics.'
                : '✅ Crowd equilibrium stable across main perimeter corridors.'}
            </span>
          </div>
          <button
            onClick={() => setEditing(!editing)}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--primary)',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: '0.72rem',
              textDecoration: 'underline',
            }}
          >
            {editing ? 'Cancel edit' : 'Simulate / Adjust'}
          </button>
        </div>

        {/* Simulation / Manual Adjust Drawer */}
        {editing && (
          <form
            onSubmit={handleSavePulse}
            style={{
              marginTop: 12,
              padding: 14,
              background: '#F8FAFC',
              borderRadius: 10,
              border: '1px solid #E2E8F0',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              alignItems: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 600 }}>Hype Index ({simHype}):</label>
              <input
                type="range"
                min="10"
                max="100"
                value={simHype}
                onChange={(e) => setSimHype(e.target.value)}
                style={{ width: 120 }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 600 }}>Topic:</label>
              <input
                type="text"
                value={simTopic}
                onChange={(e) => setSimTopic(e.target.value)}
                style={{
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: '1px solid #CBD5E1',
                  fontSize: '0.75rem',
                }}
              />
            </div>
            <button
              type="submit"
              style={{
                background: 'var(--primary)',
                color: 'white',
                border: 'none',
                borderRadius: 6,
                padding: '5px 12px',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Update Telemetry
            </button>
          </form>
        )}
      </div>

      {/* Ollama AI Pulse Modal */}
      {showAiModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 20,
          }}
          onClick={() => setShowAiModal(false)}
        >
          <div
            style={{
              background: 'white',
              borderRadius: 16,
              width: '100%',
              maxWidth: 600,
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              overflow: 'hidden',
              border: '1px solid #E2E8F0',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '16px 20px',
                background: 'linear-gradient(135deg, #4F46E5, #7C3AED)',
                color: 'white',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Bot size={20} />
                <h4 style={{ margin: 0, fontWeight: 800, fontSize: '0.95rem' }}>
                  Ollama AI • Event Sentiment & Pain Point Triage
                </h4>
              </div>
              <span
                style={{
                  fontSize: '0.68rem',
                  padding: '2px 8px',
                  borderRadius: 99,
                  background: 'rgba(255,255,255,0.2)',
                  fontWeight: 600,
                }}
              >
                {aiReport?.fallback ? 'Deterministic Fallback' : 'Local Ollama LLM'}
              </span>
            </div>

            {/* Modal Content */}
            <div style={{ padding: 20, maxHeight: '70vh', overflowY: 'auto' }}>
              {analyzingAI ? (
                <div style={{ textAlign: 'center', padding: '30px 0' }}>
                  <div
                    className="spinner"
                    style={{
                      border: '4px solid rgba(99,102,241,0.1)',
                      borderLeft: '4px solid #6366F1',
                      borderRadius: '50%',
                      width: 40,
                      height: 40,
                      margin: '0 auto 16px',
                      animation: 'spin 1s linear infinite',
                    }}
                  />
                  <p style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1E293B', marginBottom: 4 }}>
                    Synthesizing Live Crowd Sentiments & Audio Friction...
                  </p>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Evaluating social mentions, stage balance and gate congestion with Ollama.
                  </p>
                </div>
              ) : aiReport ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Summary Box */}
                  <div style={{ padding: 14, background: '#F8FAFC', borderRadius: 10, border: '1px solid #E2E8F0' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 4 }}>
                      Tactical Virality Summary
                    </div>
                    <p style={{ fontSize: '0.85rem', color: '#1E293B', margin: 0, lineHeight: 1.5 }}>
                      {aiReport.summary}
                    </p>
                  </div>

                  {/* Pain Points */}
                  <div>
                    <h5 style={{ fontSize: '0.8rem', fontWeight: 700, color: '#DC2626', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <AlertCircle size={15} /> Identified Attendee Pain Points & Friction
                    </h5>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {aiReport.pain_points?.map((item, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: '8px 12px',
                            background: '#FEF2F2',
                            border: '1px solid #FEE2E2',
                            borderRadius: 8,
                            fontSize: '0.78rem',
                            color: '#991B1B',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#EF4444' }} />
                          {item}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Tactical Recommendations */}
                  <div>
                    <h5 style={{ fontSize: '0.8rem', fontWeight: 700, color: '#4F46E5', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Zap size={15} /> Ground Operations Action Plan
                    </h5>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {aiReport.recommendations?.map((item, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: '8px 12px',
                            background: '#EEF2FF',
                            border: '1px solid #E0E7FF',
                            borderRadius: 8,
                            fontSize: '0.78rem',
                            color: '#3730A3',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <CheckCircle2 size={14} color="#6366F1" />
                          {item}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '12px 20px',
                background: '#F8FAFC',
                borderTop: '1px solid #E2E8F0',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                onClick={() => setShowAiModal(false)}
                style={{
                  background: 'var(--text-primary)',
                  color: 'white',
                  border: 'none',
                  borderRadius: 8,
                  padding: '7px 16px',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                Close Triage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
