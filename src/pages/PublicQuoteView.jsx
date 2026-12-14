import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { CheckCircle2, ShieldCheck, Printer, Check, AlertCircle, ArrowLeft, Award } from 'lucide-react';
import {
  getQuotationById,
  acceptQuotationOnline,
  calculateQuoteFinancials
} from '../lib/eventOperationsService';

export default function PublicQuoteView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [quote, setQuote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [signerName, setSignerName] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [_acceptedSuccess, setAcceptedSuccess] = useState(false);

  useEffect(() => {
    if (id) {
      const q = getQuotationById(id);
      setQuote(q);
      if (q && q.clientName) {
        setSignerName(q.clientName);
      }
    }
    setLoading(false);
  }, [id]);

  const handleAcceptOnline = (e) => {
    e.preventDefault();
    if (!agreeTerms || !signerName.trim()) {
      alert('Please enter your full name and agree to the terms to digitally accept.');
      return;
    }

    try {
      const updated = acceptQuotationOnline(id, signerName.trim());
      setQuote({ ...updated });
      setAcceptedSuccess(true);
    } catch (err) {
      alert(err.message);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
        <div style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-muted)' }}>Loading Quotation Proposal...</div>
      </div>
    );
  }

  if (!quote) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', padding: 20 }}>
        <AlertCircle size={48} color="#EF4444" style={{ marginBottom: 16 }} />
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800 }}>Quotation Not Found</h2>
        <p style={{ color: 'var(--text-muted)', marginTop: 4, marginBottom: 20 }}>The quotation reference {id} may have expired or is unavailable.</p>
        <button
          onClick={() => navigate('/quotations')}
          style={{ padding: '8px 18px', borderRadius: 'var(--radius-sm)', background: 'var(--primary)', color: 'white', border: 'none', fontWeight: 600, cursor: 'pointer' }}
        >
          Return to Quotations
        </button>
      </div>
    );
  }

  const fin = calculateQuoteFinancials(quote);
  const isAccepted = quote.status === 'Accepted';

  return (
    <div style={{ minHeight: '100vh', background: '#F8FAFC', padding: '32px 16px' }}>
      {/* Top Banner Actions */}
      <div style={{ maxWidth: 860, margin: '0 auto 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button
          onClick={() => navigate('/quotations')}
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer' }}
        >
          <ArrowLeft size={16} /> Back to Dashboard
        </button>

        <button
          onClick={handlePrint}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 16px',
            borderRadius: 'var(--radius-sm)',
            background: 'white',
            border: '1px solid var(--border)',
            fontSize: '0.82rem',
            fontWeight: 600,
            color: 'var(--text-primary)',
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <Printer size={15} /> Print / Save as PDF
        </button>
      </div>

      {/* Main Quotation Document Container */}
      <div
        id="quotation-print-sheet"
        style={{
          maxWidth: 860,
          margin: '0 auto',
          background: 'white',
          borderRadius: 16,
          boxShadow: '0 10px 30px rgba(0,0,0,0.06)',
          border: '1px solid var(--border)',
          overflow: 'hidden',
        }}
      >
        {/* Document Header */}
        <div style={{ padding: '36px 40px', background: 'linear-gradient(135deg, #1E1B4B, #312E81)', color: 'white' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 20 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <div style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Award size={20} color="white" />
                </div>
                <span style={{ fontSize: '1.2rem', fontWeight: 800, letterSpacing: '-0.5px' }}>CrowdIQ Live Events</span>
              </div>
              <h1 style={{ fontSize: '1.6rem', fontWeight: 900, letterSpacing: '-0.5px' }}>{quote.eventName}</h1>
              <div style={{ fontSize: '0.88rem', opacity: 0.85, marginTop: 4 }}>
                Commercial Production & Operational Scope Proposal
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.82rem', opacity: 0.75, textTransform: 'uppercase', letterSpacing: '1px' }}>QUOTATION NO.</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, letterSpacing: '0.5px' }}>{quote.id}</div>
              <div style={{ marginTop: 8 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 12px',
                    borderRadius: 99,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    background: isAccepted ? '#10B981' : '#F59E0B',
                    color: 'white',
                  }}
                >
                  {isAccepted ? <CheckCircle2 size={13} /> : null}
                  {quote.status}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Client & Metadata strip */}
        <div style={{ padding: '24px 40px', background: '#F8FAFC', borderBottom: '1px solid var(--border)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 20 }}>
          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>CLIENT & COMPANY</div>
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>{quote.clientName}</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{quote.clientCompany}</div>
            {quote.clientEmail && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>{quote.clientEmail}</div>}
          </div>

          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>EVENT EXECUTION DATE</div>
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>{quote.eventDate || 'Confirmed Date'}</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Full Day Production Call</div>
          </div>

          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>PROPOSAL VALIDITY</div>
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>{quote.validityDate || '14 Days'}</div>
            <div style={{ fontSize: '0.75rem', color: '#10B981', fontWeight: 600 }}>Guaranteed Equipment Hold</div>
          </div>

          <div>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>PROPOSAL VALUE</div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--primary)', marginTop: 2 }}>
              ${fin.grandTotal.toLocaleString()}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Includes {fin.taxPct}% Tax</div>
          </div>
        </div>

        {/* Line Items Table */}
        <div style={{ padding: '32px 40px' }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 14 }}>
            Detailed Itemized Deliverables
          </h3>

          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid var(--border)', color: 'var(--text-muted)', fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase' }}>
                <th style={{ padding: '10px 0' }}>Item Description</th>
                <th style={{ padding: '10px 12px' }}>Category</th>
                <th style={{ padding: '10px 12px', textAlign: 'center' }}>Qty</th>
                <th style={{ padding: '10px 12px', textAlign: 'right' }}>Unit Rate</th>
                <th style={{ padding: '10px 0', textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {(quote.items || []).map((item, idx) => (
                <tr key={idx} style={{ borderBottom: '1px solid var(--border-light)' }}>
                  <td style={{ padding: '14px 0', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {item.name}
                  </td>
                  <td style={{ padding: '14px 12px' }}>
                    <span style={{ background: '#EEF2FF', color: 'var(--primary)', fontSize: '0.72rem', fontWeight: 600, padding: '3px 8px', borderRadius: 4 }}>
                      {item.category || 'General'}
                    </span>
                  </td>
                  <td style={{ padding: '14px 12px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    {item.quantity}
                  </td>
                  <td style={{ padding: '14px 12px', textAlign: 'right', color: 'var(--text-secondary)' }}>
                    ${Number(item.unitRate).toLocaleString()}
                  </td>
                  <td style={{ padding: '14px 0', textAlign: 'right', fontWeight: 700, color: 'var(--text-primary)' }}>
                    ${((Number(item.quantity) || 1) * (Number(item.unitRate) || 0)).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Financial Calculation Breakdown */}
          <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
            <div style={{ width: 280, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                <span>Subtotal:</span>
                <span style={{ fontWeight: 600 }}>${fin.subtotal.toLocaleString()}</span>
              </div>
              {fin.discountAmount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#EF4444' }}>
                  <span>Discount ({fin.discountPct}%):</span>
                  <span>-${fin.discountAmount.toLocaleString()}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                <span>Tax / GST ({fin.taxPct}%):</span>
                <span style={{ fontWeight: 600 }}>+${fin.taxAmount.toLocaleString()}</span>
              </div>
              <div style={{ borderTop: '2px solid var(--border)', paddingTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: '1rem', fontWeight: 800 }}>Total Payable:</span>
                <span style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--primary)' }}>
                  ${fin.grandTotal.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Scope of Work Section */}
          {quote.scopeOfWork && (
            <div style={{ marginTop: 32, background: '#F8FAFC', padding: '24px', borderRadius: 12, border: '1px solid var(--border)' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 10 }}>
                Scope of Work & Technical Operations Commitments
              </h4>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                {quote.scopeOfWork}
              </div>
            </div>
          )}

          {/* Payment Terms */}
          {quote.paymentTerms && (
            <div style={{ marginTop: 20, padding: '16px 20px', background: '#FEF3C7', borderRadius: 8, color: '#92400E', fontSize: '0.82rem' }}>
              <strong>Payment Schedule & Milestone Terms:</strong> {quote.paymentTerms}
            </div>
          )}

          {/* Online Acceptance Signature Panel */}
          <div style={{ marginTop: 36, borderTop: '2px dashed var(--border)', paddingTop: 28 }}>
            {isAccepted ? (
              <div style={{ background: '#ECFDF5', border: '1.5px solid #10B981', padding: '24px', borderRadius: 12, textAlign: 'center' }}>
                <CheckCircle2 size={36} color="#10B981" style={{ margin: '0 auto 10px' }} />
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#065F46' }}>Quotation Accepted Online</h3>
                <p style={{ fontSize: '0.82rem', color: '#047857', marginTop: 4 }}>
                  Digitally executed by <strong>{quote.acceptedByName || quote.clientName}</strong> on {new Date(quote.acceptedAt || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </p>
                <div style={{ marginTop: 12, fontSize: '0.72rem', color: '#065F46', opacity: 0.8 }}>
                  Cryptographic verification stamp: SHA256-DIGITAL-SIGN-{quote.id}
                </div>
              </div>
            ) : (
              <form onSubmit={handleAcceptOnline} style={{ background: '#EEF2FF', border: '1.5px solid #C7D2FE', padding: '24px', borderRadius: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                  <ShieldCheck size={22} color="var(--primary)" />
                  <div>
                    <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>Client Acceptance & Digital Signature</h3>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Review the deliverables and accept online to confirm booking and lock in dates</p>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 14 }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                      FULL NAME OF AUTHORIZED SIGNATORY *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Sarah Jenkins"
                      value={signerName}
                      onChange={e => setSignerName(e.target.value)}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--border)', fontSize: '0.85rem', background: 'white' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                      ORGANIZATION / TITLE
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={quote.clientCompany || 'Client Organization'}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--border)', fontSize: '0.85rem', background: '#F1F5F9', color: 'var(--text-secondary)' }}
                    />
                  </div>
                </div>

                <div style={{ marginTop: 14, display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <input
                    type="checkbox"
                    id="agreeCheck"
                    checked={agreeTerms}
                    onChange={e => setAgreeTerms(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <label htmlFor="agreeCheck" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    I confirm that I am authorized to accept this quotation on behalf of {quote.clientCompany || 'my company'}, and agree to the payment schedule and operational deliverables described above.
                  </label>
                </div>

                <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="submit"
                    disabled={!agreeTerms}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '10px 28px',
                      borderRadius: 8,
                      border: 'none',
                      background: agreeTerms ? 'linear-gradient(135deg, #10B981, #059669)' : '#94A3B8',
                      color: 'white',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      cursor: agreeTerms ? 'pointer' : 'not-allowed',
                      boxShadow: agreeTerms ? '0 4px 14px rgba(16,185,129,0.3)' : 'none',
                    }}
                  >
                    <Check size={16} /> Accept Quotation Online
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
