/**
 * notificationService.js
 * Browser Web Push Notification & In-App Notification Manager for CrowdIQ / Evenbuzz
 * Supports:
 * - Native HTML5 Notification API with permission handling
 * - Offline Web Audio API synth chimes for alert sounds
 * - Reminder scheduling for event sessions (e.g. 5m, 15m, 30m prior)
 * - In-app broadcast via CustomEvents for toast fallbacks
 */

const REMINDERS_KEY = 'crowdiq_scheduled_reminders_v1';
const FIRED_REMINDERS_KEY = 'crowdiq_fired_reminders_v1';

// Web Audio API chime synthesizer (zero external audio file dependencies)
export function playNotificationSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();

    // Friendly 2-tone melodic chime
    const now = ctx.currentTime;
    
    // Tone 1: E5 (659.25 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, now);
    gain1.gain.setValueAtTime(0.15, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    // Tone 2: A5 (880 Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(880, now + 0.12);
    gain2.gain.setValueAtTime(0.2, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.6);
  } catch (err) {
    console.warn('Audio chime skipped:', err);
  }
}

/** Check browser support */
export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/** Get current permission: 'granted' | 'denied' | 'default' | 'unsupported' */
export function getNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

/** Request user permission for native browser push notifications */
export async function requestNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      playNotificationSound();
    }
    return permission;
  } catch (err) {
    console.error('Error requesting notification permission:', err);
    return 'denied';
  }
}

/**
 * Dispatch an in-app event so components can display immediate UI toasts
 */
function broadcastInAppAlert(detail) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('crowdiq:push_alert', { detail }));
  }
}

/**
 * Trigger an immediate notification (native push + in-app toast + audio)
 */
export function sendPushNotification({
  title = 'Evenbuzz Event Reminder',
  body = 'Your scheduled event session is starting soon!',
  icon = '/vite.svg',
  tag = `reminder-${Date.now()}`,
  data = {},
  playSound = true,
}) {
  if (playSound) {
    playNotificationSound();
  }

  // Always broadcast in-app toast so user sees feedback regardless of OS push settings
  broadcastInAppAlert({
    id: tag,
    title,
    body,
    timestamp: new Date().toISOString(),
    data,
  });

  // Native HTML5 Browser Push Notification
  if (isNotificationSupported() && Notification.permission === 'granted') {
    try {
      const notif = new Notification(title, {
        body,
        icon,
        tag,
        badge: icon,
        vibrate: [200, 100, 200],
        requireInteraction: false,
      });

      notif.onclick = () => {
        window.focus();
        notif.close();
      };
      return notif;
    } catch (err) {
      console.warn('Native notification spawn failed, fallback displayed:', err);
    }
  }

  return null;
}

/**
 * Send an immediate test notification
 */
export async function sendTestNotification() {
  let perm = getNotificationPermission();
  if (perm === 'default') {
    perm = await requestNotificationPermission();
  }

  sendPushNotification({
    title: '🔔 Evenbuzz Notifications Active',
    body: 'Push reminders are working! You will be alerted before your favorite event sessions begin.',
    tag: `test-notif-${Date.now()}`,
    data: { test: true },
    playSound: true,
  });

  return perm;
}

/**
 * Load scheduled reminders from localStorage
 */
export function getSavedReminders() {
  try {
    const raw = localStorage.getItem(REMINDERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Save scheduled reminders
 */
export function saveReminders(reminders) {
  try {
    localStorage.setItem(REMINDERS_KEY, JSON.stringify(reminders));
  } catch (err) {
    console.error('Failed to save reminders:', err);
  }
}

/**
 * Get IDs of reminders that already fired
 */
function getFiredReminderIds() {
  try {
    const raw = localStorage.getItem(FIRED_REMINDERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function markReminderFired(reminderId) {
  try {
    const fired = getFiredReminderIds();
    if (!fired.includes(reminderId)) {
      fired.push(reminderId);
      localStorage.setItem(FIRED_REMINDERS_KEY, JSON.stringify(fired.slice(-100)));
    }
  } catch (err) {
    console.error('Failed to mark reminder fired:', err);
  }
}

/**
 * Toggle reminder for an event session
 */
export async function toggleEventReminder(session, minutesBefore = 15) {
  const currentPerm = getNotificationPermission();
  if (currentPerm === 'default') {
    await requestNotificationPermission();
  }

  const reminders = getSavedReminders();
  const existingIdx = reminders.findIndex(r => r.sessionId === session.id);

  if (existingIdx >= 0) {
    // Remove reminder
    const updated = reminders.filter(r => r.sessionId !== session.id);
    saveReminders(updated);
    return { active: false, minutesBefore };
  } else {
    // Add reminder
    const newReminder = {
      id: `rem-${session.id}`,
      sessionId: session.id,
      sessionTitle: session.title,
      stage: session.stage,
      startTime: session.startTime,
      date: session.date,
      minutesBefore: Number(minutesBefore) || 15,
      createdAt: new Date().toISOString(),
    };
    saveReminders([...reminders, newReminder]);

    // Send a polite confirmation push
    sendPushNotification({
      title: `🔔 Reminder Set: ${session.title}`,
      body: `We will notify you ${minutesBefore} mins before start (${session.startTime} at ${session.stage}).`,
      tag: `confirm-${session.id}`,
      playSound: true,
    });

    return { active: true, minutesBefore };
  }
}

/**
 * Helper to check if a specific session has a scheduled reminder
 */
export function hasSessionReminder(sessionId) {
  const reminders = getSavedReminders();
  return reminders.some(r => r.sessionId === sessionId);
}

/**
 * Background ticker: evaluates schedule sessions against clock
 */
export function evaluateRemindersAgainstSchedule(scheduleSessions = []) {
  const reminders = getSavedReminders();
  const firedIds = getFiredReminderIds();
  const now = new Date();

  reminders.forEach(rem => {
    if (firedIds.includes(rem.id)) return;

    const session = scheduleSessions.find(s => s.id === rem.sessionId);
    if (!session) return;

    // Parse session date & time
    // If session has explicit timestamp or time string like '10:00 AM'
    let sessionTime;
    if (session.startDateTime) {
      sessionTime = new Date(session.startDateTime);
    } else {
      // Calculate today's time from string like '10:00 AM' or '14:30'
      sessionTime = parseTimeStringToDate(session.startTime, session.date);
    }

    if (!sessionTime || isNaN(sessionTime.getTime())) return;

    const reminderThreshold = new Date(sessionTime.getTime() - rem.minutesBefore * 60 * 1000);

    // If current time is past or within 1 minute of reminder threshold, and session not yet ended
    if (now >= reminderThreshold && now <= new Date(sessionTime.getTime() + 30 * 60 * 1000)) {
      // FIRE NOTIFICATION!
      sendPushNotification({
        title: `⏰ Starting Soon: ${session.title}`,
        body: `Beginning in ${rem.minutesBefore} minutes at ${session.stage || 'Main Arena'} (${session.startTime}). Don't miss it!`,
        tag: rem.id,
        playSound: true,
      });

      markReminderFired(rem.id);
    }
  });
}

function parseTimeStringToDate(timeStr, _dateStr) {
  if (!timeStr) return null;
  const d = new Date();
  
  // Clean string
  const clean = timeStr.trim();
  const match = clean.match(/(\d+):(\d+)\s*(AM|PM)?/i);
  if (!match) return null;

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const ampm = match[3] ? match[3].toUpperCase() : null;

  if (ampm === 'PM' && hours < 12) hours += 12;
  if (ampm === 'AM' && hours === 12) hours = 0;

  d.setHours(hours, minutes, 0, 0);
  return d;
}
