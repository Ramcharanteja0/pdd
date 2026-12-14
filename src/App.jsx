import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Component, lazy, Suspense, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import Sidebar from './components/Sidebar';

const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Quotations = lazy(() => import('./pages/Quotations'));
const CheckinDesk = lazy(() => import('./pages/CheckinDesk'));
const SocialBuzz = lazy(() => import('./pages/SocialBuzz'));
const ReportBuilder = lazy(() => import('./pages/ReportBuilder'));
const ComparisonPortfolio = lazy(() => import('./pages/ComparisonPortfolio'));
const Settings = lazy(() => import('./pages/Settings'));
const Gallery = lazy(() => import('./pages/Gallery'));
const PublicQuoteView = lazy(() => import('./pages/PublicQuoteView'));
const PublicCaseStudyView = lazy(() => import('./pages/PublicCaseStudyView'));
const TaskBoard = lazy(() => import('./pages/TaskBoard'));
const AttendeeCheckin = lazy(() => import('./pages/AttendeeCheckin'));
const AIChatAssistant = lazy(() => import('./components/AIChatAssistant'));

function PageLoading() {
  return <div role="status" aria-live="polite" className="page-loading">Loading page...</div>;
}

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#F8F9FD', fontFamily: 'Inter, sans-serif', padding: 24,
      }}>
        <div style={{
          maxWidth: 520, background: '#fff', border: '1px solid #E6E8F0', borderRadius: 20,
          padding: 32, boxShadow: '0 16px 48px rgba(14,16,32,0.08)', textAlign: 'center',
        }}>
          <h2 style={{ color: '#0E1020', marginBottom: 8 }}>Something went wrong</h2>
          <p style={{ color: '#6B7194', fontSize: 14, lineHeight: 1.6 }}>
            {this.state.error?.message || 'An unexpected error occurred.'}
          </p>
          <button
            onClick={() => { this.setState({ error: null }); window.location.href = '/dashboard'; }}
            style={{
              marginTop: 16, padding: '10px 20px', border: 'none', borderRadius: 10,
              background: '#4F46E5', color: '#fff', fontWeight: 700, cursor: 'pointer',
            }}
          >
            Back to dashboard
          </button>
        </div>
      </div>
    );
  }
}

function ProtectedRoute({ children }) {
  const { isAuth } = useAuth();
  return isAuth ? children : <Navigate to="/login" replace />;
}

function PublicRoute({ children }) {
  const { isAuth } = useAuth();
  return isAuth ? <Navigate to="/dashboard" replace /> : children;
}

function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth > 768);

  return (
    <div className="app-shell">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="main-content">
        <Routes>
          <Route path="/dashboard"       element={<Dashboard           sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="/quotations"      element={<Quotations          sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="/checkin"         element={<CheckinDesk         sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="/checkin-desk"    element={<CheckinDesk         sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="/social-buzz"     element={<SocialBuzz          sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="/report-builder"  element={<ReportBuilder       sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="/portfolio"       element={<ComparisonPortfolio  sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="/gallery"         element={<Gallery              sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="/settings"        element={<Settings            sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="/tasks"           element={<TaskBoard            sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />} />
          <Route path="*"                element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </div>

      {/* Local Ollama AI Assistant Copilot */}
      <AIChatAssistant />
    </div>
  );
}

function AppRoutes() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/"                 element={<PublicRoute><Navigate to="/login" replace /></PublicRoute>} />
        <Route path="/login"            element={<PublicRoute><Login /></PublicRoute>} />
        <Route path="/register"         element={<PublicRoute><Register /></PublicRoute>} />
        <Route path="/quote/:id"        element={<PublicQuoteView />} />
        <Route path="/case-study/:id"   element={<PublicCaseStudyView />} />
        <Route path="/reset-password"   element={<ResetPassword />} />
        <Route path="/attendee-checkin" element={<AttendeeCheckin />} />
        <Route path="/*"                element={<ProtectedRoute><AppShell /></ProtectedRoute>} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
