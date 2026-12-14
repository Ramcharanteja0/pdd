import { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, Switch, StyleSheet } from 'react-native';
import { fetchEventInfo, saveEventInfo } from '../services/dataService';
import { getPreference, savePreference } from '../services/eventOpsService';
import { fetchBackend } from '../services/backendFetch';
import { scanMobileLocalImportCandidates, confirmAndImportMobileLocalRecords } from '../services/localImportService';
import { supabase } from '../services/supabase';
import { ScreenHeader, Card, SectionTitle, FormField, OpsInput, PrimaryButton, SegmentedControl, Divider } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const ROLES = ['Event Organizer', 'Operations Manager', 'Safety Lead', 'Finance Manager', 'Admin'];
const CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'AED'];

export default function SettingsScreen({ onLogout }) {
  const [profile, setProfile] = useState({ name: '', email: '', organization: '', role: 'Event Organizer', phone: '' });
  const [event, setEvent] = useState({ name: '', venue: '', city: '', currency: 'INR', tax_rate: '18', capacity: '5000', target_margin: '30' });
  const [safety, setSafety] = useState({ warning: 55, critical: 80, sound: true, push: true, logs: true });
  const [loaded, setLoaded] = useState(false);
  const [localScan, setLocalScan] = useState({ totalCount: 0, countsByType: {}, skippedSeededCount: 0, alreadyImportedCount: 0 });
  const [importingLocal, setImportingLocal] = useState(false);

  const refreshLocalScan = async () => {
    const scan = await scanMobileLocalImportCandidates();
    setLocalScan(scan);
    return scan;
  };

  useEffect(() => {
    if (loaded) return;
    (async () => {
      try {
        const [evt, { data: { user }, error }, savedSafety] = await Promise.all([
          fetchEventInfo(),
          supabase.auth.getUser(),
          getPreference('safety_settings', null),
        ]);
        if (error) throw error;
        const meta = user?.user_metadata || {};
        setProfile({ name: meta.name || '', email: user?.email || '', organization: meta.org || '', role: meta.role || 'Event Organizer', phone: meta.phone || '' });
        if (evt) setEvent({
          name: evt.name || '', venue: evt.venue || '', city: evt.city || '',
          currency: evt.currency || 'INR', tax_rate: String(evt.tax_rate ?? 18),
          capacity: String(evt.total_capacity ?? evt.capacity ?? 5000), target_margin: String(evt.target_margin ?? 30),
        });
        if (savedSafety) setSafety((current) => ({ ...current, ...savedSafety }));
        await refreshLocalScan();
        setLoaded(true);
      } catch (loadError) {
        Alert.alert('Settings load failed', loadError.message);
        setLoaded(true);
      }
    })();
  }, [loaded]);

  const save = async () => {
    try {
      await saveEventInfo({
        name: event.name, venue: event.venue, city: event.city,
        currency: event.currency, tax_rate: Number(event.tax_rate) || 0,
        total_capacity: Number(event.capacity) || 0, target_margin: Number(event.target_margin) || 0,
      });
      const { error } = await supabase.auth.updateUser({ data: { name: profile.name, org: profile.organization, role: profile.role, phone: profile.phone } });
      if (error) throw error;
      await savePreference('safety_settings', safety);
      Alert.alert('Settings Saved', 'Profile and event defaults have been updated.');
    } catch (error) {
      Alert.alert('Save failed', error.message);
    }
  };

  const exportBackup = async () => {
    try {
      let serverExport = null;
      const resp = await fetchBackend('/api/account/export');
      if (resp.ok) serverExport = await resp.json();
      const payload = { profile, event, safety, serverExport, exportedAt: new Date().toISOString() };
      Alert.alert('Account & Ops Export', JSON.stringify(payload, null, 2).slice(0, 600));
    } catch (err) {
      const payload = { profile, event, safety, exportedAt: new Date().toISOString(), exportNote: err.message };
      Alert.alert('Export Local Operations Backup', JSON.stringify(payload, null, 2).slice(0, 600));
    }
  };

  const importLocalData = async () => {
    const scan = await refreshLocalScan();
    if (scan.totalCount === 0) {
      Alert.alert('Local Import', 'No unimported local user records found.');
      return;
    }
    const breakdown = Object.entries(scan.countsByType).map(([k, v]) => `${k}: ${v}`).join(', ');
    Alert.alert(
      'Import Local Records',
      `Import ${scan.totalCount} user record(s) (${breakdown}) to your organization? Seeded defaults are excluded.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Import',
          onPress: async () => {
            setImportingLocal(true);
            try {
              const result = await confirmAndImportMobileLocalRecords();
              await refreshLocalScan();
              Alert.alert('Import Complete', `Imported ${result.imported || 0}, skipped ${result.duplicates || 0} duplicate(s).`);
            } catch (err) {
              Alert.alert('Import Failed', err.message);
            } finally {
              setImportingLocal(false);
            }
          },
        },
      ],
    );
  };

  const confirmDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Permanently delete your account? Sole owners of multi-member organizations must transfer ownership first.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: async () => {
            try {
              const resp = await fetchBackend('/api/account', { method: 'DELETE' });
              const body = await resp.json().catch(() => ({}));
              if (!resp.ok) throw new Error(body?.detail || `HTTP ${resp.status}`);
              onLogout?.();
            } catch (err) {
              Alert.alert('Deletion Blocked', err.message);
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView style={styles.container}>
      <ScreenHeader title="Settings" subtitle="Profile, event defaults and safety thresholds" />

      <SectionTitle>👤 User Profile & Role</SectionTitle>
      <Card>
        <FormField label="Name"><OpsInput value={profile.name} onChangeText={(t) => setProfile({ ...profile, name: t })} /></FormField>
        <FormField label="Email"><OpsInput value={profile.email} onChangeText={(t) => setProfile({ ...profile, email: t })} keyboardType="email-address" editable={false} /></FormField>
        <FormField label="Organization"><OpsInput value={profile.organization} onChangeText={(t) => setProfile({ ...profile, organization: t })} /></FormField>
        <FormField label="Role"><SegmentedControl options={ROLES} value={profile.role} onChange={(role) => setProfile({ ...profile, role })} /></FormField>
        <FormField label="Phone"><OpsInput value={profile.phone} onChangeText={(t) => setProfile({ ...profile, phone: t })} keyboardType="phone-pad" /></FormField>
      </Card>

      <SectionTitle>⚙️ Event & Operational Defaults</SectionTitle>
      <Card>
        <FormField label="Event Name"><OpsInput value={event.name} onChangeText={(t) => setEvent({ ...event, name: t })} /></FormField>
        <View style={styles.twoCol}>
          <FormField label="Venue"><OpsInput value={event.venue} onChangeText={(t) => setEvent({ ...event, venue: t })} /></FormField>
          <FormField label="City"><OpsInput value={event.city} onChangeText={(t) => setEvent({ ...event, city: t })} /></FormField>
        </View>
        <FormField label="Currency"><SegmentedControl options={CURRENCIES} value={event.currency} onChange={(currency) => setEvent({ ...event, currency })} /></FormField>
        <View style={styles.twoCol}>
          <FormField label="Tax Rate %"><OpsInput value={event.tax_rate} onChangeText={(t) => setEvent({ ...event, tax_rate: t })} keyboardType="numeric" /></FormField>
          <FormField label="Capacity"><OpsInput value={event.capacity} onChangeText={(t) => setEvent({ ...event, capacity: t })} keyboardType="numeric" /></FormField>
        </View>
        <FormField label="Target Margin %"><OpsInput value={event.target_margin} onChangeText={(t) => setEvent({ ...event, target_margin: t })} keyboardType="numeric" /></FormField>
      </Card>

      <SectionTitle>🛡️ Safety & Alert Thresholds</SectionTitle>
      <Card>
        <View style={styles.thresholdRow}><Text style={styles.label}>Warning Density</Text><Text style={styles.value}>{safety.warning}%</Text></View>
        <SegmentedControl options={[40, 50, 55, 60, 70]} value={String(safety.warning)} onChange={(v) => setSafety({ ...safety, warning: Number(v) })} />
        <View style={styles.thresholdRow}><Text style={styles.label}>Critical Density</Text><Text style={styles.value}>{safety.critical}%</Text></View>
        <SegmentedControl options={[70, 75, 80, 85, 90]} value={String(safety.critical)} onChange={(v) => setSafety({ ...safety, critical: Number(v) })} />
        <Divider />
        {[
          { key: 'sound', label: 'Audio Sound FX' },
          { key: 'push', label: 'Push to Staff Mobile' },
          { key: 'logs', label: 'Auto-generate Incident Logs' },
        ].map((t) => (
          <View key={t.key} style={styles.toggleRow}>
            <Text style={styles.label}>{t.label}</Text>
            <Switch value={safety[t.key]} onValueChange={(v) => setSafety({ ...safety, [t.key]: v })} trackColor={{ false: '#E2E8F0', true: '#4F46E5' }} thumbColor="#FFFFFF" />
          </View>
        ))}
      </Card>

      <PrimaryButton title="Save Changes" onPress={save} />

      <SectionTitle>🧰 Itinerary & Data Tools</SectionTitle>
      <Card>
        <TouchableOpacity style={styles.toolBtn} onPress={() => Alert.alert('Restore Schedule', 'Production schedule has been restored to defaults.', [{ text: 'OK' }])}>
          <Text style={styles.toolText}>↺ Restore Default Production Schedule</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.toolBtn} onPress={importLocalData} disabled={importingLocal}>
          <Text style={styles.toolText}>
            ⬆ {importingLocal ? 'Importing Local Records...' : `Import Local Records (${localScan.totalCount} pending)`}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.toolBtn} onPress={exportBackup}>
          <Text style={styles.toolText}>⬇ Export Account &amp; Local Backup</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.toolBtn} onPress={confirmDeleteAccount}>
          <Text style={[styles.toolText, { color: '#B91C1C' }]}>🗑 Delete Account</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.toolBtn, styles.logoutBtn]} onPress={onLogout}>
          <Text style={[styles.toolText, { color: '#DC2626' }]}>➜ Sign Out</Text>
        </TouchableOpacity>
      </Card>
      <View style={{ height: scaleSize(24) }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  twoCol: { flexDirection: 'row' },
  thresholdRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: scaleSize(6) },
  label: { fontSize: scaleFont(13), fontWeight: '700', color: '#334155' },
  value: { fontSize: scaleFont(16), fontWeight: '900', color: '#4F46E5' },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: scaleSize(6) },
  toolBtn: { paddingVertical: scaleSize(12), borderBottomWidth: scaleSize(1), borderBottomColor: '#F1F5F9' },
  toolText: { fontSize: scaleFont(13), fontWeight: '700', color: '#4F46E5' },
  logoutBtn: { borderBottomWidth: 0 },
});
