import { useState, useEffect } from 'react';
import { FileText, Plus, Search, Sparkles, CheckCircle2, Clock, Copy, ExternalLink, ShieldCheck, DollarSign, Layers, Trash2, Edit3, Check, Send, Building, Mail } from 'lucide-react';
import Topbar from '../components/Topbar';
import {
  getQuotations,
  refreshQuotations,
  saveQuotation,
  deleteQuotation,
  getLineItemsLibrary,
  saveLineItemToLibrary,
  calculateQuoteFinancials,
  draftScopeOfWorkAI,
  suggestLineItemsAI
} from '../lib/eventOperationsService';

export default function Quotations({ sidebarOpen, setSidebarOpen }) {
  const [quotes, setQuotes] = useState([]);
  const [library, setLibrary] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'accepted' | 'pending' | 'library'

  // Modal states
  const [showBuilderModal, setShowBuilderModal] = useState(false);
  const [showItemLibraryModal, setShowItemLibraryModal] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  // AI states in builder
  const [isDraftingSOW, setIsDraftingSOW] = useState(false);
  const [isSuggestingItems, setIsSuggestingItems] = useState(false);

  // Quote form state
  const [formData, setFormData] = useState({
    id: '',
    clientName: '',
    clientCompany: '',
    clientEmail: '',
    clientPhone: '',
    eventName: '',
    eventDate: '',
    validityDate: '',
    status: 'Draft',
    discountPct: 0,
    taxPct: 18,
    paymentTerms: '50% advance upon confirmation, 50% balance within 48 hours of event completion.',
    scopeOfWork: '',
    notes: '',
    items: [],
  });

  // New Library Item form
  const [newItemForm, setNewItemForm] = useState({
    category: 'Venue & Staging',
    name: '',
    unit: 'day',
    defaultRate: 25000,
    description: '',
  });

  useEffect(() => {
    loadData();
    refreshQuotations().then(loadData).catch((err) => {
      console.error('Unable to load quotations:', err);
    });
    const handleUpdate = () => loadData();
    window.addEventListener('evenbuzz:quotations_updated', handleUpdate);
    return () => window.removeEventListener('evenbuzz:quotations_updated', handleUpdate);
  }, []);

  const loadData = () => {
    const nextQuotes = getQuotations();
    setQuotes(Array.isArray(nextQuotes) ? nextQuotes : []);
    getLineItemsLibrary()
      .then((items) => setLibrary(Array.isArray(items) ? items : []))
      .catch((err) => console.error('Unable to load catalog items:', err));
  };

  const handleOpenBuilder = (quoteToEdit = null) => {
    if (quoteToEdit) {
      setFormData({ ...quoteToEdit });
    } else {
      setFormData({
        id: `QT-2026-${Math.floor(100 + Math.random() * 900)}`,
        clientName: '',
        clientCompany: '',
        clientEmail: '',
        clientPhone: '',
        eventName: '',
        eventDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
        validityDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
        status: 'Draft',
        discountPct: 0,
        taxPct: 18,
        paymentTerms: '50% advance upon confirmation, 50% balance within 48 hours of event completion.',
        scopeOfWork: '',
        notes: '',
        items: [
          { id: 'item-1', name: 'Main Amphitheater Rental (Full Day)', category: 'Venue & Staging', quantity: 1, unitRate: 85000 },
          { id: 'item-2', name: 'Line Array PA System (20kW L-Acoustics)', category: 'DJ & Sound', quantity: 1, unitRate: 45000 },
        ],
      });
    }
    setShowBuilderModal(true);
  };

  const handleAddItemFromLib = (libItem) => {
    const newItem = {
      id: `qi-${Date.now()}-${Math.random()}`,
      name: libItem.name,
      category: libItem.category,
      quantity: 1,
      unitRate: libItem.defaultRate,
    };
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, newItem],
    }));
  };

  const handleRemoveItem = (index) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const handleItemChange = (index, field, value) => {
    setFormData(prev => {
      const updated = [...prev.items];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, items: updated };
    });
  };

  // AI Action 1: Draft Scope of Work
  const handleDraftSOWWithAI = async () => {
    if (!formData.eventName) {
      alert('Please enter an Event Name before generating Scope of Work.');
      return;
    }
    setIsDraftingSOW(true);
    try {
      const res = await draftScopeOfWorkAI({
        eventName: formData.eventName,
        clientCompany: formData.clientCompany,
        items: formData.items,
        eventDate: formData.eventDate,
      });
      setFormData(prev => ({ ...prev, scopeOfWork: res.scopeOfWork }));
    } catch (err) {
      console.error(err);
    } finally {
      setIsDraftingSOW(false);
    }
  };

  // AI Action 2: Suggest Line Items
  const handleSuggestItemsWithAI = () => {
    setIsSuggestingItems(true);
    setTimeout(async () => {
      try {
        const suggested = await suggestLineItemsAI({
          eventType: formData.eventName.toLowerCase().includes('gala') ? 'gala' : 'festival',
          expectedScale: 1500,
        });
        setFormData(prev => ({
          ...prev,
          items: [...prev.items, ...(Array.isArray(suggested) ? suggested : [])],
        }));
      } catch (err) {
        console.error('Unable to suggest line items:', err);
      } finally {
        setIsSuggestingItems(false);
      }
    }, 450);
  };

  const handleSaveQuote = async (newStatus = null) => {
    if (!formData.clientName || !formData.eventName) {
      alert('Please fill in Client Name and Event Name.');
      return;
    }

    const payload = {
      ...formData,
      status: newStatus || formData.status,
    };

    await saveQuotation(payload);
    await refreshQuotations();
    loadData();
    setShowBuilderModal(false);
  };

  const handleSaveNewLibraryItem = async (e) => {
    e.preventDefault();
    if (!newItemForm.name) return;
    await saveLineItemToLibrary(newItemForm);
    setNewItemForm({
      category: 'Venue & Staging',
      name: '',
      unit: 'day',
      defaultRate: 25000,
      description: '',
    });
    const updatedLibrary = await getLineItemsLibrary();
    setLibrary(Array.isArray(updatedLibrary) ? updatedLibrary : []);
    setShowItemLibraryModal(false);
  };

  const copyShareLink = (quoteId) => {
    const url = `${window.location.origin}/quote/${quoteId}`;
    navigator.clipboard.writeText(url);
    setCopiedId(quoteId);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const [linkWarningId, setLinkWarningId] = useState(null);
  const copyShareLinkWithWarning = (quoteId) => {
    copyShareLink(quoteId);
    setLinkWarningId(quoteId);
    setTimeout(() => setLinkWarningId(null), 4000);
  };

  const sendQuoteByEmail = (quote) => {
    const url = `${window.location.origin}/quote/${quote.id}`;
    const subject = encodeURIComponent(`Quotation ${quote.id} — ${quote.eventName}`);
    const body = encodeURIComponent(
      `Dear ${quote.clientName},\n\nPlease find your quotation details below:\n\nQuotation ID: ${quote.id}\nEvent: ${quote.eventName}\nClient: ${quote.clientName}${quote.clientCompany ? ` (${quote.clientCompany})` : ''}\n\nYou can view and accept the quotation online at:\n${url}\n\nPlease don't hesitate to contact us if you have any questions.\n\nBest regards`
    );
    window.open(`mailto:${quote.clientEmail}?subject=${subject}&body=${body}`, '_self');
  };

  // Calculations for currently edited form
  const currentCalc = calculateQuoteFinancials(formData);

  // Filtered quotes
  const filteredQuotes = quotes.filter(q => {
    const matchesSearch =
      q.clientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.clientCompany.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.eventName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      q.id.toLowerCase().includes(searchQuery.toLowerCase());

    if (activeTab === 'accepted') return matchesSearch && q.status === 'Accepted';
    if (activeTab === 'pending') return matchesSearch && (q.status === 'Sent' || q.status === 'Draft');
    return matchesSearch;
  });

  // Overview metrics
  const totalAcceptedValue = quotes
    .filter(q => q.status === 'Accepted')
    .reduce((sum, q) => sum + calculateQuoteFinancials(q).grandTotal, 0);

  const pendingQuotesCount = quotes.filter(q => q.status === 'Sent').length;

  return (
    <div className="page-shell">
      <Topbar
        title="Quotation & Scope Builder"
        subtitle="Line items library, AI scope of work generation, and client online acceptance"
        onRefresh={loadData}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarOpen={sidebarOpen}
      />

      <div className="page-body">
        {/* Top KPI Metrics */}
        <div className="stat-grid">
          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Quotations</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: 4 }}>{quotes.length}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: 'var(--primary-light)', color: 'var(--primary)' }}>
                <FileText size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Active pipeline across {new Set(quotes.map(q => q.clientCompany)).size} corporate clients
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Accepted Pipeline Value</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#10B981', marginTop: 4 }}>${totalAcceptedValue.toLocaleString()}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#D1FAE5', color: '#10B981' }}>
                <DollarSign size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Ready for mobilization & invoice conversion
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Awaiting Client Decision</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#F59E0B', marginTop: 4 }}>{pendingQuotesCount}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#FEF3C7', color: '#F59E0B' }}>
                <Clock size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Sent proposals currently under client review
            </div>
          </div>

          <div className="stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Line Items in Catalog</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--primary)', marginTop: 4 }}>{library.length}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 10, background: '#EDE9FE', color: '#8B5CF6' }}>
                <Layers size={22} />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Reusable venue, decor, DJ & catering items
            </div>
          </div>
        </div>

        {/* Action Header & Tabs */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>
          <div style={{ display: 'flex', gap: 8, background: 'var(--bg-card)', padding: 4, borderRadius: 'var(--radius)', border: '1px solid var(--border)' }}>
            {[
              { id: 'all', label: `All Quotes (${quotes.length})` },
              { id: 'accepted', label: 'Accepted by Client' },
              { id: 'pending', label: 'Pending / Drafts' },
              { id: 'library', label: `Item Library (${library.length})` },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 'var(--radius-sm)',
                  border: 'none',
                  background: activeTab === tab.id ? 'var(--primary)' : 'transparent',
                  color: activeTab === tab.id ? 'white' : 'var(--text-secondary)',
                  fontWeight: 600,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Search client, event, ID..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  padding: '8px 14px 8px 36px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                  fontSize: '0.82rem',
                  background: 'var(--bg-card)',
                  width: 240,
                }}
              />
            </div>

            {activeTab === 'library' ? (
              <button
                onClick={() => setShowItemLibraryModal(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '9px 18px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--primary)',
                  color: 'white',
                  fontWeight: 600,
                  fontSize: '0.82rem',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <Plus size={16} /> Add Catalog Item
              </button>
            ) : (
              <button
                onClick={() => handleOpenBuilder()}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '9px 18px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'linear-gradient(135deg, var(--primary), #818CF8)',
                  color: 'white',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  border: 'none',
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(99,102,241,0.25)',
                }}
              >
                <Plus size={16} /> Create Quotation
              </button>
            )}
          </div>
        </div>

        {/* Tab 1, 2, 3: Quotation Cards Grid */}
        {activeTab !== 'library' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 20 }}>
            {filteredQuotes.map(quote => {
              const fin = calculateQuoteFinancials(quote);
              const isAccepted = quote.status === 'Accepted';

              return (
                <div
                  key={quote.id}
                  className="card"
                  style={{
                    border: isAccepted ? '1.5px solid #A7F3D0' : '1px solid var(--border)',
                    boxShadow: isAccepted ? '0 6px 20px rgba(16,185,129,0.08)' : 'var(--shadow-sm)',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border-light)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--primary)', background: 'var(--primary-light)', padding: '3px 8px', borderRadius: 6, letterSpacing: '0.5px' }}>
                        {quote.id}
                      </span>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '3px 10px',
                          borderRadius: 99,
                          background: quote.status === 'Accepted' ? '#D1FAE5' : quote.status === 'Sent' ? '#FEF3C7' : '#F1F5F9',
                          color: quote.status === 'Accepted' ? '#065F46' : quote.status === 'Sent' ? '#92400E' : '#475569',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        {quote.status === 'Accepted' && <CheckCircle2 size={12} />}
                        {quote.status === 'Sent' && <Clock size={12} />}
                        {quote.status}
                      </span>
                    </div>

                    <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                      {quote.eventName}
                    </h3>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Building size={14} color="var(--text-muted)" />
                      <span style={{ fontWeight: 600 }}>{quote.clientCompany}</span> • {quote.clientName}
                    </div>
                  </div>

                  <div style={{ padding: '16px 20px', flex: 1 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                      <div style={{ background: 'var(--bg)', padding: '10px 12px', borderRadius: 'var(--radius-sm)' }}>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>EVENT DATE</div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>{quote.eventDate || 'TBD'}</div>
                      </div>
                      <div style={{ background: 'var(--bg)', padding: '10px 12px', borderRadius: 'var(--radius-sm)' }}>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>VALID TILL</div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>{quote.validityDate || 'TBD'}</div>
                      </div>
                    </div>

                    <div style={{ marginBottom: 14 }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
                        Line Items ({quote.items?.length || 0})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {(quote.items || []).slice(0, 3).map((it, idx) => (
                          <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '75%' }}>
                              {it.quantity}x {it.name}
                            </span>
                            <span style={{ fontWeight: 600 }}>${((it.quantity || 1) * (it.unitRate || 0)).toLocaleString()}</span>
                          </div>
                        ))}
                        {(quote.items?.length || 0) > 3 && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--primary)', fontWeight: 600 }}>
                            + {(quote.items.length - 3)} more line items
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Grand Total (inc. tax)</span>
                      <span style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                        ${fin.grandTotal.toLocaleString()}
                      </span>
                    </div>

                    {isAccepted && quote.acceptedByName && (
                      <div style={{ marginTop: 10, background: '#ECFDF5', padding: '6px 10px', borderRadius: 6, fontSize: '0.72rem', color: '#065F46', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <ShieldCheck size={14} color="#10B981" />
                        Accepted online by: <strong>{quote.acceptedByName}</strong>
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div style={{ padding: '12px 20px', background: 'var(--bg)', borderTop: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        onClick={() => copyShareLinkWithWarning(quote.id)}
                        className="btn-icon"
                        title="Copy Shareable Public Acceptance Link"
                        style={{ background: 'var(--bg-card)' }}
                      >
                        {copiedId === quote.id ? <Check size={14} color="#10B981" /> : <Copy size={14} />}
                      </button>
                      {linkWarningId === quote.id && (
                        <span style={{ fontSize: '0.68rem', color: '#F59E0B', fontWeight: 600, whiteSpace: 'nowrap' }}>
                          ⚠️ Local link only
                        </span>
                      )}

                      <button
                        onClick={() => window.open(`/quote/${quote.id}`, '_blank')}
                        className="btn-icon"
                        title="Open Public Client Acceptance View"
                        style={{ background: 'var(--bg-card)' }}
                      >
                        <ExternalLink size={14} />
                      </button>

                      {quote.clientEmail && (
                        <button
                          onClick={() => sendQuoteByEmail(quote)}
                          className="btn-icon"
                          title={`Send to ${quote.clientEmail}`}
                          style={{ background: 'var(--bg-card)' }}
                        >
                          <Mail size={14} />
                        </button>
                      )}

                      <button
                        onClick={() => handleOpenBuilder(quote)}
                        className="btn-icon"
                        title="Edit Quote"
                        style={{ background: 'var(--bg-card)' }}
                      >
                        <Edit3 size={14} />
                      </button>

                      <button
                        onClick={() => {
                          if (window.confirm(`Delete quote ${quote.id} (${quote.eventName})?`)) {
                            deleteQuotation(quote.id)
                              .then(loadData)
                              .catch((err) => alert(err.message || 'Unable to delete quotation.'));
                          }
                        }}
                        className="btn-icon"
                        title="Delete Quote"
                        style={{ background: 'var(--bg-card)', color: '#EF4444' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    {isAccepted ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '5px 12px',
                          borderRadius: 'var(--radius-sm)',
                          background: '#D1FAE5',
                          color: '#065F46',
                          fontWeight: 700,
                          fontSize: '0.78rem',
                        }}
                      >
                        <CheckCircle2 size={13} color="#10B981" /> Approved
                      </span>
                    ) : (
                      <button
                        onClick={() => {
                          const updated = { ...quote, status: 'Sent' };
                          saveQuotation(updated);
                          loadData();
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '6px 12px',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border)',
                          color: 'var(--text-secondary)',
                          fontWeight: 600,
                          fontSize: '0.78rem',
                          cursor: 'pointer',
                        }}
                      >
                        <Send size={13} /> Mark Sent
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 4: Reusable Line Items Library */}
        {activeTab === 'library' && (
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Event Operations Reusable Line Items Library</h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  Standard pricing catalog for venue, decor, DJ, catering, sound, security, and digital scanning
                </p>
              </div>
              <button
                onClick={() => setShowItemLibraryModal(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--primary)',
                  color: 'white',
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <Plus size={15} /> Add New Catalog Item
              </button>
            </div>
            <div className="card-body">
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border)', color: 'var(--text-muted)', fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase' }}>
                      <th style={{ padding: '12px 14px' }}>Item Name</th>
                      <th style={{ padding: '12px 14px' }}>Category</th>
                      <th style={{ padding: '12px 14px' }}>Unit</th>
                      <th style={{ padding: '12px 14px' }}>Standard Rate</th>
                      <th style={{ padding: '12px 14px' }}>Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {library.map((item, idx) => (
                      <tr key={item.id || idx} style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '12px 14px', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {item.name}
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <span style={{ background: 'var(--bg)', padding: '3px 8px', borderRadius: 4, fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                            {item.category}
                          </span>
                        </td>
                        <td style={{ padding: '12px 14px', color: 'var(--text-muted)' }}>{item.unit}</td>
                        <td style={{ padding: '12px 14px', fontWeight: 700, color: '#10B981' }}>
                          ${Number(item.defaultRate).toLocaleString()}
                        </td>
                        <td style={{ padding: '12px 14px', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                          {item.description || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* QUOTE BUILDER MODAL */}
        {showBuilderModal && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div style={{ background: 'var(--bg-card)', borderRadius: 'var(--radius)', width: '100%', maxWidth: 960, maxHeight: '90vh', overflowY: 'auto', border: '1px solid var(--border)', boxShadow: 'var(--shadow-lg)' }}>
              {/* Header */}
              <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: 'var(--bg-card)', zIndex: 10 }}>
                <div>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {formData.id ? `Edit Quote ${formData.id}` : 'Create New Quotation'}
                  </h2>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Add line items, calculate taxes & discount, draft AI scope-of-work
                  </p>
                </div>
                <button onClick={() => setShowBuilderModal(false)} className="btn-icon">
                  ✕
                </button>
              </div>

              {/* Form Content */}
              <div style={{ padding: '24px' }}>
                {/* Client & Event Info Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>CLIENT NAME *</label>
                    <input
                      type="text"
                      placeholder="e.g. Sarah Jenkins"
                      value={formData.clientName}
                      onChange={e => setFormData({ ...formData, clientName: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>COMPANY / CLIENT ORG *</label>
                    <input
                      type="text"
                      placeholder="e.g. Apex Global Media"
                      value={formData.clientCompany}
                      onChange={e => setFormData({ ...formData, clientCompany: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>EVENT TITLE *</label>
                    <input
                      type="text"
                      placeholder="e.g. Neon Horizons Fest 2026"
                      value={formData.eventName}
                      onChange={e => setFormData({ ...formData, eventName: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>EVENT DATE</label>
                    <input
                      type="date"
                      value={formData.eventDate}
                      onChange={e => setFormData({ ...formData, eventDate: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>VALIDITY EXPIRY</label>
                    <input
                      type="date"
                      value={formData.validityDate}
                      onChange={e => setFormData({ ...formData, validityDate: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>CLIENT EMAIL</label>
                    <input
                      type="email"
                      placeholder="client@company.com"
                      value={formData.clientEmail}
                      onChange={e => setFormData({ ...formData, clientEmail: e.target.value })}
                      style={{ width: '100%', padding: '9px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem' }}
                    />
                  </div>
                </div>

                {/* Line Items Builder Section */}
                <div style={{ background: 'var(--bg)', borderRadius: 'var(--radius)', padding: 18, marginBottom: 24, border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    <div>
                      <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>Quote Line Items</h4>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Configure equipment, venue rentals, DJ riders, and catering</div>
                    </div>

                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        onClick={handleSuggestItemsWithAI}
                        disabled={isSuggestingItems}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '6px 12px',
                          borderRadius: 'var(--radius-sm)',
                          background: '#EDE9FE',
                          color: '#6D28D9',
                          fontWeight: 700,
                          fontSize: '0.75rem',
                          border: '1px solid #DDD6FE',
                          cursor: 'pointer',
                        }}
                      >
                        <Sparkles size={13} /> {isSuggestingItems ? 'Suggesting...' : 'AI Suggest Past Event Items'}
                      </button>
                    </div>
                  </div>

                  {/* Quick Add from Library pills */}
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>QUICK INSERT FROM CATALOG:</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {library.slice(0, 8).map(libItem => (
                        <button
                          key={libItem.id}
                          type="button"
                          onClick={() => handleAddItemFromLib(libItem)}
                          style={{
                            padding: '4px 9px',
                            borderRadius: 6,
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border)',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            color: 'var(--text-secondary)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          <Plus size={11} color="var(--primary)" /> {libItem.name.split(' (')[0]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Items Table */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {formData.items.map((item, index) => (
                      <div
                        key={item.id || index}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '2fr 1fr 100px 120px 120px 40px',
                          gap: 10,
                          alignItems: 'center',
                          background: 'var(--bg-card)',
                          padding: '8px 12px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border-light)',
                        }}
                      >
                        <input
                          type="text"
                          value={item.name}
                          placeholder="Item name"
                          onChange={e => handleItemChange(index, 'name', e.target.value)}
                          style={{ border: '1px solid var(--border)', padding: '6px 8px', borderRadius: 4, fontSize: '0.8rem' }}
                        />
                        <input
                          type="text"
                          value={item.category || ''}
                          placeholder="Category"
                          onChange={e => handleItemChange(index, 'category', e.target.value)}
                          style={{ border: '1px solid var(--border)', padding: '6px 8px', borderRadius: 4, fontSize: '0.8rem' }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Qty:</span>
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={e => handleItemChange(index, 'quantity', Number(e.target.value) || 1)}
                            style={{ width: '100%', border: '1px solid var(--border)', padding: '6px 8px', borderRadius: 4, fontSize: '0.8rem' }}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Rate:</span>
                          <input
                            type="number"
                            value={item.unitRate}
                            onChange={e => handleItemChange(index, 'unitRate', Number(e.target.value) || 0)}
                            style={{ width: '100%', border: '1px solid var(--border)', padding: '6px 8px', borderRadius: 4, fontSize: '0.8rem' }}
                          />
                        </div>
                        <div style={{ textAlign: 'right', fontWeight: 700, fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                          ${((Number(item.quantity) || 1) * (Number(item.unitRate) || 0)).toLocaleString()}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(index)}
                          style={{ border: 'none', background: 'transparent', color: '#EF4444', cursor: 'pointer', padding: 4 }}
                          title="Remove item"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setFormData(prev => ({
                      ...prev,
                      items: [...prev.items, { id: `qi-${Date.now()}`, name: 'Custom Production Service', category: 'General', quantity: 1, unitRate: 15000 }],
                    }))}
                    style={{
                      marginTop: 10,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      background: 'none',
                      border: '1px dashed var(--primary)',
                      color: 'var(--primary)',
                      padding: '8px 14px',
                      borderRadius: 'var(--radius-sm)',
                      fontWeight: 600,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      width: '100%',
                      justifyContent: 'center',
                    }}
                  >
                    <Plus size={14} /> Add Custom Line Item
                  </button>
                </div>

                {/* Scope of Work AI Generation */}
                <div style={{ marginBottom: 24 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div>
                      <label style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        Scope of Work (SOW) & Client Deliverables
                      </label>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Detailed technical narrative and contractual execution commitments
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDraftSOWWithAI}
                      disabled={isDraftingSOW}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 14px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'linear-gradient(135deg, #6366F1, #8B5CF6)',
                        color: 'white',
                        fontWeight: 700,
                        fontSize: '0.75rem',
                        border: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      <Sparkles size={13} /> {isDraftingSOW ? 'AI Drafting Scope...' : 'AI Draft Scope of Work'}
                    </button>
                  </div>

                  <textarea
                    rows={6}
                    value={formData.scopeOfWork}
                    placeholder="Click 'AI Draft Scope of Work' to automatically generate a legal and operational description based on your selected items..."
                    onChange={e => setFormData({ ...formData, scopeOfWork: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '12px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border)',
                      fontSize: '0.82rem',
                      fontFamily: 'monospace',
                      lineHeight: 1.5,
                      background: 'var(--bg-card)',
                    }}
                  />
                </div>

                {/* Financial Summary & Discounts */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 24, background: 'var(--bg)', padding: 20, borderRadius: 'var(--radius)', border: '1px solid var(--border)' }}>
                  <div>
                    <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12 }}>
                      Payment Terms & Commercial Adjustments
                    </h4>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                      <div>
                        <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)' }}>DISCOUNT PERCENTAGE (%)</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={formData.discountPct}
                          onChange={e => setFormData({ ...formData, discountPct: Number(e.target.value) || 0 })}
                          style={{ width: '100%', padding: '6px 10px', borderRadius: 4, border: '1px solid var(--border)', fontSize: '0.82rem', marginTop: 4 }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)' }}>TAX / GST (%)</label>
                        <input
                          type="number"
                          min="0"
                          max="30"
                          value={formData.taxPct}
                          onChange={e => setFormData({ ...formData, taxPct: Number(e.target.value) || 0 })}
                          style={{ width: '100%', padding: '6px 10px', borderRadius: 4, border: '1px solid var(--border)', fontSize: '0.82rem', marginTop: 4 }}
                        />
                      </div>
                    </div>
                    <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)' }}>PAYMENT TERMS</label>
                    <textarea
                      rows={2}
                      value={formData.paymentTerms}
                      onChange={e => setFormData({ ...formData, paymentTerms: e.target.value })}
                      style={{ width: '100%', padding: '6px 10px', borderRadius: 4, border: '1px solid var(--border)', fontSize: '0.78rem', marginTop: 4 }}
                    />
                  </div>

                  {/* Calculated summary */}
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 8, borderLeft: '1px solid var(--border)', paddingLeft: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      <span>Subtotal ({formData.items.length} items):</span>
                      <span style={{ fontWeight: 600 }}>${currentCalc.subtotal.toLocaleString()}</span>
                    </div>
                    {currentCalc.discountAmount > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: '#EF4444' }}>
                        <span>Discount ({currentCalc.discountPct}%):</span>
                        <span>-${currentCalc.discountAmount.toLocaleString()}</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      <span>Tax / VAT ({currentCalc.taxPct}%):</span>
                      <span style={{ fontWeight: 600 }}>+${currentCalc.taxAmount.toLocaleString()}</span>
                    </div>
                    <div style={{ borderTop: '2px solid var(--border)', paddingTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <span style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-primary)' }}>Grand Total:</span>
                      <span style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--primary)' }}>
                        ${currentCalc.grandTotal.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border)', background: 'var(--bg-card)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', bottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Status:</span>
                  <select
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value })}
                    style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--border)', fontSize: '0.78rem', fontWeight: 600 }}
                  >
                    <option value="Draft">Draft</option>
                    <option value="Sent">Sent</option>
                    <option value="Accepted">Accepted</option>
                    <option value="Declined">Declined</option>
                  </select>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    onClick={() => setShowBuilderModal(false)}
                    style={{ padding: '8px 18px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleSaveQuote()}
                    style={{ padding: '8px 24px', borderRadius: 'var(--radius-sm)', border: 'none', background: 'var(--primary)', color: 'white', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}
                  >
                    Save Quotation
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* NEW CATALOG ITEM MODAL */}
        {showItemLibraryModal && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div style={{ background: 'var(--bg-card)', borderRadius: 'var(--radius)', width: '100%', maxWidth: 520, padding: 24, border: '1px solid var(--border)', boxShadow: 'var(--shadow-lg)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Add Catalog Line Item</h3>
                <button onClick={() => setShowItemLibraryModal(false)} className="btn-icon">✕</button>
              </div>

              <form onSubmit={handleSaveNewLibraryItem} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>ITEM NAME *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Wireless In-Ear Monitor Package"
                    value={newItemForm.name}
                    onChange={e => setNewItemForm({ ...newItemForm, name: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>CATEGORY</label>
                    <select
                      value={newItemForm.category}
                      onChange={e => setNewItemForm({ ...newItemForm, category: e.target.value })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    >
                      <option value="Venue & Staging">Venue & Staging</option>
                      <option value="Decor & Production">Decor & Production</option>
                      <option value="DJ & Sound">DJ & Sound</option>
                      <option value="Lighting & FX">Lighting & FX</option>
                      <option value="Catering & Hospitality">Catering & Hospitality</option>
                      <option value="Logistics & Security">Logistics & Security</option>
                      <option value="Technology">Technology</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>BILLING UNIT</label>
                    <input
                      type="text"
                      placeholder="day / set / person / package"
                      value={newItemForm.unit}
                      onChange={e => setNewItemForm({ ...newItemForm, unit: e.target.value })}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>DEFAULT RATE ($)</label>
                  <input
                    type="number"
                    value={newItemForm.defaultRate}
                    onChange={e => setNewItemForm({ ...newItemForm, defaultRate: Number(e.target.value) || 0 })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>DESCRIPTION</label>
                  <textarea
                    rows={2}
                    placeholder="Standard equipment specs or inclusions"
                    value={newItemForm.description}
                    onChange={e => setNewItemForm({ ...newItemForm, description: e.target.value })}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', marginTop: 4 }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                  <button
                    type="button"
                    onClick={() => setShowItemLibraryModal(false)}
                    style={{ padding: '8px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-card)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{ padding: '8px 20px', borderRadius: 'var(--radius-sm)', border: 'none', background: 'var(--primary)', color: 'white', fontWeight: 700 }}
                  >
                    Save Catalog Item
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
