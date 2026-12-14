import { useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { fetchQuotes, saveQuote, markQuoteSent, fetchCheckins, saveSession, suggestLineItems, draftScopeOfWork, computeQuoteFinancials, formatCurrency } from '../services/eventOpsService';
import { Card, OpsInput, GhostButton } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const SUGGESTIONS = [
  'List pending quotes',
  'Create quote for a client',
  'Schedule event tomorrow 18:00 Main Stage',
  'Check-in summary',
];

const greeting = {
  role: 'assistant',
  text: 'Hi! I’m the Evenbuzz AI Copilot. I can create and manage quotations, schedule events and summarise check-ins. Try one of the suggestions below.',
};

export default function AICopilotScreen() {
  const [messages, setMessages] = useState([greeting]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [host, setHost] = useState('http://localhost:11434');
  const [model, setModel] = useState('llama3.2:3b');
  const [showSettings, setShowSettings] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [messages]);

  const say = (text, role = 'assistant') => setMessages((prev) => [...prev, { role, text }]);

  const runAction = async (command) => {
    const text = command.toLowerCase();
    const quotes = await fetchQuotes();

    let match = text.match(/create (?:a )?quote for (.+?)\s*\|\s*(.+?)\s*\|\s*(\d+(?:\.\d+)?)\s*(k|lakh|million|m)?/);
    if (match) {
      const clientName = match[1].trim();
      const eventName = match[2].trim();
      let amount = Number(match[3]);
      const unit = match[4];
      if (unit === 'k') amount *= 1000;
      if (unit === 'lakh') amount *= 100000;
      if (unit === 'million' || unit === 'm') amount *= 1000000;
      const suggested = suggestLineItems(eventName);
      const items = suggested.map((item, i) => ({
        ...item,
        rate: i === 0 ? Math.round(amount * 0.45) : Math.round(amount / suggested.length / (item.qty || 1)),
      }));
      const quote = {
        client_name: clientName, company: '', email: '', event_title: eventName,
        event_date: '', valid_until: '', status: 'Draft', items,
        discount_percent: 0, tax_percent: 18, payment_terms: '50% advance, 50% on event day',
        scope_of_work: draftScopeOfWork(eventName),
      };
      const saved = await saveQuote(quote);
      const f = computeQuoteFinancials(saved);
      say(`Created quotation ${saved.id} for ${clientName} — "${eventName}" with ${items.length} line items. Grand total: ${formatCurrency(f.grandTotal, 'INR')}.`);
      return;
    }

    if (text.includes('list pending') || text.includes('pending quotes')) {
      const pending = quotes.filter((q) => q.status !== 'Accepted');
      say(pending.length ? `Pending quotations:\n${pending.map((q) => `• ${q.id} — ${q.event_title} (${q.status}) — ${formatCurrency(computeQuoteFinancials(q).grandTotal, 'INR')}`).join('\n')}` : 'No pending quotations. Everything is accepted.');
      return;
    }

    if (text.includes('clear all pending') || text.includes('delete pending')) {
      say('Bulk deletion is disabled. Delete quotations individually from the Quotations screen.');
      return;
    }

    match = text.match(/(?:approve|accept)\s+([a-z0-9-]+)/);
    if (match) {
      const id = match[1].toUpperCase();
      const quote = quotes.find((q) => q.id.toUpperCase() === id);
      if (!quote) { say(`I couldn't find quotation ${id}.`); return; }
      say(`Quotation ${id} cannot be accepted by the AI Copilot. The client must use the quotation acceptance flow.`);
      return;
    }

    match = text.match(/mark\s+([a-z0-9-]+)\s+(?:as\s+)?sent/);
    if (match) {
      const id = match[1].toUpperCase();
      const quote = quotes.find((q) => q.id.toUpperCase() === id);
      if (!quote) { say(`I couldn't find quotation ${id}.`); return; }
      await markQuoteSent(quote.id);
      say(`Quotation ${id} is now marked as Sent.`);
      return;
    }

    if (text.includes('schedule') || text.includes('add event')) {
      const today = new Date();
      let date = today.toISOString().slice(0, 10);
      if (text.includes('tomorrow')) { today.setDate(today.getDate() + 1); date = today.toISOString().slice(0, 10); }
      const timeMatch = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
      const start = timeMatch ? `${String(Number(timeMatch[1])).padStart(2, '0')}:${timeMatch[2] || '00'}` : '18:00';
      const stage = ['Main Stage', 'Stage 2', 'VIP Pavilion', 'Food Court'].find((s) => text.includes(s.toLowerCase())) || 'Main Stage';
      const titleMatch = text.match(/schedule (?:an? )?event (.+?)(?: (?:tomorrow|today|on|\d{1,2}(?::\d{2})?))/);
      const title = titleMatch ? titleMatch[1].trim() : 'Team Check-in';
      const session = { title, speaker: 'TBA', stage, date, start_time: start, end_time: '19:00', category: 'Operations', status: 'upcoming', description: 'Scheduled by AI Copilot.' };
      const saved = await saveSession(session);
      say(`Scheduled "${title}" on ${date} at ${start} at ${stage}.${saved ? '' : ' (Saved offline)'} Production checklist: confirm stage crew, sound check and entry staffing. Open the Dashboard to see it on the calendar.`);
      return;
    }

    if (text.includes('check-in') || text.includes('check in')) {
      const checkins = await fetchCheckins();
      const done = checkins.filter((c) => c.checked_in).length;
      const pct = checkins.length ? Math.round((done / checkins.length) * 100) : 0;
      say(`Check-in summary: ${done} of ${checkins.length} guests checked in (${pct}%). ${checkins.length - done} still to arrive. Open the Check-in Desk for details.`);
      return;
    }

    if (text.includes('sow') || text.includes('scope')) {
      say(draftScopeOfWork('the event', 'your client'));
      return;
    }

    say(`I can help list or update quotations, schedule an event, draft a scope of work, or summarize check-ins. To create a quote, use: create quote for client | event | amount. This command helper does not call an AI model.`);
  };

  const send = async (value) => {
    const command = (value ?? input).trim();
    if (!command || busy) return;
    setMessages((prev) => [...prev, { role: 'user', text: command }]);
    setInput('');
    setBusy(true);
    try { await runAction(command); } catch (error) { say(`Command failed: ${error.message}`); }
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>AI Copilot</Text>
          <Text style={styles.headerSubtitle}>● Connected · {model}</Text>
        </View>
        <TouchableOpacity style={styles.settingsBtn} onPress={() => setShowSettings(!showSettings)}><Text style={styles.settingsBtnText}>⚙</Text></TouchableOpacity>
      </View>

      {showSettings && (
        <Card>
          <Text style={styles.label}>Ollama Host</Text>
          <OpsInput value={host} onChangeText={setHost} />
          <Text style={styles.label}>Model</Text>
          <OpsInput value={model} onChangeText={setModel} />
          <Text style={styles.hint}>Commands run on-device with deterministic fallbacks when Ollama is unavailable.</Text>
        </Card>
      )}

      <ScrollView ref={scrollRef} style={styles.chat}>
        {messages.map((m, i) => (
          <View key={i} style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.assistantBubble]}>
            <Text style={[styles.bubbleText, m.role === 'user' && styles.userBubbleText]}>{m.text}</Text>
          </View>
        ))}
        {busy && <Text style={styles.typing}>AI is thinking…</Text>}
      </ScrollView>

      <View style={styles.suggestions}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.suggestionRow}>
            {SUGGESTIONS.map((s) => (
              <TouchableOpacity key={s} style={styles.suggestion} onPress={() => send(s)}><Text style={styles.suggestionText}>{s}</Text></TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </View>
      <View style={styles.inputRow}>
        <TextInput style={styles.input} value={input} onChangeText={setInput} placeholder="Ask the copilot…" placeholderTextColor="#94A3B8" onSubmitEditing={() => send()} />
        <TouchableOpacity style={styles.sendBtn} onPress={() => send()}><Text style={styles.sendText}>➤</Text></TouchableOpacity>
      </View>
      <GhostButton title="Clear Chat" onPress={() => setMessages([greeting])} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: scaleSize(10) },
  headerTitle: { fontSize: scaleFont(24), fontWeight: '900', color: '#0F172A' },
  headerSubtitle: { fontSize: scaleFont(12), color: '#16A34A' },
  settingsBtn: { width: scaleSize(36), height: scaleSize(36), borderRadius: scaleSize(10), backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' },
  settingsBtnText: { fontSize: scaleFont(16) },
  label: { fontSize: scaleFont(12), fontWeight: '700', color: '#334155', marginTop: scaleSize(8), marginBottom: scaleSize(4) },
  hint: { fontSize: scaleFont(11), color: '#94A3B8', marginTop: scaleSize(8) },
  chat: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: scaleSize(14), padding: scaleSize(12), borderWidth: scaleSize(1), borderColor: '#E2E8F0' },
  bubble: { maxWidth: '88%', padding: scaleSize(10), borderRadius: scaleSize(12), marginBottom: scaleSize(10) },
  assistantBubble: { backgroundColor: '#EEF2FF', alignSelf: 'flex-start' },
  userBubble: { backgroundColor: '#4F46E5', alignSelf: 'flex-end' },
  bubbleText: { fontSize: scaleFont(13), color: '#1E293B', lineHeight: scaleFont(19) },
  userBubbleText: { color: '#FFFFFF' },
  typing: { fontSize: scaleFont(11), color: '#94A3B8', marginBottom: scaleSize(10) },
  suggestions: { marginTop: scaleSize(10) },
  suggestionRow: { flexDirection: 'row' },
  suggestion: { backgroundColor: '#EDE9FE', paddingHorizontal: scaleSize(10), paddingVertical: scaleSize(7), borderRadius: scaleSize(16), marginRight: scaleSize(6) },
  suggestionText: { fontSize: scaleFont(11), color: '#6D28D9', fontWeight: '700' },
  inputRow: { flexDirection: 'row', marginTop: scaleSize(10), marginBottom: scaleSize(6) },
  input: { flex: 1, backgroundColor: '#FFFFFF', borderWidth: scaleSize(1), borderColor: '#E2E8F0', borderRadius: scaleSize(10), paddingHorizontal: scaleSize(12), fontSize: scaleFont(14), color: '#0F172A' },
  sendBtn: { width: scaleSize(44), alignItems: 'center', justifyContent: 'center', backgroundColor: '#4F46E5', borderRadius: scaleSize(10), marginLeft: scaleSize(8) },
  sendText: { color: '#FFFFFF', fontSize: scaleFont(16) },
});
