import { fetchBackend } from './backendFetch';

const EVENT_ID = 'current';
const firstRow = (data) => (Array.isArray(data) ? data[0] : data);

export async function fetchTasks() {
  const response = await fetchBackend(`/api/postgrest/event_tasks?select=*&event_id=eq.${EVENT_ID}&order=created_at.desc`);
  if (!response.ok) {
    let detail = '';
    try {
      const body = await response.json();
      detail = body?.detail || body?.error || '';
    } catch { /* ignore */ }
    throw new Error(`Failed to fetch tasks${detail ? ` (${response.status}: ${detail})` : ` (${response.status})`}`);
  }
  return await response.json();
}

export async function createTask(task, createdBy) {
  if (!createdBy) throw new Error('Sign in before creating a task.');
  const response = await fetchBackend('/api/postgrest/event_tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ ...task, event_id: EVENT_ID }),
  });
  if (!response.ok) throw new Error('The task was not saved.');
  const taskRow = firstRow(await response.json());
  if (!taskRow) throw new Error('The task was not saved.');
  return taskRow;
}

export async function updateTask(id, changes) {
  const response = await fetchBackend(
    `/api/postgrest/event_tasks?id=eq.${encodeURIComponent(id)}&event_id=eq.${EVENT_ID}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({ ...changes, updated_at: new Date().toISOString() }),
    },
  );
  if (!response.ok) throw new Error('The task was not updated.');
  const taskRow = firstRow(await response.json());
  if (!taskRow) throw new Error('The task was not updated.');
  return taskRow;
}

export async function deleteTask(id) {
  const response = await fetchBackend(
    `/api/postgrest/event_tasks?id=eq.${encodeURIComponent(id)}&event_id=eq.${EVENT_ID}`,
    { method: 'DELETE', headers: { Prefer: 'return=representation' } },
  );
  if (!response.ok) throw new Error('The task could not be deleted or is not accessible.');
  const deletedRow = firstRow(await response.json());
  if (!deletedRow) throw new Error('The task could not be deleted or is not accessible.');
  return deletedRow.id;
}
