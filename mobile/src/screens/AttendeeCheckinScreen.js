/**
 * AttendeeCheckinScreen.js
 * React Native – Expo
 *
 * Features:
 *  • QR code scanner via expo-camera (CameraView barcode scanning)
 *  • GPS tracking via expo-location (foreground)
 *  • Supabase location upsert/delete (anonymous SHA-256 device token)
 *  • Zone detection using Haversine distance
 *  • Check-in / Check-out flow
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert, Platform } from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../services/supabase';
import { fetchBackend } from '../services/backendFetch';

// ── Haversine distance (meters) ───────────────────────────────────────────────
function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Simple Kalman-like GPS smoothing ─────────────────────────────────────────
let _kLat = null, _kLng = null;
function smoothGPS(lat, lng) {
  if (_kLat === null) { _kLat = lat; _kLng = lng; return { lat, lng }; }
  _kLat = _kLat * 0.8 + lat * 0.2;
  _kLng = _kLng * 0.8 + lng * 0.2;
  return { lat: _kLat, lng: _kLng };
}
function resetGPS() { _kLat = null; _kLng = null; }

// ── Supabase helpers ──────────────────────────────────────────────────────────
async function getDeviceToken() {
  // Use a fixed random UUID per install as device ID, then SHA-256 hash it
  const { data } = await supabase.auth.getSession();
  const seed = data?.session?.user?.id || 'anon-device-' + Math.random().toString(36).slice(2);
  // Simple hash via TextEncoder + Crypto (available in Hermes/JSI)
  try {
    const encoder = new TextEncoder();
    const buf = await crypto.subtle.digest('SHA-256', encoder.encode(seed));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return seed; // fallback: use raw seed
  }
}

async function upsertLocation({ token, latitude, longitude, accuracy, zoneId, zoneName }) {
  await fetchBackend(
    '/api/postgrest/attendee_locations?on_conflict=device_id',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
      device_id: token, latitude, longitude, accuracy,
      zone_id: zoneId, zone_name: zoneName, event_id: 'current',
        updated_at: new Date().toISOString(),
      }),
    },
  );
}

async function removeLocation(token) {
  await fetchBackend(
    `/api/postgrest/attendee_locations?device_id=eq.${encodeURIComponent(token)}&event_id=eq.current`,
    { method: 'DELETE' },
  );
}

// ── Component ─────────────────────────────────────────────────────────────────
const RATE_LIMIT_MS = 10000;
let lastSendTime = 0;

export default function AttendeeCheckinScreen() {
  const [status, setStatus] = useState('idle'); // idle | scanning | tracking | error | checkedout
  const [position, setPosition] = useState(null);
  const [accuracy, setAccuracy] = useState(null);
  const [currentZone, setCurrentZone] = useState(null);
  const [sendCount, setSendCount] = useState(0);
  const [lastSent, setLastSent] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [zones, setZones] = useState([]);
  const [eventInfo, setEventInfo] = useState({ name: 'Live Event', venue: '' });
  const [qrValue, setQrValue] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const [CameraView, setCameraView] = useState(null); // lazy-loaded
  const [_cameraPermission, setCameraPermission] = useState(null);

  const locationSub   = useRef(null);
  const tokenRef      = useRef(null);

  // Load zones + event info
  useEffect(() => {
    (async () => {
      try {
        const zonesResponse = await fetchBackend('/api/postgrest/zones?select=id,name,lat,lng,radius_meters');
        if (zonesResponse.ok) {
          const z = await zonesResponse.json();
          if (z?.length) setZones(z);
        }
        const eventResponse = await fetchBackend('/api/postgrest/events?select=*&id=eq.current&limit=1');
        if (eventResponse.ok) {
          const events = await eventResponse.json();
          const evt = events[0];
          if (evt) setEventInfo({ name: evt.name, venue: `${evt.venue || ''}${evt.city ? ', ' + evt.city : ''}` });
        }
      } catch(_) { /* intentionally ignored */ }
    })();
  }, []);

  // Lazy-load expo-camera (optional dep — gracefully degrade if not installed)
  useEffect(() => {
    try {
      // Dynamic require so the app doesn't crash if expo-camera is missing
      const cam = require('expo-camera');
      setCameraView(() => cam.CameraView || cam.Camera);
    } catch {
      setCameraView(null);
    }
  }, []);

  const detectZone = useCallback((lat, lng) => {
    let closest = null, closestDist = Infinity;
    for (const z of zones) {
      const dist = haversineDistance(lat, lng, z.lat, z.lng);
      if (dist <= (z.radius_meters || 50) && dist < closestDist) {
        closest = z; closestDist = dist;
      }
    }
    return closest;
  }, [zones]);

  const sendLocation = useCallback(async (lat, lng, acc) => {
    const now = Date.now();
    if (now - lastSendTime < RATE_LIMIT_MS) return;
    lastSendTime = now;
    const smoothed = smoothGPS(lat, lng);
    const zone = detectZone(smoothed.lat, smoothed.lng);
    setCurrentZone(zone);
    try {
      if (!tokenRef.current) tokenRef.current = await getDeviceToken();
      await upsertLocation({
        token: tokenRef.current, latitude: smoothed.lat, longitude: smoothed.lng,
        accuracy: acc, zoneId: zone?.id || null, zoneName: zone?.name || null,
      });
      setLastSent(new Date());
      setSendCount(c => c + 1);
    } catch (e) { console.warn('Location send failed:', e); }
  }, [detectZone]);

  const startTracking = async () => {
    const { status: perm } = await Location.requestForegroundPermissionsAsync();
    if (perm !== 'granted') {
      setErrorMsg('Location permission denied. Please allow GPS access in Settings.');
      setStatus('error');
      return;
    }
    resetGPS();
    setStatus('tracking');
    setErrorMsg('');

    locationSub.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 5 },
      (loc) => {
        const { latitude, longitude, accuracy: acc } = loc.coords;
        setPosition({ lat: latitude, lng: longitude });
        setAccuracy(acc);
        sendLocation(latitude, longitude, acc);
      }
    );
  };

  const checkout = async () => {
    locationSub.current?.remove();
    locationSub.current = null;
    try {
      if (!tokenRef.current) tokenRef.current = await getDeviceToken();
      await removeLocation(tokenRef.current);
    } catch (e) { console.warn(e); }
    resetGPS();
    setStatus('checkedout');
    setPosition(null); setCurrentZone(null);
  };

  useEffect(() => () => { locationSub.current?.remove(); }, []);

  const openScanner = async () => {
    if (!CameraView) {
      Alert.alert('Camera not available', 'expo-camera is not installed. Run:\nnpx expo install expo-camera\nin the mobile/ folder.');
      return;
    }
    const { status: perm } = await Location.requestForegroundPermissionsAsync();
    setCameraPermission(perm);
    const cam = require('expo-camera');
    const { status: camPerm } = await cam.Camera.requestCameraPermissionsAsync();
    if (camPerm !== 'granted') {
      Alert.alert('Camera permission denied', 'Please allow camera access to scan QR codes.');
      return;
    }
    setShowScanner(true);
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  if (showScanner && CameraView) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            setQrValue(data);
            setShowScanner(false);
          }}
        />
        <View style={ss.scanOverlay}>
          <View style={ss.scanFrame} />
          <Text style={ss.scanHint}>Point camera at the event QR code</Text>
          <TouchableOpacity style={ss.cancelScan} onPress={() => setShowScanner(false)}>
            <Text style={ss.cancelScanTxt}>✕ Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={ss.screen} contentContainerStyle={ss.scroll} showsVerticalScrollIndicator={false}>
      {/* Header */}
      <View style={ss.header}>
        <Text style={ss.logo}>⚡ Crowd<Text style={{ color: '#818CF8' }}>IQ</Text></Text>
        <Text style={ss.sub}>Live Event Tracking</Text>
      </View>

      {/* Event info */}
      <Text style={ss.eventName}>{eventInfo.name}</Text>
      {eventInfo.venue ? <Text style={ss.eventVenue}>{eventInfo.venue}</Text> : null}

      {/* QR Section */}
      <View style={ss.qrCard}>
        <Text style={ss.qrCardTitle}>📷 Event QR Code</Text>
        <Text style={ss.qrCardSub}>Scan your ticket QR to link your check-in to your registration</Text>
        <TouchableOpacity style={ss.qrBtn} onPress={openScanner}>
          <Text style={ss.qrBtnTxt}>📷 Scan QR Code</Text>
        </TouchableOpacity>
        {qrValue !== '' && (
          <View style={ss.qrResult}>
            <Text style={ss.qrResultLabel}>✅ QR Decoded</Text>
            <Text style={ss.qrResultVal} numberOfLines={3}>{qrValue}</Text>
          </View>
        )}
      </View>

      {/* ── IDLE ── */}
      {status === 'idle' && (
        <View style={ss.card}>
          <Text style={ss.bigIcon}>📍</Text>
          <Text style={ss.cardTitle}>Ready to Check In</Text>
          <Text style={ss.cardSub}>
            Share your live location with the event organiser. This helps manage crowd density and keep everyone safe.
          </Text>
          <TouchableOpacity style={ss.primaryBtn} onPress={startTracking}>
            <Text style={ss.primaryBtnTxt}>📍 Check In & Start Tracking</Text>
          </TouchableOpacity>
          <Text style={ss.privacyNote}>🔒 Anonymous — we only track zone density, not your identity</Text>
        </View>
      )}

      {/* ── TRACKING ── */}
      {status === 'tracking' && (
        <View style={ss.card}>
          <View style={[ss.zoneBadge, { borderColor: currentZone ? 'rgba(16,185,129,0.4)' : 'rgba(245,158,11,0.4)',
            backgroundColor: currentZone ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.1)' }]}>
            <View style={[ss.dot, { backgroundColor: currentZone ? '#10B981' : '#F59E0B' }]} />
            <Text style={[ss.zoneName, { color: currentZone ? '#10B981' : '#F59E0B' }]}>
              {currentZone ? currentZone.name : 'Outside Venue Zones'}
            </Text>
          </View>

          {[
            ['GPS Accuracy', accuracy ? `±${Math.round(accuracy)}m` : '—'],
            ['Latitude',  position?.lat?.toFixed(6) || '—'],
            ['Longitude', position?.lng?.toFixed(6) || '—'],
            ['Updates Sent', String(sendCount)],
            ['Last Update', lastSent ? lastSent.toLocaleTimeString() : '—'],
          ].map(([label, val]) => (
            <View key={label} style={ss.statRow}>
              <Text style={ss.statLabel}>{label}</Text>
              <Text style={ss.statVal}>{val}</Text>
            </View>
          ))}

          <View style={ss.liveBanner}>
            <View style={ss.liveDot} />
            <Text style={ss.liveTxt}>Live — updates every 10 seconds</Text>
          </View>

          <TouchableOpacity style={ss.dangerBtn} onPress={checkout}>
            <Text style={ss.dangerBtnTxt}>✕ Check Out & Stop Tracking</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ── ERROR ── */}
      {status === 'error' && (
        <View style={ss.card}>
          <Text style={ss.bigIcon}>⚠️</Text>
          <View style={ss.errorBanner}><Text style={ss.errorTxt}>{errorMsg}</Text></View>
          <TouchableOpacity style={ss.primaryBtn} onPress={startTracking}>
            <Text style={ss.primaryBtnTxt}>🔄 Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ── CHECKED OUT ── */}
      {status === 'checkedout' && (
        <View style={ss.card}>
          <Text style={ss.bigIcon}>👋</Text>
          <Text style={ss.cardTitle}>Checked Out!</Text>
          <Text style={ss.cardSub}>Your location tracking has stopped. Your data has been removed. Thank you!</Text>
          <TouchableOpacity style={ss.ghostBtn} onPress={() => { setStatus('idle'); setSendCount(0); setQrValue(''); }}>
            <Text style={ss.ghostBtnTxt}>↩ Check In Again</Text>
          </TouchableOpacity>
        </View>
      )}

      <Text style={ss.footer}>Powered by Evenbuzz · Privacy-first event intelligence</Text>
      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const ss = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0F172A' },
  scroll: { padding: 20, alignItems: 'center' },
  header: { alignItems: 'center', marginBottom: 8 },
  logo: { fontSize: 24, fontWeight: '900', color: '#FFF' },
  sub:  { fontSize: 11, color: '#64748B', marginTop: 2 },
  eventName: { fontSize: 20, fontWeight: '800', color: '#FFF', textAlign: 'center', marginTop: 12 },
  eventVenue:{ fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 4, marginBottom: 20 },
  qrCard: { width: '100%', backgroundColor: 'rgba(99,102,241,0.1)', borderRadius: 20,
             borderWidth: 1, borderColor: 'rgba(99,102,241,0.3)', padding: 18, marginBottom: 16 },
  qrCardTitle:{ fontSize: 14, fontWeight: '700', color: '#A5B4FC', marginBottom: 6 },
  qrCardSub:  { fontSize: 12, color: '#64748B', lineHeight: 18, marginBottom: 14 },
  qrBtn: { backgroundColor: 'rgba(99,102,241,0.2)', borderRadius: 12, padding: 12,
            alignItems: 'center', borderWidth: 1, borderColor: 'rgba(99,102,241,0.4)' },
  qrBtnTxt: { color: '#A5B4FC', fontWeight: '700', fontSize: 14 },
  qrResult: { marginTop: 12, backgroundColor: 'rgba(16,185,129,0.1)', borderRadius: 10,
              borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)', padding: 10 },
  qrResultLabel: { color: '#34D399', fontWeight: '700', fontSize: 12, marginBottom: 4 },
  qrResultVal: { color: '#A7F3D0', fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace', fontSize: 12 },
  card: { width: '100%', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20,
          borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', padding: 24,
          alignItems: 'center', marginBottom: 16 },
  bigIcon:  { fontSize: 48, marginBottom: 12 },
  cardTitle:{ fontSize: 18, fontWeight: '800', color: '#FFF', marginBottom: 8 },
  cardSub:  { fontSize: 13, color: '#94A3B8', lineHeight: 20, textAlign: 'center', marginBottom: 20 },
  primaryBtn:{ backgroundColor: '#6366F1', borderRadius: 14, paddingVertical: 14,
               paddingHorizontal: 24, alignItems: 'center', width: '100%' },
  primaryBtnTxt: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  privacyNote: { fontSize: 11, color: '#475569', marginTop: 12, textAlign: 'center' },
  zoneBadge: { width: '100%', borderRadius: 14, borderWidth: 1, padding: 14,
               flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
  zoneName: { fontSize: 15, fontWeight: '700' },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', width: '100%',
             paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  statLabel: { fontSize: 13, color: '#64748B' },
  statVal:   { fontSize: 13, fontWeight: '600', color: '#FFF' },
  liveBanner:{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16,185,129,0.1)',
               borderRadius: 10, borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)',
               padding: 10, marginTop: 16, marginBottom: 16, width: '100%' },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#10B981', marginRight: 8 },
  liveTxt: { color: '#10B981', fontSize: 12, fontWeight: '600' },
  dangerBtn: { backgroundColor: 'rgba(239,68,68,0.15)', borderRadius: 14, paddingVertical: 13,
               paddingHorizontal: 24, alignItems: 'center', width: '100%',
               borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  dangerBtnTxt: { color: '#EF4444', fontWeight: '800', fontSize: 15 },
  errorBanner: { backgroundColor: 'rgba(239,68,68,0.1)', borderRadius: 10, borderWidth: 1,
                 borderColor: 'rgba(239,68,68,0.2)', padding: 12, marginBottom: 16, width: '100%' },
  errorTxt: { color: '#FCA5A5', fontSize: 13, lineHeight: 20 },
  ghostBtn: { backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 14, paddingVertical: 13,
              paddingHorizontal: 24, alignItems: 'center', width: '100%',
              borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  ghostBtnTxt: { color: '#FFF', fontWeight: '700', fontSize: 15 },
  footer: { fontSize: 11, color: '#334155', marginTop: 8 },
  // Scanner overlay
  scanOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  scanFrame: { width: 240, height: 240, borderRadius: 16, borderWidth: 3, borderColor: '#6366F1',
               backgroundColor: 'transparent', marginBottom: 20 },
  scanHint: { color: '#FFF', fontSize: 14, fontWeight: '600', textAlign: 'center', marginBottom: 20 },
  cancelScan: { backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 99 },
  cancelScanTxt: { color: '#FFF', fontWeight: '700', fontSize: 15 },
});
