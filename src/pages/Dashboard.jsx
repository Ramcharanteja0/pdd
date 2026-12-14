import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Topbar from '../components/Topbar';
import {
  getFinancialOverview,
  getQuotations,
  refreshQuotations,
  getSocialBuzzData,
  getEventSchedule,
  saveEventScheduleItem,
  deleteEventScheduleItem,
  parseSessionDateTime,
} from '../lib/eventOperationsService';

const CATEGORY_STYLES = {
  Keynote:     { color: '#3730A3', bg: '#EEEDFD', dot: '#4F46E5' },
  Workshop:    { color: '#047857', bg: '#DDF7EC', dot: '#10B981' },
  Production:  { color: '#B45309', bg: '#FFF3D6', dot: '#F59E0B' },
  Performance: { color: '#BE185D', bg: '#FDE7F1', dot: '#EC4899' },
  Networking:  { color: '#7C3AED', bg: '#EFE7FD', dot: '#8B5CF6' },
  Operations:  { color: '#0369A1', bg: '#E0F2FE', dot: '#0284C7' },
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function Dashboard({ sidebarOpen, setSidebarOpen }) {
  const navigate = useNavigate();

  const getLocalTodayString = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const realTodayStr = getLocalTodayString();

  const [quotes, setQuotes] = useState([]);
  const [finStats, setFinStats] = useState(null);
  const [buzzData, setBuzzData] = useState(null);
  const [schedule, setSchedule] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [_now, setNow] = useState(new Date());

  // Real-time Calendar State
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState(() => localStorage.getItem('evenbuzz_selected_date') || realTodayStr);
  const [activeTab, setActiveTab] = useState('today');

  // Add Event Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [sessionToDelete, setSessionToDelete] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const [newItem, setNewItem] = useState({
    title: '',
    speaker: '',
    stage: 'Main Amphitheater Stage',
    date: realTodayStr,
    startTime: '10:00 AM',
    endTime: '11:15 AM',
    category: 'Keynote',
    status: 'Upcoming',
    description: '',
  });

  const loadData = async () => {
    try {
      await refreshQuotations();
      setQuotes(getQuotations());
      setFinStats(await getFinancialOverview());
      setBuzzData(getSocialBuzzData());
      setSchedule(getEventSchedule());
      setLoadError('');
    } catch (error) {
      setLoadError(`Dashboard data could not be loaded: ${error.message}`);
    }
  };

  useEffect(() => {
    loadData();
    // Live ticker: sync schedule status against real-time clock every 10s
    const timer = setInterval(() => {
      setNow(new Date());
      setSchedule(getEventSchedule());
    }, 10000);

    const handleScheduleUpdate = (e) => {
      const updated = getEventSchedule();
      setSchedule(updated);
      if (e?.detail?.date) {
        const itemDate = e.detail.date;
        setSelectedDate(itemDate);
        localStorage.setItem('evenbuzz_selected_date', itemDate);
        const parts = itemDate.split('-');
        if (parts.length === 3) {
          setCalYear(parseInt(parts[0], 10));
          setCalMonth(parseInt(parts[1], 10) - 1);
        }
        if (itemDate === '2026-10-12') setActiveTab('day1');
        else if (itemDate === '2026-10-13') setActiveTab('day2');
        else if (itemDate === realTodayStr) setActiveTab('today');
        else setActiveTab('custom');
      }
    };
    window.addEventListener('evenbuzz:schedule_updated', handleScheduleUpdate);

    return () => {
      clearInterval(timer);
      window.removeEventListener('evenbuzz:schedule_updated', handleScheduleUpdate);
    };
  }, [realTodayStr]);

  const getNextDateString = (dateStr) => {
    const base = (!dateStr || dateStr === 'all') ? '2026-10-12' : dateStr;
    const parts = base.split('-');
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    d.setDate(d.getDate() + 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const formatDateDisplay = (dateStr) => {
    if (!dateStr || dateStr === 'all') return 'All Event Sessions';
    const parts = dateStr.split('-');
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    return d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalMonth(11);
      setCalYear(y => y - 1);
    } else {
      setCalMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalMonth(0);
      setCalYear(y => y + 1);
    } else {
      setCalMonth(m => m + 1);
    }
  };

  const openAddModal = (targetDate) => {
    const d = targetDate || (selectedDate === 'all' ? '2026-10-12' : selectedDate);
    setNewItem({
      title: '',
      speaker: '',
      stage: 'Main Amphitheater Stage',
      date: d,
      startTime: '10:00 AM',
      endTime: '11:15 AM',
      category: 'Keynote',
      status: 'Upcoming',
      description: '',
    });
    setShowAddModal(true);
  };

  const openAddModalNextDay = () => {
    const nextDate = getNextDateString(selectedDate);
    openAddModal(nextDate);
  };

  const handleSaveSession = (e) => {
    e.preventDefault();
    if (!newItem.title.trim()) return;

    const parts = newItem.date.split('-');
    const itemYear = parseInt(parts[0], 10);
    const itemMonth = parseInt(parts[1], 10) - 1;

    const saved = saveEventScheduleItem({
      ...newItem,
      day: newItem.date === '2026-10-12' ? 'Day 1' : newItem.date === '2026-10-13' ? 'Day 2' : 'Special Day',
    });
    setSchedule(saved);
    setSelectedDate(newItem.date);
    setCalYear(itemYear);
    setCalMonth(itemMonth);

    if (newItem.date === '2026-10-12') setActiveTab('day1');
    else if (newItem.date === '2026-10-13') setActiveTab('day2');
    else setActiveTab('custom');

    setShowAddModal(false);
    setToastMessage(`Session "${newItem.title}" added to schedule`);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleStatusChange = (id, newStatus) => {
    const updated = saveEventScheduleItem({ id, status: newStatus });
    setSchedule(updated);
  };

  const confirmDeleteSession = (id) => {
    const updated = deleteEventScheduleItem(id);
    setSchedule(updated);
    setSessionToDelete(null);
    setToastMessage('Session deleted successfully');
    setTimeout(() => setToastMessage(null), 3500);
  };

  const totalQuotes = quotes.length;
  const acceptedQuotes = quotes.filter((q) => q.status === 'Accepted').length;
  const acceptancePct = totalQuotes > 0 ? Math.round((acceptedQuotes / totalQuotes) * 100) : 0;

  const revenue = finStats?.totalInvoiced || 0;
  const profitMargin = finStats?.profitMargin || 56.2;
  const netProfit = finStats?.netProfit || 0;
  const socialReach = Math.round((buzzData?.metrics?.potentialReach || 524000) / 1000);
  const sentimentPct = buzzData?.metrics?.sentiment?.positivePct || 87;

  // Gauge calculations (perimeter 2 * PI * 54 ≈ 339.292)
  const circumference = 339.292;
  const strokeDash = (acceptancePct / 100) * circumference;

  // Calendar calculations
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDayDow = new Date(calYear, calMonth, 1).getDay(); // 0 is Sun, 1 is Mon...
  const leadingEmptyCells = (firstDayDow + 6) % 7; // Monday-first: Mon=0, Tue=1, ..., Sun=6
  const filteredSessions = selectedDate === 'all' ? schedule : schedule.filter(s => s.date === selectedDate);
  const hasLiveActive = filteredSessions.some(s => s.status === 'In progress' || s.status === 'Live Now' || s.status === 'On stage');

  const liveSession = schedule.find(s => s.status === 'Live Now') || schedule.find(s => s.status === 'In progress');
  const nextSession = schedule
    .filter(s => s.status === 'Upcoming')
    .sort((a, b) => {
      const ta = parseSessionDateTime(a.date, a.startTime || a.time);
      const tb = parseSessionDateTime(b.date, b.startTime || b.time);
      return (ta?.getTime() || 0) - (tb?.getTime() || 0);
    })[0];
  const activeHeroSession = liveSession || nextSession;

  const todaySessions = schedule.filter(s => s.date === realTodayStr);
  const displayTimelineSessions = (todaySessions.length > 0 ? todaySessions : schedule.slice(0, 5));

  return (
    <div className="eb-page-wrap">
      <Topbar
        onRefresh={loadData}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarOpen={sidebarOpen}
      />

      <div className="eb-main-body">
        {loadError && <div role="alert" className="alert alert-danger">{loadError}</div>}
        {/* ── SECTION 1: HERO & GAUGE ── */}
        <section className="eb-hero-grid">
          {/* Indigo Hero Card */}
          <div className="eb-hero-card">
            {/* Colored background blobs */}
            <span aria-hidden="true" className="eb-hero-blob-1"></span>
            <span aria-hidden="true" className="eb-hero-blob-2"></span>
            <span aria-hidden="true" className="eb-hero-blob-3"></span>

            <span className="eb-hero-pill">
              {liveSession ? '● HAPPENING NOW' : nextSession ? `NEXT UPCOMING · ${nextSession.startTime || nextSession.time || 'Soon'}` : 'ON SCHEDULE'}
            </span>
            <div className="eb-hero-title">
              {activeHeroSession ? `${activeHeroSession.title} ${liveSession ? 'is on stage' : ''}` : 'Event operations overview'}
            </div>
            <div className="eb-hero-sub">
              {activeHeroSession ? (
                <>Stage: <strong>{activeHeroSession.stage || 'Main Amphitheater'}</strong> · {activeHeroSession.speaker ? `Speaker: ${activeHeroSession.speaker} · ` : ''}{acceptedQuotes} of {totalQuotes} sponsor/client proposals accepted.</>
              ) : (
                <>{acceptedQuotes} of {totalQuotes} sponsor/client proposals accepted.</>
              )}
            </div>
            <div className="eb-hero-sub">
              Schedule edits stay in this browser. Quotations, gallery, portfolio, and ROI reports sync to your account.
            </div>
            <div className="eb-hero-actions">
              <button className="eb-btn-hero-primary" onClick={() => navigate('/report-builder')}>
                Sponsor ROI Report
              </button>
              <button className="eb-btn-hero-secondary" onClick={() => navigate('/quotations')}>
                Open quotations
              </button>
            </div>
          </div>

          {/* White Proposal Acceptance Gauge Card */}
          <div className="eb-gauge-card">
            <svg width="132" height="132" viewBox="0 0 132 132" role="img" aria-label={`${acceptancePct} percent accepted`}>
              <circle cx="66" cy="66" r="54" fill="none" stroke="#DDF7EC" strokeWidth="14" />
              <circle
                cx="66"
                cy="66"
                r="54"
                fill="none"
                stroke="#10B981"
                strokeWidth="14"
                strokeLinecap="round"
                strokeDasharray={`${strokeDash} ${circumference}`}
                transform="rotate(-90 66 66)"
              />
              <text x="66" y="74" textAnchor="middle" fontFamily="'Sora', sans-serif" fontWeight="700" fontSize="26" fill="#0E1020">
                {acceptancePct}%
              </text>
            </svg>
            <div>
              <div className="eb-gauge-label">PROPOSAL ACCEPTANCE</div>
              <div className="eb-gauge-val">{acceptedQuotes} of {totalQuotes}</div>
              <div className="eb-gauge-sub">{totalQuotes - acceptedQuotes} awaiting sponsor sign-off</div>
            </div>
          </div>
        </section>

        {/* ── SECTION 2: 4 KPI CARDS ── */}
        <section className="eb-kpi-grid">
          {/* Card 1: Revenue (Light Indigo) */}
          <div className="eb-kpi-card eb-kpi-revenue">
            <div className="eb-kpi-top">
              <span className="eb-kpi-title" style={{ color: '#3730A3' }}>TOTAL REVENUE</span>
              <span className="eb-kpi-icon-wrap" style={{ background: '#4F46E5', color: '#fff' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
                </svg>
              </span>
            </div>
            <div className="eb-kpi-value">${revenue.toLocaleString()}</div>
            <div className="eb-kpi-bottom">
              <span className="eb-kpi-sub" style={{ color: '#3730A3' }}>+12.4% vs last event</span>
              <svg width="76" height="26" viewBox="0 0 84 28" aria-hidden="true">
                <polyline points="0,22 14,18 28,20 42,11 56,13 70,5 84,3" fill="none" stroke="#4F46E5" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>

          {/* Card 2: Proposal Acceptance Rate (Light Emerald) */}
          <div className="eb-kpi-card eb-kpi-checkin">
            <div className="eb-kpi-top">
              <span className="eb-kpi-title" style={{ color: '#047857' }}>SPONSOR CONVERSION</span>
              <span className="eb-kpi-icon-wrap" style={{ background: '#10B981', color: '#fff' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path>
                  <path d="M9 15l2 2 4-4"></path>
                </svg>
              </span>
            </div>
            <div className="eb-kpi-value">{acceptancePct}%</div>
            <div className="eb-kpi-bottom">
              <span className="eb-kpi-sub" style={{ color: '#047857' }}>{acceptedQuotes} of {totalQuotes} accepted</span>
              <svg width="76" height="26" viewBox="0 0 84 28" aria-hidden="true">
                <polyline points="0,24 14,20 28,21 42,15 56,12 70,10 84,6" fill="none" stroke="#10B981" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>

          {/* Card 3: Social Reach (Light Amber) */}
          <div className="eb-kpi-card eb-kpi-social">
            <div className="eb-kpi-top">
              <span className="eb-kpi-title" style={{ color: '#B45309' }}>SOCIAL REACH</span>
              <span className="eb-kpi-icon-wrap" style={{ background: '#F59E0B', color: '#fff' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12h4l3-8 4 16 3-8h4"></path>
                </svg>
              </span>
            </div>
            <div className="eb-kpi-value">{socialReach}K</div>
            <div className="eb-kpi-bottom">
              <span className="eb-kpi-sub" style={{ color: '#B45309' }}>{sentimentPct}% positive</span>
              <svg width="76" height="26" viewBox="0 0 84 28" aria-hidden="true">
                <polyline points="0,20 14,22 28,14 42,16 56,8 70,10 84,4" fill="none" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>

          {/* Card 4: Profit Margin (Light Pink) */}
          <div className="eb-kpi-card eb-kpi-profit">
            <div className="eb-kpi-top">
              <span className="eb-kpi-title" style={{ color: '#BE185D' }}>PROFIT MARGIN</span>
              <span className="eb-kpi-icon-wrap" style={{ background: '#EC4899', color: '#fff' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 17l6-6 4 4 8-8M15 7h6v6"></path>
                </svg>
              </span>
            </div>
            <div className="eb-kpi-value">{profitMargin}%</div>
            <div className="eb-kpi-bottom">
              <span className="eb-kpi-sub" style={{ color: '#BE185D' }}>${netProfit.toLocaleString()} net</span>
              <svg width="76" height="26" viewBox="0 0 84 28" aria-hidden="true">
                <polyline points="0,18 14,14 28,17 42,9 56,11 70,6 84,5" fill="none" stroke="#EC4899" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        </section>

        {/* ── SECTION 3: TIMELINE & REVENUE BARS ── */}
        <section className="eb-mid-grid">
          {/* Today's Timeline */}
          <div className="eb-card">
            <div className="eb-card-header">
              <div className="eb-card-title">Today's timeline</div>
              <span className="eb-pill-purple">
                {todaySessions.length > 0 ? `${todaySessions.length} today` : `${schedule.length} in roster`}
              </span>
            </div>

            {displayTimelineSessions.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: '#6B7194', fontSize: '13px' }}>
                No sessions scheduled for today. Click "+ Add Event" below to schedule.
              </div>
            ) : (
              displayTimelineSessions.map((session) => {
                const isLive = session.status === 'In progress' || session.status === 'Live Now' || session.status === 'On stage';
                const isConcluded = session.status === 'Completed' || session.status === 'Concluded';
                const catStyle = CATEGORY_STYLES[session.category] || CATEGORY_STYLES.Keynote;

                return (
                  <div key={session.id} className="eb-timeline-item">
                    <span className="eb-tl-time">{session.startTime || session.time || '09:00 AM'}</span>
                    <span className="eb-tl-bar" style={{ background: catStyle.dot || '#10B981' }}></span>
                    <div className="eb-tl-body">
                      <div className="eb-tl-title">{session.title}</div>
                      <div className="eb-tl-sub">{session.stage || session.location || 'Main Amphitheater'}</div>
                    </div>
                    {isLive ? (
                      <span className="eb-badge-live">LIVE</span>
                    ) : isConcluded ? (
                      <span style={{ fontSize: '11px', fontWeight: 600, color: '#6B7194', background: '#F1F5F9', padding: '3px 8px', borderRadius: '99px' }}>
                        Done
                      </span>
                    ) : (
                      <span style={{ fontSize: '11px', fontWeight: 600, color: '#4F46E5', background: '#EEEDFD', padding: '3px 8px', borderRadius: '99px' }}>
                        Upcoming
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Revenue Bar Chart */}
          <div className="eb-card">
            <div className="eb-card-title">Revenue, last 7 days</div>
            <div className="eb-card-subtext">Total ${revenue.toLocaleString()}</div>

            <svg viewBox="0 0 340 166" width="100%" role="img" aria-label="Bar chart of revenue over seven days">
              <rect x="20" y="90" width="30" height="50" rx="9" fill="#C7C3F7"></rect>
              <text x="35" y="158" textAnchor="middle" fontSize="11" fontFamily="'DM Sans', sans-serif" fill="#6B7194">M</text>

              <rect x="66" y="68" width="30" height="72" rx="9" fill="#C7C3F7"></rect>
              <text x="81" y="158" textAnchor="middle" fontSize="11" fontFamily="'DM Sans', sans-serif" fill="#6B7194">T</text>

              <rect x="112" y="80" width="30" height="60" rx="9" fill="#C7C3F7"></rect>
              <text x="127" y="158" textAnchor="middle" fontSize="11" fontFamily="'DM Sans', sans-serif" fill="#6B7194">W</text>

              <rect x="158" y="44" width="30" height="96" rx="9" fill="#C7C3F7"></rect>
              <text x="173" y="158" textAnchor="middle" fontSize="11" fontFamily="'DM Sans', sans-serif" fill="#6B7194">T</text>

              <rect x="204" y="56" width="30" height="84" rx="9" fill="#C7C3F7"></rect>
              <text x="219" y="158" textAnchor="middle" fontSize="11" fontFamily="'DM Sans', sans-serif" fill="#6B7194">F</text>

              <rect x="250" y="16" width="30" height="124" rx="9" fill="#4F46E5"></rect>
              <text x="265" y="158" textAnchor="middle" fontSize="11" fontFamily="'DM Sans', sans-serif" fill="#6B7194">S</text>

              <rect x="296" y="50" width="30" height="90" rx="9" fill="#C7C3F7"></rect>
              <text x="311" y="158" textAnchor="middle" fontSize="11" fontFamily="'DM Sans', sans-serif" fill="#6B7194">S</text>
            </svg>
          </div>
        </section>

        {/* ── SECTION 4: PRODUCTION CALENDAR & EVENT TIMINGS ── */}
        <section className="eb-cal-section">
          {/* Section Heading with Icon */}
          <div className="eb-section-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span className="eb-section-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="16" rx="3"></rect>
                  <path d="M8 3v4M16 3v4M3 10h18"></path>
                </svg>
              </span>
              <div>
                <div className="eb-section-title-wrap">
                  <span className="eb-section-title">Production calendar &amp; event timings</span>
                  <span className="eb-pill-purple">{schedule.length} sessions</span>
                </div>
                <div className="eb-section-desc">Date calendar, live stage itinerary and push notifications.</div>
              </div>
            </div>

            <div className="eb-cal-header-actions">
              <button className="eb-btn-action-add" onClick={() => openAddModal(selectedDate)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                + Add Event
              </button>
              <button className="eb-btn-action-next" onClick={openAddModalNextDay}>
                + Add to Next Day
              </button>
            </div>
          </div>

          {/* Calendar + Schedule Grid */}
          <div className="eb-calendar-grid">
            {/* Left Column: Calendar Card */}
            <div className="eb-calendar-card">
              <div className="eb-cal-top">
                <div>
                  <div className="eb-cal-month">{MONTH_NAMES[calMonth]} {calYear}</div>
                  <div className="eb-cal-sub">Production schedule</div>
                </div>
                <div className="eb-cal-nav">
                  <button aria-label="Previous month" className="eb-cal-nav-btn" onClick={handlePrevMonth}>‹</button>
                  <button aria-label="Next month" className="eb-cal-nav-btn" onClick={handleNextMonth}>›</button>
                </div>
              </div>

              {/* Days of week */}
              <div className="eb-cal-days-grid">
                {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
                  <span key={d} className="eb-cal-dow">{d}</span>
                ))}

                {/* Leading empty cells */}
                {Array.from({ length: leadingEmptyCells }, (_, idx) => (
                  <span key={`empty-${idx}`}></span>
                ))}

                {/* Days of the month */}
                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                  const dayKey = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                  const isSelected = selectedDate === dayKey;
                  const isToday = dayKey === realTodayStr;
                  const daySessions = schedule.filter(s => s.date === dayKey);

                  let btnClass = 'eb-cal-day';
                  if (isSelected) {
                    btnClass += ' selected';
                  }
                  if (isToday) {
                    btnClass += ' is-today';
                  }

                  return (
                    <button
                      key={day}
                      className={btnClass}
                      onClick={() => {
                        setSelectedDate(dayKey); localStorage.setItem('evenbuzz_selected_date', dayKey);
                        if (dayKey === realTodayStr) setActiveTab('today');
                        else if (dayKey === '2026-10-12') setActiveTab('day1');
                        else if (dayKey === '2026-10-13') setActiveTab('day2');
                        else setActiveTab('custom');
                      }}
                    >
                      <span>{day}</span>
                      <span className="eb-cal-dots">
                        {daySessions.slice(0, 3).map((s, dotIdx) => {
                          const catStyle = CATEGORY_STYLES[s.category] || CATEGORY_STYLES.Keynote;
                          return (
                            <span
                              key={dotIdx}
                              style={{ background: isSelected ? '#FFFFFF' : catStyle.dot }}
                            />
                          );
                        })}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Selected Production Date Box */}
              <div className="eb-selected-date-box">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <span className="eb-sel-date-tag">
                    {selectedDate === 'all' ? 'ALL PRODUCTION DATES' : 'SELECTED PRODUCTION DATE'}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="eb-quick-date-btn"
                      onClick={() => openAddModal(selectedDate)}
                      title="Add session to selected date"
                    >
                      + Add Event
                    </button>
                    <button
                      className="eb-quick-date-btn"
                      style={{ background: '#FFF3D6', color: '#B45309', borderColor: '#FDE68A' }}
                      onClick={openAddModalNextDay}
                      title="Add session to next day"
                    >
                      + Add to Next Day
                    </button>
                  </div>
                </div>

                <span className="eb-sel-date-text">{formatDateDisplay(selectedDate)}</span>

                <div className="eb-sel-date-meta">
                  <span className="eb-sel-sessions-count">
                    {filteredSessions.length} session{filteredSessions.length === 1 ? '' : 's'}
                  </span>
                  {hasLiveActive ? (
                    <span className="eb-sel-live-tag">
                      <span className="eb-green-dot"></span>Live session active
                    </span>
                  ) : (
                    <span style={{ color: '#6B7194', fontSize: '13px', fontWeight: 600 }}>
                      {filteredSessions.length > 0 ? 'Production scheduled' : 'No sessions'}
                    </span>
                  )}
                </div>
              </div>

              {/* Day filter tabs */}
              <div className="eb-cal-tabs">
                <button
                  className={`eb-cal-tab ${selectedDate === realTodayStr && activeTab === 'today' ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedDate(realTodayStr); localStorage.setItem('evenbuzz_selected_date', realTodayStr);
                    setActiveTab('today');
                    const d = new Date();
                    setCalYear(d.getFullYear());
                    setCalMonth(d.getMonth());
                  }}
                >
                  Today ({new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})
                </button>
                <button
                  className={`eb-cal-tab ${selectedDate === '2026-10-12' && activeTab === 'day1' ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedDate('2026-10-12'); localStorage.setItem('evenbuzz_selected_date', '2026-10-12');
                    setActiveTab('day1');
                    setCalYear(2026);
                    setCalMonth(9);
                  }}
                >
                  Day 1 (Oct 12)
                </button>
                <button
                  className={`eb-cal-tab ${selectedDate === '2026-10-13' && activeTab === 'day2' ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedDate('2026-10-13'); localStorage.setItem('evenbuzz_selected_date', '2026-10-13');
                    setActiveTab('day2');
                    setCalYear(2026);
                    setCalMonth(9);
                  }}
                >
                  Day 2 (Oct 13)
                </button>
                <button
                  className={`eb-cal-tab ${activeTab === 'roster' ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedDate('all');
                    setActiveTab('roster');
                  }}
                >
                  Full roster
                </button>
                {selectedDate !== realTodayStr && selectedDate !== '2026-10-12' && selectedDate !== '2026-10-13' && selectedDate !== 'all' && (
                  <button className="eb-cal-tab active">
                    {formatDateDisplay(selectedDate)}
                  </button>
                )}
              </div>
            </div>

            {/* Right Column: Sessions List */}
            <div className="eb-sessions-list">
              {filteredSessions.length === 0 ? (
                <div className="eb-empty-sessions">
                  <div className="eb-empty-icon">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                      <line x1="16" y1="2" x2="16" y2="6"></line>
                      <line x1="8" y1="2" x2="8" y2="6"></line>
                      <line x1="3" y1="10" x2="21" y2="10"></line>
                    </svg>
                  </div>
                  <div className="eb-empty-title">No sessions scheduled for {formatDateDisplay(selectedDate)}</div>
                  <div className="eb-empty-sub">
                    There are currently no events or stages scheduled on this date. Click below to add a session.
                  </div>
                  <div className="eb-empty-buttons">
                    <button className="eb-btn-action-add" onClick={() => openAddModal(selectedDate)}>
                      + Add Event to This Date
                    </button>
                    <button className="eb-btn-action-next" onClick={openAddModalNextDay}>
                      + Add to Next Day
                    </button>
                  </div>
                </div>
              ) : (
                filteredSessions.map((session) => {
                  const isLive = session.status === 'In progress' || session.status === 'Live Now' || session.status === 'On stage';
                  const isConcluded = session.status === 'Completed' || session.status === 'Concluded';
                  const catStyle = CATEGORY_STYLES[session.category] || CATEGORY_STYLES.Keynote;

                  return (
                    <div
                      key={session.id}
                      className={`eb-session-card ${isLive ? 'active-live' : ''}`}
                    >
                      <div className="eb-session-time-col">
                        <span className="eb-session-time">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="9"></circle>
                            <path d="M12 7v5l3 2"></path>
                          </svg>
                          {session.startTime}
                        </span>
                        <span className="eb-session-duration">
                          {session.endTime ? `until ${session.endTime} · ` : ''}{session.day || formatDateDisplay(session.date)}
                        </span>
                        {isConcluded ? (
                          <span className="eb-session-status-pill concluded">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="9"></circle>
                              <path d="M8 12l3 3 5-6"></path>
                            </svg>
                            Concluded
                          </span>
                        ) : isLive ? (
                          <span className="eb-session-status-pill on-stage">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="9"></circle>
                              <path d="M8 12l3 3 5-6"></path>
                            </svg>
                            On stage
                          </span>
                        ) : (
                          <span className="eb-session-status-pill" style={{ background: '#EEEDFD', color: '#4F46E5' }}>
                            Upcoming
                          </span>
                        )}
                      </div>

                      <div className="eb-session-detail-col">
                        <div className="eb-session-meta-row">
                          <span className="eb-badge-type" style={{ color: catStyle.color, background: catStyle.bg }}>
                            {session.category}
                          </span>
                          <span className="eb-session-venue">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"></path>
                              <circle cx="12" cy="10" r="2.5"></circle>
                            </svg>
                            {session.stage || session.location || 'Main Amphitheater Stage'}
                          </span>
                        </div>
                        <div className="eb-session-name">{session.title}</div>
                        {session.speaker && (
                          <span className="eb-session-speaker">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="8" r="4"></circle>
                              <path d="M4 21a8 8 0 0 1 16 0"></path>
                            </svg>
                            {session.speaker}
                          </span>
                        )}
                        {session.description && (
                          <div className="eb-session-desc">{session.description}</div>
                        )}
                      </div>

                      <div className="eb-session-action-col">
                        {isLive ? (
                          <span className="eb-badge-live-now">Live now</span>
                        ) : (
                          <span className="eb-status-italic">{session.status || 'Scheduled'}</span>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <select
                            aria-label="Session status"
                            className="eb-status-select"
                            value={isLive ? 'In progress' : isConcluded ? 'Completed' : 'Upcoming'}
                            onChange={(e) => handleStatusChange(session.id, e.target.value)}
                          >
                            <option value="Upcoming">Upcoming</option>
                            <option value="In progress">In progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                          <button
                            type="button"
                            className="eb-session-delete-btn"
                            title="Delete session"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSessionToDelete(session);
                            }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="3 6 5 6 21 6"></polyline>
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* ── ADD EVENT MODAL ── */}
        {showAddModal && (
          <div className="eb-modal-backdrop" onClick={() => setShowAddModal(false)}>
            <div className="eb-modal-box" onClick={e => e.stopPropagation()}>
              <div className="eb-modal-header">
                <div className="eb-modal-title">Add Event Session</div>
                <button className="eb-modal-close-btn" onClick={() => setShowAddModal(false)}>✕</button>
              </div>

              <form onSubmit={handleSaveSession}>
                <div className="eb-modal-body">
                  <div className="eb-form-group">
                    <label className="eb-form-label">Session Title *</label>
                    <input
                      type="text"
                      required
                      className="eb-form-input"
                      placeholder="e.g. VIP Sunset Acoustic Set"
                      value={newItem.title}
                      onChange={e => setNewItem({ ...newItem, title: e.target.value })}
                    />
                  </div>

                  <div className="eb-form-row">
                    <div className="eb-form-group">
                      <label className="eb-form-label">Speaker / Artist</label>
                      <input
                        type="text"
                        className="eb-form-input"
                        placeholder="e.g. DJ Lumina"
                        value={newItem.speaker}
                        onChange={e => setNewItem({ ...newItem, speaker: e.target.value })}
                      />
                    </div>
                    <div className="eb-form-group">
                      <label className="eb-form-label">Stage / Venue</label>
                      <select
                        className="eb-form-select"
                        value={newItem.stage}
                        onChange={e => setNewItem({ ...newItem, stage: e.target.value })}
                      >
                        <option>Main Amphitheater Stage</option>
                        <option>Acoustic Sound Lab</option>
                        <option>Sky Arena &amp; Outdoor Lawn</option>
                        <option>VIP Sky Lounge</option>
                        <option>Gate 1 to 4 Main Concourse</option>
                        <option>Sound Lab Studio B</option>
                      </select>
                    </div>
                  </div>

                  <div className="eb-form-group">
                    <label className="eb-form-label">Event Date</label>
                    <input
                      type="date"
                      required
                      className="eb-form-input"
                      value={newItem.date}
                      onChange={e => setNewItem({ ...newItem, date: e.target.value })}
                    />
                    <div className="eb-quick-dates">
                      <button
                        type="button"
                        className="eb-quick-date-btn"
                        onClick={() => setNewItem({ ...newItem, date: '2026-10-12' })}
                      >
                        Day 1 (Oct 12)
                      </button>
                      <button
                        type="button"
                        className="eb-quick-date-btn"
                        onClick={() => setNewItem({ ...newItem, date: '2026-10-13' })}
                      >
                        Day 2 (Oct 13)
                      </button>
                      <button
                        type="button"
                        className="eb-quick-date-btn"
                        style={{ background: '#FFF3D6', color: '#B45309' }}
                        onClick={() => setNewItem({ ...newItem, date: getNextDateString(selectedDate) })}
                      >
                        Next Day ({formatDateDisplay(getNextDateString(selectedDate))})
                      </button>
                    </div>
                  </div>

                  <div className="eb-form-row">
                    <div className="eb-form-group">
                      <label className="eb-form-label">Start Time</label>
                      <input
                        type="text"
                        className="eb-form-input"
                        placeholder="10:00 AM"
                        value={newItem.startTime}
                        onChange={e => setNewItem({ ...newItem, startTime: e.target.value })}
                      />
                    </div>
                    <div className="eb-form-group">
                      <label className="eb-form-label">End Time</label>
                      <input
                        type="text"
                        className="eb-form-input"
                        placeholder="11:30 AM"
                        value={newItem.endTime}
                        onChange={e => setNewItem({ ...newItem, endTime: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="eb-form-row">
                    <div className="eb-form-group">
                      <label className="eb-form-label">Category</label>
                      <select
                        className="eb-form-select"
                        value={newItem.category}
                        onChange={e => setNewItem({ ...newItem, category: e.target.value })}
                      >
                        <option value="Keynote">Keynote</option>
                        <option value="Workshop">Workshop</option>
                        <option value="Performance">Performance</option>
                        <option value="Production">Production</option>
                        <option value="Networking">Networking</option>
                        <option value="Operations">Operations</option>
                      </select>
                    </div>
                    <div className="eb-form-group">
                      <label className="eb-form-label">Initial Status</label>
                      <select
                        className="eb-form-select"
                        value={newItem.status}
                        onChange={e => setNewItem({ ...newItem, status: e.target.value })}
                      >
                        <option value="Upcoming">Upcoming</option>
                        <option value="In progress">In progress</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>
                  </div>

                  <div className="eb-form-group">
                    <label className="eb-form-label">Description / Production Notes</label>
                    <textarea
                      className="eb-form-textarea"
                      placeholder="Session agenda, rider requirements, or technical overview..."
                      value={newItem.description}
                      onChange={e => setNewItem({ ...newItem, description: e.target.value })}
                    />
                  </div>
                </div>

                <div className="eb-modal-footer">
                  <button type="button" className="eb-btn-cancel" onClick={() => setShowAddModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="eb-btn-submit">
                    Save Event Session
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── DELETE CONFIRMATION MODAL ── */}
        {sessionToDelete && (
          <div className="eb-modal-backdrop" onClick={() => setSessionToDelete(null)}>
            <div className="eb-modal-box" style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
              <div className="eb-modal-header">
                <div className="eb-modal-title" style={{ color: '#EF4444', display: 'flex', alignItems: 'center', gap: 8, fontSize: 18 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                  Delete Event Session?
                </div>
                <button className="eb-modal-close-btn" onClick={() => setSessionToDelete(null)}>✕</button>
              </div>

              <div className="eb-modal-body" style={{ gap: 12 }}>
                <p style={{ margin: 0, fontSize: 14, color: '#0E1020', lineHeight: 1.5, fontWeight: 500 }}>
                  Are you sure you want to delete <strong>"{sessionToDelete.title}"</strong> from the production itinerary?
                </p>
                <div style={{ fontSize: 13, color: '#4B5078', background: '#F8F9FD', padding: '12px 14px', borderRadius: 12, border: '1px solid #E6E8F0', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div>📅 <strong>Date:</strong> {formatDateDisplay(sessionToDelete.date)}</div>
                  <div>⏰ <strong>Time:</strong> {sessionToDelete.startTime} {sessionToDelete.endTime ? `- ${sessionToDelete.endTime}` : ''}</div>
                  <div>📍 <strong>Stage:</strong> {sessionToDelete.stage || 'Main Amphitheater Stage'}</div>
                </div>
              </div>

              <div className="eb-modal-footer">
                <button type="button" className="eb-btn-cancel" onClick={() => setSessionToDelete(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="eb-btn-submit"
                  style={{ background: '#EF4444' }}
                  onClick={() => confirmDeleteSession(sessionToDelete.id)}
                >
                  Yes, Delete Session
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── TOAST NOTIFICATION ── */}
        {toastMessage && (
          <div style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            background: '#0E1020',
            color: '#FFFFFF',
            padding: '12px 20px',
            borderRadius: 14,
            boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
            fontSize: 14,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            zIndex: 10000,
            animation: 'ebSlideUp 0.2s ease',
          }}>
            <span style={{ color: '#10B981', fontWeight: 700 }}>✓</span>
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}
