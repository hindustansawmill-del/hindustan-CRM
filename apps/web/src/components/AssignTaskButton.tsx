import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardPlus, X } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '@/services/api';

interface AssigneeUser {
  id: string;
  full_name: string;
  roles: string[];
}

export function AssignTaskButton({
  linkedType,
  linkedId,
  linkedLabel,
  linkedUrl,
  defaultTitle,
}: {
  linkedType: 'invoice' | 'party' | 'order' | 'cashbook';
  linkedId: string;
  linkedLabel: string;
  linkedUrl: string;
  defaultTitle: string;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: defaultTitle,
    description: '',
    priority: 'high' as 'low' | 'medium' | 'high' | 'urgent',
    due_date: new Date().toISOString().slice(0, 10),
    assigned_role: 'accountant',
    assigned_to: '',
  });

  const assigneesQuery = useQuery({
    queryKey: ['task-assignees'],
    queryFn: () => apiFetch<{ data: { users: AssigneeUser[] } }>('/tasks/assignees'),
    enabled: open,
    staleTime: 60_000,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          description: form.description || null,
          priority: form.priority,
          due_date: form.due_date || null,
          assigned_role: form.assigned_role || null,
          assigned_to: form.assigned_to || null,
          linked_entity_type: linkedType,
          linked_entity_id: linkedId,
          linked_label: linkedLabel,
          linked_url: linkedUrl,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks-board'] });
      qc.invalidateQueries({ queryKey: ['tasks-badge'] });
      setDoneMsg('Task assigned!');
      setTimeout(() => {
        setOpen(false);
        setDoneMsg(null);
      }, 650);
    },
  });

  const users = (assigneesQuery.data?.data?.users ?? []).filter(
    (u) => !form.assigned_role || u.roles.includes(form.assigned_role)
  );

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setForm((f) => ({ ...f, title: defaultTitle }));
          setOpen(true);
        }}
        className="inline-flex items-center gap-1 rounded-lg border border-walnut/50 bg-walnut/15 px-3 py-1.5 text-xs font-medium text-walnut hover:bg-walnut/25 print:hidden"
      >
        <ClipboardPlus className="h-3.5 w-3.5" />
        Assign Task
      </button>

      {open && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-surface p-5 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-charcoal">Assign Task</h2>
                <div className="text-[11px] text-walnut">Linked to: {linkedLabel}</div>
              </div>
              <button onClick={() => setOpen(false)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>

            {doneMsg ? (
              <div className="py-8 text-center text-sm font-semibold text-moss">{doneMsg}</div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createMutation.mutate();
                }}
                className="mt-4 space-y-3"
              >
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={form.assigned_role}
                    onChange={(e) =>
                      setForm({ ...form, assigned_role: e.target.value, assigned_to: '' })
                    }
                    className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="accountant">Accountant</option>
                    <option value="general_manager">General Manager</option>
                    <option value="sales_executive">Sales Executive</option>
                    <option value="warehouse_manager">Warehouse Manager</option>
                  </select>
                  <select
                    value={form.assigned_to}
                    onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}
                    className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="">All in role</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Task title..."
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-3 py-2 text-charcoal"
                />
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Instructions (optional)"
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-3 py-1.5 text-charcoal"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: e.target.value as 'low' | 'medium' | 'high' | 'urgent' })
                    }
                    className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                  <input
                    type="date"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                    className="rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="w-full rounded-lg bg-walnut py-2 font-medium text-white hover:bg-walnut/90"
                >
                  {createMutation.isPending ? 'Assigning...' : 'Assign Task'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
