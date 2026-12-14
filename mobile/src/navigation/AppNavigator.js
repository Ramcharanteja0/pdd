import { useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, SafeAreaView,
  Platform, Modal, FlatList, Animated,
} from 'react-native';

import DashboardScreen from '../screens/DashboardScreen';
import QuotationsScreen from '../screens/QuotationsScreen';
import CheckinDeskScreen from '../screens/CheckinDeskScreen';
import SocialBuzzScreen from '../screens/SocialBuzzScreen';
import ReportBuilderScreen from '../screens/ReportBuilderScreen';
import PortfolioScreen from '../screens/PortfolioScreen';
import GalleryScreen from '../screens/GalleryScreen';
import TaskBoardScreen from '../screens/TaskBoardScreen';
import AttendeeCheckinScreen from '../screens/AttendeeCheckinScreen';
import SettingsScreen from '../screens/SettingsScreen';
import AICopilotScreen from '../screens/AICopilotScreen';

const PRIMARY_TABS = [
  { id: 'Dashboard',   label: 'Dashboard',   icon: '📊' },
  { id: 'Quotations',  label: 'Quotation',   icon: '📄' },
  { id: 'Checkin',     label: 'Check-in',    icon: '🎫' },
  { id: 'Social',      label: 'Social Buzz', icon: '📣' },
  { id: 'Report',      label: 'Report',      icon: '📑' },
];

const MORE_TABS = [
  { id: 'Portfolio',  label: 'Portfolio',    icon: '📚' },
  { id: 'Gallery',    label: 'Media Gallery', icon: '🖼️' },
  { id: 'Tasks',      label: 'Task Board', icon: '✅' },
  { id: 'Attendee',   label: 'Self Check-in', icon: '📍' },
  { id: 'AI',         label: 'AI Copilot',   icon: '🤖' },
  { id: 'Settings',   label: 'Settings',     icon: '⚙️' },
];

const ALL_TABS = [...PRIMARY_TABS, ...MORE_TABS];
const tabMeta = (id) => ALL_TABS.find((t) => t.id === id) || PRIMARY_TABS[0];

export default function AppNavigator({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('Dashboard');
  const [showMore, setShowMore] = useState(false);
  const slideAnim = useRef(new Animated.Value(300));
  const [visitedTabs, setVisitedTabs] = useState(new Set(['Dashboard']));

  const switchTo = (id) => {
    setVisitedTabs((prev) => new Set([...prev, id]));
    setActiveTab(id);
  };

  const openMore = () => {
    setShowMore(true);
    Animated.spring(slideAnim.current, { toValue: 0, useNativeDriver: true, tension: 80, friction: 10 }).start();
  };

  const closeMore = () => {
    Animated.timing(slideAnim.current, { toValue: 300, duration: 200, useNativeDriver: true }).start(() => setShowMore(false));
  };

  const goTo = (id) => {
    switchTo(id);
    closeMore();
  };

  const renderScreen = (id) => {
    switch (id) {
      case 'Dashboard':  return <DashboardScreen />;
      case 'Quotations': return <QuotationsScreen />;
      case 'Checkin':    return <CheckinDeskScreen />;
      case 'Social':     return <SocialBuzzScreen />;
      case 'Report':     return <ReportBuilderScreen />;
      case 'Portfolio':  return <PortfolioScreen />;
      case 'Gallery':    return <GalleryScreen />;
      case 'Tasks':      return <TaskBoardScreen user={user} />;
      case 'Attendee':   return <AttendeeCheckinScreen />;
      case 'AI':         return <AICopilotScreen />;
      case 'Settings':   return <SettingsScreen onLogout={onLogout} />;
      default:           return <DashboardScreen />;
    }
  };

  const allTabIds = ALL_TABS.map((t) => t.id);
  const current = tabMeta(activeTab);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topbar}>
        <View style={styles.brandRow}>
          <View style={styles.logoBadge}><Text style={styles.logoSymbol}>⚡</Text></View>
          <Text style={styles.brandText}>Even<Text style={{ color: '#818CF8' }}>buzz</Text></Text>
        </View>
        <View style={styles.topbarRight}>
          <View style={styles.tabBadge}>
            <Text style={styles.tabBadgeText}>{current.icon} {current.label}</Text>
          </View>
          <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
            <Text style={styles.logoutText}>Sign Out ➔</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.screenContainer}>
        {allTabIds.filter((id) => visitedTabs.has(id)).map((id) => (
          <View key={id} style={[styles.screenSlot, activeTab !== id && styles.hidden]}>
            {renderScreen(id)}
          </View>
        ))}
      </View>

      {activeTab !== 'AI' && (
        <TouchableOpacity style={styles.copilotFab} onPress={() => switchTo('AI')} activeOpacity={0.8}>
          <Text style={styles.copilotFabText}>🤖</Text>
        </TouchableOpacity>
      )}

      <View style={styles.tabbar}>
        {PRIMARY_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <TouchableOpacity key={tab.id} style={styles.tabItem} onPress={() => switchTo(tab.id)} activeOpacity={0.7}>
              <Text style={[styles.tabIcon, isActive && styles.activeTabIcon]}>{tab.icon}</Text>
              <Text style={[styles.tabLabel, isActive && styles.activeTabLabel]}>{tab.label}</Text>
              {isActive && <View style={styles.tabIndicator} />}
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity style={styles.tabItem} onPress={openMore} activeOpacity={0.7}>
          <Text style={[styles.tabIcon, MORE_TABS.some((t) => t.id === activeTab) && styles.activeTabIcon]}>
            {MORE_TABS.find((t) => t.id === activeTab)?.icon || '☰'}
          </Text>
          <Text style={[styles.tabLabel, MORE_TABS.some((t) => t.id === activeTab) && styles.activeTabLabel]}>More</Text>
          {MORE_TABS.some((t) => t.id === activeTab) && <View style={styles.tabIndicator} />}
        </TouchableOpacity>
      </View>

      <Modal visible={showMore} transparent animationType="none" onRequestClose={closeMore}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={closeMore} />
        <Animated.View style={[styles.moreSheet, { transform: [{ translateY: slideAnim.current }] }]}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>More Screens</Text>
          <FlatList
            data={MORE_TABS}
            keyExtractor={(t) => t.id}
            renderItem={({ item }) => {
              const isActive = activeTab === item.id;
              return (
                <TouchableOpacity style={[styles.moreItem, isActive && styles.moreItemActive]} onPress={() => goTo(item.id)}>
                  <Text style={styles.moreIcon}>{item.icon}</Text>
                  <Text style={[styles.moreLabel, isActive && styles.moreLabelActive]}>{item.label}</Text>
                  {isActive && <Text style={styles.moreCheck}>✓</Text>}
                </TouchableOpacity>
              );
            }}
          />
        </Animated.View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A' },
  topbar: {
    height: 56, backgroundColor: '#0F172A', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoBadge: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center' },
  logoSymbol: { fontSize: 16 },
  brandText: { fontSize: 18, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.3 },
  topbarRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tabBadge: { backgroundColor: 'rgba(99,102,241,0.2)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  tabBadgeText: { color: '#818CF8', fontSize: 11, fontWeight: '700' },
  logoutBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.15)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)' },
  logoutText: { color: '#F87171', fontSize: 12, fontWeight: '700' },
  screenContainer: { flex: 1, backgroundColor: '#F8FAFC' },
  screenSlot: { ...StyleSheet.absoluteFillObject },
  hidden: { display: 'none' },
  copilotFab: { position: 'absolute', right: 16, bottom: Platform.OS === 'ios' ? 88 : 76, width: 48, height: 48, borderRadius: 24, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center', elevation: 8, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8 },
  copilotFabText: { fontSize: 22 },
  tabbar: {
    height: Platform.OS === 'ios' ? 72 : 62, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0',
    flexDirection: 'row', alignItems: 'center', paddingBottom: Platform.OS === 'ios' ? 14 : 6, paddingTop: 6, paddingHorizontal: 4,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 2, position: 'relative' },
  tabIcon: { fontSize: 19, opacity: 0.45, marginBottom: 2 },
  activeTabIcon: { opacity: 1 },
  tabLabel: { fontSize: 10, fontWeight: '600', color: '#94A3B8' },
  activeTabLabel: { color: '#4F46E5', fontWeight: '800' },
  tabIndicator: { position: 'absolute', bottom: -6, width: 20, height: 3, backgroundColor: '#4F46E5', borderRadius: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  moreSheet: {
    backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16, paddingTop: 12, shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.12, shadowRadius: 16, elevation: 24,
  },
  sheetHandle: { width: 40, height: 4, backgroundColor: '#E2E8F0', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginBottom: 12 },
  moreItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderRadius: 12, paddingHorizontal: 12, marginBottom: 4 },
  moreItemActive: { backgroundColor: '#EEF2FF' },
  moreIcon: { fontSize: 22, marginRight: 14 },
  moreLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: '#334155' },
  moreLabelActive: { color: '#4F46E5', fontWeight: '800' },
  moreCheck: { color: '#4F46E5', fontSize: 16, fontWeight: '900' },
});
