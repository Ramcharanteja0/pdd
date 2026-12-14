import { useNavigate, useLocation } from 'react-router-dom';

import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  {
    path: '/dashboard',
    label: 'Dashboard',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="9" rx="1.5"></rect>
        <rect x="14" y="3" width="7" height="5" rx="1.5"></rect>
        <rect x="14" y="12" width="7" height="9" rx="1.5"></rect>
        <rect x="3" y="16" width="7" height="5" rx="1.5"></rect>
      </svg>
    ),
    bg: '#EEEDFD',
    color: '#4F46E5',
  },
  {
    path: '/quotations',
    label: 'Quotation',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"></path>
        <path d="M14 3v5h5M9 13h6M9 17h4"></path>
      </svg>
    ),
    bg: '#DDF2FC',
    color: '#0EA5E9',
  },
  {
    path: '/checkin',
    label: 'Check-in',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="8" r="4"></circle>
        <path d="M2 21a7 7 0 0 1 14 0M16 11l2 2 4-4"></path>
      </svg>
    ),
    bg: '#FFEDE8',
    color: '#FF6B4A',
  },
  {
    path: '/social-buzz',
    label: 'Social Buzz',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-9z"></path>
      </svg>
    ),
    bg: '#FDE7F1',
    color: '#EC4899',
  },
  {
    path: '/gallery',
    label: 'Media Gallery',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
        <circle cx="8.5" cy="8.5" r="1.5"></circle>
        <polyline points="21 15 16 10 5 21"></polyline>
      </svg>
    ),
    bg: '#FCE7F3',
    color: '#DB2777',
  },
  {
    path: '/report-builder',
    label: 'Report Builder',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 20V11M12 20V4M19 20v-6"></path>
      </svg>
    ),
    bg: '#FFF3D6',
    color: '#D97706',
  },
  {
    path: '/portfolio',
    label: 'Portfolio',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l9 5-9 5-9-5z"></path>
        <path d="M3 13l9 5 9-5"></path>
      </svg>
    ),
    bg: '#EFE7FD',
    color: '#7C3AED',
  },
  {
    path: '/settings',
    label: 'Settings',
    icon: (
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>
    ),
    bg: '#F1F5F9',
    color: '#475569',
  },
  {
    path: '/tasks',
    label: 'Task Board',
    icon: <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6h11M9 12h11M9 18h11"></path><path d="m3 6 1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"></path></svg>,
    bg: '#E0F2FE', color: '#0284C7',
  },
];

export default function Sidebar({ open, onClose }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { _user } = useAuth();

  const handleNav = (path) => {
    navigate(path);
    if (window.innerWidth <= 768 && onClose) onClose();
  };

  const handleOpenAi = () => {
    window.dispatchEvent(new CustomEvent('evenbuzz:open_ai_copilot'));
    if (window.innerWidth <= 768 && onClose) onClose();
  };

  return (
    <>
      {open && <div className="sidebar-overlay" onClick={onClose} />}

      <aside className={`eb-sidebar ${!open ? 'collapsed' : ''}`}>
        {/* Brand Header */}
        <div className="eb-sidebar-brand">
          <div className="eb-brand-avatar">E</div>
          <div>
            <div className="eb-brand-name">Evenbuzz</div>
            <div className="eb-brand-sub">Event Operations</div>
          </div>
        </div>

        {/* Navigation list */}
        <nav className="eb-sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const active =
              location.pathname === item.path ||
              (item.path === '/checkin' && location.pathname === '/checkin-desk');

            return (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.path);
                }}
                className={`eb-nav-link ${active ? 'active' : ''}`}
              >
                <span
                  className="eb-nav-icon-wrap"
                  style={{ background: item.bg, color: item.color }}
                >
                  {item.icon}
                </span>
                <span className="eb-nav-label">{item.label}</span>
                {active && <span className="eb-nav-dot"></span>}
              </a>
            );
          })}
        </nav>

        {/* Ollama AI Assistant Status & Launcher Box */}
        <div style={{ marginTop: 'auto', padding: '16px 12px 12px' }}>
          <div style={{ borderRadius: '18px', padding: '16px', background: '#FFF3D6', color: '#0E1020', border: '1px solid #FDE68A' }}>
            <div style={{ fontSize: '13px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#F59E0B', display: 'inline-block' }}></span>
              Ollama AI Assistant
            </div>
            <div style={{ fontSize: '12px', color: '#7A4A06', margin: '4px 0 12px', lineHeight: 1.4 }}>
              Offline LLM inference ready. Open Copilot for live event ops.
            </div>
            <button
              onClick={handleOpenAi}
              style={{
                height: '40px',
                padding: '0 16px',
                borderRadius: '12px',
                fontWeight: 700,
                fontSize: '13px',
                fontFamily: 'inherit',
                width: '100%',
                border: '0',
                background: '#0E1020',
                color: '#fff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                transition: 'opacity 0.15s ease'
              }}
            >
              Open AI Copilot
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
