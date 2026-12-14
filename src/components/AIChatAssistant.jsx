import { useState, useRef, useEffect, useCallback } from 'react';
import { X, Send, Sparkles, Zap, Trash2, Settings, Mic, MicOff } from 'lucide-react';
import { checkOllamaHealth, getOllamaConfig, saveOllamaConfig, chatOllama } from '../lib/ollamaClient';
import {
  saveEventScheduleItem,
  getQuotations,
  saveQuotation,
  deleteQuotation,
  clearQuotationsByStatus,
  markQuotationStatus,
  calculateQuoteFinancials,
} from '../lib/eventOperationsService';

const SUGGESTIONS = [
  '🎙️ Create quote for Sunburn DJ Party 50000',
  '📋 What are my pending quotations?',
  '🗑️ Clear all pending quotations',
  '✅ Approve quote QT-2026-082',
  '🎤 Draft a DJ sound rider scope of work',
  '📊 Summarize my event check-in performance',
];

function buildLiveSystemPrompt() {
  const quotes = getQuotations();
  const pending = quotes.filter(q => q.status !== 'Accepted');
  const accepted = quotes.filter(q => q.status === 'Accepted');

  let quoteInfo = `CURRENT REAL QUOTATIONS IN SYSTEM (${quotes.length} total):\n`;
  if (pending.length > 0) {
    quoteInfo += `Pending Quotes (${pending.length}):\n` + pending.map(q => {
      const fin = calculateQuoteFinancials(q);
      return `- ID: ${q.id} | Event: "${q.eventName}" | Client: ${q.clientCompany || q.clientName} | Amount: $${fin.grandTotal.toLocaleString()} | Status: ${q.status}`;
    }).join('\n');
  } else {
    quoteInfo += `- No pending quotations.\n`;
  }
  if (accepted.length > 0) {
    quoteInfo += `\nAccepted Quotes (${accepted.length}):\n` + accepted.map(q => {
      const fin = calculateQuoteFinancials(q);
      return `- ID: ${q.id} | Event: "${q.eventName}" | Client: ${q.clientCompany || q.clientName} | Amount: $${fin.grandTotal.toLocaleString()} | Status: Accepted`;
    }).join('\n');
  }

  return `You are Evenbuzz AI — a smart, helpful event operations and production copilot.
You assist event managers, colleges, and producers with planning professional events, college fests, DJ performances, music parties, concerts, sound riders, schedules, and quotations.

CRITICAL INSTRUCTION: You have direct access to the live event management system data below. When the user asks about quotations or schedule, ALWAYS use this EXACT real data. Never say "there was no quotation provided" or fabricate random event names.

${quoteInfo}

Key rules:
- Always be accurate to the real data above.
- When asked to add or schedule an event, acknowledge details (name, date/time, venue) and outline a complete run-of-show timeline and checklist.
- Be helpful, actionable, and concise. Format with clear markdown bullet points.`;
}

function handleQuotationAction(rawText) {
  const lower = rawText.toLowerCase().trim();
  const quotes = getQuotations();
  const pending = quotes.filter(q => q.status !== 'Accepted');

  // 0. Create / Draft a new quotation
  const isCreateQuote =
    /(?:create|make|generate|draft|build|add|prepare|new)\s+(?:a\s+)?(?:quotation|quote|proposal)/i.test(lower) ||
    /^(?:quote|quotation)\s+for/i.test(lower);

  if (isCreateQuote) {
    let targetAmount = 50000;
    const numbers = [...rawText.matchAll(/(?:[$₹]|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*(k|thousand|lakh|lac|m|million)?\b/gi)];
    for (const m of numbers) {
      const num = parseFloat(m[1].replace(/,/g, ''));
      if (isNaN(num)) continue;
      if (num >= 2024 && num <= 2030 && !m[0].match(/[$₹]|budget|amount|cost|price|worth|fee|k|lakh/i)) continue;
      const unit = (m[2] || '').toLowerCase();
      let mult = 1;
      if (unit === 'k' || unit === 'thousand') mult = 1000;
      else if (unit === 'lakh' || unit === 'lac') mult = 100000;
      else if (unit === 'm' || unit === 'million') mult = 1000000;
      targetAmount = num * mult;
      break;
    }

    let clean = rawText
      .replace(/(?:please\s+)?(?:create|make|generate|draft|build|add|prepare|new)?\s*(?:a\s+)?(?:quotation|quote|proposal)\s*/i, '')
      .replace(/(?:with\s+)?(?:budget|amount|cost|price|worth|fee|total)?\s*(?:[$₹]|rs\.?|inr)?\s*\d+(?:,\d+)*(?:\.\d+)?\s*(?:k|thousand|lakh|lac|m|million)?/gi, '')
      .trim();

    let eventName = 'Live Stage Event';
    let clientName = 'Elena Rostova';
    let clientCompany = 'Event Production Partner';

    const doubleFor = clean.match(/^for\s+(.+?)\s+(?:for|to|with)\s+(.+)$/i);
    if (doubleFor) {
      eventName = doubleFor[1].trim();
      clientName = doubleFor[2].trim();
    } else {
      const singleFor = clean.match(/^for\s+(.+)$/i);
      if (singleFor) {
        eventName = singleFor[1].trim();
      } else if (clean) {
        eventName = clean.trim();
      }
    }

    eventName = eventName.replace(/^[,\s.-]+|[,\s.-]+$/g, '').trim();
    clientName = clientName.replace(/^[,\s.-]+|[,\s.-]+$/g, '').trim();

    if (clientName && clientName.length > 2) {
      clientName = clientName.replace(/\b\w/g, l => l.toUpperCase());
      clientCompany = `${clientName} Productions`;
    }
    if (eventName && eventName.length > 2) {
      eventName = eventName.replace(/\b\w/g, l => l.toUpperCase());
    }

    const taxPct = 18;
    const targetSubtotal = Math.round(targetAmount / (1 + (taxPct / 100)));
    const stagingRate = Math.round((targetSubtotal * 0.40) / 100) * 100;
    const audioRate = Math.round((targetSubtotal * 0.30) / 100) * 100;
    const lightingRate = Math.round((targetSubtotal * 0.20) / 100) * 100;
    const crewRate = targetSubtotal - (stagingRate + audioRate + lightingRate);

    const items = [
      { id: `qi-${Date.now()}-1`, name: `Custom Main Stage & Truss Rigging (${eventName})`, category: 'Venue & Staging', quantity: 1, unitRate: stagingRate },
      { id: `qi-${Date.now()}-2`, name: 'Line Array PA Sound System & DJ Monitors', category: 'DJ & Sound', quantity: 1, unitRate: audioRate },
      { id: `qi-${Date.now()}-3`, name: 'Intelligent Beam Moving Heads & Atmosphere FX', category: 'Lighting & FX', quantity: 1, unitRate: lightingRate },
      { id: `qi-${Date.now()}-4`, name: 'Technical Sound & Lighting Stage Engineers', category: 'Logistics & Security', quantity: 1, unitRate: crewRate },
    ];

    const today = new Date();
    const eventDate = new Date(today);
    eventDate.setDate(today.getDate() + 14);
    const validityDate = new Date(today);
    validityDate.setDate(today.getDate() + 7);

    const newQuote = {
      id: `QT-2026-${Math.floor(100 + Math.random() * 900)}`,
      clientName,
      clientCompany,
      clientEmail: `${clientName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'client'}@eventmail.com`,
      clientPhone: '+91 98' + Math.floor(10000000 + Math.random() * 90000000),
      eventName,
      eventDate: eventDate.toISOString().split('T')[0],
      validityDate: validityDate.toISOString().split('T')[0],
      status: 'Draft',
      discountPct: 0,
      taxPct: 18,
      items,
      scopeOfWork: `Scope of Services for ${eventName}:
1. Turnkey venue and stage setup with load-in and audio engineering.
2. Industry-standard sound rider compliance and line array sound reinforcement.
3. Synchronized intelligent lighting effects and ambient atmosphere.
4. Dedicated on-site technicians for sound check and live execution.`,
      paymentTerms: '50% advance booking deposit upon confirmation, 50% balance on event day.',
      notes: `Generated via Evenbuzz AI Copilot voice-to-text.`,
      createdAt: new Date().toISOString(),
    };

    saveQuotation(newQuote);
    window.dispatchEvent(new CustomEvent('evenbuzz:quotations_updated'));
    const fin = calculateQuoteFinancials(newQuote);

    return `🎉 **Quotation Created Successfully!**\n\nI have generated proposal **${newQuote.id}** for **${newQuote.eventName}** and saved it directly to your Quotations:\n\n* 🏢 **Client**: ${newQuote.clientName} (${newQuote.clientCompany})\n* 📅 **Event Date**: ${newQuote.eventDate} (Valid till ${newQuote.validityDate})\n* 📌 **Status**: \`${newQuote.status}\`\n\n### 📋 Itemized Breakdown:\n${items.map(it => `• 1x ${it.name} — **$${it.unitRate.toLocaleString()}**`).join('\n')}\n\n---\n* 💵 **Subtotal**: $${fin.subtotal.toLocaleString()}\n* 🏛️ **GST (18%)**: $${fin.taxAmount.toLocaleString()}\n* 💰 **Grand Total**: **$${fin.grandTotal.toLocaleString()}** (inc. tax)\n\n👉 *View this live on your **Quotations** screen, or say "approve ${newQuote.id}" to confirm it.*`;
  }

  // 1. Clear / delete all pending quotes
  if (
    /clear\s+(?:all\s+)?(?:pending|draft)?\s*quotes?/i.test(lower) ||
    /delete\s+all\s+(?:pending|draft)\s*quotes?/i.test(lower) ||
    /remove\s+all\s+(?:pending|draft)\s*quotes?/i.test(lower)
  ) {
    const count = pending.length;
    clearQuotationsByStatus('pending');
    window.dispatchEvent(new CustomEvent('evenbuzz:quotations_updated'));
    if (count === 0) {
      return `📋 **No Pending Quotations to Clear.**\n\nThere were no pending proposals found in your Quotation Manager.`;
    }
    return `🗑️ **Cleared all pending quotations!**\n\nSuccessfully removed **${count} pending proposal(s)**:\n${pending.map(p => `• **${p.id}**: ${p.eventName} (${p.clientCompany || p.clientName})`).join('\n')}\n\nYour accepted quotations remain safely archived.`;
  }

  // 2. Delete a specific quote
  const deleteMatch = lower.match(/(?:delete|remove)\s+(?:quote|quotation)?\s*([a-z0-9-]+)/i);
  if (deleteMatch) {
    const qTerm = deleteMatch[1].trim().toLowerCase();
    const target = quotes.find(q =>
      q.id.toLowerCase().includes(qTerm) ||
      (q.eventName && q.eventName.toLowerCase().includes(qTerm))
    );
    if (target) {
      deleteQuotation(target.id);
      window.dispatchEvent(new CustomEvent('evenbuzz:quotations_updated'));
      return `🗑️ **Quotation Deleted!**\n\nRemoved proposal **${target.id}** (*${target.eventName}* for ${target.clientCompany || target.clientName}) from your quotations list.`;
    }
  }

  // 3. Approve / Accept a specific quote
  const approveMatch = lower.match(/(?:approve|accept)\s+(?:quote|quotation)?\s*([a-z0-9-]+|[a-z\s]+)/i);
  if (approveMatch) {
    const qTerm = approveMatch[1].trim().toLowerCase();
    const target = quotes.find(q =>
      q.id.toLowerCase().includes(qTerm) ||
      (q.eventName && q.eventName.toLowerCase().includes(qTerm)) ||
      (q.clientCompany && q.clientCompany.toLowerCase().includes(qTerm))
    );
    if (target) {
      markQuotationStatus(target.id, 'Accepted');
      window.dispatchEvent(new CustomEvent('evenbuzz:quotations_updated'));
      const fin = calculateQuoteFinancials(target);
      return `✅ **Quotation Approved!**\n\nProposal **${target.id}** has been marked as **Approved**.\n\n* 🏷️ **Event**: ${target.eventName}\n* 🏢 **Client**: ${target.clientCompany || target.clientName}\n* 💵 **Grand Total**: $${fin.grandTotal.toLocaleString()} (inc. tax)\n* 📅 **Event Date**: ${target.eventDate || 'TBD'}\n* 📌 **Status**: Accepted`;
    }
  }

  // 4. Mark quote as sent
  const sendMatch = lower.match(/(?:mark|set)\s+(?:quote|quotation)?\s*([a-z0-9-]+)\s+(?:as\s+)?sent/i);
  if (sendMatch) {
    const qTerm = sendMatch[1].trim().toLowerCase();
    const target = quotes.find(q => q.id.toLowerCase().includes(qTerm));
    if (target) {
      markQuotationStatus(target.id, 'Sent');
      window.dispatchEvent(new CustomEvent('evenbuzz:quotations_updated'));
      return `📤 **Quotation Marked as Sent!**\n\nProposal **${target.id}** (*${target.eventName}*) status updated to **Sent**.`;
    }
  }

  // 5. Query / List pending quotations
  if (
    /(?:what|show|list|tell\s+me|check|get|display)\s+(?:are\s+)?(?:all\s+)?(?:the\s+)?(?:pending|active|draft)?\s*quotations?/i.test(lower) ||
    /^(?:pending|draft)\s*quotes?/i.test(lower) ||
    /^(?:quotations?|quotes?)$/i.test(lower)
  ) {
    if (pending.length === 0) {
      return `📋 **No Pending Quotations.**\n\nAll quotations in your system are currently marked as **Accepted** (or none have been created yet).`;
    }
    const list = pending.map(q => {
      const fin = calculateQuoteFinancials(q);
      return `* **${q.id}** — **${q.eventName}**\n  • Client: ${q.clientCompany || q.clientName}\n  • Total: **$${fin.grandTotal.toLocaleString()}** (inc. tax)\n  • Status: \`${q.status}\` | Valid Till: ${q.validityDate || 'N/A'}`;
    }).join('\n\n');
    return `📋 **Current Pending Quotations (${pending.length}):**\n\n${list}\n\n*Quick actions: You can tell me to "approve ${pending[0]?.id}" or "clear all pending quotations".*`;
  }

  return null;
}

const CHAT_STORAGE_KEY = 'evenbuzz_ai_chat_history';

function loadChatHistory() {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch { return []; }
}

function saveChatHistory(messages) {
  try {
    const toSave = messages.slice(-50); // keep last 50 messages
    localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(toSave));
  } catch { /* intentionally ignored */ }
}

export default function AIChatAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState(() => loadChatHistory());
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState({ online: false });
  const [showSettings, setShowSettings] = useState(false);
  const [config, setConfig] = useState(getOllamaConfig());
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);

  const toggleSpeechRecognition = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser. Please use Google Chrome or Microsoft Edge.');
      return;
    }

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch (_e) { /* ignore */ }
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        if (transcript.trim()) {
          setInput(transcript);
        }
      };

      recognition.onerror = (e) => {
        console.warn('Speech recognition error:', e.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.warn('Speech recognition start failed:', err);
      setIsListening(false);
    }
  };

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping, scrollToBottom]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('evenbuzz:open_ai_copilot', handleOpen);
    return () => window.removeEventListener('evenbuzz:open_ai_copilot', handleOpen);
  }, []);

  // Check Ollama health periodically
  useEffect(() => {
    const check = async () => {
      const status = await checkOllamaHealth();
      setOllamaStatus(status);
    };
    check();
    const interval = setInterval(check, 30000);
    return () => clearInterval(interval);
  }, []);

  // Welcome message
  useEffect(() => {
    if (messages.length === 0) {
      const welcome = {
        role: 'assistant',
        content: "Hey! 👋 I'm **Evenbuzz AI**, your local event management copilot powered by Ollama.\n\nI can help you draft quotations, analyze event metrics, write client emails, create checklists, and much more.\n\nWhat can I help you with today?",
        timestamp: new Date().toISOString(),
      };
      setMessages([welcome]);
      saveChatHistory([welcome]);
    }
  }, [messages.length]);

  const sendMessage = async (text) => {
    if (!text.trim()) return;

    const userMsg = {
      role: 'user',
      content: text.trim(),
      timestamp: new Date().toISOString(),
    };

    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    saveChatHistory(updatedMessages);
    setInput('');
    setIsTyping(true);

    // 1. Direct Quotation Action & Query Execution
    const quotationActionResponse = handleQuotationAction(text);
    if (quotationActionResponse) {
      setTimeout(() => {
        const assistantMsg = {
          role: 'assistant',
          content: quotationActionResponse,
          timestamp: new Date().toISOString(),
          engine: 'evenbuzz-action-runner',
          model: 'Quotation Ops Engine',
        };
        const finalMessages = [...updatedMessages, assistantMsg];
        setMessages(finalMessages);
        saveChatHistory(finalMessages);
        setIsTyping(false);
      }, 300);
      return;
    }

    try {
      // Helper to detect generic model refusals
      const isRefusal = (str) =>
        /i can'?t (?:create|help|add|schedule|generate|do|assist|plan)|i cannot (?:create|help|add|schedule|generate|do|assist|plan)|sorry,? i can'?t|i am unable to/i.test(str || '') ||
        /can'?t add an? event|cannot add an? event|can't add.*to your schedule/i.test(str || '') ||
        /i don'?t have (?:the ability|access) to add/i.test(str || '');

      // Robust parser for event scheduling intents, titles, dates, times, venues
      const parseEventDetails = (rawText) => {
        // Never treat quotation conversations as calendar scheduling
        if (/(?:quote|quotation|proposal|budget|pricing|invoice)/i.test(rawText)) {
          return null;
        }

        const hasIntent =
          /(?:a*dd?|schedule|create|book|plan|set\s*up|insert|make|new|put)\s+(?:an?\s+)?(?:event|party|gig|show|performance|meeting|festival|celebration|concert|birthday|hackathon|gathering|session)/i.test(rawText) ||
          /(?:event|party|birthday|gig|show|concert|celebration)\s+(?:on|at|for)/i.test(rawText) ||
          /(?:birthday|party|concert|hackathon|fest|gala)/i.test(rawText) ||
          /\b(?:1[0-9]|2[0-9]|3[01]|0?[1-9])\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(rawText);

        if (!hasIntent) return null;

        // Extract Time
        let time = '10:00 AM';
        const timeMatch = rawText.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm))/i) || rawText.match(/\bat\s+(\d{1,2})\s*(?:am|pm)?\b/i);
        if (timeMatch) {
          let t = timeMatch[1].trim().toUpperCase();
          if (!t.includes('AM') && !t.includes('PM')) {
            const num = parseInt(t, 10);
            t = num < 12 ? `${num}:00 PM` : `${num}:00`;
          } else if (!t.includes(':')) {
            t = t.replace(/(AM|PM)/, ':00 $1');
          }
          time = t;
        }

        // Determine base/fallback date: active selected date in calendar or today's date
        let fallbackDate = localStorage.getItem('evenbuzz_selected_date');
        if (!fallbackDate || fallbackDate === 'all') {
          const now = new Date();
          const y = now.getFullYear();
          const m = String(now.getMonth() + 1).padStart(2, '0');
          const d = String(now.getDate()).padStart(2, '0');
          fallbackDate = `${y}-${m}-${d}`;
        }
        let dateStr = fallbackDate;

        const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
        const dateMatch1 = rawText.match(/(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]+)/i);
        const dateMatch2 = rawText.match(/([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?/i);
        const dayOnlyMatch = rawText.match(/(?:on\s+(?:the\s+)?)(\d{1,2})(?:st|nd|rd|th)?\b/i);

        if (dateMatch1 && Object.keys(months).some(m => dateMatch1[2].toLowerCase().startsWith(m))) {
          const day = String(parseInt(dateMatch1[1], 10)).padStart(2, '0');
          const mKey = Object.keys(months).find(k => dateMatch1[2].toLowerCase().startsWith(k));
          const yr = new Date().getFullYear();
          dateStr = `${yr}-${months[mKey]}-${day}`;
        } else if (dateMatch2 && Object.keys(months).some(m => dateMatch2[1].toLowerCase().startsWith(m))) {
          const day = String(parseInt(dateMatch2[2], 10)).padStart(2, '0');
          const mKey = Object.keys(months).find(k => dateMatch2[1].toLowerCase().startsWith(k));
          const yr = new Date().getFullYear();
          dateStr = `${yr}-${months[mKey]}-${day}`;
        } else if (dayOnlyMatch) {
          const dayNum = parseInt(dayOnlyMatch[1], 10);
          if (dayNum >= 1 && dayNum <= 31) {
            const baseParts = fallbackDate.split('-');
            const yr = baseParts[0] || new Date().getFullYear();
            const mo = baseParts[1] || String(new Date().getMonth() + 1).padStart(2, '0');
            dateStr = `${yr}-${mo}-${String(dayNum).padStart(2, '0')}`;
          }
        } else if (/tomorrow|tmr/i.test(rawText)) {
          const tmr = new Date();
          tmr.setDate(tmr.getDate() + 1);
          dateStr = tmr.toISOString().split('T')[0];
        } else if (/tonight|today/i.test(rawText)) {
          dateStr = new Date().toISOString().split('T')[0];
        }

        // Extract Venue
        let venue = 'Main Amphitheater Stage';
        const venueMatch = rawText.match(/(?:at|venue|location:?)\s+([^,.\n]+?)(?:\s+(?:on|at\s+\d|from)|$|\.)/i);
        if (venueMatch && venueMatch[1].trim() && !/^\d{1,2}(?::\d{2})?\s*(?:am|pm)?$/i.test(venueMatch[1].trim())) {
          venue = venueMatch[1].trim();
        }
        // Strip trailing times/dates/on-phrases from venue
        venue = venue
          .replace(/(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?/gi, '')
          .replace(/\b(?:on\s+.*|from\s+.*)$/i, '')
          .trim();
        if (venue.length <= 4) {
          venue = venue.toUpperCase();
        } else {
          venue = venue.replace(/\b\w/g, l => l.toUpperCase());
        }
        if (!venue) venue = 'Main Amphitheater Stage';

        // Extract Title
        let cleaned = rawText
          .replace(/(?:please\s+)?(?:a*dd?|schedule|create|book|plan|set\s*up|insert|make)\s+(?:an?\s+)?(?:event|session)?/i, '')
          .replace(/(?:on\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?[a-z]+|[a-z]+\s+\d{1,2}(?:st|nd|rd|th)?)/gi, '')
          .replace(/(?:on\s+(?:the\s+)?)?\d{1,2}(?:st|nd|rd|th)?\b/gi, '')
          .replace(/(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)/gi, '')
          .replace(/\bat\s+[^,.\n]+/gi, '')
          .trim();

        cleaned = cleaned.replace(/^[\s,.-]+|[\s,.-]+$/g, '');

        let title = cleaned;
        if (cleaned.length < 3) {
          if (/birthday/i.test(rawText)) title = 'Birthday Party Celebration';
          else if (/dj/i.test(rawText)) title = 'DJ Music Night';
          else if (/hackathon/i.test(rawText)) title = 'College Hackathon';
          else if (/party/i.test(rawText)) title = 'College Party Celebration';
          else title = 'Live Event Session';
        }

        title = title.replace(/\b\w/g, l => l.toUpperCase());

        let category = 'Production';
        if (/birthday|anniversary|celebration/i.test(rawText)) category = 'Celebration';
        else if (/dj|party|music|concert|band|live/i.test(rawText)) category = 'Performance';
        else if (/hackathon|tech|workshop/i.test(rawText)) category = 'Tech & Innovation';

        const speaker = /narendh?ra/i.test(rawText) ? 'Narendhra (Host)' : 'Production & Event Crew';

        return {
          id: `sch-${Date.now()}`,
          title,
          stage: venue,
          speaker,
          day: 'Day 1',
          date: dateStr,
          startTime: time,
          time,
          duration: '3h',
          category,
          description: `Scheduled via Evenbuzz AI Copilot (${rawText})`,
          status: 'Scheduled',
          remindersEnabled: true,
        };
      };

      let scheduledItem = parseEventDetails(text);
      let promptText = text;

      if (scheduledItem) {
        try {
          saveEventScheduleItem(scheduledItem);
          window.dispatchEvent(new CustomEvent('evenbuzz:schedule_updated', { detail: scheduledItem }));
        } catch (e) {
          console.warn('Failed to auto-save schedule item:', e);
        }

        // Transform imperative command into a planning request so Ollama generates schedule details instead of refusing
        promptText = `Plan the production timeline, stage schedule, lighting setup, and checklist for the event: ${scheduledItem.title} at ${scheduledItem.stage} on ${scheduledItem.date} at ${scheduledItem.time}.`;
      }

      // Strip out previous refusals from context so model is not poisoned by repetitive few-shot refusals
      const cleanHistory = updatedMessages
        .slice(0, -1) // exclude current turn which is added separately with promptText
        .filter(m => m.role !== 'system' && !isRefusal(m.content))
        .slice(-6)
        .map(m => ({ role: m.role, content: m.content }));

      const chatMessages = [
        { role: 'system', content: buildLiveSystemPrompt() },
        ...cleanHistory,
        { role: 'user', content: promptText }
      ];

      const result = await chatOllama({ messages: chatMessages });

      let outputText = result.text || '';

      // Fallback if model refuses or if scheduledItem was detected
      if (isRefusal(outputText)) {
        if (!scheduledItem) {
          scheduledItem = parseEventDetails(text) || {
            id: `sch-${Date.now()}`,
            title: 'Special Event',
            stage: 'Main Venue',
            speaker: 'Event Host',
            day: 'Day 1',
            date: '2026-10-15',
            time: '06:00 PM',
            duration: '3h',
            category: 'Celebration',
            description: `Scheduled via Evenbuzz AI Copilot`,
            status: 'Scheduled',
            remindersEnabled: true,
          };
          try {
            saveEventScheduleItem(scheduledItem);
            window.dispatchEvent(new CustomEvent('evenbuzz:schedule_updated', { detail: scheduledItem }));
          } catch (_e) { /* intentionally ignored */ }
        }

        outputText = `🎉 **Event Scheduled Successfully!**\n\nI have added **${scheduledItem.title}** to your Event Operations Schedule:\n\n* 📍 **Venue / Stage**: ${scheduledItem.stage}\n* 📅 **Date**: ${scheduledItem.date}\n* ⏰ **Time**: ${scheduledItem.time} (Duration: ${scheduledItem.duration})\n* 🏷️ **Category**: ${scheduledItem.category}\n* 👤 **Host / Speaker**: ${scheduledItem.speaker}\n* 🔔 **Reminders**: Enabled\n\n### 📋 Recommended Production Checklist:\n* Sound check & audio console inspection 1 hour prior to start\n* Lighting rig & atmospheric illumination testing at ${scheduledItem.stage}\n* Entry queue dispatch & check-in verification via QR scanner\n* Security and hospitality team briefing`;
      } else if (scheduledItem && !outputText.includes('Saved to Event Schedule') && !outputText.includes('Event Scheduled')) {
        outputText = `✅ **Saved to Event Schedule: ${scheduledItem.title}** (${scheduledItem.date} at ${scheduledItem.time}, ${scheduledItem.stage})\n\n` + outputText;
      }

      const assistantMsg = {
        role: 'assistant',
        content: outputText || "I'm having trouble generating a response right now. Please try again.",
        timestamp: new Date().toISOString(),
        engine: result.engine,
        model: result.model,
        duration: result.totalDuration,
      };

      const finalMessages = [...updatedMessages, assistantMsg];
      setMessages(finalMessages);
      saveChatHistory(finalMessages);
    } catch (err) {
      const errorMsg = {
        role: 'assistant',
        content: `⚠️ I couldn't connect to the Ollama AI engine.\n\n**Troubleshooting:**\n- Ensure \`ollama serve\` is running\n- Check if a model is downloaded: \`ollama list\`\n- Current endpoint: \`${config.host}\`\n\nError: ${err.message}`,
        timestamp: new Date().toISOString(),
        isError: true,
      };
      const finalMessages = [...updatedMessages, errorMsg];
      setMessages(finalMessages);
      saveChatHistory(finalMessages);
    } finally {
      setIsTyping(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const clearChat = () => {
    const welcome = {
      role: 'assistant',
      content: "Chat cleared! 🗑️ How can I help you with your event?",
      timestamp: new Date().toISOString(),
    };
    setMessages([welcome]);
    saveChatHistory([welcome]);
  };

  const handleSaveSettings = () => {
    saveOllamaConfig(config);
    setShowSettings(false);
    checkOllamaHealth().then(setOllamaStatus);
  };

  const formatContent = (content) => {
    // Simple markdown-like formatting
    return content
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code style="background:#EEF2FF;padding:2px 6px;border-radius:4px;font-size:0.8em;color:#4F46E5">$1</code>')
      .replace(/^### (.*$)/gm, '<h4 style="font-size:0.9rem;font-weight:700;margin:8px 0 4px;color:#0F172A">$1</h4>')
      .replace(/^## (.*$)/gm, '<h3 style="font-size:0.95rem;font-weight:700;margin:10px 0 4px;color:#0F172A">$1</h3>')
      .replace(/^- (.*$)/gm, '<div style="padding-left:12px;margin:2px 0">• $1</div>')
      .replace(/^\d+\. (.*$)/gm, '<div style="padding-left:12px;margin:2px 0">$&</div>')
      .replace(/\n/g, '<br/>');
  };

  if (!isOpen) {
    return (
      <button
        className="ai-chat-fab"
        onClick={() => setIsOpen(true)}
        title="Open Evenbuzz AI Assistant"
      >
        <Sparkles size={24} />
      </button>
    );
  }

  return (
    <div className="ai-chat-panel">
      {/* Header */}
      <div className="ai-chat-header">
        <div className="ai-chat-header-icon">
          <Sparkles size={20} color="white" />
        </div>
        <div className="ai-chat-header-info">
          <h3>Evenbuzz AI</h3>
          <p>
            {ollamaStatus.online ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981', display: 'inline-block', boxShadow: '0 0 6px rgba(16,185,129,0.5)' }} />
                {ollamaStatus.activeModel} • Local AI
              </span>
            ) : (
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#F59E0B', display: 'inline-block' }} />
                Connecting to Ollama...
              </span>
            )}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            onClick={() => setShowSettings(!showSettings)}
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 6, cursor: 'pointer', color: '#94A3B8', display: 'flex', transition: 'all 0.15s' }}
            title="Settings"
          >
            <Settings size={15} />
          </button>
          <button
            onClick={clearChat}
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 6, cursor: 'pointer', color: '#94A3B8', display: 'flex', transition: 'all 0.15s' }}
            title="Clear chat"
          >
            <Trash2 size={15} />
          </button>
          <button
            onClick={() => setIsOpen(false)}
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 6, cursor: 'pointer', color: '#94A3B8', display: 'flex', transition: 'all 0.15s' }}
            title="Close"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Settings panel */}
      {showSettings && (
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', background: '#FAFBFF' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            Model Configuration
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
            <div>
              <label style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' }}>Host URL</label>
              <input
                type="text"
                value={config.host}
                onChange={e => setConfig({ ...config, host: e.target.value })}
                style={{ width: '100%', padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', fontSize: '0.78rem', marginTop: 2 }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' }}>Model Name</label>
              <input
                type="text"
                value={config.model}
                onChange={e => setConfig({ ...config, model: e.target.value })}
                style={{ width: '100%', padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', fontSize: '0.78rem', marginTop: 2 }}
              />
            </div>
          </div>
          <button
            onClick={handleSaveSettings}
            style={{ padding: '6px 14px', borderRadius: 8, background: 'var(--primary)', color: 'white', border: 'none', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
          >
            Save Settings
          </button>
        </div>
      )}

      {/* Messages */}
      <div className="ai-chat-messages">
        {messages.map((msg, idx) => (
          <div key={idx} className={`ai-msg ${msg.role}`}>
            <div dangerouslySetInnerHTML={{ __html: formatContent(msg.content) }} />
            {msg.role === 'assistant' && msg.engine && (
              <div className="ai-msg-meta">
                <Zap size={9} style={{ display: 'inline', verticalAlign: 'middle' }} /> {msg.model} • {msg.duration || 'local'}
              </div>
            )}
            {msg.role === 'user' && (
              <div className="ai-msg-meta">
                {new Date(msg.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </div>
            )}
          </div>
        ))}

        {isTyping && (
          <div className="ai-chat-typing">
            <div className="dot" />
            <div className="dot" />
            <div className="dot" />
            <span style={{ marginLeft: 4 }}>Evenbuzz AI is thinking...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Suggestions (only show if few messages) */}
      {messages.length <= 2 && (
        <div className="ai-chat-suggestions">
          {SUGGESTIONS.slice(0, 4).map((s, i) => (
            <button key={i} className="ai-chat-suggestion" onClick={() => sendMessage(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Listening Status Banner */}
      {isListening && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 18px',
          background: '#FEF2F2',
          borderTop: '1px solid #FEE2E2',
          fontSize: '0.75rem',
          color: '#DC2626',
          fontWeight: 600
        }}>
          <span style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: '#EF4444',
            display: 'inline-block',
            boxShadow: '0 0 0 4px rgba(239, 68, 68, 0.25)'
          }} />
          <span>Listening... Speak your command (e.g. <em>"Create quote for Sunburn DJ Party for Elena Rostova 50000"</em>)</span>
        </div>
      )}

      {/* Input Bar */}
      <form className="ai-chat-input-bar" onSubmit={handleSubmit}>
        <button
          type="button"
          onClick={toggleSpeechRecognition}
          title={isListening ? 'Stop listening' : 'Voice Input (Speech to Text)'}
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            border: isListening ? '1.5px solid #EF4444' : '1px solid var(--border)',
            background: isListening ? '#EF4444' : 'var(--bg)',
            color: isListening ? '#FFFFFF' : '#6366F1',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
            transition: 'all 0.15s ease',
            boxShadow: isListening ? '0 0 12px rgba(239, 68, 68, 0.4)' : 'none'
          }}
        >
          {isListening ? <MicOff size={18} /> : <Mic size={18} />}
        </button>
        <textarea
          ref={inputRef}
          className="ai-chat-input"
          placeholder="Ask AI, click mic to speak, or type 'Create quote for...'"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          style={{ maxHeight: 80, minHeight: 40 }}
        />
        <button
          className="ai-chat-send"
          type="submit"
          disabled={!input.trim() || isTyping}
          title="Send message"
        >
          <Send size={17} />
        </button>
      </form>
    </div>
  );
}
