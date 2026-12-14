import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, View, StyleSheet } from 'react-native';
import { createTask, deleteTask, fetchTasks, updateTask } from '../services/taskService';
import { getSupabaseConnectionMode } from '../services/supabase';
import { Card, EmptyState, FormField, ModalCard, OpsInput, Pill, PrimaryButton, ScreenHeader, SectionTitle, SegmentedControl, GhostButton } from '../components/EventOpsUI';
import { scaleFont, scaleSize } from '../utils/responsive';

const STATUSES = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
];
const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'mine', label: 'My tasks' },
  { value: 'today', label: 'Due today' },
  { value: 'blocked', label: 'Blocked' },
];
const PRIORITIES = ['low', 'normal', 'high'];
const EMPTY_FORM = {
  title: '',
  details: '',
  assignee_email: '',
  due_at: '',
  priority: 'normal',
  status: 'todo',
  handoff_note: '',
};

function toLocalDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function prepareTask(form) {
  const title = form.title.trim();
  if (!title) throw new Error('Enter a task title.');
  if (title.length > 160) throw new Error('Task titles must be 160 characters or fewer.');
  const assigneeEmail = form.assignee_email.trim().toLowerCase();
  if (assigneeEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(assigneeEmail)) {
    throw new Error('Enter a valid assignee email address.');
  }
  const dueAt = form.due_at ? new Date(form.due_at) : null;
  if (dueAt && Number.isNaN(dueAt.getTime())) throw new Error('Enter a valid due date and time.');
  return {
    title,
    details: form.details.trim(),
    assignee_email: assigneeEmail || null,
    due_at: dueAt ? dueAt.toISOString() : null,
    priority: form.priority,
    status: form.status,
    handoff_note: form.handoff_note.trim(),
  };
}

function isDueToday(task) {
  if (!task.due_at) return false;
  const due = new Date(task.due_at);
  const today = new Date();
  return due.getFullYear() === today.getFullYear()
    && due.getMonth() === today.getMonth()
    && due.getDate() === today.getDate();
}

export default function TaskBoardScreen({ user }) {
  const [tasks, setTasks] = useState([]);
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dataMode, setDataMode] = useState(getSupabaseConnectionMode());

  const load = useCallback(async () => {
    setError('');
    try {
      setTasks(await fetchTasks());
      setDataMode(getSupabaseConnectionMode());
    } catch (loadError) {
      console.error('Task board could not be loaded:', loadError);
      setError('Tasks could not be loaded. Check your connection and try again.');
      setDataMode(getSupabaseConnectionMode());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filteredTasks = useMemo(() => tasks.filter((task) => {
    if (filter === 'mine') {
      return task.created_by === user?.id
        || task.assignee_email?.toLowerCase() === user?.email?.toLowerCase();
    }
    if (filter === 'today') return isDueToday(task) && task.status !== 'done';
    if (filter === 'blocked') return task.status === 'blocked';
    return true;
  }).sort((a, b) => {
    if (!a.due_at) return b.due_at ? 1 : 0;
    if (!b.due_at) return -1;
    return new Date(a.due_at) - new Date(b.due_at);
  }), [filter, tasks, user?.email, user?.id]);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const taskData = prepareTask(form);
      if (editingId) {
        const saved = await updateTask(editingId, taskData);
        setTasks((current) => current.map((task) => (task.id === saved.id ? saved : task)));
      } else {
        const saved = await createTask(taskData, user?.id);
        setTasks((current) => [saved, ...current]);
      }
      resetForm();
    } catch (saveError) {
      console.error('Task could not be saved:', saveError);
      setError(saveError.message || 'Task could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const startEditing = (task) => {
    setEditingId(task.id);
    setForm({
      title: task.title || '',
      details: task.details || '',
      assignee_email: task.assignee_email || '',
      due_at: toLocalDateTime(task.due_at),
      priority: task.priority || 'normal',
      status: task.status || 'todo',
      handoff_note: task.handoff_note || '',
    });
    setShowForm(true);
  };

  const changeStatus = async (task, status) => {
    setError('');
    try {
      const saved = await updateTask(task.id, { status });
      setTasks((current) => current.map((item) => (item.id === saved.id ? saved : item)));
    } catch (updateError) {
      console.error('Task status could not be updated:', updateError);
      setError('Task status was not updated. Please retry.');
    }
  };

  const confirmDelete = (task) => {
    Alert.alert('Delete task?', task.title, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTask(task.id);
            setTasks((current) => current.filter((item) => item.id !== task.id));
          } catch (deleteError) {
            console.error('Task could not be deleted:', deleteError);
            setError('Task could not be deleted. Check your access and retry.');
          }
        },
      },
    ]);
  };

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <ScreenHeader title="Task Board" subtitle="Assign work, track deadlines, and hand off updates." />
      {dataMode === 'demo' && (
        <Card style={styles.demoCard}>
          <Text style={styles.demoText}>Demo tasks are stored locally on this device and are not shared.</Text>
        </Card>
      )}
      {dataMode === 'offline' && (
        <Card style={styles.errorCard}>
          <Text style={styles.errorText}>The database is unavailable. Tasks cannot be confirmed or shared.</Text>
        </Card>
      )}
      {error ? (
        <Card style={styles.errorCard}><Text style={styles.errorText}>{error}</Text></Card>
      ) : null}

      <PrimaryButton title="+ New Task" onPress={() => { resetForm(); setShowForm(true); }} />
      <SectionTitle>Task filters</SectionTitle>
      <SegmentedControl options={FILTERS} value={filter} onChange={setFilter} />

      {loading ? (
        <Card style={styles.loading}><ActivityIndicator color="#4F46E5" /><Text style={styles.muted}>Loading tasks…</Text></Card>
      ) : filteredTasks.length ? filteredTasks.map((task) => {
        const overdue = task.due_at && new Date(task.due_at) < new Date() && task.status !== 'done';
        const priorityTone = task.priority === 'high' ? 'red' : task.priority === 'low' ? 'slate' : 'blue';
        return (
          <Card key={task.id}>
            <View style={styles.taskHeader}>
              <Text style={styles.taskTitle}>{task.title}</Text>
              <Pill label={task.priority || 'normal'} tone={priorityTone} />
            </View>
            {task.details ? <Text style={styles.details}>{task.details}</Text> : null}
            <Text style={[styles.meta, overdue && styles.overdue]}>
              {task.assignee_email || 'Unassigned'}
              {task.due_at ? ` · ${new Date(task.due_at).toLocaleString()}${overdue ? ' · overdue' : ''}` : ''}
            </Text>
            {task.handoff_note ? <Text style={styles.note}>Handoff: {task.handoff_note}</Text> : null}
            <SectionTitle>Status</SectionTitle>
            <SegmentedControl options={STATUSES} value={task.status} onChange={(status) => changeStatus(task, status)} />
            <View style={styles.actions}>
              <GhostButton title="Edit" onPress={() => startEditing(task)} />
              {task.created_by === user?.id && <GhostButton title="Delete" tone="#B91C1C" onPress={() => confirmDelete(task)} />}
            </View>
          </Card>
        );
      }) : (
        <Card>
          <EmptyState icon="✅" title={filter === 'all' ? 'No tasks yet' : 'No tasks in this view'} message="Create a task or choose another filter." />
        </Card>
      )}

      <ModalCard visible={showForm} onClose={resetForm} title={editingId ? 'Edit Task' : 'New Task'}>
        <FormField label="Task title">
          <OpsInput value={form.title} onChangeText={(title) => setForm({ ...form, title })} maxLength={160} placeholder="Confirm venue access" />
        </FormField>
        <FormField label="Details">
          <OpsInput value={form.details} onChangeText={(details) => setForm({ ...form, details })} multiline placeholder="What needs to be done?" />
        </FormField>
        <FormField label="Assignee email" hint="The teammate must sign in with this email to access the task.">
          <OpsInput value={form.assignee_email} onChangeText={(assignee_email) => setForm({ ...form, assignee_email })} keyboardType="email-address" autoCapitalize="none" placeholder="teammate@example.com" />
        </FormField>
        <FormField label="Due date and time (YYYY-MM-DDTHH:mm)">
          <OpsInput value={form.due_at} onChangeText={(due_at) => setForm({ ...form, due_at })} placeholder="2026-12-13T10:00" autoCapitalize="none" />
        </FormField>
        <FormField label="Priority">
          <SegmentedControl options={PRIORITIES} value={form.priority} onChange={(priority) => setForm({ ...form, priority })} />
        </FormField>
        {editingId ? (
          <FormField label="Status">
            <SegmentedControl options={STATUSES} value={form.status} onChange={(status) => setForm({ ...form, status })} />
          </FormField>
        ) : null}
        <FormField label="Handoff note">
          <OpsInput value={form.handoff_note} onChangeText={(handoff_note) => setForm({ ...form, handoff_note })} multiline placeholder="Context for the next person." />
        </FormField>
        <PrimaryButton title={saving ? 'Saving…' : editingId ? 'Save Changes' : 'Create Task'} onPress={handleSave} disabled={saving} />
        <GhostButton title="Cancel" onPress={resetForm} />
      </ModalCard>
      <View style={{ height: scaleSize(24) }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingHorizontal: scaleSize(16), paddingTop: scaleSize(8) },
  demoCard: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  demoText: { color: '#92400E', fontSize: scaleFont(12), fontWeight: '700' },
  errorCard: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  errorText: { color: '#991B1B', fontSize: scaleFont(12), fontWeight: '700' },
  loading: { alignItems: 'center', gap: scaleSize(8) },
  muted: { color: '#64748B', fontSize: scaleFont(12) },
  taskHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: scaleSize(8) },
  taskTitle: { flex: 1, color: '#0F172A', fontSize: scaleFont(15), fontWeight: '800' },
  details: { color: '#475569', fontSize: scaleFont(12), marginTop: scaleSize(6) },
  meta: { color: '#64748B', fontSize: scaleFont(11), marginTop: scaleSize(8) },
  overdue: { color: '#B91C1C', fontWeight: '800' },
  note: { color: '#475569', fontSize: scaleFont(11), backgroundColor: '#F8FAFC', padding: scaleSize(8), borderRadius: scaleSize(6), marginTop: scaleSize(8) },
  actions: { flexDirection: 'row', gap: scaleSize(8), marginTop: scaleSize(8) },
});
