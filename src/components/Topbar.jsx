import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../context/AuthContext';

export default function Topbar({ title, subtitle, onRefresh, onToggleSidebar, sidebarOpen }) {
  const navigate = useNavigate();
  const { user, _logout } = useAuth();
  const [time, setTime] = useState(new Date());
  const [profile, setProfile] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('crowdiq_user_profile') || '{}');
    } catch { return {}; }
  });

  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const handleUpdate = (e) => {
      setProfile(e.detail || {});
    };
    window.addEventListener('evenbuzz:user_updated', handleUpdate);
    return () => window.removeEventListener('evenbuzz:user_updated', handleUpdate);
  }, []);

  const hour = time.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const dateStr = time.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });

  const displayName = profile?.name || user?.name || 'Demo';
  const roleName = profile?.role ? `${displayName} · ${profile.role}` : (user?.role ? `${displayName} ${user.role}` : `${displayName} Organizer`);
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <header className="eb-topbar">
      {/* Left: navigation toggle + page title */}
      <div className="eb-topbar-left" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {onToggleSidebar && (
          <button
            aria-label="Toggle sidebar"
            className="eb-topbar-btn"
            onClick={onToggleSidebar}
            title={sidebarOpen ? 'Hide menu' : 'Show menu'}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 6h16M4 12h16M4 18h16"></path>
            </svg>
          </button>
        )}
        <div>
          <div className="eb-topbar-title">{title || `${greeting}, ${displayName}`}</div>
          <div className="eb-topbar-sub">{subtitle || `${dateStr} · Everything is on schedule.`}</div>
        </div>
        {onRefresh && (
          <button aria-label="Refresh" className="eb-topbar-btn" onClick={onRefresh} title="Refresh">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 1 1-3-6.7M21 3v6h-6"></path>
            </svg>
          </button>
        )}
      </div>

      {/* Middle: Search bar */}
      <label className="eb-topbar-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="7"></circle>
          <path d="M21 21l-4-4"></path>
        </svg>
        <input placeholder="Search events, quotes" className="eb-search-input" />
      </label>

      {/* Notification Bell icon */}
      <button aria-label="Notifications" className="eb-topbar-btn" title="Notifications">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4"></path>
        </svg>
      </button>

      {/* Settings icon */}
      <button
        aria-label="Settings"
        className="eb-topbar-btn"
        onClick={() => navigate('/settings')}
        title="Settings &amp; Preferences"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3"></circle>
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
        </svg>
      </button>

      {/* User pill */}
      <div className="eb-topbar-user" onClick={() => navigate('/settings')} title="Account Settings">
        <span className="eb-user-avatar">{initial}</span>
        <span className="eb-user-name">{roleName}</span>
      </div>
    </header>
  );
}
