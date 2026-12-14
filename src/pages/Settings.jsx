import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Building, Shield, RefreshCw, Download, Save, Sliders, LogOut, Upload, Trash2 } from 'lucide-react';
import Topbar from '../components/Topbar';
import { useAuth } from '../context/AuthContext';
import { resetDefaultSchedule, getEventSchedule } from '../lib/eventOperationsService';
import { scanLocalImportCandidates, confirmAndImportLocalRecords } from '../lib/localImportService';
import { fetchBackend } from '../lib/backendFetch';
import { supabase } from '../lib/supabase';
import { fetchEventInfo, saveEventInfo, fetchUserPreference, saveUserPreference } from '../lib/supabaseService';

export default function Settings({ sidebarOpen, setSidebarOpen }) {
  const _navigate = useNavigate();
  const { user, logout } = useAuth();

  const [saved, setSaved] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [localScan, setLocalScan] = useState(() => scanLocalImportCandidates());
  const [importingLocal, setImportingLocal] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [profile, setProfile] = useState(() => ({
    name: user?.name || '',
    email: user?.email || '',
    role: user?.role || 'Event Organizer',
    org: user?.org || '',
    phone: user?.phone || '',
  }));

  const [settings, setSettings] = useState({
    eventName: '',
    venue: '',
    city: '',
    eventDate: '',
    capacity: 0,
    currency: 'INR',
    taxRate: 18,
    targetMargin: 0,
    alertThreshold: 80,
    criticalThreshold: 90,
    soundEffects: true,
    pushStaff: false,
    autoAlerts: false,
    emailReports: false,
  });

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchEventInfo(),
      fetchUserPreference('settings', null),
    ]).then(([eventInfo, savedSettings]) => {
      if (!active) return;
      const eventDefaults = eventInfo ? {
        eventName: eventInfo.name || '',
        venue: eventInfo.venue || '',
        city: eventInfo.city || '',
        eventDate: eventInfo.date || '',
        capacity: Number(eventInfo.total_capacity) || 0,
        currency: eventInfo.currency || 'INR',
        taxRate: Number(eventInfo.tax_rate) || 18,
        targetMargin: Number(eventInfo.target_margin) || 0,
      } : {};
      setSettings((current) => ({ ...current, ...eventDefaults, ...(savedSettings || {}) }));
    }).catch((error) => {
      if (active) setErrorMessage(`Settings could not be loaded: ${error.message}`);
    });
    return () => { active = false; };
  }, []);

  const handleProfileChange = (key, value) => {
    setProfile(p => ({ ...p, [key]: value }));
  };

  const handleSettingChange = (key, value) => {
    setSettings(s => ({ ...s, [key]: value }));
  };

  const toggleSetting = (key) => {
    setSettings(s => ({ ...s, [key]: !s[key] }));
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    try {
      await saveEventInfo({
        name: settings.eventName,
        venue: settings.venue,
        city: settings.city,
        date: settings.eventDate || null,
        total_capacity: Number(settings.capacity) || 0,
        currency: settings.currency,
        tax_rate: Number(settings.taxRate) || 0,
        target_margin: Number(settings.targetMargin) || 0,
      });
      await saveUserPreference('settings', settings);
      const { error } = await supabase.auth.updateUser({
        data: { name: profile.name, org: profile.org, role: profile.role, phone: profile.phone },
      });
      if (error) throw error;
      window.dispatchEvent(new CustomEvent('evenbuzz:user_updated', { detail: profile }));

      setErrorMessage('');
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setErrorMessage(`Settings were not saved: ${err.message}`);
    }
  };

  const handleResetSchedule = () => {
    if (window.confirm('Reset production calendar itinerary back to default showcase sessions? This will restore Day 1 and Day 2 events.')) {
      resetDefaultSchedule();
      setResetSuccess(true);
      setTimeout(() => setResetSuccess(false), 3000);
    }
  };

  const handleExportData = async () => {
    try {
      let serverExport = null;
      try {
        const resp = await fetchBackend('/api/account/export');
        if (resp.ok) serverExport = await resp.json();
      } catch { /* fallback to local bundle when offline */ }

      const exportBundle = {
        exportedAt: new Date().toISOString(),
        serverExport,
        profile,
        settings,
        schedule: getEventSchedule(),
      };
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportBundle, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `evenbuzz-operations-backup-${new Date().toISOString().split('T')[0]}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (err) {
      alert('Could not export backup: ' + err.message);
    }
  };

  const handleImportLocal = async () => {
    const scan = scanLocalImportCandidates();
    setLocalScan(scan);
    if (scan.totalCount === 0) {
      setImportStatus('No unimported user records found locally.');
      return;
    }
    const breakdown = Object.entries(scan.countsByType)
      .map(([type, count]) => `${type}: ${count}`)
      .join(', ');
    if (!window.confirm(`Import ${scan.totalCount} local user record(s) (${breakdown}) into your organization? Seeded defaults are skipped and local copies remain intact.`)) {
      return;
    }
    setImportingLocal(true);
    setImportStatus('');
    try {
      const result = await confirmAndImportLocalRecords();
      setLocalScan(scanLocalImportCandidates());
      setImportStatus(`Imported ${result.imported || 0} record(s), skipped ${result.duplicates || 0} duplicate(s).`);
    } catch (err) {
      setErrorMessage(`Local import failed: ${err.message}`);
    } finally {
      setImportingLocal(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!window.confirm('Permanently delete your CrowdIQ account? Note: sole organization owners with other members must transfer ownership first.')) {
      return;
    }
    setDeletingAccount(true);
    try {
      const response = await fetchBackend('/api/account', { method: 'DELETE' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body?.detail || `Account deletion failed (${response.status})`);
      }
      await logout();
    } catch (err) {
      setErrorMessage(`Account deletion blocked: ${err.message}`);
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="eb-page-wrap">
      <Topbar
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarOpen={sidebarOpen}
      />

      <div className="eb-main-body">
        {/* Page Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ fontFamily: 'Sora, sans-serif', fontSize: 26, fontWeight: 700, color: '#0E1020' }}>
              Settings &amp; Preferences
            </div>
            <div style={{ fontSize: 14, color: '#6B7194', marginTop: 4 }}>
              Manage your user profile, event configuration, platform currency, and safety alerts.
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="eb-btn-submit"
              onClick={handleSave}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
            >
              <Save size={16} />
              {saved ? '✓ Settings Saved!' : 'Save Changes'}
            </button>
          </div>
        </div>
        {errorMessage && (
          <div role="alert" style={{ marginTop: 16, padding: 12, borderRadius: 8, color: '#991B1B', background: '#FEF2F2' }}>
            {errorMessage}
          </div>
        )}

        {/* Settings 2-Column Grid */}
        <form onSubmit={handleSave} className="eb-settings-grid">
          {/* Card 1: User Profile Settings */}
          <div className="eb-settings-card">
            <div className="eb-settings-card-header">
              <div>
                <div className="eb-settings-card-title">
                  <User size={18} color="#4F46E5" />
                  User Profile &amp; Role
                </div>
                <div className="eb-settings-card-desc">Personal details displayed on headers, quotes, and reports.</div>
              </div>
            </div>

            <div className="eb-form-group">
              <label className="eb-form-label">Full Name</label>
              <input
                type="text"
                className="eb-form-input"
                value={profile.name}
                onChange={e => handleProfileChange('name', e.target.value)}
                placeholder="Enter your name"
              />
            </div>

            <div className="eb-form-group">
              <label className="eb-form-label">Email Address</label>
              <input
                type="email"
                className="eb-form-input"
                value={profile.email}
                onChange={e => handleProfileChange('email', e.target.value)}
                placeholder="e.g. organizer@evenbuzz.com"
              />
            </div>

            <div className="eb-form-row">
              <div className="eb-form-group">
                <label className="eb-form-label">Organization / Agency</label>
                <input
                  type="text"
                  className="eb-form-input"
                  value={profile.org}
                  onChange={e => handleProfileChange('org', e.target.value)}
                  placeholder="e.g. Evenbuzz Production Group"
                />
              </div>

              <div className="eb-form-group">
                <label className="eb-form-label">Operational Role</label>
                <select
                  className="eb-form-select"
                  value={profile.role}
                  onChange={e => handleProfileChange('role', e.target.value)}
                >
                  <option value="Executive Event Producer">Executive Event Producer</option>
                  <option value="Operations Director">Operations Director</option>
                  <option value="Technical Stage Manager">Technical Stage Manager</option>
                  <option value="Safety & Crowd Director">Safety &amp; Crowd Director</option>
                  <option value="Lead Logistics Coordinator">Lead Logistics Coordinator</option>
                </select>
              </div>
            </div>

            <div className="eb-form-group">
              <label className="eb-form-label">Contact Phone</label>
              <input
                type="tel"
                className="eb-form-input"
                value={profile.phone}
                onChange={e => handleProfileChange('phone', e.target.value)}
                placeholder="+1 (555) 839-2041"
              />
            </div>
          </div>

          {/* Card 2: Event & Production Defaults */}
          <div className="eb-settings-card">
            <div className="eb-settings-card-header">
              <div>
                <div className="eb-settings-card-title">
                  <Building size={18} color="#10B981" />
                  Event &amp; Operational Defaults
                </div>
                <div className="eb-settings-card-desc">Default event venue, currency, and tax parameters.</div>
              </div>
            </div>

            <div className="eb-form-group">
              <label className="eb-form-label">Primary Event Name</label>
              <input
                type="text"
                className="eb-form-input"
                value={settings.eventName}
                onChange={e => handleSettingChange('eventName', e.target.value)}
                placeholder="e.g. Evenbuzz Global Festival 2026"
              />
            </div>

            <div className="eb-form-row">
              <div className="eb-form-group">
                <label className="eb-form-label">Primary Venue</label>
                <input
                  type="text"
                  className="eb-form-input"
                  value={settings.venue}
                  onChange={e => handleSettingChange('venue', e.target.value)}
                  placeholder="e.g. Main Amphitheater Stage"
                />
              </div>

              <div className="eb-form-group">
                <label className="eb-form-label">Host City / Location</label>
                <input
                  type="text"
                  className="eb-form-input"
                  value={settings.city}
                  onChange={e => handleSettingChange('city', e.target.value)}
                  placeholder="e.g. Bengaluru, India"
                />
              </div>
            </div>

            <div className="eb-form-row">
              <div className="eb-form-group">
                <label className="eb-form-label">Default Currency</label>
                <select
                  className="eb-form-select"
                  value={settings.currency}
                  onChange={e => handleSettingChange('currency', e.target.value)}
                >
                  <option value="$">$ USD (United States Dollar)</option>
                  <option value="₹">₹ INR (Indian Rupee)</option>
                  <option value="€">€ EUR (Euro)</option>
                  <option value="£">£ GBP (British Pound)</option>
                  <option value="AED">AED (UAE Dirham)</option>
                </select>
              </div>

              <div className="eb-form-group">
                <label className="eb-form-label">Default Tax Rate (%)</label>
                <input
                  type="number"
                  className="eb-form-input"
                  value={settings.taxRate}
                  onChange={e => handleSettingChange('taxRate', Number(e.target.value))}
                />
              </div>
            </div>

            <div className="eb-form-row">
              <div className="eb-form-group">
                <label className="eb-form-label">Venue Capacity</label>
                <input
                  type="number"
                  className="eb-form-input"
                  value={settings.capacity}
                  onChange={e => handleSettingChange('capacity', Number(e.target.value))}
                />
              </div>

              <div className="eb-form-group">
                <label className="eb-form-label">Target Profit Margin (%)</label>
                <input
                  type="number"
                  step="0.1"
                  className="eb-form-input"
                  value={settings.targetMargin}
                  onChange={e => handleSettingChange('targetMargin', Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          {/* Card 3: Safety & Alert Thresholds */}
          <div className="eb-settings-card">
            <div className="eb-settings-card-header">
              <div>
                <div className="eb-settings-card-title">
                  <Shield size={18} color="#F59E0B" />
                  Safety &amp; Alert Thresholds
                </div>
                <div className="eb-settings-card-desc">Telemetry parameters for crowd density alerts and notifications.</div>
              </div>
            </div>

            <div className="eb-form-row">
              <div className="eb-form-group">
                <label className="eb-form-label">Warning Threshold ({settings.alertThreshold}%)</label>
                <input
                  type="range"
                  min="50"
                  max="90"
                  value={settings.alertThreshold}
                  onChange={e => handleSettingChange('alertThreshold', Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#F59E0B' }}
                />
                <span style={{ fontSize: 12, color: '#6B7194' }}>Triggers caution banners when density exceeds this level</span>
              </div>

              <div className="eb-form-group">
                <label className="eb-form-label">Critical Threshold ({settings.criticalThreshold}%)</label>
                <input
                  type="range"
                  min="70"
                  max="100"
                  value={settings.criticalThreshold}
                  onChange={e => handleSettingChange('criticalThreshold', Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#EF4444' }}
                />
                <span style={{ fontSize: 12, color: '#6B7194' }}>Triggers emergency gate rerouting and sound alert</span>
              </div>
            </div>

            <div className="eb-settings-toggle-row">
              <div>
                <div className="eb-toggle-label">Audio Synth Sound FX</div>
                <div className="eb-toggle-desc">Zero-latency Web Audio chime when critical gate limits or alarms fire</div>
              </div>
              <div
                className={`eb-toggle-pill ${settings.soundEffects ? 'active' : ''}`}
                onClick={() => toggleSetting('soundEffects')}
              >
                <div className="eb-toggle-knob" />
              </div>
            </div>

            <div className="eb-settings-toggle-row">
              <div>
                <div className="eb-toggle-label">Push to Staff Mobile Devices</div>
                <div className="eb-toggle-desc">Transmit surge warnings directly to on-ground marshals</div>
              </div>
              <div
                className={`eb-toggle-pill ${settings.pushStaff ? 'active' : ''}`}
                onClick={() => toggleSetting('pushStaff')}
              >
                <div className="eb-toggle-knob" />
              </div>
            </div>

            <div className="eb-settings-toggle-row">
              <div>
                <div className="eb-toggle-label">Auto-generate Live Incident Logs</div>
                <div className="eb-toggle-desc">Automatically archive timestamped logs when density breaches occur</div>
              </div>
              <div
                className={`eb-toggle-pill ${settings.autoAlerts ? 'active' : ''}`}
                onClick={() => toggleSetting('autoAlerts')}
              >
                <div className="eb-toggle-knob" />
              </div>
            </div>
          </div>

          {/* Card 4: Schedule Tools & System Actions */}
          <div className="eb-settings-card">
            <div className="eb-settings-card-header">
              <div>
                <div className="eb-settings-card-title">
                  <Sliders size={18} color="#EC4899" />
                  Itinerary &amp; Data Tools
                </div>
                <div className="eb-settings-card-desc">Schedule reset, backup exports, and account management.</div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ padding: '16px', background: '#F8F9FD', borderRadius: 16, border: '1px solid #E6E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0E1020' }}>Restore Default Production Schedule</div>
                  <div style={{ fontSize: 12, color: '#6B7194' }}>Re-populates Day 1 &amp; Day 2 showcase stages and sessions</div>
                </div>
                <button
                  type="button"
                  className="eb-btn-action-next"
                  onClick={handleResetSchedule}
                  style={{ height: 38 }}
                >
                  <RefreshCw size={14} />
                  {resetSuccess ? 'Restored!' : 'Reset Schedule'}
                </button>
              </div>

              <div style={{ padding: '16px', background: '#F8F9FD', borderRadius: 16, border: '1px solid #E6E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0E1020' }}>Import Local Data to Organization</div>
                  <div style={{ fontSize: 12, color: '#6B7194' }}>
                    {localScan.totalCount > 0
                      ? `Found ${localScan.totalCount} unimported record(s): ${Object.entries(localScan.countsByType).map(([k, v]) => `${k} (${v})`).join(', ')}`
                      : `No pending local user records (${localScan.alreadyImportedCount} imported, ${localScan.skippedSeededCount} seeded skipped)`}
                  </div>
                  {importStatus && <div style={{ fontSize: 12, color: '#059669', marginTop: 4 }}>{importStatus}</div>}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="eb-btn-action-next"
                    onClick={() => setLocalScan(scanLocalImportCandidates())}
                    style={{ height: 38 }}
                  >
                    <RefreshCw size={14} />
                    Scan
                  </button>
                  <button
                    type="button"
                    className="eb-btn-action-next"
                    onClick={handleImportLocal}
                    disabled={importingLocal || localScan.totalCount === 0}
                    style={{ height: 38 }}
                  >
                    <Upload size={14} />
                    {importingLocal ? 'Importing...' : `Import (${localScan.totalCount})`}
                  </button>
                </div>
              </div>

              <div style={{ padding: '16px', background: '#F8F9FD', borderRadius: 16, border: '1px solid #E6E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0E1020' }}>Export Account &amp; Operations Data</div>
                  <div style={{ fontSize: 12, color: '#6B7194' }}>Downloads verified org export (/api/account/export) plus local schedule backup</div>
                </div>
                <button
                  type="button"
                  className="eb-btn-action-next"
                  onClick={handleExportData}
                  style={{ height: 38 }}
                >
                  <Download size={14} />
                  Export JSON
                </button>
              </div>

              <div style={{ padding: '16px', background: '#FEF2F2', borderRadius: 16, border: '1px solid #FEE2E2', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 'auto' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#991B1B' }}>Session &amp; Account Control</div>
                  <div style={{ fontSize: 12, color: '#B91C1C' }}>Sign out or permanently delete your authenticated account</div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={logout}
                    style={{
                      height: 38,
                      padding: '0 16px',
                      borderRadius: 12,
                      border: '1px solid #FECACA',
                      background: '#FFFFFF',
                      color: '#EF4444',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <LogOut size={14} />
                    Sign Out
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteAccount}
                    disabled={deletingAccount}
                    style={{
                      height: 38,
                      padding: '0 16px',
                      borderRadius: 12,
                      border: '1px solid #DC2626',
                      background: '#DC2626',
                      color: '#FFFFFF',
                      fontWeight: 700,
                      fontSize: 13,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Trash2 size={14} />
                    {deletingAccount ? 'Deleting...' : 'Delete Account'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
