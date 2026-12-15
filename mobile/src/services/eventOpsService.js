import { asArray, buildBackendError, fetchBackend, normalizeListResponse } from './backendFetch';

const CURRENCY_SYMBOLS = { USD: '$', INR: '₹', EUR: '€', GBP: '£', AED: 'د.إ' };

function createId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function metadataFrom(record, knownFields) {
  const metadata = { ...(record.metadata || {}) };
  Object.entries(record).forEach(([key, value]) => {
    if (!knownFields.has(key)) metadata[key] = value;
  });
  return metadata;
}

async function list(table, orderColumn = 'created_at') {
  const response = await fetchBackend(
    `/api/postgrest/${encodeURIComponent(table)}?select=*&order=${encodeURIComponent(orderColumn)}.desc`,
  );
  if (!response.ok) throw await buildBackendError(response, 'read', table);
  return normalizeListResponse(await response.json());
}

async function insert(table, row) {
  const response = await fetchBackend(`/api/postgrest/${encodeURIComponent(table)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(row),
  });
  if (!response.ok) throw await buildBackendError(response, 'insert', table);
  const data = await response.json();
  return Array.isArray(data) ? data[0] : data;
}

async function upsert(table, row, onConflict = 'id') {
  const response = await fetchBackend(
    `/api/postgrest/${encodeURIComponent(table)}?on_conflict=${encodeURIComponent(onConflict)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(row),
    },
  );
  if (!response.ok) throw await buildBackendError(response, 'save', table);
  const data = await response.json();
  return Array.isArray(data) ? data[0] : data;
}

async function remove(table, id) {
  const response = await fetchBackend(
    `/api/postgrest/${encodeURIComponent(table)}?id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
  if (!response.ok) throw await buildBackendError(response, 'delete', table);
  return true;
}

async function update(table, id, values) {
  const response = await fetchBackend(
    `/api/postgrest/${encodeURIComponent(table)}?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(values),
    },
  );
  if (!response.ok) throw await buildBackendError(response, 'update', table);
  const data = await response.json();
  return Array.isArray(data) ? data[0] : data;
}

function quoteFromDatabase(row) {
  return {
    ...row,
    company: row.client_company || '',
    email: row.client_email || '',
    event_title: row.event_name,
    valid_until: row.validity_date || '',
    phone: row.metadata?.client_phone || '',
    currency: row.metadata?.currency || 'INR',
    items: asArray(row.items).map((item) => ({
      ...item,
      qty: Number(item.qty ?? item.quantity) || 0,
      rate: Number(item.rate ?? item.unitRate) || 0,
    })),
  };
}

function quoteToDatabase(quote) {
  const {
    company,
    email,
    event_title,
    valid_until,
    phone,
    currency,
    items = [],
    metadata,
    ...fields
  } = quote;
  return {
    ...fields,
    client_company: company ?? fields.client_company ?? null,
    client_email: email ?? fields.client_email ?? null,
    event_name: event_title ?? fields.event_name,
    validity_date: valid_until ?? fields.validity_date ?? null,
    items: items.map((item) => {
      const { quantity, unitRate, ...line } = item;
      return {
        ...line,
        qty: Number(item.qty ?? quantity) || 0,
        rate: Number(item.rate ?? unitRate) || 0,
      };
    }),
    metadata: { ...(metadata || {}), client_phone: phone || null, currency: currency || 'INR' },
  };
}

function portfolioFromDatabase(row) {
  return { ...row, ...(row.metadata || {}) };
}

function portfolioToDatabase(event) {
  const known = new Set([
    'id', 'name', 'date', 'revenue', 'expenses', 'checkin_rate',
    'attendees', 'created_at', 'metadata',
  ]);
  return {
    ...Object.fromEntries(Object.entries(event).filter(([key]) => known.has(key))),
    metadata: metadataFrom(event, known),
  };
}

function galleryFromDatabase(row) {
  return {
    ...row,
    ...(row.metadata || {}),
    event: row.event_name || '',
    type: row.media_type || 'image',
  };
}

function galleryToDatabase(item) {
  const known = new Set(['id', 'title', 'url', 'media_type', 'event_name', 'created_at', 'metadata']);
  return {
    ...Object.fromEntries(Object.entries(item).filter(([key]) => known.has(key))),
    event_name: item.event_name ?? item.event ?? null,
    media_type: item.media_type ?? item.type ?? 'image',
    metadata: metadataFrom(item, known),
  };
}

function reportFromDatabase(row) {
  return { ...row, ...(row.metadata || {}), text: row.narrative || row.metadata?.text || '' };
}

function reportToDatabase(report) {
  const known = new Set(['id', 'title', 'event_name', 'summary', 'narrative', 'created_at', 'metadata']);
  return {
    ...Object.fromEntries(Object.entries(report).filter(([key]) => known.has(key))),
    event_name: report.event_name ?? report.config?.eventName ?? null,
    summary: report.summary ?? {
      checkinStats: report.checkinStats,
      finStats: report.finStats,
      buzzStats: report.buzzStats,
      reportData: report.reportData,
    },
    narrative: report.narrative ?? report.text ?? report.reportData?.oneParagraphSummary ?? null,
    metadata: metadataFrom(report, known),
  };
}

function checkinFromDatabase(row) {
  return {
    ...row,
    ...(row.metadata || {}),
    ticket_id: row.metadata?.ticket_id || row.id,
    pass_type: row.ticket_type || '',
    walk_in: Boolean(row.is_walk_in),
  };
}

function checkinToDatabase(row) {
  const id = row.id || row.ticket_id || createId('ATT');
  const known = new Set([
    'id', 'name', 'email', 'phone', 'ticket_type', 'gate', 'checked_in',
    'check_in_time', 'is_walk_in', 'created_at', 'metadata',
  ]);
  return {
    ...Object.fromEntries(Object.entries(row).filter(([key]) => known.has(key))),
    id,
    ticket_type: row.ticket_type ?? row.pass_type ?? null,
    is_walk_in: row.is_walk_in ?? row.walk_in ?? false,
    metadata: { ...metadataFrom(row, known), ticket_id: row.ticket_id || id },
  };
}

function sessionFromDatabase(row) {
  return {
    ...row,
    ...(row.metadata || {}),
    startTime: row.start_time || '',
    endTime: row.end_time || '',
    time: row.start_time || '',
  };
}

function sessionToDatabase(session) {
  const known = new Set([
    'id', 'title', 'date', 'start_time', 'end_time', 'venue', 'owner',
    'status', 'created_at', 'metadata',
  ]);
  return {
    ...Object.fromEntries(Object.entries(session).filter(([key]) => known.has(key))),
    start_time: session.start_time ?? session.startTime ?? session.time ?? null,
    end_time: session.end_time ?? session.endTime ?? null,
    metadata: metadataFrom(session, known),
  };
}

function socialPostFromDatabase(row) {
  return { ...row, ...(row.metadata || {}), text: row.content };
}

function socialPostToDatabase(post) {
  const known = new Set([
    'id', 'author', 'handle', 'platform', 'content', 'likes', 'reposts',
    'comments', 'sentiment', 'source', 'created_at', 'metadata',
  ]);
  return {
    ...Object.fromEntries(Object.entries(post).filter(([key]) => known.has(key))),
    content: post.content ?? post.text ?? '',
    metadata: metadataFrom(post, known),
  };
}

function invoiceFromDatabase(row) {
  return {
    ...row,
    quoteId: row.quote_id,
    eventName: row.event_name,
    clientName: row.client_name,
    clientCompany: row.client_company,
    clientEmail: row.client_email,
    invoiceType: row.invoice_type,
    paidAmount: Number(row.paid_amount),
    issueDate: row.issue_date,
    dueDate: row.due_date,
    paidDate: row.paid_date,
    paymentMethod: row.payment_method,
    transactionRef: row.transaction_ref,
  };
}

function invoiceToDatabase(invoice) {
  return {
    id: invoice.id || createId('INV'),
    quote_id: invoice.quote_id ?? invoice.quoteId ?? null,
    event_name: invoice.event_name ?? invoice.eventName ?? null,
    client_name: invoice.client_name ?? invoice.clientName,
    client_company: invoice.client_company ?? invoice.clientCompany ?? null,
    client_email: invoice.client_email ?? invoice.clientEmail ?? null,
    invoice_type: invoice.invoice_type ?? invoice.invoiceType,
    amount: Number(invoice.amount) || 0,
    paid_amount: Number(invoice.paid_amount ?? invoice.paidAmount) || 0,
    status: invoice.status || 'Pending',
    issue_date: invoice.issue_date ?? invoice.issueDate ?? new Date().toISOString().slice(0, 10),
    due_date: invoice.due_date ?? invoice.dueDate ?? null,
    paid_date: invoice.paid_date ?? invoice.paidDate ?? null,
    payment_method: invoice.payment_method ?? invoice.paymentMethod ?? null,
    transaction_ref: invoice.transaction_ref ?? invoice.transactionRef ?? null,
    notes: invoice.notes ?? null,
    currency: invoice.currency || 'INR',
    metadata: invoice.metadata || {},
  };
}

function expenseFromDatabase(row) {
  return {
    ...row,
    eventName: row.event_name,
    date: row.expense_date,
    paymentStatus: row.payment_status,
    receiptRef: row.receipt_ref,
  };
}

function expenseToDatabase(expense) {
  return {
    id: expense.id || createId('EXP'),
    event_name: expense.event_name ?? expense.eventName ?? null,
    category: expense.category,
    vendor: expense.vendor || null,
    amount: Number(expense.amount) || 0,
    expense_date: expense.expense_date ?? expense.date ?? new Date().toISOString().slice(0, 10),
    payment_status: expense.payment_status ?? expense.paymentStatus ?? 'Pending',
    receipt_ref: expense.receipt_ref ?? expense.receiptRef ?? null,
    notes: expense.notes ?? null,
    currency: expense.currency || 'INR',
    metadata: expense.metadata || {},
  };
}

export function formatCurrency(amount, currency = 'INR') {
  const value = Number(amount) || 0;
  const symbol = CURRENCY_SYMBOLS[currency] || '₹';
  return `${symbol}${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function computeQuoteFinancials(quote = {}) {
  const items = Array.isArray(quote.items) ? quote.items : [];
  const subtotal = items.reduce((sum, item) => sum + (Number(item.qty ?? item.quantity) || 0) * (Number(item.rate ?? item.unitRate) || 0), 0);
  const discount = subtotal * ((Number(quote.discount_percent) || 0) / 100);
  const taxable = subtotal - discount;
  const tax = taxable * ((Number(quote.tax_percent) || 0) / 100);
  return { subtotal, discount, tax, grandTotal: taxable + tax };
}

export function suggestLineItems() {
  return [
    { name: 'Production', category: 'Production', qty: 1, rate: 0 },
    { name: 'Venue', category: 'Venue', qty: 1, rate: 0 },
    { name: 'Event staffing', category: 'Operations', qty: 1, rate: 0 },
  ];
}

export function draftScopeOfWork(title = '', client = '') {
  const event = title.trim() || 'the event';
  return `Scope, responsibilities, schedule, and acceptance criteria for ${event}${client ? ` for ${client}` : ''} should be confirmed with the client before this quotation is sent.`;
}

export function generateComparisonInsights(events = []) {
  if (events.length < 2) return 'Add at least two completed events with verified figures to compare performance.';
  const bestMargin = [...events].sort((a, b) => computeEventMargin(b).margin - computeEventMargin(a).margin)[0];
  const averageCheckin = events.reduce((sum, event) => sum + (Number(event.checkin_rate) || 0), 0) / events.length;
  return `${bestMargin.name} has the highest recorded margin (${computeEventMargin(bestMargin).margin}%). The average recorded check-in rate across ${events.length} selected events is ${Math.round(averageCheckin)}%.`;
}

export function generateReportNarrative({ attendees = 0, total = 0, checkinRate = 0, mentions = 0, positivePct = 0 } = {}) {
  return `Recorded attendance is ${attendees} of ${total} registered attendees (${checkinRate}% check-in). The selected social feed contains ${mentions} posts, of which ${positivePct}% were classified as positive. These figures reflect only the data currently stored for this account and event.`;
}

export const fetchQuotes = async () => (await list('quotes')).map(quoteFromDatabase);
export const saveQuote = async (quote) => {
  const row = quoteToDatabase(quote);
  if (!row.id) row.id = createId('Q');
  return quoteFromDatabase(quote.id ? await upsert('quotes', row) : await insert('quotes', row));
};
export const deleteQuote = (id) => remove('quotes', id);

export const acceptQuote = async (id, name) => {
  const data = await update('quotes', id, {
    status: 'Accepted',
    accepted_at: new Date().toISOString(),
    accepted_by: name,
  });
  return quoteFromDatabase(data);
};

export const markQuoteSent = async (id) => {
  const data = await update('quotes', id, { status: 'Sent' });
  return quoteFromDatabase(data);
};

export const fetchCatalogItems = () => list('catalog_items');
export const saveCatalogItem = (item) => (item.id ? upsert('catalog_items', item) : insert('catalog_items', item));

export const fetchPortfolio = async () => (await list('portfolio_events', 'date')).map(portfolioFromDatabase);
export const savePortfolioEvent = async (event) => {
  const row = portfolioToDatabase(event);
  return portfolioFromDatabase(event.id ? await upsert('portfolio_events', row) : await insert('portfolio_events', row));
};
export const deletePortfolioEvent = (id) => remove('portfolio_events', id);

export function computeEventMargin(event = {}) {
  const revenue = Number(event.revenue) || 0;
  const expenses = Number(event.expenses) || 0;
  const profit = revenue - expenses;
  return { profit, margin: revenue ? Math.round((profit / revenue) * 100) : 0 };
}

export const fetchGallery = async () => (await list('gallery_media')).map(galleryFromDatabase);
export const saveGalleryItem = async (item) => {
  const row = galleryToDatabase(item);
  return galleryFromDatabase(item.id ? await upsert('gallery_media', row) : await insert('gallery_media', row));
};
export const deleteGalleryItem = (id) => remove('gallery_media', id);

export async function fetchLiveSocialBuzz({ hashtag, limit = 12 }) {
  const response = await fetchBackend('/api/social-buzz/scrape', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hashtag, limit }),
  });
  if (!response.ok) throw new Error(`Social Buzz API returned HTTP ${response.status}`);
  const data = await response.json();
  return {
    posts: Array.isArray(data.posts) ? data.posts : [],
    sources: Array.isArray(data.sources) ? data.sources : [],
    errors: Array.isArray(data.errors) ? data.errors : [],
  };
}

export const fetchSocialPosts = async () => (await list('social_posts')).map(socialPostFromDatabase);
export const saveSocialPost = async (post) => socialPostFromDatabase(await insert('social_posts', socialPostToDatabase({
  ...post,
  created_at: new Date().toISOString(),
})));

export function computeSocialMetrics(posts = []) {
  const mentions = posts.length;
  const interactions = posts.reduce((sum, post) => sum + (Number(post.likes) || 0) + (Number(post.reposts) || 0) + (Number(post.comments) || 0), 0);
  const positive = posts.filter((post) => post.sentiment === 'positive').length;
  const negative = posts.filter((post) => post.sentiment === 'negative').length;
  const neutral = mentions - positive - negative;
  return {
    mentions,
    interactions,
    perPost: mentions ? Math.round(interactions / mentions) : 0,
    positivePct: mentions ? Math.round(((positive + neutral * 0.5) / mentions) * 100) : 0,
    positive,
    negative,
    neutral,
  };
}

export const fetchReports = async () => (await list('reports')).map(reportFromDatabase);
export const saveReport = async (report) => {
  const row = reportToDatabase(report);
  if (!row.id) row.id = createId('RPT');
  return reportFromDatabase(report.id ? await upsert('reports', row) : await insert('reports', row));
};

export const fetchCheckins = async () => (await list('checkins')).map(checkinFromDatabase);
export const saveCheckin = async (row) => {
  const record = checkinToDatabase(row);
  return checkinFromDatabase(row.id ? await upsert('checkins', record) : await insert('checkins', record));
};
export const deleteCheckin = (id) => remove('checkins', id);

export async function toggleCheckin(id, checkedIn) {
  const data = await update('checkins', id, {
    checked_in: checkedIn,
    check_in_time: checkedIn ? new Date().toISOString() : null,
  });
  return checkinFromDatabase(data);
}

export const fetchSessions = async () => (await list('event_sessions')).map(sessionFromDatabase);
export const saveSession = async (session) => {
  const row = sessionToDatabase(session);
  return session.id
    ? sessionFromDatabase(await upsert('event_sessions', row))
    : sessionFromDatabase(await insert('event_sessions', row));
};
export const deleteSession = (id) => remove('event_sessions', id);

export async function getPreference(key, fallback = null) {
  try {
    const raw = globalThis.localStorage?.getItem(`crowdiq_pref_${key}`);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function savePreference(key, value) {
  globalThis.localStorage?.setItem(`crowdiq_pref_${key}`, JSON.stringify(value));
  return value;
}

export const fetchInvoices = async () => (await list('event_invoices')).map(invoiceFromDatabase);
export const saveInvoice = async (invoice) => {
  const row = invoiceToDatabase(invoice);
  return invoice.id ? invoiceFromDatabase(await upsert('event_invoices', row)) : invoiceFromDatabase(await insert('event_invoices', row));
};
export const deleteInvoice = (id) => remove('event_invoices', id);

export const fetchExpenses = async () => (await list('event_expenses', 'expense_date')).map(expenseFromDatabase);
export const saveExpense = async (expense) => {
  const row = expenseToDatabase(expense);
  return expense.id ? expenseFromDatabase(await upsert('event_expenses', row)) : expenseFromDatabase(await insert('event_expenses', row));
};
export const deleteExpense = (id) => remove('event_expenses', id);
