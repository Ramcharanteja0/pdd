import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mail, Lock, Eye, EyeOff, ArrowRight, ArrowLeft, CheckCircle, Loader,
  Users, FileText, CheckSquare, BarChart3, Sparkles, TrendingUp
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/* ─── Forgot Password Sub-view ───────────────────────────────────────────── */
function ForgotPasswordView({ onBack }) {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSend = async (e) => {
    e.preventDefault();
    if (!email.trim()) { setErrorMsg('Please enter your email address.'); return; }
    setStatus('loading');
    setErrorMsg('');
    try {
      await resetPassword(email.trim());
      setStatus('sent');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to send reset email. Please try again.');
      setStatus('error');
    }
  };

  if (status === 'sent') {
    return (
      <div className="fade-in" style={{ textAlign: 'center' }}>
        <div style={{
          width: 72, height: 72, borderRadius: '50%',
          background: 'linear-gradient(135deg, #10B981, #059669)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 24px', boxShadow: '0 8px 32px rgba(16,185,129,0.35)',
        }}>
          <CheckCircle size={34} color="white" strokeWidth={2.5} />
        </div>
        <div style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.5rem', fontWeight: 800, marginBottom: 8, color: 'var(--text-primary)' }}>
          Check your inbox
        </div>
        <div style={{ color: 'var(--text-muted)', marginBottom: 6, fontSize: '0.95rem' }}>
          We've sent a password reset link to:
        </div>
        <div style={{
          fontWeight: 700, fontSize: '0.92rem', color: 'var(--primary)',
          background: 'rgba(99,102,241,0.07)', padding: '8px 18px',
          borderRadius: 8, display: 'inline-block', marginBottom: 24,
        }}>
          {email}
        </div>
        <button className="ev-auth-btn-primary" onClick={onBack} style={{ width: '100%' }}>
          <ArrowLeft size={16} /> Back to Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="fade-in">
      <button onClick={onBack} className="ev-auth-back-btn">
        <ArrowLeft size={16} /> Back to sign in
      </button>
      <div className="ev-auth-icon-box">
        <Mail size={24} color="#6366F1" />
      </div>
      <div className="auth-title">Reset password</div>
      <div className="auth-subtitle">Enter your email and we'll send a secure reset link.</div>
      {status === 'error' && <div className="auth-error">⚠️ {errorMsg}</div>}
      <form onSubmit={handleSend}>
        <div className="form-group" style={{ marginBottom: 20 }}>
          <label className="form-label">Email Address</label>
          <div className="input-icon-wrap">
            <Mail size={18} className="input-icon" />
            <input
              id="reset-email"
              type="email"
              className="form-input ev-auth-input"
              placeholder="you@company.com"
              value={email}
              onChange={e => { setEmail(e.target.value); setErrorMsg(''); }}
              autoFocus
              autoComplete="email"
            />
          </div>
        </div>
        <button
          id="reset-submit"
          type="submit"
          disabled={status === 'loading'}
          className="ev-auth-btn-primary"
          style={{ width: '100%', opacity: status === 'loading' ? 0.75 : 1 }}
        >
          {status === 'loading'
            ? <><Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> Sending link...</>
            : <><ArrowRight size={18} /> Send Reset Link</>
          }
        </button>
      </form>
      <div className="ev-auth-info-box" style={{ marginTop: 20 }}>
        🔒 Reset link is valid for <strong>1 hour</strong> and can only be used once.
      </div>
    </div>
  );
}

/* ─── Feature list ───────────────────────────────────────────────────────── */
const FEATURES = [
  { icon: Users, label: 'Live check-in & attendee registration' },
  { icon: FileText, label: 'Smart quotations & invoicing' },
  { icon: Sparkles, label: 'AI-powered social buzz analysis' },
  { icon: BarChart3, label: 'Real-time report builder' },
  { icon: CheckSquare, label: 'Shared event task board' },
  { icon: TrendingUp, label: 'Portfolio & event analytics' },
];

/* ─── Main Login Page ────────────────────────────────────────────────────── */
export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState('login');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.email || !form.password) { setError('Please fill in all fields.'); return; }
    setLoading(true);
    try {
      await login(form);
      navigate('/dashboard');
    } catch (err) {
      const msg = err.message?.toLowerCase() || '';
      if (msg.includes('email not confirmed')) {
        setError('Please confirm your email first — open the confirmation link sent to your inbox, then sign in.');
      } else if (msg.includes('invalid login credentials')) {
        setError('Invalid email or password. Check your credentials or create a new account.');
      } else {
        setError(err.message || 'Login failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell">

      {/* ── LEFT DARK PANEL ─────────────────────────────────────────────── */}
      <div className="auth-left ev-auth-left">
        <div className="ev-orb ev-orb-1" />
        <div className="ev-orb ev-orb-2" />
        <div className="ev-orb ev-orb-3" />

        <div className="auth-left-content">
          {/* Brand */}
          <div className="ev-brand">
            <div className="ev-brand-avatar">E</div>
            <div>
              <div className="ev-brand-name">Evenbuzz</div>
              <div className="ev-brand-sub">Event Operations</div>
            </div>
          </div>

          <h1 className="ev-auth-headline">
            Your event.<br />Fully in control.
          </h1>
          <p className="ev-auth-tagline">
            From check-in to invoicing — manage every aspect of your live event with AI-powered intelligence.
          </p>

          {/* Feature list */}
          <div className="ev-feature-list">
            {FEATURES.map(({ icon: Icon, label }) => (
              <div key={label} className="ev-feature-item">
                <div className="ev-feature-icon">
                  <Icon size={15} color="rgba(255,255,255,0.9)" />
                </div>
                <span className="ev-feature-label">{label}</span>
              </div>
            ))}
          </div>

        </div>
      </div>

      {/* ── RIGHT FORM PANEL ────────────────────────────────────────────── */}
      <div className="auth-right ev-auth-right">
        <div className="auth-right-inner fade-in">

          <div className="auth-logo">
            <div className="auth-logo-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="4" fill="white" opacity="0.9" />
                <circle cx="12" cy="12" r="7" stroke="white" strokeWidth="1.5" opacity="0.6" />
                <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="1" opacity="0.3" />
              </svg>
            </div>
            <span className="auth-logo-text">Even<span>buzz</span></span>
          </div>

          {view === 'forgot' ? (
            <ForgotPasswordView onBack={() => setView('login')} />
          ) : (
            <div className="fade-in">
              <div className="auth-title">Welcome back 👋</div>
              <div className="auth-subtitle">Sign in to your event operations dashboard</div>

              {error && <div className="auth-error">⚠️ {error}</div>}

              <form onSubmit={handleSubmit}>
                <div className="form-group" style={{ marginBottom: 18 }}>
                  <label className="form-label">Email Address</label>
                  <div className="input-icon-wrap">
                    <Mail size={18} className="input-icon" />
                    <input
                      id="login-email"
                      type="email"
                      className="form-input ev-auth-input"
                      placeholder="you@company.com"
                      value={form.email}
                      onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                      autoComplete="email"
                    />
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 24 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <label className="form-label" style={{ marginBottom: 0 }}>Password</label>
                    <span
                      className="auth-link"
                      style={{ fontSize: '0.82rem', cursor: 'pointer' }}
                      onClick={() => { setError(''); setView('forgot'); }}
                    >
                      Forgot password?
                    </span>
                  </div>
                  <div className="input-icon-wrap" style={{ position: 'relative' }}>
                    <Lock size={18} className="input-icon" />
                    <input
                      id="login-password"
                      type={showPw ? 'text' : 'password'}
                      className="form-input ev-auth-input"
                      placeholder="Enter your password"
                      value={form.password}
                      onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                      autoComplete="current-password"
                      style={{ paddingRight: 48 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(s => !s)}
                      style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', padding: 4 }}
                    >
                      {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <button
                  id="login-submit"
                  type="submit"
                  disabled={loading}
                  className="ev-auth-btn-primary"
                  style={{ width: '100%', opacity: loading ? 0.75 : 1 }}
                >
                  {loading
                    ? <><Loader size={18} style={{ animation: 'spin 1s linear infinite' }} /> Signing in...</>
                    : <><ArrowRight size={18} /> Sign In</>
                  }
                </button>
              </form>

              <div style={{ textAlign: 'center', marginTop: 24, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                Don't have an account?{' '}
                <span className="auth-link" style={{ fontWeight: 600 }} onClick={() => navigate('/register')}>Create one free</span>
              </div>
              <div style={{ textAlign: 'center', marginTop: 10 }}>
                <span className="auth-link" style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }} onClick={() => navigate('/')}>
                  ← Back to home
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
