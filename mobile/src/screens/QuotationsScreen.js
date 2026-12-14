import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, Linking, RefreshControl, StyleSheet } from 'react-native';
import { fetchQuotes, saveQuote, deleteQuote, acceptQuote, markQuoteSent, fetchCatalogItems, saveCatalogItem, computeQuoteFinancials, suggestLineItems, draftScopeOfWork, formatCurrency } from '../services/eventOpsService';
import { ScreenHeader, Card, StatCard, SectionTitle, Pill, SegmentedControl, ModalCard, FormField, OpsInput, PrimaryButton, GhostButton, EmptyState, Divider } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const STATUSES = ['Draft', 'Sent', 'Accepted', 'Declined'];

const blankQuote = () => ({
  client_name: '', company: '', email: '', event_title: '', event_date: '', valid_until: '',
  status: 'Draft', items: [{ name: '', category: 'Production', qty: 1, rate: 0 }],
  discount_percent: 0, tax_percent: 18, payment_terms: '50% advance, 50% on event day', scope_of_work: '',
});

export default function QuotationsScreen() {
  const [quotes, setQuotes] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [tab, setTab] = useState('All');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [publicQuote, setPublicQuote] = useState(null);
  const [acceptName, setAcceptName] = useState('');
  const [agree, setAgree] = useState(false);
  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [catalogItem, setCatalogItem] = useState({ name: '', category: 'Production', unit: 'setup', rate: '0', description: '' });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [q, c] = await Promise.all([fetchQuotes(), fetchCatalogItems()]);
    setQuotes(q || []);
    setCatalog(c || []);
  }, []);
  useEffect(() => {
    load().catch((error) => Alert.alert('Load failed', error.message));
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    try { await load(); } catch (error) { Alert.alert('Refresh failed', error.message); }
    finally { setRefreshing(false); }
  };

  const filtered = quotes.filter((q) => {
    const matchesTab = tab === 'All'
      || (tab === 'Accepted' && q.status === 'Accepted')
      || (tab === 'Pending' && ['Draft', 'Sent', 'Declined'].includes(q.status))
      || (tab === 'Library');
    const needle = search.toLowerCase();
    const matchesSearch = !needle || `${q.client_name} ${q.company} ${q.event_title} ${q.id}`.toLowerCase().includes(needle);
    return matchesTab && matchesSearch;
  });

  const totals = {
    count: quotes.length,
    accepted: quotes.filter((q) => q.status === 'Accepted').reduce((s, q) => s + computeQuoteFinancials(q).grandTotal, 0),
    pending: quotes.filter((q) => q.status !== 'Accepted').length,
  };

  const openBuilder = (quote) => {
    setEditing(quote ? { ...quote, items: quote.items ? quote.items.map((i) => ({ ...i })) : [] } : blankQuote());
    setShowBuilder(true);
  };

  const updateItem = (index, key, value) => {
    setEditing((prev) => {
      const items = prev.items.map((item, i) => (i === index ? { ...item, [key]: value } : item));
      return { ...prev, items };
    });
  };

  const addItem = (item) => setEditing((prev) => ({
    ...prev,
    items: [...prev.items, { name: item?.name || '', category: item?.category || 'Production', qty: 1, rate: Number(item?.rate) || 0 }],
  }));

  const save = async () => {
    if (!editing.event_title.trim() || !editing.client_name.trim()) {
      Alert.alert('Validation', 'Event title and client name are required.');
      return;
    }
    const items = editing.items.filter((i) => i.name.trim());
    if (!items.length) { Alert.alert('Validation', 'Add at least one line item.'); return; }
    try {
      await saveQuote({ ...editing, items });
      await load();
      setShowBuilder(false);
      Alert.alert('Saved', 'Quotation saved successfully.');
    } catch (error) {
      Alert.alert('Save failed', error.message);
    }
  };

  const removeQuote = (id) => Alert.alert('Delete Quotation', 'This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await deleteQuote(id); await load(); }
      catch (error) { Alert.alert('Delete failed', error.message); }
    } },
  ]);

  const accept = async () => {
    if (!acceptName.trim() || !agree) { Alert.alert('Validation', 'Enter your name and accept the terms.'); return; }
    try {
      const updated = await acceptQuote(publicQuote.id, acceptName);
      setQuotes((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
      setPublicQuote(updated);
      Alert.alert('Accepted', 'The quotation has been accepted online.');
    } catch (error) {
      Alert.alert('Acceptance failed', error.message);
    }
  };

  const addCatalog = async () => {
    try {
      await saveCatalogItem({ ...catalogItem, rate: Number(catalogItem.rate) || 0 });
      setShowCatalogModal(false);
      setCatalogItem({ name: '', category: 'Production', unit: 'setup', rate: '0', description: '' });
      await load();
    } catch (error) {
      Alert.alert('Save failed', error.message);
    }
  };

  const financials = editing ? computeQuoteFinancials(editing) : { subtotal: 0, discount: 0, tax: 0, grandTotal: 0 };
  const statusTone = (s) => (s === 'Accepted' ? 'green' : s === 'Sent' ? 'blue' : s === 'Declined' ? 'red' : 'slate');

  return (
    <ScrollView style={styles.container} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <ScreenHeader title="Quotations" subtitle="Create, share and accept event proposals" />
      <View style={styles.statRow}>
        <StatCard icon="📄" label="Total" value={String(totals.count)} />
        <StatCard icon="✅" label="Accepted" value={formatCurrency(totals.accepted, 'INR')} tone="green" />
        <StatCard icon="⏳" label="Awaiting" value={String(totals.pending)} tone="amber" />
        <StatCard icon="📦" label="Catalog" value={String(catalog.length)} tone="blue" />
      </View>

      <OpsInput style={styles.search} value={search} onChangeText={setSearch} placeholder="Search client, event or ID" />
      <SegmentedControl options={['All', 'Accepted', 'Pending', 'Library']} value={tab} onChange={setTab} />

      {tab === 'Library' ? (
        <>
          <TouchableOpacity style={styles.addBtn} onPress={() => setShowCatalogModal(true)}><Text style={styles.addBtnText}>＋ Add Catalog Item</Text></TouchableOpacity>
          <Card>
            {catalog.length ? catalog.map((item) => (
              <View key={item.id} style={styles.catalogRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.muted}>{item.category} · per {item.unit} · {formatCurrency(item.rate, 'INR')}</Text>
                </View>
                <TouchableOpacity onPress={() => addItem(item)}><Text style={styles.link}>Insert</Text></TouchableOpacity>
              </View>
            )) : <EmptyState icon="📦" title="No catalog items" />}
          </Card>
        </>
      ) : (
        <>
          <TouchableOpacity style={styles.addBtn} onPress={() => openBuilder(null)}><Text style={styles.addBtnText}>＋ New Quotation</Text></TouchableOpacity>
          {filtered.length ? filtered.map((q) => {
            const f = computeQuoteFinancials(q);
            return (
              <Card key={q.id}>
                <View style={styles.cardTop}>
                  <Text style={styles.quoteId}>{q.id}</Text>
                  <Pill label={q.status} tone={statusTone(q.status)} />
                </View>
                <Text style={styles.eventTitle}>{q.event_title}</Text>
                <Text style={styles.muted}>{q.client_name} · {q.company || '—'}</Text>
                <Text style={styles.muted}>Event: {q.event_date || 'TBA'} · Valid until {q.valid_until || 'TBA'}</Text>
                <View style={styles.itemsPreview}>
                  {(q.items || []).slice(0, 3).map((item, i) => <Text key={i} style={styles.previewItem}>• {item.name} × {item.qty}</Text>)}
                </View>
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Grand Total</Text>
                  <Text style={styles.totalValue}>{formatCurrency(f.grandTotal, 'INR')}</Text>
                </View>
                <Divider />
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.actions}>
                    <TouchableOpacity style={styles.action} onPress={() => { setPublicQuote(q); setAcceptName(''); setAgree(false); }}><Text style={styles.actionText}>View</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.action} onPress={() => openBuilder(q)}><Text style={styles.actionText}>Edit</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.action} onPress={() => { if (q.email) Linking.openURL(`mailto:${q.email}?subject=Quotation ${q.id}`); else Alert.alert('No email', 'No client email on this quotation.'); }}><Text style={styles.actionText}>Email</Text></TouchableOpacity>
                    {q.status !== 'Sent' && <TouchableOpacity style={styles.action} onPress={async () => {
                      try { await markQuoteSent(q.id); await load(); }
                      catch (error) { Alert.alert('Update failed', error.message); }
                    }}><Text style={styles.actionText}>Mark Sent</Text></TouchableOpacity>}
                    <TouchableOpacity style={styles.action} onPress={() => removeQuote(q.id)}><Text style={[styles.actionText, { color: '#DC2626' }]}>Delete</Text></TouchableOpacity>
                  </View>
                </ScrollView>
              </Card>
            );
          }) : <EmptyState icon="📄" title="No quotations found" message="Create a new quotation to get started." />}
        </>
      )}
      <View style={{ height: scaleSize(20) }} />

      <ModalCard visible={showBuilder} onClose={() => setShowBuilder(false)} title={editing?.id ? `Edit ${editing.id}` : 'New Quotation'}>
        {editing && (
          <>
            <FormField label="Client Name"><OpsInput value={editing.client_name} onChangeText={(t) => setEditing({ ...editing, client_name: t })} /></FormField>
            <FormField label="Company"><OpsInput value={editing.company} onChangeText={(t) => setEditing({ ...editing, company: t })} /></FormField>
            <FormField label="Client Email"><OpsInput value={editing.email} onChangeText={(t) => setEditing({ ...editing, email: t })} keyboardType="email-address" /></FormField>
            <FormField label="Event Title"><OpsInput value={editing.event_title} onChangeText={(t) => setEditing({ ...editing, event_title: t })} /></FormField>
            <View style={styles.twoCol}>
              <FormField label="Event Date"><OpsInput value={editing.event_date} onChangeText={(t) => setEditing({ ...editing, event_date: t })} placeholder="YYYY-MM-DD" /></FormField>
              <FormField label="Valid Until"><OpsInput value={editing.valid_until} onChangeText={(t) => setEditing({ ...editing, valid_until: t })} placeholder="YYYY-MM-DD" /></FormField>
            </View>

            <SectionTitle>Line Items</SectionTitle>
            {editing.items.map((item, i) => (
              <View key={i} style={styles.itemCard}>
                <OpsInput style={styles.itemNameInput} value={item.name} onChangeText={(t) => updateItem(i, 'name', t)} placeholder="Item name" />
                <View style={styles.twoCol}>
                  <OpsInput value={String(item.qty)} onChangeText={(t) => updateItem(i, 'qty', Number(t) || 0)} keyboardType="numeric" placeholder="Qty" />
                  <OpsInput value={String(item.rate)} onChangeText={(t) => updateItem(i, 'rate', Number(t) || 0)} keyboardType="numeric" placeholder="Rate" />
                </View>
                <TouchableOpacity onPress={() => setEditing((prev) => ({ ...prev, items: prev.items.filter((_, idx) => idx !== i) }))}>
                  <Text style={styles.removeText}>Remove item</Text>
                </TouchableOpacity>
              </View>
            ))}
            <TouchableOpacity style={styles.action} onPress={() => addItem(null)}><Text style={styles.link}>＋ Add Custom Line Item</Text></TouchableOpacity>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickRow}>
              {catalog.map((item) => (
                <TouchableOpacity key={item.id} style={styles.quickPill} onPress={() => addItem(item)}><Text style={styles.quickText}>+ {item.name}</Text></TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={styles.aiBtn} onPress={() => setEditing((prev) => ({ ...prev, items: suggestLineItems(prev.event_title) }))}>
              <Text style={styles.aiBtnText}>✨ Suggest Past Event Items</Text>
            </TouchableOpacity>

            <SectionTitle>Scope of Work</SectionTitle>
            <OpsInput multiline style={styles.textarea} value={editing.scope_of_work} onChangeText={(t) => setEditing({ ...editing, scope_of_work: t })} placeholder="Describe the deliverables" />
            <TouchableOpacity style={styles.aiBtn} onPress={() => setEditing((prev) => ({ ...prev, scope_of_work: draftScopeOfWork(prev.event_title, prev.client_name) }))}>
              <Text style={styles.aiBtnText}>✨ Draft Scope of Work</Text>
            </TouchableOpacity>

            <View style={styles.twoCol}>
              <FormField label="Discount %"><OpsInput value={String(editing.discount_percent)} onChangeText={(t) => setEditing({ ...editing, discount_percent: Number(t) || 0 })} keyboardType="numeric" /></FormField>
              <FormField label="Tax / GST %"><OpsInput value={String(editing.tax_percent)} onChangeText={(t) => setEditing({ ...editing, tax_percent: Number(t) || 0 })} keyboardType="numeric" /></FormField>
            </View>
            <FormField label="Payment Terms"><OpsInput value={editing.payment_terms} onChangeText={(t) => setEditing({ ...editing, payment_terms: t })} /></FormField>
            <FormField label="Status">
              <SegmentedControl options={STATUSES} value={editing.status} onChange={(status) => setEditing({ ...editing, status })} />
            </FormField>

            <Card style={styles.summaryCard}>
              <View style={styles.summaryRow}><Text>Subtotal</Text><Text>{formatCurrency(financials.subtotal, 'INR')}</Text></View>
              <View style={styles.summaryRow}><Text>Discount</Text><Text>− {formatCurrency(financials.discount, 'INR')}</Text></View>
              <View style={styles.summaryRow}><Text>Tax / GST</Text><Text>{formatCurrency(financials.tax, 'INR')}</Text></View>
              <Divider />
              <View style={styles.summaryRow}><Text style={styles.grandLabel}>Grand Total</Text><Text style={styles.grandValue}>{formatCurrency(financials.grandTotal, 'INR')}</Text></View>
            </Card>
            <PrimaryButton title="Save Quotation" onPress={save} />
            <GhostButton title="Cancel" onPress={() => setShowBuilder(false)} />
          </>
        )}
      </ModalCard>

      <ModalCard visible={!!publicQuote} onClose={() => setPublicQuote(null)} title={`Proposal ${publicQuote?.id || ''}`}>
        {publicQuote && (
          <>
            <Card>
              <Text style={styles.publicBrand}>EVENBUZZ · EVENT PROPOSAL</Text>
              <Text style={styles.eventTitle}>{publicQuote.event_title}</Text>
              <Text style={styles.muted}>Prepared for {publicQuote.client_name} · {publicQuote.company}</Text>
              <Text style={styles.muted}>Event date: {publicQuote.event_date || 'TBA'} · Valid until: {publicQuote.valid_until || 'TBA'}</Text>
            </Card>
            <SectionTitle>Deliverables</SectionTitle>
            <Card>
              {(publicQuote.items || []).map((item, i) => (
                <View key={i} style={styles.summaryRow}>
                  <Text style={{ flex: 1 }}>{item.name} × {item.qty}</Text>
                  <Text>{formatCurrency((Number(item.qty) || 0) * (Number(item.rate) || 0), 'INR')}</Text>
                </View>
              ))}
              <Divider />
              <View style={styles.summaryRow}><Text>Subtotal</Text><Text>{formatCurrency(computeQuoteFinancials(publicQuote).subtotal, 'INR')}</Text></View>
              <View style={styles.summaryRow}><Text>Discount</Text><Text>− {formatCurrency(computeQuoteFinancials(publicQuote).discount, 'INR')}</Text></View>
              <View style={styles.summaryRow}><Text>Tax / GST</Text><Text>{formatCurrency(computeQuoteFinancials(publicQuote).tax, 'INR')}</Text></View>
              <View style={styles.summaryRow}><Text style={styles.grandLabel}>Total</Text><Text style={styles.grandValue}>{formatCurrency(computeQuoteFinancials(publicQuote).grandTotal, 'INR')}</Text></View>
            </Card>
            <SectionTitle>Scope of Work</SectionTitle>
            <Card><Text style={styles.bodyText}>{publicQuote.scope_of_work || '—'}</Text></Card>
            <SectionTitle>Payment Terms</SectionTitle>
            <Card><Text style={styles.bodyText}>{publicQuote.payment_terms || '—'}</Text></Card>
            {publicQuote.status === 'Accepted' ? (
              <Card style={{ backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }}>
                <Text style={styles.acceptedText}>✓ Accepted online by {publicQuote.accepted_by}</Text>
                <Text style={styles.muted}>{publicQuote.accepted_at ? new Date(publicQuote.accepted_at).toLocaleString() : ''}</Text>
                <Text style={styles.muted}>Verified stamp: {publicQuote.id}-{String(publicQuote.accepted_at || '').slice(0, 10)}</Text>
              </Card>
            ) : (
              <Card>
                <Text style={styles.cardTitle}>Accept Quotation Online</Text>
                <FormField label="Authorised Signatory"><OpsInput value={acceptName} onChangeText={setAcceptName} placeholder="Full name" /></FormField>
                <TouchableOpacity style={styles.checkRow} onPress={() => setAgree(!agree)}>
                  <View style={[styles.checkbox, agree && styles.checkboxActive]}>{agree && <Text style={styles.checkMark}>✓</Text>}</View>
                  <Text style={styles.checkLabel}>I agree to the terms and scope of work.</Text>
                </TouchableOpacity>
                <PrimaryButton title="Accept Quotation" onPress={accept} />
              </Card>
            )}
          </>
        )}
      </ModalCard>

      <ModalCard visible={showCatalogModal} onClose={() => setShowCatalogModal(false)} title="Add Catalog Item">
        <FormField label="Name"><OpsInput value={catalogItem.name} onChangeText={(t) => setCatalogItem({ ...catalogItem, name: t })} /></FormField>
        <FormField label="Category"><OpsInput value={catalogItem.category} onChangeText={(t) => setCatalogItem({ ...catalogItem, category: t })} /></FormField>
        <View style={styles.twoCol}>
          <FormField label="Unit"><OpsInput value={catalogItem.unit} onChangeText={(t) => setCatalogItem({ ...catalogItem, unit: t })} /></FormField>
          <FormField label="Rate"><OpsInput value={catalogItem.rate} onChangeText={(t) => setCatalogItem({ ...catalogItem, rate: t })} keyboardType="numeric" /></FormField>
        </View>
        <FormField label="Description"><OpsInput value={catalogItem.description} onChangeText={(t) => setCatalogItem({ ...catalogItem, description: t })} /></FormField>
        <PrimaryButton title="Save Item" onPress={addCatalog} />
      </ModalCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  statRow: { flexDirection: 'row', marginBottom: scaleSize(8) },
  search: { marginBottom: scaleSize(10) },
  addBtn: { alignSelf: 'flex-start', backgroundColor: '#EEF2FF', paddingHorizontal: scaleSize(14), paddingVertical: scaleSize(9), borderRadius: scaleSize(8), marginBottom: scaleSize(10) },
  addBtnText: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(12) },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: scaleSize(6) },
  quoteId: { fontSize: scaleFont(12), fontWeight: '800', color: '#6366F1' },
  eventTitle: { fontSize: scaleFont(16), fontWeight: '800', color: '#0F172A', marginBottom: scaleSize(2) },
  muted: { fontSize: scaleFont(12), color: '#64748B', marginTop: scaleSize(3) },
  itemsPreview: { marginTop: scaleSize(8) },
  previewItem: { fontSize: scaleFont(11), color: '#475569' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: scaleSize(10) },
  totalLabel: { fontSize: scaleFont(12), color: '#64748B' },
  totalValue: { fontSize: scaleFont(16), fontWeight: '900', color: '#4F46E5' },
  actions: { flexDirection: 'row' },
  action: { paddingHorizontal: scaleSize(10), paddingVertical: scaleSize(6), backgroundColor: '#F1F5F9', borderRadius: scaleSize(6), marginRight: scaleSize(6) },
  actionText: { fontSize: scaleFont(11), color: '#4F46E5', fontWeight: '800' },
  link: { color: '#4F46E5', fontWeight: '800', fontSize: scaleFont(12) },
  catalogRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: scaleSize(8), borderBottomWidth: scaleSize(1), borderBottomColor: '#F1F5F9' },
  itemName: { fontSize: scaleFont(13), fontWeight: '700', color: '#334155' },
  itemCard: { backgroundColor: '#F8FAFC', borderRadius: scaleSize(10), padding: scaleSize(10), marginBottom: scaleSize(10) },
  itemNameInput: { marginBottom: scaleSize(8) },
  removeText: { color: '#DC2626', fontSize: scaleFont(11), fontWeight: '700', marginTop: scaleSize(6) },
  quickRow: { marginBottom: scaleSize(10) },
  quickPill: { backgroundColor: '#EEF2FF', paddingHorizontal: scaleSize(10), paddingVertical: scaleSize(6), borderRadius: scaleSize(16), marginRight: scaleSize(6) },
  quickText: { color: '#4F46E5', fontSize: scaleFont(11), fontWeight: '700' },
  aiBtn: { backgroundColor: '#F5F3FF', borderWidth: scaleSize(1), borderColor: '#DDD6FE', borderRadius: scaleSize(8), paddingVertical: scaleSize(10), alignItems: 'center', marginBottom: scaleSize(10) },
  aiBtnText: { color: '#7C3AED', fontWeight: '800', fontSize: scaleFont(12) },
  textarea: { minHeight: scaleSize(80), textAlignVertical: 'top' },
  twoCol: { flexDirection: 'row' },
  summaryCard: { backgroundColor: '#F8FAFC' },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: scaleSize(5) },
  grandLabel: { fontWeight: '900', color: '#0F172A' },
  grandValue: { fontWeight: '900', color: '#4F46E5', fontSize: scaleFont(16) },
  cardTitle: { fontSize: scaleFont(15), fontWeight: '800', color: '#0F172A', marginBottom: scaleSize(8) },
  publicBrand: { fontSize: scaleFont(10), fontWeight: '900', color: '#6366F1', letterSpacing: 1 },
  bodyText: { fontSize: scaleFont(13), color: '#475569', lineHeight: scaleFont(19) },
  acceptedText: { color: '#15803D', fontWeight: '800', fontSize: scaleFont(14) },
  checkRow: { flexDirection: 'row', alignItems: 'center', marginBottom: scaleSize(12) },
  checkbox: { width: scaleSize(18), height: scaleSize(18), borderWidth: scaleSize(2), borderColor: '#CBD5E1', borderRadius: scaleSize(4), marginRight: scaleSize(8), alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
  checkMark: { color: '#FFFFFF', fontSize: scaleFont(11), fontWeight: '900' },
  checkLabel: { fontSize: scaleFont(12), color: '#475569' },
});
