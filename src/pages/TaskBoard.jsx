import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, ListTodo, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import Topbar from '../components/Topbar';
import { useAuth } from '../context/AuthContext';
import { getSupabaseConnectionMode } from '../lib/supabase';
import { createTask, deleteTask, fetchTasks, updateTask } from '../lib/taskService';

const STATUSES = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
];
const PRIORITIES = ['low', 'normal', 'high'];
const FILTERS = [
  { value: 'all', label: 'All tasks' },
  { value: 'mine', label: 'My tasks' },
  { value: 'today', label: 'Due today' },
  { value: 'blocked', label: 'Blocked' },
];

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

export default function TaskBoard({ sidebarOpen, setSidebarOpen }) {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dataMode, setDataMode] = useState(getSupabaseConnectionMode());

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setTasks(await fetchTasks());
      setDataMode('connected');
    } catch (loadError) {
      console.error('Task board could not be loaded:', loadError);
      setError(loadError?.message || 'Tasks could not be loaded. Check your connection and try again.');
      setDataMode(getSupabaseConnectionMode());
    } finally {
      setLoading(false);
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

  const handleSave = async (event) => {
    event.preventDefault();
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

  const handleStatusChange = async (task, status) => {
    setError('');
    try {
      const saved = await updateTask(task.id, { status });
      setTasks((current) => current.map((item) => (item.id === saved.id ? saved : item)));
    } catch (updateError) {
      console.error('Task status could not be updated:', updateError);
      setError('Task status was not updated. Please retry.');
    }
  };

  const handleDelete = async (task) => {
    if (!window.confirm(`Delete "${task.title}"?`)) return;
    setError('');
    try {
      await deleteTask(task.id);
      setTasks((current) => current.filter((item) => item.id !== task.id));
    } catch (deleteError) {
      console.error('Task could not be deleted:', deleteError);
      setError('Task could not be deleted. Check your access and retry.');
    }
  };

  return (
    <div className="page-shell">
      <Topbar
        title="Task Board"
        subtitle="Assign work, track deadlines, and hand off updates."
        onRefresh={load}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        sidebarOpen={sidebarOpen}
      />
      <main className="page-body">
        {dataMode === 'demo' && (
          <div role="status" style={styles.notice}>
            Demo data is stored locally in this browser and is not shared with teammates.
          </div>
        )}
        {dataMode === 'offline' && (
          <div role="alert" style={styles.error}>
            The database is unavailable. Tasks cannot be confirmed or shared.
          </div>
        )}
        {error && <div role="alert" style={styles.error}>{error}</div>}

        <section style={styles.toolbar}>
          <div>
            <h2 style={styles.heading}>Event tasks</h2>
            <p style={styles.subheading}>Assign a teammate by their account email. They can view and update tasks assigned to them.</p>
          </div>
          <button type="button" onClick={() => { resetForm(); setShowForm(true); }} style={styles.primaryButton}>
            <Plus size={17} /> New task
          </button>
        </section>

        {showForm && (
          <form onSubmit={handleSave} style={styles.form}>
            <div style={styles.formHeader}>
              <h3 style={styles.formTitle}>{editingId ? 'Edit task' : 'Create task'}</h3>
              <button type="button" onClick={resetForm} style={styles.textButton}>Cancel</button>
            </div>
            <label style={styles.field}>
              Task title
              <input required maxLength={160} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Confirm venue access" style={styles.input} />
            </label>
            <label style={styles.field}>
              Details
              <textarea value={form.details} onChange={(event) => setForm({ ...form, details: event.target.value })} rows={2} placeholder="What needs to be done?" style={styles.input} />
            </label>
            <div style={styles.formGrid}>
              <label style={styles.field}>
                Assignee email
                <input type="email" value={form.assignee_email} onChange={(event) => setForm({ ...form, assignee_email: event.target.value })} placeholder="teammate@example.com" style={styles.input} />
              </label>
              <label style={styles.field}>
                Due date and time
                <input type="datetime-local" value={form.due_at} onChange={(event) => setForm({ ...form, due_at: event.target.value })} style={styles.input} />
              </label>
              <label style={styles.field}>
                Priority
                <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} style={styles.input}>
                  {PRIORITIES.map((priority) => <option key={priority} value={priority}>{priority[0].toUpperCase() + priority.slice(1)}</option>)}
                </select>
              </label>
              {editingId && (
                <label style={styles.field}>
                  Status
                  <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} style={styles.input}>
                    {STATUSES.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
                  </select>
                </label>
              )}
            </div>
            <label style={styles.field}>
              Handoff note
              <textarea value={form.handoff_note} onChange={(event) => setForm({ ...form, handoff_note: event.target.value })} rows={2} placeholder="Add context for the next person." style={styles.input} />
            </label>
            <button type="submit" disabled={saving} style={{ ...styles.primaryButton, opacity: saving ? 0.65 : 1 }}>
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create task'}
            </button>
          </form>
        )}

        <div style={styles.filters} aria-label="Filter tasks">
          {FILTERS.map((item) => (
            <button key={item.value} type="button" onClick={() => setFilter(item.value)} style={filter === item.value ? styles.activeFilter : styles.filter}>
              {item.label}
            </button>
          ))}
          <span style={styles.taskCount}>{filteredTasks.length} task{filteredTasks.length === 1 ? '' : 's'}</span>
        </div>

        {loading ? (
          <div role="status" style={styles.empty}>Loading tasks…</div>
        ) : filteredTasks.length ? (
          <div style={styles.list}>
            {filteredTasks.map((task) => {
              const overdue = task.due_at && new Date(task.due_at) < new Date() && task.status !== 'done';
              return (
                <article key={task.id} style={styles.task}>
                  <div style={styles.taskMain}>
                    <div style={styles.taskTitleRow}>
                      {task.status === 'done' ? <CheckCircle2 size={18} color="#16A34A" /> : <ListTodo size={18} color="#4F46E5" />}
                      <h3 style={styles.taskTitle}>{task.title}</h3>
                      <span style={styles[`priority_${task.priority}`]}>{task.priority || 'normal'}</span>
                    </div>
                    {task.details && <p style={styles.taskText}>{task.details}</p>}
                    <div style={styles.meta}>
                      <span>{task.assignee_email || 'Unassigned'}</span>
                      {task.due_at && (
                        <span style={{ color: overdue ? '#B91C1C' : '#64748B' }}>
                          <Clock3 size={14} /> {new Date(task.due_at).toLocaleString()}{overdue ? ' · overdue' : ''}
                        </span>
                      )}
                    </div>
                    {task.handoff_note && <p style={styles.note}><strong>Handoff:</strong> {task.handoff_note}</p>}
                  </div>
                  <div style={styles.taskActions}>
                    <select aria-label={`Status for ${task.title}`} value={task.status} onChange={(event) => handleStatusChange(task, event.target.value)} style={styles.statusSelect}>
                      {STATUSES.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
                    </select>
                    <button type="button" aria-label={`Edit ${task.title}`} onClick={() => startEditing(task)} style={styles.iconButton}><Pencil size={16} /></button>
                    {task.created_by === user?.id && (
                      <button type="button" aria-label={`Delete ${task.title}`} onClick={() => handleDelete(task)} style={styles.iconButton}><Trash2 size={16} /></button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div style={styles.empty}>
            <ListTodo size={28} color="#94A3B8" />
            <strong>No tasks in this view</strong>
            <span>Create a task or choose another filter.</span>
          </div>
        )}

        <button type="button" onClick={load} style={styles.refreshButton}><RefreshCw size={14} /> Refresh tasks</button>
      </main>
    </div>
  );
}

const styles = {
  notice: { padding: 12, marginBottom: 16, borderRadius: 10, background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A' },
  error: { padding: 12, marginBottom: 16, borderRadius: 10, background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA' },
  toolbar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 18, flexWrap: 'wrap' },
  heading: { margin: 0, color: '#0F172A', fontSize: '1.25rem', fontWeight: 800 },
  subheading: { margin: '5px 0 0', color: '#64748B', fontSize: '0.86rem' },
  primaryButton: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 15px', border: 0, borderRadius: 9, background: '#4F46E5', color: '#FFFFFF', fontWeight: 700, cursor: 'pointer' },
  form: { display: 'flex', flexDirection: 'column', gap: 14, padding: 18, marginBottom: 20, border: '1px solid #E2E8F0', borderRadius: 14, background: '#FFFFFF' },
  formHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  formTitle: { margin: 0, fontSize: '1rem', color: '#0F172A' },
  textButton: { border: 0, background: 'transparent', color: '#475569', cursor: 'pointer', fontWeight: 600 },
  field: { display: 'flex', flexDirection: 'column', gap: 6, color: '#334155', fontSize: '0.82rem', fontWeight: 700 },
  input: { width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1px solid #CBD5E1', borderRadius: 8, background: '#FFFFFF', color: '#0F172A', font: 'inherit', fontWeight: 400 },
  formGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 },
  filters: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '16px 0' },
  filter: { padding: '8px 12px', border: '1px solid #CBD5E1', borderRadius: 20, background: '#FFFFFF', color: '#475569', cursor: 'pointer' },
  activeFilter: { padding: '8px 12px', border: '1px solid #4F46E5', borderRadius: 20, background: '#EEF2FF', color: '#4338CA', cursor: 'pointer', fontWeight: 700 },
  taskCount: { marginLeft: 'auto', color: '#64748B', fontSize: '0.82rem' },
  list: { display: 'grid', gap: 10 },
  task: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, padding: 16, border: '1px solid #E2E8F0', borderRadius: 12, background: '#FFFFFF' },
  taskMain: { minWidth: 0, flex: 1 },
  taskTitleRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  taskTitle: { margin: 0, color: '#0F172A', fontSize: '0.98rem' },
  priority_low: { padding: '3px 8px', borderRadius: 20, background: '#F1F5F9', color: '#475569', fontSize: '0.7rem', textTransform: 'capitalize' },
  priority_normal: { padding: '3px 8px', borderRadius: 20, background: '#DBEAFE', color: '#1D4ED8', fontSize: '0.7rem', textTransform: 'capitalize' },
  priority_high: { padding: '3px 8px', borderRadius: 20, background: '#FEE2E2', color: '#B91C1C', fontSize: '0.7rem', textTransform: 'capitalize' },
  taskText: { margin: '9px 0', color: '#475569', fontSize: '0.86rem', whiteSpace: 'pre-wrap' },
  meta: { display: 'flex', gap: 14, flexWrap: 'wrap', color: '#64748B', fontSize: '0.78rem' },
  note: { margin: '10px 0 0', padding: 9, borderRadius: 8, background: '#F8FAFC', color: '#475569', fontSize: '0.8rem', whiteSpace: 'pre-wrap' },
  taskActions: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' },
  statusSelect: { padding: '7px 8px', border: '1px solid #CBD5E1', borderRadius: 8, background: '#FFFFFF', color: '#334155' },
  iconButton: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, border: '1px solid #E2E8F0', borderRadius: 8, background: '#FFFFFF', color: '#475569', cursor: 'pointer' },
  empty: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 38, border: '1px dashed #CBD5E1', borderRadius: 12, background: '#FFFFFF', color: '#64748B' },
  refreshButton: { display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 16, padding: 6, border: 0, background: 'transparent', color: '#64748B', cursor: 'pointer' },
};
