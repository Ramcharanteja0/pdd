import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Share2, Check, Printer } from 'lucide-react';
import { getPortfolioEventById } from '../lib/eventOperationsService';

export default function PublicCaseStudyView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState(null);
  const [copied, setCopied] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadEvent() {
      if (!id) {
        setIsLoading(false);
        return;
      }
      try {
        const found = await getPortfolioEventById(id);
        if (active) setEvent(found);
      } catch (error) {
        if (active) setLoadError(`Case study could not be loaded: ${error.message}`);
      } finally {
        if (active) setIsLoading(false);
      }
    }
    loadEvent();
    return () => { active = false; };
  }, [id]);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (isLoading) {
    return <div role="status" style={{ padding: 32, textAlign: 'center' }}>Loading case study...</div>;
  }

  if (!event || loadError) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#F8FAFC', padding: 20 }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800 }}>Case Study Not Found</h2>
        <p role={loadError ? 'alert' : undefined} style={{ color: 'var(--text-muted)', marginTop: 4, marginBottom: 20 }}>
          {loadError || `No case study found for reference ${id}.`}
        </p>
        <button
          onClick={() => navigate('/portfolio')}
          style={{ padding: '8px 18px', borderRadius: 'var(--radius-sm)', background: 'var(--primary)', color: 'white', border: 'none', fontWeight: 600, cursor: 'pointer' }}
        >
          Return to Portfolio
        </button>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#F8FAFC', padding: '32px 16px' }}>
      <div style={{ maxWidth: 880, margin: '0 auto 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button
          onClick={() => navigate('/portfolio')}
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer' }}
        >
          <ArrowLeft size={16} /> Back to Portfolio
        </button>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={handleCopyLink}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 'var(--radius-sm)',
              background: 'white',
              border: '1px solid var(--border)',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {copied ? <Check size={14} color="#10B981" /> : <Share2 size={14} />}
            {copied ? 'Link Copied!' : 'Share Case Study'}
          </button>

          <button
            onClick={() => window.print()}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--primary)',
              color: 'white',
              border: 'none',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Printer size={14} /> Print
          </button>
        </div>
      </div>

      {/* Main Case Study Document */}
      <div
        style={{
          maxWidth: 880,
          margin: '0 auto',
          background: 'white',
          borderRadius: 16,
          boxShadow: '0 10px 30px rgba(0,0,0,0.06)',
          border: '1px solid var(--border)',
          overflow: 'hidden',
        }}
      >
        {/* Hero Cover */}
        <div style={{ height: 280, position: 'relative', overflow: 'hidden' }}>
          <img
            src={event.coverImage}
            alt={event.name}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(15,23,42,0.9), rgba(15,23,42,0.2))' }} />

          <div style={{ position: 'absolute', bottom: 24, left: 32, right: 32, color: 'white' }}>
            <span style={{ background: 'var(--primary)', padding: '4px 12px', borderRadius: 99, fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.5px' }}>
              PUBLIC CASE STUDY & DEBRIEF
            </span>
            <h1 style={{ fontSize: '2rem', fontWeight: 900, marginTop: 8, letterSpacing: '-0.5px' }}>
              {event.name}
            </h1>
            <div style={{ fontSize: '0.88rem', opacity: 0.9, marginTop: 4 }}>
              {event.location} • {event.date}
            </div>
          </div>
        </div>

        {/* Highlight Metrics */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, padding: '24px 32px', background: '#F8FAFC', borderBottom: '1px solid var(--border)' }}>
          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {event.roiMultiple ? 'SPONSOR MEDIA ROI' : 'AUDIENCE TURNOUT'}
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#10B981', marginTop: 2 }}>
              {event.roiMultiple ? `${event.roiMultiple}x` : `${event.checkInRate || 100}%`}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              {event.estimatedMediaValue
                ? `$${Number(event.estimatedMediaValue).toLocaleString()} est. media value`
                : `${event.attendees?.toLocaleString()} engaged attendees`}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {event.sponsorContribution ? 'SPONSOR CONTRIBUTION' : 'NET PROFIT YIELD'}
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--primary)', marginTop: 2 }}>
              {event.sponsorContribution ? `$${Number(event.sponsorContribution).toLocaleString()}` : `${event.profitMargin}%`}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              {event.costPerAttendee
                ? `$${event.costPerAttendee} cost per attendee`
                : `$${event.revenue?.toLocaleString()} gross revenue`}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>SOCIAL VIRALITY</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#F59E0B', marginTop: 2 }}>{(event.socialReach / 1000).toFixed(0)}K</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{event.sentimentPositive}% positive sentiment</div>
          </div>

          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>PEAK QUEUE TIME</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#065F46', marginTop: 2 }}>{event.avgWaitTimeMinutes}m</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Zero ingress bottlenecks</div>
          </div>
        </div>

        {/* Narrative & Case Study Content */}
        <div style={{ padding: '36px 32px' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 12 }}>
            Executive Project Debrief
          </h3>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: 24 }}>
            {event.caseStudySummary}
          </p>

          <h4 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 12 }}>
            Key Operational Milestones Achieved:
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 28 }}>
            {(event.highlights || []).map((h, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                <CheckCircle2 size={16} color="#10B981" />
                <span>{h}</span>
              </div>
            ))}
          </div>

          <div style={{ background: '#EEF2FF', padding: '20px 24px', borderRadius: 12, border: '1px solid #C7D2FE', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--primary)' }}>Planning an event of similar scale?</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>Request a customized quotation and scope of work using our intelligence platform.</div>
            </div>
            <button
              onClick={() => navigate('/quotations')}
              style={{
                padding: '9px 18px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--primary)',
                color: 'white',
                fontWeight: 700,
                fontSize: '0.82rem',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              Build Quotation
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
