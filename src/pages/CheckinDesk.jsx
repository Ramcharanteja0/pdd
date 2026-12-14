import { useState, useEffect, useCallback } from 'react';
import { QrCode, Search, UserPlus, CheckCircle2, Clock, TrendingUp, AlertTriangle, Check, Volume2, VolumeX, UserCheck, ShieldCheck } from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import Topbar from '../components/Topbar';
import {
  getCheckinAttendees,
  recordAttendeeCheckin,
  registerWalkInGuest,
  undoAttendeeCheckin,
  getCheckinLiveStats,
  getArrivalTimeCurveData
} from '../lib/eventOperationsService';
import {
  playScanSuccessSound,
  playScanErrorSound
} from '../lib/soundEffects';

export default function CheckinDesk({ sidebarOpen, setSidebarOpen }) {
  const [attendees, setAttendees] = useState([]);
  const [stats, setStats] = useState({ total: 0, checkedIn: 0, remaining: 0, walkIns: 0, checkInRate: 0, arrivalVelocity: '0 scans/min' });
  const [curveData, setCurveData] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'checkedIn' | 'pending' | 'walkin'
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Quick scan input
  const [scanCodeInput, setScanCodeInput] = useState('');
  const [scanFeedback, setScanFeedback] = useState(null); // { type: 'success' | 'error', message: '' }

  // Walk-in modal
  const [showWalkinModal, setShowWalkinModal] = useState(false);
  const [walkinForm, setWalkinForm] = useState({
    name: '',
    email: '',
    phone: '',
    ticketType: 'Walk-In Spot Pass',
    gate: 'Main Gate 1',
  });

  const refreshData = useCallback(async () => {
    try {
      const rows = await getCheckinAttendees();
      setAttendees(rows);
      setStats(getCheckinLiveStats(rows));
      setCurveData(getArrivalTimeCurveData(rows));
    } catch (error) {
      setScanFeedback({ type: 'error', message: `Check-in data could not be loaded: ${error.message}` });
    }
  }, []);

  useEffect(() => {
    refreshData();
    const refreshInterval = setInterval(refreshData, 10000);
    return () => clearInterval(refreshInterval);
  }, [refreshData]);

  const handleManualScanSubmit = async (e) => {
    e.preventDefault();
    if (!scanCodeInput.trim()) return;

    try {
      const res = await recordAttendeeCheckin(scanCodeInput.trim());
      if (res.success) {
        if (soundEnabled) playScanSuccessSound();
        setScanFeedback({ type: 'success', message: res.message });
        await refreshData();
        setScanCodeInput('');
      } else {
        if (soundEnabled) playScanErrorSound();
        setScanFeedback({ type: 'error', message: res.message });
      }
    } catch (error) {
      if (soundEnabled) playScanErrorSound();
      setScanFeedback({ type: 'error', message: `Check-in failed: ${error.message}` });
    }

    setTimeout(() => setScanFeedback(null), 4000);
  };

  const handleToggleCheckin = async (attendee) => {
    try {
      if (attendee.checkedIn) {
        await undoAttendeeCheckin(attendee.id);
        await refreshData();
      } else {
        const res = await recordAttendeeCheckin(attendee.id);
        if (!res.success) throw new Error(res.message);
        if (soundEnabled) playScanSuccessSound();
        await refreshData();
      }
    } catch (error) {
      setScanFeedback({ type: 'error', message: `Check-in update failed: ${error.message}` });
    }
  };

  const handleRegisterWalkIn = async (e) => {
    e.preventDefault();
    if (!walkinForm.name.trim()) return;

    try {
      const newGuest = await registerWalkInGuest(walkinForm);
      if (soundEnabled) playScanSuccessSound();
      setScanFeedback({ type: 'success', message: `Registered and checked in ${newGuest.name} (${newGuest.ticketId}).` });
      setTimeout(() => setScanFeedback(null), 4000);
      setWalkinForm({ name: '', email: '', phone: '', ticketType: 'Walk-In Spot Pass', gate: 'Main Gate 1' });
      setShowWalkinModal(false);
      await refreshData();
    } catch (error) {
      setScanFeedback({ type: 'error', message: `Walk-in registration failed: ${error.message}` });
    }
  };

  // Filtered attendees list
  const filteredList = attendees.filter(a => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      a.name.toLowerCase().includes(q) ||
      a.id.toLowerCase().includes(q) ||
      (a.phone && a.phone.includes(q)) ||
      (a.ticketType && a.ticketType.toLowerCase().includes(q));

    if (filterTab === 'checkedIn') return matchesSearch && a.checkedIn;
    if (filterTab === 'pending') return matchesSearch && !a.checkedIn;
    if (filterTab === 'walkin') return matchesSearch && a.isWalkIn;
    return matchesSearch;
  });

  return (
    <div className="page-shell">
      <Topbar
        title="Check-in Desk"
        subtitle="Fast QR ticket scanning, manual search, walk-in registration, and live arrival-time curve"
        onRefresh={refreshData}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarOpen={sidebarOpen}
      />

      <div className="page-body">
        {/* Real-time Feedback Banner */}
        {scanFeedback && (
          <div
            style={{
              padding: '12px 18px',
              borderRadius: 'var(--radius)',
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: scanFeedback.type === 'success' ? '#ECFDF5' : '#FEF2F2',
              border: `1.5px solid ${scanFeedback.type === 'success' ? '#10B981' : '#EF4444'}`,
              color: scanFeedback.type === 'success' ? '#065F46' : '#991B1B',
              animation: 'fadeIn 0.2s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {scanFeedback.type === 'success' ? <CheckCircle2 size={20} color="#10B981" /> : <AlertTriangle size={20} color="#EF4444" />}
              <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{scanFeedback.message}</span>
            </div>
            <button onClick={() => setScanFeedback(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
              ✕
            </button>
          </div>
        )}

        {/* Live Count KPIs */}
        <div className="stat-grid">
          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Checked-In Attendees</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: '#10B981', marginTop: 4 }}>
                  {stats.checkedIn} <span style={{ fontSize: '1rem', color: 'var(--text-muted)', fontWeight: 600 }}>/ {stats.total}</span>
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#D1FAE5', color: '#10B981' }}>
                <UserCheck size={22} />
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', fontWeight: 700, marginBottom: 4 }}>
                <span>CHECK-IN RATE</span>
                <span style={{ color: '#10B981' }}>{stats.checkInRate}%</span>
              </div>
              <div style={{ height: 6, background: '#E2E8F0', borderRadius: 99, overflow: 'hidden' }}>
                <div style={{ width: `${stats.checkInRate}%`, height: '100%', background: '#10B981', borderRadius: 99, transition: 'width 0.4s ease' }} />
              </div>
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Remaining Pending</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: '#F59E0B', marginTop: 4 }}>
                  {stats.remaining}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#FEF3C7', color: '#F59E0B' }}>
                <Clock size={22} />
              </div>
            </div>
            <div style={{ marginTop: 12, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Expected arrivals before peak headliner slot
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Walk-in Registrations</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: 'var(--primary)', marginTop: 4 }}>
                  {stats.walkIns}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: 'var(--primary-light)', color: 'var(--primary)' }}>
                <UserPlus size={22} />
              </div>
            </div>
            <div style={{ marginTop: 12, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              On-spot desk tickets registered & issued
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Current Flow Velocity</div>
                <div style={{ fontSize: '1.9rem', fontWeight: 900, color: 'var(--text-primary)', marginTop: 4 }}>
                  {stats.arrivalVelocity}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#F1F5F9', color: 'var(--text-secondary)' }}>
                <TrendingUp size={22} />
              </div>
            </div>
            <div style={{ marginTop: 12, fontSize: '0.78rem', color: '#10B981', fontWeight: 600 }}>
              ● Flow status: Fluid, no gate bottlenecks
            </div>
          </div>
        </div>

        {/* Arrival-Time Curve Visualizer (Area Chart) */}
        <div className="card" style={{ marginBottom: 24 }}>
          <div className="card-header">
            <div>
              <h3 className="card-title">Arrival-Time Curve & Surge Velocity</h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                Hourly attendee arrival volume highlighting rush periods and peak entry curves
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--primary)' }} />
                Hourly Arrivals
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#10B981' }} />
                Cumulative Entries
              </div>
            </div>
          </div>
          <div className="card-body">
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={curveData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="curveHourly" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366F1" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#6366F1" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="curveCumul" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis dataKey="time" stroke="#94A3B8" fontSize={11} tickLine={false} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} />
                  <Tooltip
                    contentStyle={{ background: '#1E293B', border: 'none', borderRadius: 8, color: 'white', fontSize: 12 }}
                    formatter={(val, name) => [val.toLocaleString(), name === 'arrivals' ? 'Hourly Ingress' : 'Total Cumulative']}
                  />
                  <Area type="monotone" dataKey="arrivals" stroke="#6366F1" strokeWidth={2.5} fillOpacity={1} fill="url(#curveHourly)" />
                  <Area type="monotone" dataKey="cumulative" stroke="#10B981" strokeWidth={2} fillOpacity={1} fill="url(#curveCumul)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Scan & Search Control Bar */}
        <div style={{ background: 'var(--bg-card)', padding: 20, borderRadius: 'var(--radius)', border: '1px solid var(--border)', marginBottom: 20, display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Quick Scanner Input */}
          <form onSubmit={handleManualScanSubmit} style={{ display: 'flex', gap: 8, flex: 1, minWidth: 280, maxWidth: 440 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <QrCode size={18} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--primary)' }} />
              <input
                type="text"
                placeholder="Scan QR or enter Ticket ID (e.g. ATT-1010)..."
                value={scanCodeInput}
                onChange={e => setScanCodeInput(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px 9px 38px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1.5px solid var(--primary)',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  outline: 'none',
                }}
              />
            </div>
            <button
              type="submit"
              style={{
                padding: '9px 18px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--primary)',
                color: 'white',
                border: 'none',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Verify & Check In
            </button>
          </form>

          {/* Action Tools */}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="btn-icon"
              title={soundEnabled ? 'Mute Audio Chimes' : 'Enable Audio Chimes'}
              style={{ background: soundEnabled ? 'var(--primary-light)' : 'var(--bg)', color: soundEnabled ? 'var(--primary)' : 'var(--text-muted)' }}
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            <button
              onClick={() => setShowWalkinModal(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 18px',
                borderRadius: 'var(--radius-sm)',
                background: 'linear-gradient(135deg, #10B981, #059669)',
                color: 'white',
                fontWeight: 700,
                fontSize: '0.82rem',
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(16,185,129,0.25)',
              }}
            >
              <UserPlus size={16} /> Register Walk-in Guest
            </button>
          </div>
        </div>

        {/* Attendee Directory Table */}
        <div className="card">
          <div className="card-header" style={{ flexWrap: 'wrap', gap: 14 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              {[
                { id: 'all', label: `All (${attendees.length})` },
                { id: 'checkedIn', label: `Checked In (${stats.checkedIn})` },
                { id: 'pending', label: `Pending (${stats.remaining})` },
                { id: 'walkin', label: `Walk-ins (${stats.walkIns})` },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setFilterTab(tab.id)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: 'none',
                    background: filterTab === tab.id ? 'var(--primary)' : 'transparent',
                    color: filterTab === tab.id ? 'white' : 'var(--text-secondary)',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: 9, color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Search name, phone, ticket ID..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  padding: '6px 12px 6px 32px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  fontSize: '0.8rem',
                  width: 240,
                }}
              />
            </div>
          </div>

          <div className="card-body">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--border)', color: 'var(--text-muted)', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase' }}>
                    <th style={{ padding: '12px 14px' }}>Ticket ID</th>
                    <th style={{ padding: '12px 14px' }}>Attendee Name</th>
                    <th style={{ padding: '12px 14px' }}>Contact</th>
                    <th style={{ padding: '12px 14px' }}>Pass Category</th>
                    <th style={{ padding: '12px 14px' }}>Assigned Gate</th>
                    <th style={{ padding: '12px 14px' }}>Check-in Status</th>
                    <th style={{ padding: '12px 14px', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredList.map(attendee => (
                    <tr key={attendee.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                      <td style={{ padding: '12px 14px', fontFamily: 'monospace', fontWeight: 700, color: 'var(--primary)' }}>
                        {attendee.id}
                      </td>
                      <td style={{ padding: '12px 14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {attendee.name}
                          {attendee.isWalkIn && (
                            <span style={{ fontSize: '0.65rem', background: '#EDE9FE', color: '#6D28D9', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>
                              WALK-IN
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px', color: 'var(--text-secondary)' }}>
                        {attendee.phone || attendee.email}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{ background: 'var(--bg)', padding: '3px 8px', borderRadius: 4, fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                          {attendee.ticketType}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', color: 'var(--text-muted)' }}>
                        {attendee.gate || 'Main Gate 1'}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        {attendee.checkedIn ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#D1FAE5', color: '#065F46', padding: '3px 9px', borderRadius: 99, fontWeight: 700, fontSize: '0.72rem' }}>
                            <Check size={12} /> {new Date(attendee.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#FEF3C7', color: '#92400E', padding: '3px 9px', borderRadius: 99, fontWeight: 700, fontSize: '0.72rem' }}>
                            <Clock size={12} /> Pending
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <button
                          onClick={() => handleToggleCheckin(attendee)}
                          style={{
                            padding: '5px 12px',
                            borderRadius: 'var(--radius-sm)',
                            border: attendee.checkedIn ? '1px solid var(--border)' : 'none',
                            background: attendee.checkedIn ? 'white' : 'var(--primary)',
                            color: attendee.checkedIn ? 'var(--text-muted)' : 'white',
                            fontWeight: 600,
                            fontSize: '0.75rem',
                            cursor: 'pointer',
                          }}
                        >
                          {attendee.checkedIn ? 'Undo Check-in' : 'Check In'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* WALK-IN REGISTRATION MODAL */}
        {showWalkinModal && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div style={{ background: 'var(--bg-card)', borderRadius: 'var(--radius)', width: '100%', maxWidth: 480, padding: 24, border: '1px solid var(--border)', boxShadow: 'var(--shadow-lg)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>On-Spot Walk-in Registration</h3>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Generate pass and immediately verify for entry</p>
                </div>
                <button onClick={() => setShowWalkinModal(false)} className="btn-icon">✕</button>
              </div>

              <form onSubmit={handleRegisterWalkIn} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>ATTENDEE FULL NAME *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Jessica Taylor"
                    value={walkinForm.name}
                    onChange={e => setWalkinForm({ ...walkinForm, name: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>PHONE NUMBER</label>
                    <input
                      type="text"
                      placeholder="+1 (555) 000-0000"
                      value={walkinForm.phone}
                      onChange={e => setWalkinForm({ ...walkinForm, phone: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>PASS TIER</label>
                    <select
                      value={walkinForm.ticketType}
                      onChange={e => setWalkinForm({ ...walkinForm, ticketType: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    >
                      <option value="Walk-In Spot Pass">Walk-In Spot Pass</option>
                      <option value="General Access">General Access</option>
                      <option value="VIP Pass">VIP Pass</option>
                      <option value="Guest Pass">Guest Pass</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>ENTRY GATE</label>
                  <select
                    value={walkinForm.gate}
                    onChange={e => setWalkinForm({ ...walkinForm, gate: e.target.value })}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  >
                    <option value="Main Gate 1">Main Gate 1 (Concourse)</option>
                    <option value="Gate 2 (VIP)">Gate 2 (VIP & Media)</option>
                    <option value="Gate 3 (East)">Gate 3 (East Entrance)</option>
                    <option value="Gate 4 (South)">Gate 4 (South Plaza)</option>
                  </select>
                </div>

                <div style={{ background: '#ECFDF5', padding: '10px 14px', borderRadius: 8, fontSize: '0.75rem', color: '#065F46', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ShieldCheck size={16} color="#10B981" />
                  Pass will be marked as paid and checked in immediately upon registration.
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                  <button
                    type="button"
                    onClick={() => setShowWalkinModal(false)}
                    style={{ padding: '8px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-card)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{ padding: '8px 24px', borderRadius: 'var(--radius-sm)', border: 'none', background: '#10B981', color: 'white', fontWeight: 700 }}
                  >
                    Register & Check In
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
