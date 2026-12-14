import { useState, useEffect } from 'react';
import {
  CalendarDays, Clock, Bell, BellRing, BellOff, MapPin, User,
  Plus, Search, CheckCircle2,
  ChevronRight, ChevronLeft, X, Volume2, ShieldCheck,
  LayoutGrid, List, Calendar as CalendarIcon
} from 'lucide-react';
import {
  getEventSchedule,
  saveEventScheduleItem,
  deleteEventScheduleItem,
  toggleEventScheduleReminder
} from '../lib/eventOperationsService';
import {
  getNotificationPermission,
  requestNotificationPermission,
  sendTestNotification,
  toggleEventReminder,
  hasSessionReminder,
  evaluateRemindersAgainstSchedule,
  getSavedReminders
} from '../lib/notificationService';

const CATEGORY_COLORS = {
  Keynote: { bg: '#EEF2FF', text: '#4F46E5', border: 'rgba(99,102,241,0.25)', dot: '#6366F1' },
  Performance: { bg: '#FCE7F3', text: '#DB2777', border: 'rgba(236,72,153,0.25)', dot: '#EC4899' },
  Workshop: { bg: '#D1FAE5', text: '#059669', border: 'rgba(16,185,129,0.25)', dot: '#10B981' },
  Production: { bg: '#FEF3C7', text: '#D97706', border: 'rgba(245,158,11,0.25)', dot: '#F59E0B' },
  Networking: { bg: '#EDE9FE', text: '#7C3AED', border: 'rgba(139,92,246,0.25)', dot: '#8B5CF6' },
  Operations: { bg: '#CFFAFE', text: '#0891B2', border: 'rgba(6,182,212,0.25)', dot: '#06B6D4' },
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function EventScheduleSection() {
  const [schedule, setSchedule] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [permission, setPermission] = useState('default');
  const [showAddModal, setShowAddModal] = useState(false);
  const [toastAlert, setToastAlert] = useState(null);
  const [remindersCount, setRemindersCount] = useState(0);

  const getLocalTodayString = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const realTodayStr = getLocalTodayString();
  const realToday = new Date();

  // Calendar State (Synchronized with Real-Time Clock)
  const [calendarYear, setCalendarYear] = useState(realToday.getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(realToday.getMonth());
  const [selectedDate, setSelectedDate] = useState(realTodayStr);
  const [viewMode, setViewMode] = useState('split'); // 'split' | 'matrix'

  // New item form state
  const [newItem, setNewItem] = useState({
    title: '',
    speaker: '',
    stage: 'Main Amphitheater Stage',
    day: 'Day 1',
    date: realTodayStr,
    startTime: '12:00 PM',
    endTime: '01:00 PM',
    category: 'Performance',
    location: 'Sector A',
    capacity: 1000,
    description: '',
  });

  useEffect(() => {
    loadScheduleData();
    updatePermission();

    const handlePushAlert = (e) => {
      setToastAlert(e.detail);
      setTimeout(() => setToastAlert(null), 6000);
    };

    window.addEventListener('crowdiq:push_alert', handlePushAlert);
    const handleScheduleUpdated = (e) => {
      loadScheduleData();
      if (e?.detail?.date) {
        const itemDate = e.detail.date;
        setSelectedDate(itemDate);
        localStorage.setItem('evenbuzz_selected_date', itemDate);
        const parts = itemDate.split('-');
        if (parts.length === 3) {
          setCalendarYear(parseInt(parts[0], 10));
          setCalendarMonth(parseInt(parts[1], 10) - 1);
        }
      }
    };
    window.addEventListener('evenbuzz:schedule_updated', handleScheduleUpdated);

    const interval = setInterval(() => {
      const current = getEventSchedule();
      evaluateRemindersAgainstSchedule(current);
    }, 10000);

    return () => {
      window.removeEventListener('crowdiq:push_alert', handlePushAlert);
      window.removeEventListener('evenbuzz:schedule_updated', handleScheduleUpdated);
      clearInterval(interval);
    };
  }, []);

  const updatePermission = () => {
    setPermission(getNotificationPermission());
    setRemindersCount(getSavedReminders().length);
  };

  const loadScheduleData = () => {
    const data = getEventSchedule();
    setSchedule(data);
    setRemindersCount(getSavedReminders().length);
  };

  const handleRequestPermission = async () => {
    const res = await requestNotificationPermission();
    setPermission(res);
    if (res === 'granted') {
      sendTestNotification();
    }
  };

  const handleTestNotification = async () => {
    await sendTestNotification();
    updatePermission();
  };

  const handleToggleReminder = async (item, minutes = 15) => {
    await toggleEventReminder(item, minutes);
    toggleEventScheduleReminder(item.id, minutes);
    loadScheduleData();
    updatePermission();
  };

  const handleStatusChange = (id, newStatus) => {
    const updated = schedule.map(s => s.id === id ? { ...s, status: newStatus } : s);
    setSchedule(updated);
    saveEventScheduleItem({ id, status: newStatus });
  };

  const handleDelete = (id) => {
    if (window.confirm('Remove this session from the schedule?')) {
      deleteEventScheduleItem(id);
      loadScheduleData();
    }
  };

  const handleAddItem = (e) => {
    e.preventDefault();
    if (!newItem.title) return;
    saveEventScheduleItem(newItem);
    setShowAddModal(false);
    setNewItem({
      title: '',
      speaker: '',
      stage: 'Main Amphitheater Stage',
      day: 'Day 1',
      date: selectedDate !== 'All' ? selectedDate : realTodayStr,
      startTime: '12:00 PM',
      endTime: '01:00 PM',
      category: 'Performance',
      location: 'Sector A',
      capacity: 1000,
      description: '',
    });
    loadScheduleData();
  };

  // Calendar Math
  const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const firstDayOfWeek = (new Date(calendarYear, calendarMonth, 1).getDay() + 6) % 7; // Monday = 0

  const handlePrevMonth = () => {
    if (calendarMonth === 0) {
      setCalendarMonth(11);
      setCalendarYear(y => y - 1);
    } else {
      setCalendarMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calendarMonth === 11) {
      setCalendarMonth(0);
      setCalendarYear(y => y + 1);
    } else {
      setCalendarMonth(m => m + 1);
    }
  };

  // Build calendar matrix cells
  const calendarCells = [];
  for (let i = 0; i < firstDayOfWeek; i++) {
    calendarCells.push({ empty: true, key: `empty-${i}` });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const sessionsOnDate = schedule.filter(s => s.date === dStr);
    calendarCells.push({
      dateNum: d,
      dateString: dStr,
      sessions: sessionsOnDate,
      isToday: dStr === realTodayStr,
      isSelected: selectedDate === dStr,
      key: `day-${d}`,
    });
  }

  // Filtered sessions
  const filteredSchedule = schedule.filter(item => {
    const matchDate = selectedDate === 'All' || item.date === selectedDate;
    const matchCat = selectedCategory === 'All' || item.category === selectedCategory;
    const matchSearch = !searchQuery ||
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.speaker && item.speaker.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (item.stage && item.stage.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchDate && matchCat && matchSearch;
  });

  const categories = ['All', 'Keynote', 'Performance', 'Workshop', 'Production', 'Networking', 'Operations'];

  // Formatted date label for briefing
  const selectedDateLabel = selectedDate === 'All'
    ? 'All Event Production Dates'
    : new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
    });

  return (
    <div style={{ marginBottom: 32 }}>
      {/* ── Floating Notification Toast Alert ── */}
      {toastAlert && (
        <div style={{
          position: 'fixed',
          top: 24,
          right: 24,
          zIndex: 9999,
          background: 'rgba(15, 23, 42, 0.95)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(99,102,241,0.4)',
          borderRadius: 14,
          padding: '16px 20px',
          boxShadow: '0 16px 40px rgba(0,0,0,0.45), 0 0 20px rgba(99,102,241,0.3)',
          maxWidth: 380,
          animation: 'slideInRight 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
          display: 'flex',
          gap: 14,
          alignItems: 'flex-start',
        }}>
          <div style={{
            width: 40, height: 40, borderRadius: 10,
            background: 'linear-gradient(135deg, #6366F1, #8B5CF6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', flexShrink: 0,
            boxShadow: '0 4px 12px rgba(99,102,241,0.4)'
          }}>
            <BellRing size={20} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#FFFFFF', marginBottom: 4 }}>
                {toastAlert.title}
              </div>
              <button
                onClick={() => setToastAlert(null)}
                style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: 0 }}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ fontSize: '0.78rem', color: '#CBD5E1', lineHeight: 1.45 }}>
              {toastAlert.body}
            </div>
            <div style={{ fontSize: '0.68rem', color: '#818CF8', marginTop: 6, fontWeight: 600 }}>
              Evenbuzz Push Engine • {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
        </div>
      )}

      {/* ── Section Control Header & Push Notification Toolbar ── */}
      <div style={{
        background: 'linear-gradient(135deg, #FFFFFF, #F8FAFC)',
        border: '1px solid var(--border)',
        borderRadius: 18,
        padding: '20px 24px',
        boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
        marginBottom: 20,
      }}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 16,
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 36, height: 36, borderRadius: 10,
                background: 'linear-gradient(135deg, #6366F1, #4F46E5)',
                color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(99,102,241,0.3)',
              }}>
                <CalendarDays size={18} />
              </div>
              <div>
                <h2 style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.25rem', fontWeight: 800,
                  color: 'var(--text-primary)',
                  display: 'flex', alignItems: 'center', gap: 8,
                }}>
                  Production Calendar & Event Timings
                  <span style={{
                    fontSize: '0.7rem', fontWeight: 700,
                    padding: '3px 9px', borderRadius: 99,
                    background: '#EEF2FF', color: '#4F46E5',
                    border: '1px solid rgba(99,102,241,0.2)',
                  }}>
                    {schedule.length} Sessions
                  </span>
                </h2>
                <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  Interactive date calendar, real-time stage itinerary, and automated web push notifications
                </p>
              </div>
            </div>
          </div>

          {/* Action Buttons & View Mode Toggle */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {/* View Mode Toggle */}
            <div style={{
              display: 'flex', background: 'var(--bg)',
              borderRadius: 10, padding: 3, border: '1px solid var(--border)',
            }}>
              <button
                onClick={() => setViewMode('split')}
                style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '5px 12px', borderRadius: 8, border: 'none',
                  fontSize: '0.74rem', fontWeight: viewMode === 'split' ? 700 : 500,
                  background: viewMode === 'split' ? 'white' : 'transparent',
                  color: viewMode === 'split' ? 'var(--text-primary)' : 'var(--text-muted)',
                  boxShadow: viewMode === 'split' ? '0 2px 6px rgba(0,0,0,0.06)' : 'none',
                  cursor: 'pointer', transition: 'all 0.15s',
                }}
              >
                <List size={13} /> Timeline View
              </button>
              <button
                onClick={() => setViewMode('matrix')}
                style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '5px 12px', borderRadius: 8, border: 'none',
                  fontSize: '0.74rem', fontWeight: viewMode === 'matrix' ? 700 : 500,
                  background: viewMode === 'matrix' ? 'white' : 'transparent',
                  color: viewMode === 'matrix' ? 'var(--text-primary)' : 'var(--text-muted)',
                  boxShadow: viewMode === 'matrix' ? '0 2px 6px rgba(0,0,0,0.06)' : 'none',
                  cursor: 'pointer', transition: 'all 0.15s',
                }}
              >
                <LayoutGrid size={13} /> Month Matrix
              </button>
            </div>

            {/* Push Notification Status */}
            {permission === 'granted' ? (
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '6px 12px', borderRadius: 99,
                background: '#D1FAE5', border: '1px solid rgba(16,185,129,0.3)',
                color: '#065F46', fontSize: '0.74rem', fontWeight: 700,
              }}>
                <ShieldCheck size={14} color="#059669" />
                Push Active ({remindersCount})
              </div>
            ) : permission === 'denied' ? (
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '6px 12px', borderRadius: 99,
                background: '#FEE2E2', border: '1px solid rgba(239,68,68,0.25)',
                color: '#991B1B', fontSize: '0.74rem', fontWeight: 600,
              }}>
                <BellOff size={14} /> Blocked
              </div>
            ) : (
              <button
                onClick={handleRequestPermission}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '7px 14px', borderRadius: 10,
                  background: 'linear-gradient(135deg, #6366F1, #8B5CF6)',
                  color: 'white', border: 'none',
                  fontSize: '0.75rem', fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(99,102,241,0.3)',
                }}
              >
                <BellRing size={13} /> Enable Push
              </button>
            )}

            <button
              onClick={handleTestNotification}
              title="Test browser push alert right now"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 12px', borderRadius: 10,
                background: 'var(--bg)', border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
                fontSize: '0.74rem', fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Volume2 size={13} /> Test Alert
            </button>

            <button
              onClick={() => setShowAddModal(true)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 14px', borderRadius: 10,
                background: 'var(--text-primary)', color: 'white',
                border: 'none', fontSize: '0.74rem', fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Plus size={14} /> Add Session
            </button>
          </div>
        </div>

        {/* ── Search & Track Filters ── */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          paddingTop: 14,
          borderTop: '1px solid var(--border-light)',
        }}>
          {/* Active Date Indicator & Reset Button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              Filtering: <strong style={{ color: '#4F46E5' }}>{selectedDateLabel}</strong>
            </span>
            {selectedDate !== 'All' && (
              <button
                onClick={() => setSelectedDate('All')}
                style={{
                  fontSize: '0.68rem', fontWeight: 700,
                  padding: '2px 8px', borderRadius: 6,
                  border: '1px solid #C7D2FE', background: '#EEF2FF',
                  color: '#4F46E5', cursor: 'pointer',
                }}
              >
                Show All Dates
              </button>
            )}
          </div>

          {/* Search bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: '1 1 220px', maxWidth: 280 }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8,
              background: 'white', border: '1px solid var(--border)',
              borderRadius: 8, padding: '5px 10px', width: '100%',
            }}>
              <Search size={13} color="var(--text-muted)" />
              <input
                type="text"
                placeholder="Search sessions, artists..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  border: 'none', outline: 'none', background: 'transparent',
                  fontSize: '0.74rem', width: '100%', color: 'var(--text-primary)',
                }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: 0 }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {/* Category Chips */}
          <div style={{ display: 'flex', gap: 5, overflowX: 'auto', paddingBottom: 2 }}>
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 99,
                  fontSize: '0.68rem',
                  fontWeight: selectedCategory === cat ? 700 : 500,
                  cursor: 'pointer',
                  border: selectedCategory === cat ? '1px solid rgba(99,102,241,0.4)' : '1px solid var(--border)',
                  background: selectedCategory === cat ? '#6366F1' : 'white',
                  color: selectedCategory === cat ? 'white' : 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.12s',
                }}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════
          MODE 1: SPLIT CALENDAR & TIMELINE VIEW (Executive Pro)
          ══════════════════════════════════════════════════════════════ */}
      {viewMode === 'split' && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(280px, 320px) 1fr',
          gap: 20,
          alignItems: 'start',
        }}>
          {/* ── LEFT: INTERACTIVE PRODUCTION CALENDAR CARD ── */}
          <div style={{
            background: 'white',
            border: '1px solid var(--border)',
            borderRadius: 16,
            padding: '20px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
          }}>
            {/* Month Navigator Header */}
            <div style={{
              display: 'flex', justifyContent: 'space-between',
              alignItems: 'center', marginBottom: 14,
            }}>
              <div>
                <h3 style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1rem', fontWeight: 800,
                  color: 'var(--text-primary)',
                }}>
                  {MONTH_NAMES[calendarMonth]} {calendarYear}
                </h3>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  Production Schedule
                </span>
              </div>

              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  onClick={handlePrevMonth}
                  style={{
                    width: 28, height: 28, borderRadius: 6,
                    border: '1px solid var(--border)', background: 'var(--bg)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', color: 'var(--text-secondary)',
                  }}
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  onClick={handleNextMonth}
                  style={{
                    width: 28, height: 28, borderRadius: 6,
                    border: '1px solid var(--border)', background: 'var(--bg)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', color: 'var(--text-secondary)',
                  }}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>

            {/* Day of Week Headers */}
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)',
              textAlign: 'center', marginBottom: 8,
            }}>
              {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d, i) => (
                <span key={i} style={{
                  fontSize: '0.68rem', fontWeight: 700,
                  color: 'var(--text-muted)',
                }}>
                  {d}
                </span>
              ))}
            </div>

            {/* Calendar Day Grid */}
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 4,
            }}>
              {calendarCells.map((cell) => {
                if (cell.empty) {
                  return <div key={cell.key} style={{ height: 38 }} />;
                }

                const hasSessions = cell.sessions.length > 0;
                const isSelected = cell.isSelected;
                const isToday = cell.isToday;

                return (
                  <button
                    key={cell.key}
                    onClick={() => {
                      setSelectedDate(cell.dateString);
                      localStorage.setItem('evenbuzz_selected_date', cell.dateString);
                    }}
                    style={{
                      height: 38,
                      borderRadius: 8,
                      border: isSelected
                        ? '1.5px solid #6366F1'
                        : isToday
                          ? '1px dashed #A5B4FC'
                          : '1px solid transparent',
                      background: isSelected
                        ? '#EEF2FF'
                        : isToday
                          ? 'rgba(99,102,241,0.06)'
                          : 'transparent',
                      color: isSelected
                        ? '#4338CA'
                        : isToday
                          ? '#6366F1'
                          : 'var(--text-primary)',
                      fontWeight: isSelected || isToday ? 800 : 500,
                      fontSize: '0.76rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      position: 'relative',
                      transition: 'all 0.12s ease',
                    }}
                    onMouseEnter={e => {
                      if (!isSelected) e.currentTarget.style.background = 'var(--bg)';
                    }}
                    onMouseLeave={e => {
                      if (!isSelected && !isToday) e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <span>{cell.dateNum}</span>

                    {/* Indicator dots for sessions */}
                    {hasSessions && (
                      <div style={{ display: 'flex', gap: 2, marginTop: 2 }}>
                        {cell.sessions.slice(0, 3).map((s, idx) => (
                          <span
                            key={idx}
                            style={{
                              width: 4, height: 4, borderRadius: '50%',
                              background: CATEGORY_COLORS[s.category]?.dot || '#6366F1',
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Date Briefing Box */}
            <div style={{
              marginTop: 18,
              padding: '14px',
              borderRadius: 12,
              background: 'var(--bg)',
              border: '1px solid var(--border)',
            }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                SELECTED PRODUCTION DATE
              </div>
              <div style={{
                fontFamily: 'var(--font-display)',
                fontSize: '0.88rem', fontWeight: 800,
                color: 'var(--text-primary)', marginTop: 2,
              }}>
                {selectedDateLabel}
              </div>

              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border-light)',
                fontSize: '0.72rem', color: 'var(--text-secondary)',
              }}>
                <span>
                  <strong>{filteredSchedule.length}</strong> Sessions
                </span>
                <span style={{ color: '#059669', fontWeight: 600 }}>
                  ● {filteredSchedule.filter(s => s.status === 'Live Now').length > 0 ? 'Live Session Active' : 'On Schedule'}
                </span>
              </div>
            </div>

            {/* Quick date jumps */}
            <div style={{ marginTop: 14, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                onClick={() => {
                  setSelectedDate(realTodayStr);
                  const d = new Date();
                  setCalendarMonth(d.getMonth());
                  setCalendarYear(d.getFullYear());
                }}
                style={{
                  padding: '4px 10px', borderRadius: 99,
                  fontSize: '0.68rem', fontWeight: 700,
                  background: selectedDate === realTodayStr ? '#6366F1' : '#EEF2FF',
                  color: selectedDate === realTodayStr ? 'white' : '#4F46E5',
                  border: '1px solid #C7D2FE', cursor: 'pointer',
                }}
              >
                ● Today ({new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})
              </button>
              <button
                onClick={() => setSelectedDate('2026-10-12')}
                style={{
                  padding: '4px 10px', borderRadius: 99,
                  fontSize: '0.68rem', fontWeight: 700,
                  background: selectedDate === '2026-10-12' ? '#6366F1' : '#F1F5F9',
                  color: selectedDate === '2026-10-12' ? 'white' : 'var(--text-secondary)',
                  border: 'none', cursor: 'pointer',
                }}
              >
                Day 1 (Oct 12)
              </button>
              <button
                onClick={() => setSelectedDate('2026-10-13')}
                style={{
                  padding: '4px 10px', borderRadius: 99,
                  fontSize: '0.68rem', fontWeight: 700,
                  background: selectedDate === '2026-10-13' ? '#6366F1' : '#F1F5F9',
                  color: selectedDate === '2026-10-13' ? 'white' : 'var(--text-secondary)',
                  border: 'none', cursor: 'pointer',
                }}
              >
                Day 2 (Oct 13)
              </button>
              <button
                onClick={() => setSelectedDate('All')}
                style={{
                  padding: '4px 10px', borderRadius: 99,
                  fontSize: '0.68rem', fontWeight: 700,
                  background: selectedDate === 'All' ? '#6366F1' : '#F1F5F9',
                  color: selectedDate === 'All' ? 'white' : 'var(--text-secondary)',
                  border: 'none', cursor: 'pointer',
                }}
              >
                Full Roster
              </button>
            </div>
          </div>

          {/* ── RIGHT: SESSION TIMELINE & REMINDER ACTIONS ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {filteredSchedule.map((session) => {
              const catStyle = CATEGORY_COLORS[session.category] || CATEGORY_COLORS.Keynote;
              const isLive = session.status === 'Live Now';
              const isCompleted = session.status === 'Completed';
              const hasReminder = hasSessionReminder(session.id) || session.reminderSet;

              return (
                <div
                  key={session.id}
                  style={{
                    background: 'white',
                    border: isLive ? '1.5px solid #10B981' : '1px solid var(--border)',
                    borderRadius: 16,
                    padding: '18px 22px',
                    boxShadow: isLive
                      ? '0 6px 24px rgba(16,185,129,0.12), 0 0 0 1px rgba(16,185,129,0.2)'
                      : '0 2px 8px rgba(0,0,0,0.02)',
                    transition: 'all 0.18s ease',
                    position: 'relative',
                    opacity: isCompleted ? 0.75 : 1,
                  }}
                >
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: '150px 1fr auto',
                    gap: 18,
                    alignItems: 'center',
                  }}>
                    {/* 1. Time Column */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <Clock size={14} color="#6366F1" />
                        <span style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '0.92rem', fontWeight: 800,
                          color: 'var(--text-primary)',
                        }}>
                          {session.startTime}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                        until {session.endTime} • {session.day}
                      </div>

                      {/* Status Badge */}
                      {isLive ? (
                        <div style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6,
                          background: '#D1FAE5', border: '1px solid rgba(16,185,129,0.4)',
                          padding: '3px 9px', borderRadius: 99,
                          color: '#065F46', fontSize: '0.68rem', fontWeight: 800,
                        }}>
                          <span style={{
                            width: 6, height: 6, borderRadius: '50%',
                            background: '#10B981', boxShadow: '0 0 6px #10B981',
                            display: 'inline-block',
                          }} />
                          LIVE NOW
                        </div>
                      ) : isCompleted ? (
                        <div style={{
                          display: 'inline-flex', alignItems: 'center', gap: 4,
                          background: '#F1F5F9', color: '#64748B',
                          padding: '3px 8px', borderRadius: 99,
                          fontSize: '0.68rem', fontWeight: 600,
                        }}>
                          <CheckCircle2 size={11} /> Concluded
                        </div>
                      ) : (
                        <div style={{
                          display: 'inline-flex', alignItems: 'center', gap: 4,
                          background: '#EEF2FF', color: '#4F46E5',
                          padding: '3px 8px', borderRadius: 99,
                          fontSize: '0.68rem', fontWeight: 700,
                        }}>
                          Upcoming
                        </div>
                      )}
                    </div>

                    {/* 2. Session Details */}
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, flexWrap: 'wrap' }}>
                        <span style={{
                          fontSize: '0.68rem', fontWeight: 700,
                          background: catStyle.bg, color: catStyle.text,
                          border: `1px solid ${catStyle.border}`,
                          padding: '2px 8px', borderRadius: 99,
                        }}>
                          {session.category}
                        </span>

                        <span style={{
                          display: 'inline-flex', alignItems: 'center', gap: 4,
                          fontSize: '0.72rem', color: 'var(--text-secondary)',
                          fontWeight: 600,
                        }}>
                          <MapPin size={12} color="#94A3B8" /> {session.stage}
                        </span>
                      </div>

                      <h3 style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: '1rem', fontWeight: 800,
                        color: 'var(--text-primary)',
                        marginBottom: 4, lineHeight: 1.3,
                      }}>
                        {session.title}
                      </h3>

                      {session.speaker && (
                        <div style={{
                          display: 'flex', alignItems: 'center', gap: 6,
                          fontSize: '0.76rem', color: 'var(--text-secondary)',
                          marginBottom: 4, fontWeight: 500,
                        }}>
                          <User size={12} color="#6366F1" />
                          <span>{session.speaker}</span>
                        </div>
                      )}

                      {session.description && (
                        <p style={{
                          fontSize: '0.74rem', color: 'var(--text-muted)',
                          lineHeight: 1.45, maxWidth: 620,
                        }}>
                          {session.description}
                        </p>
                      )}
                    </div>

                    {/* 3. Push Notification Button & Menu */}
                    <div style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      gap: 8,
                    }}>
                      {!isCompleted ? (
                        <button
                          onClick={() => handleToggleReminder(session, session.reminderMinutes || 15)}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 6,
                            padding: '8px 14px', borderRadius: 10,
                            fontSize: '0.74rem', fontWeight: 700,
                            cursor: 'pointer', transition: 'all 0.15s ease',
                            border: hasReminder
                              ? '1px solid rgba(99,102,241,0.4)'
                              : '1px solid var(--border)',
                            background: hasReminder
                              ? 'linear-gradient(135deg, #EEF2FF, #E0E7FF)'
                              : 'white',
                            color: hasReminder ? '#4338CA' : 'var(--text-secondary)',
                            boxShadow: hasReminder ? '0 2px 10px rgba(99,102,241,0.18)' : 'none',
                          }}
                        >
                          {hasReminder ? (
                            <>
                              <BellRing size={13} color="#4F46E5" />
                              <span>Reminder Set ({session.reminderMinutes || 15}m)</span>
                            </>
                          ) : (
                            <>
                              <Bell size={13} />
                              <span>Remind Me</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                          Concluded
                        </span>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <select
                          value={session.status}
                          onChange={e => handleStatusChange(session.id, e.target.value)}
                          style={{
                            fontSize: '0.68rem', padding: '3px 8px',
                            borderRadius: 6, border: '1px solid var(--border)',
                            background: 'var(--bg)', color: 'var(--text-muted)',
                            cursor: 'pointer', outline: 'none',
                          }}
                        >
                          <option value="Upcoming">Upcoming</option>
                          <option value="Live Now">Live Now</option>
                          <option value="Completed">Completed</option>
                        </select>

                        <button
                          onClick={() => handleDelete(session.id)}
                          title="Remove session"
                          style={{
                            background: 'none', border: 'none',
                            color: '#94A3B8', cursor: 'pointer', padding: '2px 4px',
                          }}
                          onMouseEnter={e => { e.currentTarget.style.color = '#EF4444'; }}
                          onMouseLeave={e => { e.currentTarget.style.color = '#94A3B8'; }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {filteredSchedule.length === 0 && (
              <div style={{
                background: 'white', borderRadius: 14,
                padding: '40px 20px', textAlign: 'center',
                border: '1px dashed var(--border)',
              }}>
                <CalendarIcon size={32} color="#94A3B8" style={{ marginBottom: 10 }} />
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                  No sessions scheduled for {selectedDateLabel}
                </h4>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                  Pick another day on the calendar or click below to view the full schedule.
                </p>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                  <button
                    onClick={() => setSelectedDate('All')}
                    style={{
                      padding: '6px 14px', borderRadius: 8,
                      background: '#EEF2FF', border: '1px solid #C7D2FE',
                      color: '#4F46E5', fontSize: '0.74rem', fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    View All Sessions
                  </button>
                  <button
                    onClick={() => setShowAddModal(true)}
                    style={{
                      padding: '6px 14px', borderRadius: 8,
                      background: 'var(--text-primary)', color: 'white',
                      border: 'none', fontSize: '0.74rem', fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    + Add Session for this Date
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          MODE 2: FULL MONTH PRODUCTION MATRIX
          ══════════════════════════════════════════════════════════════ */}
      {viewMode === 'matrix' && (
        <div style={{
          background: 'white',
          border: '1px solid var(--border)',
          borderRadius: 18,
          padding: '24px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
        }}>
          {/* Matrix Month Header */}
          <div style={{
            display: 'flex', justifyContent: 'space-between',
            alignItems: 'center', marginBottom: 18,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CalendarIcon size={18} color="#6366F1" />
              <h3 style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.15rem', fontWeight: 800,
                color: 'var(--text-primary)',
              }}>
                {MONTH_NAMES[calendarMonth]} {calendarYear} Production Matrix
              </h3>
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <button
                onClick={handlePrevMonth}
                style={{
                  padding: '6px 12px', borderRadius: 8,
                  border: '1px solid var(--border)', background: 'var(--bg)',
                  fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer',
                }}
              >
                ← Previous Month
              </button>
              <button
                onClick={() => {
                  const now = new Date();
                  setCalendarMonth(now.getMonth());
                  setCalendarYear(now.getFullYear());
                  setSelectedDate(realTodayStr);
                }}
                style={{
                  padding: '6px 12px', borderRadius: 8,
                  border: '1px solid #C7D2FE', background: '#EEF2FF',
                  color: '#4F46E5', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                Today ({new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})
              </button>
              <button
                onClick={handleNextMonth}
                style={{
                  padding: '6px 12px', borderRadius: 8,
                  border: '1px solid var(--border)', background: 'var(--bg)',
                  fontSize: '0.74rem', fontWeight: 600, cursor: 'pointer',
                }}
              >
                Next Month →
              </button>
            </div>
          </div>

          {/* Matrix Weekday Columns */}
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)',
            gap: 8, marginBottom: 8, textAlign: 'center',
          }}>
            {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((w, i) => (
              <div key={i} style={{
                fontSize: '0.72rem', fontWeight: 800,
                color: 'var(--text-muted)', textTransform: 'uppercase',
                padding: '6px 0',
              }}>
                {w}
              </div>
            ))}
          </div>

          {/* Matrix Month Cells */}
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)',
            gap: 8,
          }}>
            {calendarCells.map((cell) => {
              if (cell.empty) {
                return (
                  <div
                    key={cell.key}
                    style={{
                      minHeight: 100, background: 'var(--bg)',
                      borderRadius: 10, opacity: 0.4,
                    }}
                  />
                );
              }

              const isSelected = cell.isSelected;
              const isToday = cell.isToday;

              return (
                <div
                  key={cell.key}
                  onClick={() => { setSelectedDate(cell.dateString); setViewMode('split'); }}
                  style={{
                    minHeight: 110,
                    borderRadius: 12,
                    border: isSelected
                      ? '2px solid #6366F1'
                      : isToday
                        ? '1.5px solid #10B981'
                        : '1px solid var(--border)',
                    background: isSelected ? '#FAF5FF' : isToday ? '#F0FDF4' : 'white',
                    padding: 8,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 6px 16px rgba(0,0,0,0.06)'; }}
                  onMouseLeave={e => { e.currentTarget.style.boxShadow = 'none'; }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{
                      fontSize: '0.8rem', fontWeight: 800,
                      color: isToday ? '#059669' : isSelected ? '#4F46E5' : 'var(--text-primary)',
                    }}>
                      {cell.dateNum}
                    </span>
                    {isToday && (
                      <span style={{
                        fontSize: '0.62rem', fontWeight: 800,
                        background: '#D1FAE5', color: '#065F46',
                        padding: '1px 6px', borderRadius: 99,
                      }}>
                        TODAY
                      </span>
                    )}
                  </div>

                  {/* Sessions Pills in Matrix */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1, overflowY: 'auto' }}>
                    {cell.sessions.map((s, idx) => {
                      const c = CATEGORY_COLORS[s.category] || CATEGORY_COLORS.Keynote;
                      return (
                        <div
                          key={idx}
                          style={{
                            fontSize: '0.66rem', fontWeight: 700,
                            background: c.bg, color: c.text,
                            padding: '3px 6px', borderRadius: 5,
                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                            display: 'flex', alignItems: 'center', gap: 4,
                          }}
                        >
                          <span style={{ width: 4, height: 4, borderRadius: '50%', background: c.dot }} />
                          {s.startTime} {s.title}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Add Session Modal ── */}
      {showAddModal && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(15,23,42,0.6)',
          backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 9999, padding: 20,
        }}>
          <div style={{
            background: 'white', borderRadius: 18,
            maxWidth: 520, width: '100%',
            padding: 24, boxShadow: '0 24px 60px rgba(0,0,0,0.25)',
            border: '1px solid var(--border)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Plus size={18} color="#6366F1" />
                <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 800 }}>
                  Add Schedule Session
                </h3>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddItem} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                  Session Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Hologram Visual Spectacle"
                  value={newItem.title}
                  onChange={e => setNewItem({ ...newItem, title: e.target.value })}
                  style={{
                    width: '100%', padding: '8px 12px', borderRadius: 8,
                    border: '1px solid var(--border)', fontSize: '0.82rem',
                    outline: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    Artist / Speaker / Host
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. DJ Sarah Vance"
                    value={newItem.speaker}
                    onChange={e => setNewItem({ ...newItem, speaker: e.target.value })}
                    style={{
                      width: '100%', padding: '8px 12px', borderRadius: 8,
                      border: '1px solid var(--border)', fontSize: '0.82rem',
                      outline: 'none',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    Category
                  </label>
                  <select
                    value={newItem.category}
                    onChange={e => setNewItem({ ...newItem, category: e.target.value })}
                    style={{
                      width: '100%', padding: '8px 12px', borderRadius: 8,
                      border: '1px solid var(--border)', fontSize: '0.82rem',
                      outline: 'none', background: 'white',
                    }}
                  >
                    <option value="Performance">Performance</option>
                    <option value="Keynote">Keynote</option>
                    <option value="Workshop">Workshop</option>
                    <option value="Production">Production</option>
                    <option value="Networking">Networking</option>
                    <option value="Operations">Operations</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    Stage / Venue
                  </label>
                  <input
                    type="text"
                    value={newItem.stage}
                    onChange={e => setNewItem({ ...newItem, stage: e.target.value })}
                    style={{
                      width: '100%', padding: '8px 12px', borderRadius: 8,
                      border: '1px solid var(--border)', fontSize: '0.82rem',
                      outline: 'none',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    Date
                  </label>
                  <input
                    type="date"
                    value={newItem.date}
                    onChange={e => setNewItem({ ...newItem, date: e.target.value })}
                    style={{
                      width: '100%', padding: '8px 12px', borderRadius: 8,
                      border: '1px solid var(--border)', fontSize: '0.82rem',
                      outline: 'none', background: 'white',
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    Start Time
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 02:00 PM"
                    value={newItem.startTime}
                    onChange={e => setNewItem({ ...newItem, startTime: e.target.value })}
                    style={{
                      width: '100%', padding: '8px 12px', borderRadius: 8,
                      border: '1px solid var(--border)', fontSize: '0.82rem',
                      outline: 'none',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                    End Time
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 03:30 PM"
                    value={newItem.endTime}
                    onChange={e => setNewItem({ ...newItem, endTime: e.target.value })}
                    style={{
                      width: '100%', padding: '8px 12px', borderRadius: 8,
                      border: '1px solid var(--border)', fontSize: '0.82rem',
                      outline: 'none',
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                  Description / Rider Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="Session summary or technical requirements..."
                  value={newItem.description}
                  onChange={e => setNewItem({ ...newItem, description: e.target.value })}
                  style={{
                    width: '100%', padding: '8px 12px', borderRadius: 8,
                    border: '1px solid var(--border)', fontSize: '0.82rem',
                    outline: 'none', resize: 'vertical',
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  style={{
                    padding: '8px 16px', borderRadius: 8,
                    background: 'var(--bg)', border: '1px solid var(--border)',
                    fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: '8px 20px', borderRadius: 8,
                    background: '#6366F1', color: 'white',
                    border: 'none', fontSize: '0.78rem', fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Save to Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
