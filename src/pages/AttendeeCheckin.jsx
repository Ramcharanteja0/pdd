import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { QrCode, ArrowRight } from 'lucide-react';
import { fetchBackend } from '../lib/backendFetch';
import { smoothGPS } from '../lib/kalmanFilter';
import { hashDeviceId } from '../lib/anonymize';
import jsQR from 'jsqr';

// ── QR decode helpers ─────────────────────────────────────────────────────────
async function decodeQRFromFile(file) {
  // 1. Try native BarcodeDetector (Chrome 83+, Edge)
  if ('BarcodeDetector' in window) {
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const bitmap = await createImageBitmap(file);
      const codes = await detector.detect(bitmap);
      if (codes.length > 0) return codes[0].rawValue;
    } catch(_) { /* intentionally ignored */ }
  }
  // 2. Canvas fallback — draw image and read pixels via bundled jsQR
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        const result = jsQR(imageData.data, imageData.width, imageData.height);
        resolve(result ? result.data : null);
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load failed'));
    };
    img.src = url;
  });
}
// ─────────────────────────────────────────────────────────────────────────────

// Haversine distance formula (meters)
function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// No hardcoded fallback zones — always load from Supabase
const FALLBACK_ZONES = [];

// Rate limiter: max 1 GPS ping per 10 seconds
const RATE_LIMIT_MS = 10000;
let lastSendTime = 0;

function getDeviceId() {
  let id = localStorage.getItem('crowdiq_device_id');
  if (!id) {
    id = globalThis.crypto?.randomUUID?.() || `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem('crowdiq_device_id', id);
  }
  return id;
}

async function upsertLocation({ deviceId, latitude, longitude, accuracy, zoneId, zoneName }) {
  await fetchBackend(
    '/api/postgrest/attendee_locations?on_conflict=device_id',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        device_id: deviceId,
        latitude,
        longitude,
        accuracy,
        zone_id: zoneId,
        zone_name: zoneName,
        event_id: 'current',
        updated_at: new Date().toISOString(),
      }),
    },
  );
}

async function removeLocation(anonToken) {
  await fetchBackend(
    `/api/postgrest/attendee_locations?device_id=eq.${encodeURIComponent(anonToken)}&event_id=eq.current`,
    { method: 'DELETE' },
  );
}

export default function AttendeeCheckin() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('idle'); // idle, requesting, tracking, error, checkedout
  const [position, setPosition] = useState(null);
  const [currentZone, setCurrentZone] = useState(null);
  const [accuracy, setAccuracy] = useState(null);
  const [error, setError] = useState('');
  const [zones, setZones] = useState(FALLBACK_ZONES);
  const [eventInfo, setEventInfo] = useState({ name: 'Live Event', venue: '' });
  const [lastSent, setLastSent] = useState(null);
  const [sendCount, setSendCount] = useState(0);
  const watchIdRef = useRef(null);
  const intervalRef = useRef(null);
  const deviceId = useRef(getDeviceId());
  // Cache the SHA-256 anon token so checkout can delete the right row
  const anonTokenRef = useRef(localStorage.getItem('crowdiq_anon_token') || null);
  // QR Code upload state
  const [qrValue, setQrValue] = useState('');
  const [qrStatus, setQrStatus] = useState('idle'); // idle | scanning | success | error
  const [qrError, setQrError] = useState('');
  const qrInputRef = useRef(null);

  // Fetch real zones + event info from Supabase
  useEffect(() => {
    async function loadData() {
      try {
        const response = await fetchBackend('/api/postgrest/zones?select=id,name,lat,lng,radius_meters');
        if (response.ok) {
          const data = await response.json();
          if (data && data.length > 0) setZones(data);
        }
      } catch (e) {
        console.warn('Zone load failed:', e);
      }
      try {
        const response = await fetchBackend('/api/postgrest/events?select=*&id=eq.current&limit=1');
        if (response.ok) {
          const rows = await response.json();
          const evt = rows[0];
          if (evt) setEventInfo({ name: evt.name, venue: `${evt.venue || ''}${evt.city ? ', ' + evt.city : ''}` });
        }
      } catch (_e) {
        // events table may not exist — use defaults
      }
    }
    loadData();
  }, []);

  // Determine which zone the attendee is in
  const detectZone = useCallback((lat, lng) => {
    let closest = null;
    let closestDist = Infinity;

    for (const zone of zones) {
      const dist = haversineDistance(lat, lng, zone.lat, zone.lng);
      const radius = zone.radius_meters || 50;
      if (dist <= radius && dist < closestDist) {
        closest = zone;
        closestDist = dist;
      }
    }
    return closest;
  }, [zones]);

  // Send location to Supabase (with Kalman smoothing + anonymization + rate limiting)
  const sendLocation = useCallback(async (lat, lng, acc) => {
    // Rate limit: skip if sent less than 10 seconds ago
    const now = Date.now();
    if (now - lastSendTime < RATE_LIMIT_MS) return;
    lastSendTime = now;

    // Step 1: Kalman-smooth the raw GPS
    const smoothed = smoothGPS(lat, lng, acc);

    // Step 2: Detect zone using smoothed coordinates
    const zone = detectZone(smoothed.lat, smoothed.lng);
    setCurrentZone(zone);

    try {
      // Step 3: Anonymize device ID (SHA-256 hash)
      const anonToken = await hashDeviceId(deviceId.current);

      // Cache the token so checkout() can delete the correct row
      if (!anonTokenRef.current) {
        anonTokenRef.current = anonToken;
        localStorage.setItem('crowdiq_anon_token', anonToken);
      }

      await upsertLocation({
        deviceId: anonToken,
        latitude: smoothed.lat,
        longitude: smoothed.lng,
        accuracy: acc,
        zoneId: zone?.id || null,
        zoneName: zone?.name || null
      });
      setLastSent(new Date());
      setSendCount(c => c + 1);
    } catch (e) {
      console.error('Failed to send location:', e);
    }
  }, [detectZone]);

  // Start GPS tracking
  const startTracking = () => {
    // Check if running inside Android WebView with native GPS service
    const isAndroidBridge = typeof window !== 'undefined' && window.CrowdIQ;

    if (isAndroidBridge) {
      // Android native GPS — listen for events from LocationService
      setStatus('tracking');
      const handler = (e) => {
        const { lat, lng, accuracy: acc } = e.detail;
        setPosition({ lat, lng });
        setAccuracy(acc);
        sendLocation(lat, lng, acc);
      };
      window.addEventListener('crowdiq-gps', handler);
      // Store handler ref for cleanup
      watchIdRef.current = handler;
      return;
    }

    // Browser fallback
    if (!navigator.geolocation) {
      setError('GPS is not supported by your browser.');
      setStatus('error');
      return;
    }

    setStatus('requesting');
    setError('');

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy: acc } = pos.coords;
        setPosition({ lat: latitude, lng: longitude });
        setAccuracy(acc);
        setStatus('tracking');

        // Send immediately on first position
        sendLocation(latitude, longitude, acc);
      },
      (err) => {
        if (err.code === 1) {
          setError('Location permission denied. Please allow GPS access and try again.');
        } else if (err.code === 2) {
          setError('Unable to determine your location. Please try again.');
        } else {
          setError('Location request timed out. Please try again.');
        }
        setStatus('error');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );

    // Send location every 30 seconds
    intervalRef.current = setInterval(() => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude, accuracy: acc } = pos.coords;
          setPosition({ lat: latitude, lng: longitude });
          setAccuracy(acc);
          sendLocation(latitude, longitude, acc);
        },
        () => {}, // silently fail interval updates
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 }
      );
    }, 30000);
  };

  // Stop tracking and check out
  const checkout = async () => {
    // Clean up Android bridge listener OR browser watch
    if (watchIdRef.current !== null) {
      if (typeof watchIdRef.current === 'function') {
        window.removeEventListener('crowdiq-gps', watchIdRef.current);
      } else {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    try {
      // Use the cached SHA-256 token (same one stored in DB)
      // Fallback: recompute it if not cached
      let token = anonTokenRef.current;
      if (!token) {
        token = await hashDeviceId(deviceId.current);
      }
      await removeLocation(token);
      // Clear cached token on checkout
      localStorage.removeItem('crowdiq_anon_token');
      anonTokenRef.current = null;
    } catch (e) {
      console.error('Checkout error:', e);
    }
    setStatus('checkedout');
    setPosition(null);
    setCurrentZone(null);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const s = {
    shell: {
      minHeight: '100vh', background: 'linear-gradient(135deg, #0F172A 0%, #1E293B 50%, #0F172A 100%)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '20px', fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif", color: 'white',
    },
    card: {
      background: 'rgba(255,255,255,0.06)', backdropFilter: 'blur(20px)',
      borderRadius: 24, border: '1px solid rgba(255,255,255,0.1)',
      padding: '32px 28px', maxWidth: 420, width: '100%',
    },
    logo: {
      display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center', marginBottom: 24,
    },
    logoIcon: {
      width: 36, height: 36, borderRadius: 10,
      background: 'linear-gradient(135deg, #6366F1, #8B5CF6)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    },
    btn: {
      width: '100%', padding: '14px', borderRadius: 14, border: 'none',
      fontSize: '0.95rem', fontWeight: 700, cursor: 'pointer',
      transition: 'all 0.2s',
    },
    zoneBadge: {
      padding: '16px 20px', borderRadius: 16, textAlign: 'center', marginBottom: 16,
    },
    stat: {
      display: 'flex', justifyContent: 'space-between', padding: '10px 0',
      borderBottom: '1px solid rgba(255,255,255,0.08)', fontSize: '0.82rem',
    },
  };

  return (
    <div style={s.shell}>
      {/* Door Staff Shortcut (Hi.Events Pattern) */}
      <div style={{ marginBottom: 16, width: '100%', maxWidth: 420, display: 'flex', justifyContent: 'flex-end' }}>
        <button
          onClick={() => navigate('/checkin')}
          style={{
            background: 'rgba(56, 189, 248, 0.15)',
            color: '#38BDF8',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            borderRadius: 99,
            padding: '6px 14px',
            fontSize: '0.74rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            backdropFilter: 'blur(8px)',
          }}
        >
          <QrCode size={13} />
          Door Staff? Open Check-in Desk
          <ArrowRight size={11} />
        </button>
      </div>

      <div style={s.card}>
        {/* Logo */}
        <div style={s.logo}>
          <div style={s.logoIcon}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="4" fill="white" opacity="0.9" />
              <circle cx="12" cy="12" r="7" stroke="white" strokeWidth="1.5" opacity="0.6" />
              <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="1" opacity="0.3" />
            </svg>
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.1rem' }}>Crowd<span style={{ color: '#818CF8' }}>IQ</span></div>
            <div style={{ fontSize: '0.65rem', opacity: 0.6 }}>Live Event Tracking</div>
          </div>
        </div>

        {/* Event Info */}
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: '1.2rem', fontWeight: 800 }}>{eventInfo.name}</div>
          <div style={{ fontSize: '0.78rem', opacity: 0.6, marginTop: 4 }}>{eventInfo.venue || 'Loading venue...'}</div>
        </div>

        {/* ── IDLE STATE ── */}
        {status === 'idle' && (
          <>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <div style={{ fontSize: '3rem', marginBottom: 12 }}>📍</div>
              <p style={{ fontSize: '0.85rem', opacity: 0.7, lineHeight: 1.6 }}>
                Check in to share your live location with the event organizer. This helps manage crowd density and keep everyone safe.
              </p>
            </div>

            {/* ── QR Upload Section ── */}
            <div style={{
              border: '1px solid rgba(99,102,241,0.3)',
              borderRadius: 16,
              padding: '18px 16px',
              marginBottom: 16,
              background: 'rgba(99,102,241,0.06)',
            }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: 10, color: '#A5B4FC', letterSpacing: '0.03em' }}>
                📷 Upload Event QR Code
              </div>
              <p style={{ fontSize: '0.75rem', opacity: 0.6, marginBottom: 12, lineHeight: 1.5 }}>
                Have an event ticket QR code? Upload it here to link your check-in to your registration.
              </p>

              {/* Hidden file input */}
              <input
                ref={qrInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setQrStatus('scanning');
                  setQrError('');
                  setQrValue('');
                  try {
                    const val = await decodeQRFromFile(file);
                    if (val) {
                      setQrValue(val);
                      setQrStatus('success');
                    } else {
                      setQrError('No QR code found in the image. Try a clearer photo.');
                      setQrStatus('error');
                    }
                } catch (_err) {
                    setQrError('Failed to read image. Please try again.');
                    setQrStatus('error');
                  }
                  e.target.value = '';
                }}
              />

              <button
                onClick={() => qrInputRef.current?.click()}
                disabled={qrStatus === 'scanning'}
                style={{
                  width: '100%', padding: '11px', borderRadius: 12,
                  border: '1.5px dashed rgba(99,102,241,0.5)',
                  background: 'rgba(99,102,241,0.1)', color: '#A5B4FC',
                  fontSize: '0.85rem', fontWeight: 700, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                }}
              >
                {qrStatus === 'scanning' ? '⏳ Scanning…' : '📁 Choose QR Image'}
              </button>

              {qrStatus === 'success' && qrValue && (
                <div style={{
                  marginTop: 10, padding: '10px 12px', borderRadius: 10,
                  background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)',
                }}>
                  <div style={{ fontSize: '0.72rem', color: '#34D399', fontWeight: 700, marginBottom: 4 }}>✅ QR Decoded</div>
                  <div style={{
                    fontFamily: 'monospace', fontSize: '0.75rem', color: '#A7F3D0',
                    wordBreak: 'break-all', lineHeight: 1.5,
                  }}>{qrValue}</div>
                </div>
              )}

              {qrStatus === 'error' && (
                <div style={{
                  marginTop: 10, padding: '10px 12px', borderRadius: 10,
                  background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)',
                  fontSize: '0.75rem', color: '#FCA5A5', lineHeight: 1.5,
                }}>{qrError}</div>
              )}
            </div>
            {/* ── End QR Upload ── */}

            <button
              onClick={startTracking}
              style={{ ...s.btn, background: 'linear-gradient(135deg, #6366F1, #8B5CF6)', color: 'white' }}
            >
              📍 Check In &amp; Start Tracking
            </button>
            <div style={{ textAlign: 'center', marginTop: 16, fontSize: '0.72rem', opacity: 0.5 }}>
              🔒 Your location is anonymous. We only track zone density, not your identity.
            </div>
          </>
        )}


        {/* ── REQUESTING PERMISSION ── */}
        {status === 'requesting' && (
          <div style={{ textAlign: 'center', padding: '30px 0' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: 12, animation: 'pulse 1.5s ease-in-out infinite' }}>📡</div>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Requesting GPS Access...</div>
            <div style={{ fontSize: '0.8rem', opacity: 0.6 }}>Please tap "Allow" when your browser asks for location permission.</div>
          </div>
        )}

        {/* ── TRACKING STATE ── */}
        {status === 'tracking' && (
          <>
            {/* Current Zone */}
            <div style={{
              ...s.zoneBadge,
              background: currentZone
                ? 'linear-gradient(135deg, rgba(16,185,129,0.2), rgba(16,185,129,0.05))'
                : 'linear-gradient(135deg, rgba(245,158,11,0.2), rgba(245,158,11,0.05))',
              border: `1px solid ${currentZone ? 'rgba(16,185,129,0.3)' : 'rgba(245,158,11,0.3)'}`,
            }}>
              <div style={{
                display: 'inline-block', width: 10, height: 10, borderRadius: '50%',
                background: currentZone ? '#10B981' : '#F59E0B', marginRight: 8,
                boxShadow: `0 0 10px ${currentZone ? '#10B981' : '#F59E0B'}`,
                animation: 'pulse 2s ease-in-out infinite',
              }} />
              <span style={{ fontWeight: 700, fontSize: '1rem' }}>
                {currentZone ? currentZone.name : 'Outside Venue Zones'}
              </span>
              <div style={{ fontSize: '0.72rem', opacity: 0.6, marginTop: 6 }}>
                {currentZone ? `You are inside the ${currentZone.name} zone` : 'Move closer to a venue zone to be detected'}
              </div>
            </div>

            {/* Stats */}
            <div style={{ marginBottom: 20 }}>
              <div style={s.stat}>
                <span style={{ opacity: 0.6 }}>GPS Accuracy</span>
                <span style={{ fontWeight: 600, color: accuracy && accuracy < 20 ? '#10B981' : '#F59E0B' }}>
                  ±{accuracy ? Math.round(accuracy) : '—'}m
                </span>
              </div>
              <div style={s.stat}>
                <span style={{ opacity: 0.6 }}>Latitude</span>
                <span style={{ fontWeight: 600, fontFamily: 'monospace', fontSize: '0.8rem' }}>
                  {position?.lat?.toFixed(6) || '—'}
                </span>
              </div>
              <div style={s.stat}>
                <span style={{ opacity: 0.6 }}>Longitude</span>
                <span style={{ fontWeight: 600, fontFamily: 'monospace', fontSize: '0.8rem' }}>
                  {position?.lng?.toFixed(6) || '—'}
                </span>
              </div>
              <div style={s.stat}>
                <span style={{ opacity: 0.6 }}>Updates Sent</span>
                <span style={{ fontWeight: 600 }}>{sendCount}</span>
              </div>
              <div style={{ ...s.stat, borderBottom: 'none' }}>
                <span style={{ opacity: 0.6 }}>Last Update</span>
                <span style={{ fontWeight: 600 }}>
                  {lastSent ? lastSent.toLocaleTimeString() : '—'}
                </span>
              </div>
            </div>

            {/* Live indicator */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              marginBottom: 20, padding: '10px', borderRadius: 12,
              background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.2)',
            }}>
              <div style={{
                width: 8, height: 8, borderRadius: '50%', background: '#10B981',
                animation: 'pulse 1.5s ease-in-out infinite',
              }} />
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#10B981' }}>
                Live — Sending location every 30 seconds
              </span>
            </div>

            <button
              onClick={checkout}
              style={{ ...s.btn, background: 'rgba(239,68,68,0.15)', color: '#EF4444', border: '1px solid rgba(239,68,68,0.3)' }}
            >
              ✕ Check Out &amp; Stop Tracking
            </button>
          </>
        )}

        {/* ── ERROR STATE ── */}
        {status === 'error' && (
          <>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <div style={{ fontSize: '3rem', marginBottom: 12 }}>⚠️</div>
              <div style={{
                padding: '12px 16px', borderRadius: 12,
                background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)',
                fontSize: '0.82rem', color: '#FCA5A5', lineHeight: 1.5,
              }}>
                {error}
              </div>
            </div>
            <button
              onClick={startTracking}
              style={{ ...s.btn, background: 'linear-gradient(135deg, #6366F1, #8B5CF6)', color: 'white' }}
            >
              🔄 Try Again
            </button>
          </>
        )}

        {/* ── CHECKED OUT STATE ── */}
        {status === 'checkedout' && (
          <>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <div style={{ fontSize: '3rem', marginBottom: 12 }}>👋</div>
              <div style={{ fontWeight: 700, fontSize: '1.1rem', marginBottom: 8 }}>Checked Out!</div>
              <p style={{ fontSize: '0.82rem', opacity: 0.6, lineHeight: 1.5 }}>
                Your location tracking has stopped. Your data has been removed. Thank you for attending!
              </p>
            </div>
            <button
              onClick={() => { setStatus('idle'); setSendCount(0); }}
              style={{ ...s.btn, background: 'rgba(255,255,255,0.1)', color: 'white', border: '1px solid rgba(255,255,255,0.2)' }}
            >
              ↩ Check In Again
            </button>
          </>
        )}
      </div>

      {/* Footer */}
      <div style={{ marginTop: 20, textAlign: 'center', fontSize: '0.7rem', opacity: 0.4 }}>
        Powered by CrowdIQ · Privacy-first crowd intelligence
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap');
      `}</style>
    </div>
  );
}
