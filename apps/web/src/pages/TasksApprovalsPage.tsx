import React, { useState } from 'react';
import { formatINR } from '@hindustan-erp/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, X, XCircle } from 'lucide-react';
import { apiFetch } from '@/services/api';

interface TaskItem {
  id: string;
  title: string;
  priority: string;
  status: string;
  due_date: string | null;
}

interface ApprovalItem {
  id: string;
  entity_type: string;
  entity_id: string;
  requested_amount: number | null;
  status: string;
  created_at: string;
}

export function TasksApprovalsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'tasks' | 'approvals'>('approvals');
  const [openCreate, setOpenCreate] = useState(false);
  const [taskForm, setTaskForm] = useState({ title: '', priority: 'medium', due_date: '' });

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: () => apiFetch<{ data: TaskItem[] }>('/operations/tasks'),
  });

  const approvalsQuery = useQuery({
    queryKey: ['approvals'],
    queryFn: () => apiFetch<{ data: ApprovalItem[] }>('/operations/approvals'),
  });

  const createTaskMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/operations/tasks', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] });
      setOpenCreate(false);
      setTaskForm({ title: '', priority: 'medium', due_date: '' });
    },
  });

  const updateTaskStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/operations/tasks/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] });
    },
  });

  const reviewApprovalMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'rejected' }) =>
      apiFetch(`/operations/approvals/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['approvals'] });
      qc.invalidateQueries({ queryKey: ['purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
  });

  const tasks = tasksQuery.data?.data ?? [];
  const approvals = approvalsQuery.data?.data ?? [];

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    createTaskMutation.mutate({
      title: taskForm.title,
      priority: taskForm.priority,
      due_date: taskForm.due_date || undefined,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            Tasks & Centralized Approvals
          </h1>
          <p className="text-sm text-stoneMuted">
            Operational task board and role-based approval queue for purchases, expenses, and payroll.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-[var(--color-border)] bg-surface p-1 text-xs">
            <button
              onClick={() => setTab('approvals')}
              className={`rounded px-3 py-1.5 font-medium ${
                tab === 'approvals' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              Approvals ({approvals.filter((a) => a.status === 'pending').length})
            </button>
            <button
              onClick={() => setTab('tasks')}
              className={`rounded px-3 py-1.5 font-medium ${
                tab === 'tasks' ? 'bg-walnut text-white' : 'text-stoneMuted'
              }`}
            >
              Tasks ({tasks.length})
            </button>
          </div>
          <button
            onClick={() => setOpenCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-walnut px-3.5 py-2 text-xs font-medium text-white hover:bg-walnut/90"
          >
            <Plus className="h-3.5 w-3.5" />
            New Task
          </button>
        </div>
      </div>

      {tab === 'approvals' && (
        <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--color-border)] bg-ivory/70 text-[11px] font-semibold uppercase tracking-wider text-stoneMuted">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Module / Type</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {approvals.map((a) => (
                <tr key={a.id} className="hover:bg-ivory/40">
                  <td className="px-4 py-3 text-stoneMuted tabular-nums">
                    {new Date(a.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 font-medium capitalize text-charcoal">
                    {a.entity_type.replace('_', ' ')}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {a.requested_amount !== null ? formatINR(a.requested_amount) : '—'}
                  </td>
                  <td className="px-4 py-3 capitalize">{a.status}</td>
                  <td className="px-4 py-3 text-right">
                    {a.status === 'pending' && (
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() =>
                            reviewApprovalMutation.mutate({ id: a.id, status: 'approved' })
                          }
                          className="inline-flex items-center gap-1 rounded bg-moss px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Approve
                        </button>
                        <button
                          onClick={() =>
                            reviewApprovalMutation.mutate({ id: a.id, status: 'rejected' })
                          }
                          className="inline-flex items-center gap-1 rounded bg-crimson px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          <XCircle className="h-3 w-3" />
                          Reject
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(['todo', 'in_progress', 'review', 'done'] as const).map((col) => (
            <div
              key={col}
              className="rounded-lg border border-[var(--color-border)] bg-surface p-3 shadow-sm"
            >
              <div className="mb-3 border-b border-[var(--color-border)] pb-2 text-xs font-semibold uppercase text-charcoal">
                {col.replace('_', ' ')}
              </div>
              <div className="space-y-2">
                {tasks
                  .filter((t) => t.status === col)
                  .map((t) => (
                    <div
                      key={t.id}
                      className="rounded border border-[var(--color-border)] bg-ivory/50 p-3 text-xs"
                    >
                      <div className="font-semibold text-charcoal">{t.title}</div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-stoneMuted">
                        <span className="uppercase">{t.priority}</span>
                        {col !== 'done' && (
                          <button
                            onClick={() =>
                              updateTaskStatus.mutate({
                                id: t.id,
                                status:
                                  col === 'todo'
                                    ? 'in_progress'
                                    : col === 'in_progress'
                                      ? 'review'
                                      : 'done',
                              })
                            }
                            className="text-walnut hover:underline"
                          >
                            Move Next →
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {openCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[var(--color-border)] bg-surface p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">Create Task</h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTask} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Task Title</label>
                <input
                  required
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Priority</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-surface px-2.5 py-1.5"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Due Date</label>
                  <input
                    type="date"
                    value={taskForm.due_date}
                    onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] px-2.5 py-1.5"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpenCreate(false)}
                  className="rounded border border-[var(--color-border)] px-3 py-1.5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createTaskMutation.isPending}
                  className="rounded bg-walnut px-3 py-1.5 font-medium text-white"
                >
                  Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
