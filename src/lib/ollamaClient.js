/**
 * ollamaClient.js
 * Dedicated Ollama Local LLM Client for Evenbuzz Platform.
 * Connects directly to local Ollama daemon (default: http://127.0.0.1:11434)
 * Provides zero-cost, private, offline LLM inference for:
 * 1. Scope of Work (SOW) drafting & Line item suggestion (Quotation)
 * 3. Sentiment analysis, theme extraction & best quotes (Social Buzz)
 * 5. Executive narrative & headline insights (Report Builder)
 * 6. Payment reminder generation (Invoices & Payments)
 * 7. Cross-event comparative analytics (Comparison & Portfolio)
 */

const OLLAMA_CONFIG_KEY = 'evenbuzz_ollama_config';

const DEFAULT_CONFIG = {
  host: '/api/ollama',
  fallbackHost: 'http://127.0.0.1:11434',
  model: 'llama3.2:1b',
  fallbackModel: 'llama3.2:3b',
  timeoutMs: 45000,
  temperature: 0.3,
};

export function getOllamaConfig() {
  try {
    const raw = localStorage.getItem(OLLAMA_CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_CONFIG, ...parsed };
  } catch (_) {
    return DEFAULT_CONFIG;
  }
}

export function saveOllamaConfig(cfg) {
  try {
    localStorage.setItem(OLLAMA_CONFIG_KEY, JSON.stringify(cfg));
  } catch(_) { /* intentionally ignored */ }
}

/**
 * Returns candidate host endpoints in order of preference
 */
function getCandidateHosts(cfg) {
  const hosts = [cfg.host, '/api/ollama', 'http://127.0.0.1:11434', 'http://localhost:11434'].filter(Boolean);
  return Array.from(new Set(hosts));
}

/**
 * Checks if local Ollama daemon is running and returns available models
 */
export async function checkOllamaHealth() {
  const cfg = getOllamaConfig();
  const candidates = getCandidateHosts(cfg);
  const startTime = Date.now();

  for (const host of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);

      const res = await fetch(`${host}/api/tags`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        const models = (data.models || []).map(m => m.name);
        const latency = Date.now() - startTime;
        // Save the working host so subsequent queries don't need to hunt
        if (cfg.host !== host) {
          saveOllamaConfig({ ...cfg, host });
        }
        return {
          online: true,
          latency,
          models,
          activeModel: models.includes(cfg.model) ? cfg.model : (models[0] || cfg.model),
          connectedHost: host,
        };
      }
    } catch (_err) {
      // Try next candidate host
    }
  }

  return {
    online: false,
    latency: null,
    models: [],
    activeModel: cfg.model,
  };
}

/**
 * Generic query to local Ollama /api/generate
 */
export async function queryOllama({ prompt, system = '', model = null }) {
  const cfg = getOllamaConfig();
  const targetModel = model || cfg.model;
  const candidates = getCandidateHosts(cfg);

  let lastError = null;

  for (const host of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

    try {
      const res = await fetch(`${host}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: targetModel,
          prompt,
          system,
          stream: false,
          options: {
            temperature: cfg.temperature,
          },
        }),
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        return {
          text: data.response || '',
          model: targetModel,
          engine: 'ollama',
          totalDuration: data.total_duration ? Math.round(data.total_duration / 1e6) + 'ms' : null,
        };
      } else {
        lastError = new Error(`Ollama host ${host} returned status ${res.status}`);
      }
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      // Try next host candidate
    }
  }

  throw lastError || new Error('Ollama service unreachable on all candidate endpoints');
}

/**
 * Native chat query to local Ollama /api/chat with structured messages
 */
export async function chatOllama({ messages, model = null }) {
  const cfg = getOllamaConfig();
  const targetModel = model || cfg.model;
  const candidates = getCandidateHosts(cfg);

  let lastError = null;

  for (const host of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

    try {
      const res = await fetch(`${host}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: targetModel,
          messages,
          stream: false,
          options: {
            temperature: cfg.temperature,
          },
        }),
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        return {
          text: data.message?.content || '',
          model: targetModel,
          engine: 'ollama',
          totalDuration: data.total_duration ? Math.round(data.total_duration / 1e6) + 'ms' : null,
        };
      } else {
        lastError = new Error(`Ollama host ${host} returned status ${res.status}`);
      }
    } catch (_err) {
      clearTimeout(timer);
      lastError = _err;
    }
  }

  if (lastError) console.warn('Ollama chat failed on all hosts:', lastError.message);

  // Fallback to /api/generate if /api/chat failed
  return queryOllama({
    prompt: messages.map(m => `${m.role === 'user' ? 'User' : m.role === 'system' ? 'System' : 'Assistant'}: ${m.content}`).join('\n\n'),
    model: targetModel,
  });
}

// ═══════════════════════════════════════════════════════════════
// SPECIALIZED OLLAMA PIPELINES FOR EVENBUZZ MODULES
// ═══════════════════════════════════════════════════════════════

/**
 * Module 1: Draft Scope of Work using Ollama
 */
export async function draftScopeOfWorkWithOllama({ eventName, clientCompany, items = [], eventDate }) {
  const system = `You are Evenbuzz Senior Event Production Director. Write a comprehensive, professional Scope of Work (SOW) markdown contract for a live event production. Include sections for: 1. Project Overview, 2. Technical & Equipment Specifications, 3. Operational Timeline, and 4. Contingency & Client Responsibilities. Keep it formal, realistic, and detailed.`;

  const itemNames = items.map(i => `${i.quantity || 1}x ${i.name} (${i.category || 'General'})`).join(', ');

  const prompt = `Project: ${eventName}
Client: ${clientCompany || 'Corporate Partner'}
Date: ${eventDate || 'Scheduled Date'}
Deliverables & Line Items:
${itemNames || 'Full-scale audio, lighting, staging, and VIP catering'}

Draft the full legal and operational Scope of Work agreement now.`;

  try {
    const res = await queryOllama({ prompt, system });
    if (res.text && res.text.trim().length > 100) {
      return {
        scopeOfWork: res.text.trim(),
        engine: 'ollama',
        model: res.model,
      };
    }
  } catch (err) {
    console.warn('Ollama draftScope failed, falling back to heuristic engine:', err.message);
  }

  return null; // Signals fallback
}

/**
 * Module 3: Analyze Social Buzz sentiment & themes using Ollama
 */
export async function analyzeSocialBuzzWithOllama({ posts = [], metrics = {} }) {
  const system = `You are the Evenbuzz AI Social Media & Crowd Virality Copilot. Analyze attendee feedback and social posts. You must respond in valid JSON format with keys:
"sentimentSummary": string,
"themes": array of objects with keys {"theme": string, "mentions": number, "sentiment": string, "impact": string},
"topQuotes": array of objects with keys {"quote": string, "author": string, "context": string}`;

  const postsSample = posts.slice(0, 8).map(p => `[${p.platform}] @${p.handle}: "${p.content}" (likes: ${p.likes})`).join('\n');

  const prompt = `Event Social Telemetry:
Total Mentions: ${metrics.totalMentions || 3480}
Positive Ratio: ${metrics.sentiment?.positivePct || 87}%
Recent Attendee Posts:
${postsSample}

Extract the trending themes, sentiment synthesis, and 3 best report-worthy quotes in strict JSON.`;

  try {
    const res = await queryOllama({ prompt, system });
    let clean = res.text.trim();
    if (clean.includes('```json')) clean = clean.split('```json')[1].split('```')[0].trim();
    else if (clean.includes('```')) clean = clean.split('```')[1].split('```')[0].trim();

    const parsed = JSON.parse(clean);
    return {
      ...parsed,
      engine: 'ollama',
      model: res.model,
    };
  } catch (err) {
    console.warn('Ollama social buzz failed, falling back:', err.message);
  }

  return null;
}

/**
 * Module 5: Report Builder narrative & headlines using Ollama
 */
export async function generateReportNarrativeWithOllama({ eventName, checkinStats, financialStats: _financialStats, buzzStats }) {
  const system = `You are the Evenbuzz Chief Analytics Officer. Write an executive debrief report for client stakeholders following these exact 7 sections:
1. "oneParagraphSummary": Exactly one crisp, powerful paragraph executive summary written for the client highlighting operational scale, attendee ingress, energy, and commercial success.
2. "headlineInsights": Array of 4 punchy metric-driven headline takeaways.
3. "sentiment": Object with positivePct (number), neutralPct (number), negativePct (number), topPraised (array of 3 strings), and topCriticized (array of 3 strings).
4. "lessonsAndRecommendations": Object with operationalWins (array of 3 strings), bottleneckAnalysis (array of 2 strings), and futureRecommendations (array of 3 strings).
5. "executiveNarrative": Comprehensive markdown report.
Respond in strict valid JSON only.`;

  const prompt = `Event: ${eventName}
Attendance: ${checkinStats?.checkedIn || 14250} checked in out of ${checkinStats?.total || 15060} registered (${checkinStats?.checkInRate || 94.6}% check-in rate)
Peak Hour: 8:00 PM - 9:00 PM | Avg Arrival Time: 7:18 PM
Social Mentions: ${buzzStats?.totalMentions || 3480} | Potential Reach: ${(buzzStats?.potentialReach || 524000).toLocaleString()}
Sentiment: ${buzzStats?.sentiment?.positivePct || 87}% positive

Generate the complete JSON payload with oneParagraphSummary, headlineInsights, sentiment, lessonsAndRecommendations, and executiveNarrative.`;

  try {
    const res = await queryOllama({ prompt, system });
    let clean = res.text.trim();
    if (clean.includes('```json')) clean = clean.split('```json')[1].split('```')[0].trim();
    else if (clean.includes('```')) clean = clean.split('```')[1].split('```')[0].trim();

    const parsed = JSON.parse(clean);
    return {
      ...parsed,
      engine: 'ollama',
      model: res.model,
    };
  } catch (err) {
    console.warn('Ollama report narrative failed, falling back:', err.message);
  }

  return null;
}

/**
 * Module 6: Draft Payment Reminder using Ollama
 */
export async function draftPaymentReminderWithOllama({ invoice, reminderType = 'polite' }) {
  const system = `You are Evenbuzz Finance Director. Write a concise, professional payment reminder email to a client for an event invoice. Return JSON with keys: "subject": string, "body": string.`;

  const amountRemaining = (invoice.amount - (invoice.paidAmount || 0)).toLocaleString();

  const prompt = `Client Name: ${invoice.clientName}
Company: ${invoice.clientCompany || 'Client Org'}
Invoice #: ${invoice.id}
Milestone: ${invoice.invoiceType}
Outstanding Balance: $${amountRemaining}
Due Date: ${invoice.dueDate || 'Upon receipt'}
Requested Tone: ${reminderType === 'overdue' ? 'Urgent & firm notice for overdue balance' : reminderType === 'due_today' ? 'Due today prompt notice' : 'Friendly upcoming payment note'}

Generate the subject line and email body in JSON.`;

  try {
    const res = await queryOllama({ prompt, system });
    let clean = res.text.trim();
    if (clean.includes('```json')) clean = clean.split('```json')[1].split('```')[0].trim();
    else if (clean.includes('```')) clean = clean.split('```')[1].split('```')[0].trim();

    const parsed = JSON.parse(clean);
    return {
      ...parsed,
      engine: 'ollama',
      model: res.model,
    };
  } catch (err) {
    console.warn('Ollama payment reminder failed, falling back:', err.message);
  }

  return null;
}

/**
 * Module 7: Comparative Insights using Ollama
 */
export async function generateComparisonInsightsWithOllama({ selectedEvents = [] }) {
  const system = `You are Evenbuzz Lead Event Strategist. Compare past event productions and write 4-5 tactical cross-event insights. Return JSON with key "insights": array of bullet strings analyzing check-in velocity, queue friction, and profit margin gains.`;

  const summary = selectedEvents.map(e => `- ${e.name} (${e.date}): ${e.attendees} attendees, ${e.checkInRate}% checkin, $${e.revenue} revenue, ${e.profitMargin}% margin, ${e.avgWaitTimeMinutes}m wait`).join('\n');

  const prompt = `Compared Productions:\n${summary}\n\nWrite sharp comparative insights identifying what improved and lessons learned. Return JSON {"insights": [...]}.`;

  try {
    const res = await queryOllama({ prompt, system });
    let clean = res.text.trim();
    if (clean.includes('```json')) clean = clean.split('```json')[1].split('```')[0].trim();
    else if (clean.includes('```')) clean = clean.split('```')[1].split('```')[0].trim();

    const parsed = JSON.parse(clean);
    return {
      ...parsed,
      engine: 'ollama',
      model: res.model,
    };
  } catch (err) {
    console.warn('Ollama comparison insights failed, falling back:', err.message);
  }

  return null;
}
