import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layers, TrendingUp, Sparkles, ExternalLink, Plus, CheckCircle2, DollarSign, Eye, ChevronRight } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import Topbar from '../components/Topbar';
import {
  getPortfolioEvents,
  savePortfolioEvent,
  generateComparisonInsightsAI
} from '../lib/eventOperationsService';

export default function ComparisonPortfolio({ sidebarOpen, setSidebarOpen }) {
  const _navigate = useNavigate();
  const [events, setEvents] = useState([]);
  const [operationError, setOperationError] = useState('');
  const [selectedEventIds, setSelectedEventIds] = useState([]);
  const [activeTab, setActiveTab] = useState('comparison'); // 'comparison' | 'portfolio'

  // AI insights state
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiInsights, setAiInsights] = useState(null);

  // Add event modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [modalError, setModalError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [eventForm, setEventForm] = useState({
    name: '',
    date: '',
    location: '',
    attendees: 0,
    checkInRate: 0,
    revenue: 0,
    expenses: 0,
    profitMargin: 0,
    socialReach: 0,
    sentimentPositive: 0,
    incidentCount: 0,
    avgWaitTimeMinutes: 0,
    coverImage: '',
    caseStudySummary: '',
    highlights: [],
  });

  const triggerInitialAI = useCallback(async (selectedList) => {
    try {
      const res = await generateComparisonInsightsAI(selectedList);
      setAiInsights(res);
    } catch (err) {
      console.error(err);
    }
  }, []);

  const loadData = useCallback(async () => {
    try {
      const list = await getPortfolioEvents();
      setEvents(list);
      setOperationError('');
      if (list.length >= 2) {
        const initialIds = list.slice(0, 3).map(e => e.id);
        setSelectedEventIds(initialIds);
        triggerInitialAI(list.filter(e => initialIds.includes(e.id)));
      } else {
        setSelectedEventIds(list.map((event) => event.id));
        setAiInsights(null);
      }
    } catch (error) {
      setOperationError(`Portfolio data could not be loaded: ${error.message}`);
    }
  }, [triggerInitialAI]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleSelectEvent = (id) => {
    let updated;
    if (selectedEventIds.includes(id)) {
      if (selectedEventIds.length <= 1) return; // Keep at least 1
      updated = selectedEventIds.filter(x => x !== id);
    } else {
      updated = [...selectedEventIds, id];
    }
    setSelectedEventIds(updated);
    const selectedObjs = events.filter(e => updated.includes(e.id));
    triggerInitialAI(selectedObjs);
  };

  const handleGenerateAIInsights = async () => {
    setIsGeneratingAI(true);
    try {
      const selectedObjs = events.filter(e => selectedEventIds.includes(e.id));
      const res = await generateComparisonInsightsAI(selectedObjs);
      setAiInsights(res);
    } catch (err) {
      console.error(err);
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleSaveNewEvent = async (e) => {
    e.preventDefault();
    setModalError('');
    if (!eventForm.name.trim()) {
      setModalError('Event name is required.');
      return;
    }

    const netProfit = (Number(eventForm.revenue) || 0) - (Number(eventForm.expenses) || 0);
    const profitMargin = eventForm.revenue > 0 ? Math.round((netProfit / eventForm.revenue) * 1000) / 10 : 0;

    setIsSaving(true);
    try {
      await savePortfolioEvent({ ...eventForm, netProfit, profitMargin });
      await loadData();
      setShowAddModal(false);
      setEventForm({
        name: '', date: '', location: '', attendees: 0, checkInRate: 0,
        revenue: 0, expenses: 0, profitMargin: 0, socialReach: 0,
        sentimentPositive: 0, incidentCount: 0, avgWaitTimeMinutes: 0,
        coverImage: '', caseStudySummary: '', highlights: [],
      });
    } catch (error) {
      const msg = error?.message || 'Unknown error';
      setModalError(`Portfolio event could not be saved: ${msg}`);
      setOperationError(`Portfolio event could not be saved: ${msg}`);
    } finally {
      setIsSaving(false);
    }
  };

  const selectedEvents = events.filter(e => selectedEventIds.includes(e.id));

  // Chart data for comparison
  const comparisonChartData = selectedEvents.map(e => ({
    name: e.name.split(' 20')[0],
    'Check-in Rate (%)': e.checkInRate,
    'Profit Margin (%)': e.profitMargin,
    'Positive Sentiment (%)': e.sentimentPositive,
  }));

  // Overview metrics across all events
  const totalPortfolioRevenue = events.reduce((acc, e) => acc + (e.revenue || 0), 0);
  const avgCheckinRate = events.length > 0 ? Math.round(events.reduce((acc, e) => acc + (e.checkInRate || 0), 0) / events.length) : 0;
  const avgProfitMargin = events.length > 0 ? (events.reduce((acc, e) => acc + (e.profitMargin || 0), 0) / events.length).toFixed(1) : 0;

  return (
    <div className="page-shell">
      <Topbar
        title="Comparison & Portfolio"
        subtitle="Side-by-side event performance benchmarking, trend analytics, public case studies, and AI insights"
        onRefresh={loadData}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarOpen={sidebarOpen}
      />

      <div className="page-body">
        {operationError && (
          <div role="alert" className="alert alert-danger">{operationError}</div>
        )}
        {/* KPI Strip */}
        <div className="stat-grid">
          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Portfolio Events</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: 'var(--text-primary)', marginTop: 4 }}>
                  {events.length}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: 'var(--primary-light)', color: 'var(--primary)' }}>
                <Layers size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Benchmarked live productions & summits
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Portfolio Revenue</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: 'var(--primary)', marginTop: 4 }}>
                  ${(totalPortfolioRevenue / 1000).toFixed(0)}K
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#EDE9FE', color: 'var(--primary)' }}>
                <DollarSign size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: '#10B981', fontWeight: 600 }}>
              Average margin holding at {avgProfitMargin}%
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Average Check-in Rate</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: '#10B981', marginTop: 4 }}>
                  {avgCheckinRate}%
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#D1FAE5', color: '#10B981' }}>
                <CheckCircle2 size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Sub-5 second ingress across all thermal gates
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Average Net Margin</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: '#8B5CF6', marginTop: 4 }}>
                  {avgProfitMargin}%
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#EDE9FE', color: '#8B5CF6' }}>
                <TrendingUp size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Commercial yield across corporate & festivals
            </div>
          </div>
        </div>

        {/* View Switcher & Action Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>
          <div style={{ display: 'flex', gap: 8, background: 'var(--bg-card)', padding: 4, borderRadius: 'var(--radius)', border: '1px solid var(--border)' }}>
            <button
              onClick={() => setActiveTab('comparison')}
              style={{
                padding: '8px 18px',
                borderRadius: 'var(--radius-sm)',
                border: 'none',
                background: activeTab === 'comparison' ? 'var(--primary)' : 'transparent',
                color: activeTab === 'comparison' ? 'white' : 'var(--text-secondary)',
                fontWeight: 600,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              Side-by-Side Comparison Matrix
            </button>
            <button
              onClick={() => setActiveTab('portfolio')}
              style={{
                padding: '8px 18px',
                borderRadius: 'var(--radius-sm)',
                border: 'none',
                background: activeTab === 'portfolio' ? 'var(--primary)' : 'transparent',
                color: activeTab === 'portfolio' ? 'white' : 'var(--text-secondary)',
                fontWeight: 600,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              Public Portfolio & Case Studies ({events.length})
            </button>
          </div>

          <button
            onClick={() => setShowAddModal(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 16px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--primary)',
              color: 'white',
              fontWeight: 700,
              fontSize: '0.82rem',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            <Plus size={15} /> Add Event to Portfolio
          </button>
        </div>

        {/* ── TAB 1: SIDE-BY-SIDE EVENT COMPARISON ── */}
        {activeTab === 'comparison' && (
          <>
            {/* Event Selection Pills */}
            <div style={{ background: 'var(--bg-card)', padding: '16px 20px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', marginBottom: 20 }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 10 }}>
                SELECT EVENTS TO COMPARE SIDE BY SIDE (Select 2 or more):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {events.map(evt => {
                  const isSelected = selectedEventIds.includes(evt.id);
                  return (
                    <button
                      key={evt.id}
                      onClick={() => handleToggleSelectEvent(evt.id)}
                      style={{
                        padding: '6px 14px',
                        borderRadius: 99,
                        border: isSelected ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                        background: isSelected ? 'var(--primary-light)' : 'var(--bg)',
                        color: isSelected ? 'var(--primary)' : 'var(--text-secondary)',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        transition: 'all 0.2s',
                      }}
                    >
                      {isSelected ? <CheckCircle2 size={14} color="var(--primary)" /> : null}
                      {evt.name} ({evt.date})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI ROLE SECTION: COMPARISON INSIGHTS */}
            <div className="card" style={{ marginBottom: 24, background: 'linear-gradient(180deg, #FFFFFF, #F8FAFF)', border: '1.5px solid #C7D2FE' }}>
              <div className="card-header" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 10, background: 'linear-gradient(135deg, #6366F1, #8B5CF6)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                    <Sparkles size={18} />
                  </div>
                  <div>
                    <h3 className="card-title" style={{ fontSize: '1.05rem' }}>AI Comparative Intelligence & Cross-Event Insights</h3>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Automated pattern recognition: check-in throughput velocity, queue bottlenecks, and margin growth
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleGenerateAIInsights}
                  disabled={isGeneratingAI}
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
                  {isGeneratingAI ? 'Analyzing Trends...' : 'Re-Run AI Insights'}
                </button>
              </div>

              <div className="card-body">
                {aiInsights?.insights && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {aiInsights.insights.map((insight, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: '14px 16px',
                          borderRadius: 8,
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border)',
                          fontSize: '0.85rem',
                          color: 'var(--text-primary)',
                          lineHeight: 1.5,
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 12,
                        }}
                      >
                        <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--primary-light)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 800, flexShrink: 0, marginTop: 1 }}>
                          ✦
                        </div>
                        <div>{typeof insight === 'string' ? insight : typeof insight === 'object' && insight !== null ? (insight.value || insight.text || insight.insight || insight.description || JSON.stringify(insight)) : String(insight)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Side-by-Side Comparison Table */}
            <div className="card" style={{ marginBottom: 24 }}>
              <div className="card-header">
                <h3 className="card-title">Side-by-Side Operational & Commercial Matrix</h3>
              </div>
              <div className="card-body">
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid var(--border)', color: 'var(--text-muted)', fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase' }}>
                        <th style={{ padding: '14px 16px', width: '22%' }}>Metric Category</th>
                        {selectedEvents.map(evt => (
                          <th key={evt.id} style={{ padding: '14px 16px', color: 'var(--primary)', fontWeight: 800 }}>
                            {evt.name}
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 500 }}>{evt.date} • {evt.location}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-secondary)' }}>Total Attendees</td>
                        {selectedEvents.map(evt => (
                          <td key={evt.id} style={{ padding: '12px 16px', fontWeight: 700 }}>
                            {evt.attendees.toLocaleString()}
                          </td>
                        ))}
                      </tr>
                      <tr style={{ borderBottom: '1px solid var(--border-light)', background: '#FAFBFF' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-secondary)' }}>Check-in Rate (%)</td>
                        {selectedEvents.map(evt => (
                          <td key={evt.id} style={{ padding: '12px 16px', fontWeight: 800, color: '#10B981' }}>
                            {evt.checkInRate}%
                          </td>
                        ))}
                      </tr>
                      <tr style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-secondary)' }}>Gross Revenue</td>
                        {selectedEvents.map(evt => (
                          <td key={evt.id} style={{ padding: '12px 16px', fontWeight: 800 }}>
                            ${evt.revenue.toLocaleString()}
                          </td>
                        ))}
                      </tr>
                      <tr style={{ borderBottom: '1px solid var(--border-light)', background: '#FAFBFF' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-secondary)' }}>Total Expenses</td>
                        {selectedEvents.map(evt => (
                          <td key={evt.id} style={{ padding: '12px 16px', color: '#F59E0B', fontWeight: 700 }}>
                            ${evt.expenses.toLocaleString()}
                          </td>
                        ))}
                      </tr>
                      <tr style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-secondary)' }}>Net Profit Margin (%)</td>
                        {selectedEvents.map(evt => (
                          <td key={evt.id} style={{ padding: '12px 16px', fontWeight: 800, color: '#8B5CF6' }}>
                            {evt.profitMargin}% (${evt.netProfit.toLocaleString()})
                          </td>
                        ))}
                      </tr>
                      <tr style={{ borderBottom: '1px solid var(--border-light)', background: '#FAFBFF' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-secondary)' }}>Social Reach & Virality</td>
                        {selectedEvents.map(evt => (
                          <td key={evt.id} style={{ padding: '12px 16px' }}>
                            {(evt.socialReach / 1000).toFixed(0)}K Reach ({evt.sentimentPositive}% Pos)
                          </td>
                        ))}
                      </tr>
                      <tr style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-secondary)' }}>Peak Queue Wait Time</td>
                        {selectedEvents.map(evt => (
                          <td key={evt.id} style={{ padding: '12px 16px', fontWeight: 700, color: evt.avgWaitTimeMinutes <= 5 ? '#10B981' : '#F59E0B' }}>
                            {evt.avgWaitTimeMinutes} mins
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td style={{ padding: '12px 16px', fontWeight: 700, color: 'var(--text-secondary)' }}>Public Case Study Link</td>
                        {selectedEvents.map(evt => (
                          <td key={evt.id} style={{ padding: '12px 16px' }}>
                            <button
                              onClick={() => window.open(`/case-study/${evt.id}`, '_blank')}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '4px 10px',
                                borderRadius: 6,
                                background: 'var(--primary-light)',
                                color: 'var(--primary)',
                                border: 'none',
                                fontWeight: 700,
                                fontSize: '0.75rem',
                                cursor: 'pointer',
                              }}
                            >
                              <ExternalLink size={12} /> View Case Study
                            </button>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Comparison Visual Chart */}
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Comparative Trend Benchmarking</h3>
              </div>
              <div className="card-body">
                <div style={{ height: 260, width: '100%' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={comparisonChartData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                      <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} tickLine={false} />
                      <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} />
                      <Tooltip contentStyle={{ background: '#1E293B', border: 'none', borderRadius: 8, color: 'white', fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
                      <Bar dataKey="Check-in Rate (%)" fill="#10B981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Profit Margin (%)" fill="#6366F1" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Positive Sentiment (%)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ── TAB 2: PORTFOLIO & CASE STUDIES GALLERY ── */}
        {activeTab === 'portfolio' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 20 }}>
            {events.map(evt => (
              <div
                key={evt.id}
                className="card"
                style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
              >
                <div style={{ height: 160, position: 'relative', overflow: 'hidden' }}>
                  <img
                    src={evt.coverImage}
                    alt={evt.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <div style={{ position: 'absolute', top: 12, right: 12, background: 'rgba(15,23,42,0.8)', backdropFilter: 'blur(4px)', color: 'white', padding: '4px 10px', borderRadius: 99, fontSize: '0.72rem', fontWeight: 700 }}>
                    {evt.date}
                  </div>
                </div>

                <div style={{ padding: '18px 20px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 4 }}>
                      {evt.name}
                    </h3>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                      {evt.location}
                    </div>

                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 14 }}>
                      {evt.caseStudySummary}
                    </p>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
                      <div style={{ background: 'var(--bg)', padding: '8px 10px', borderRadius: 6 }}>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 700 }}>CHECK-IN RATE</div>
                        <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#10B981' }}>{evt.checkInRate}%</div>
                      </div>
                      <div style={{ background: 'var(--bg)', padding: '8px 10px', borderRadius: 6 }}>
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 700 }}>PROFIT MARGIN</div>
                        <div style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--primary)' }}>{evt.profitMargin}%</div>
                      </div>
                    </div>
                  </div>

                  <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                      {evt.attendees.toLocaleString()} Attendees
                    </span>

                    <button
                      onClick={() => window.open(`/case-study/${evt.id}`, '_blank')}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '6px 14px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--primary)',
                        color: 'white',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        border: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      <Eye size={13} /> Public Case Study <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ADD EVENT MODAL */}
        {showAddModal && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div style={{ background: 'var(--bg-card)', borderRadius: 'var(--radius)', width: '100%', maxWidth: 540, padding: 24, border: '1px solid var(--border)', boxShadow: 'var(--shadow-lg)', maxHeight: '90vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Add Event to Portfolio</h3>
                <button onClick={() => setShowAddModal(false)} className="btn-icon">✕</button>
              </div>

              <form onSubmit={handleSaveNewEvent} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>EVENT NAME *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. CyberTech Global Summit 2026"
                    value={eventForm.name}
                    onChange={e => setEventForm({ ...eventForm, name: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>DATE</label>
                    <input
                      type="text"
                      placeholder="e.g. Dec 2026"
                      value={eventForm.date}
                      onChange={e => setEventForm({ ...eventForm, date: e.target.value })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>LOCATION</label>
                    <input
                      type="text"
                      placeholder="e.g. Tech Arena Center"
                      value={eventForm.location}
                      onChange={e => setEventForm({ ...eventForm, location: e.target.value })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>ATTENDEES</label>
                    <input
                      type="number"
                      value={eventForm.attendees}
                      onChange={e => setEventForm({ ...eventForm, attendees: Number(e.target.value) || 0 })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>CHECK-IN RATE (%)</label>
                    <input
                      type="number"
                      value={eventForm.checkInRate}
                      onChange={e => setEventForm({ ...eventForm, checkInRate: Number(e.target.value) || 0 })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>REVENUE ($)</label>
                    <input
                      type="number"
                      value={eventForm.revenue}
                      onChange={e => setEventForm({ ...eventForm, revenue: Number(e.target.value) || 0 })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>EXPENSES ($)</label>
                    <input
                      type="number"
                      value={eventForm.expenses}
                      onChange={e => setEventForm({ ...eventForm, expenses: Number(e.target.value) || 0 })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>CASE STUDY SUMMARY</label>
                  <textarea
                    rows={3}
                    placeholder="Summary of operational achievements, crowd management, and commercial outcomes"
                    value={eventForm.caseStudySummary}
                    onChange={e => setEventForm({ ...eventForm, caseStudySummary: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>

                {modalError && (
                  <div role="alert" className="alert alert-danger" style={{ margin: 0 }}>
                    {modalError}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                  <button
                    type="button"
                    onClick={() => { setModalError(''); setShowAddModal(false); }}
                    style={{ padding: '8px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-card)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    style={{ padding: '8px 20px', borderRadius: 'var(--radius-sm)', border: 'none', background: 'var(--primary)', color: 'white', fontWeight: 700, opacity: isSaving ? 0.7 : 1 }}
                  >
                    {isSaving ? 'Saving...' : 'Save to Portfolio'}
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
