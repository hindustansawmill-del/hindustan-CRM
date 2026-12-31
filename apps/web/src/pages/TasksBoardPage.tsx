import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageSquare,
  Plus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TaskChatDrawer } from '@/components/TaskChatDrawer';
import { apiFetch } from '@/services/api';

interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'review' | 'done';
  due_date: string | null;
  assigned_role: string | null;
  assigned_to: string | null;
  assignee_name: string | null;
  creator_name: string;
  linked_entity_type: string | null;
  linked_entity_id: string | null;
  linked_label: string | null;
  linked_url: string | null;
  completion_note: string | null;
  comment_count?: number;
  is_overdue: boolean;
  created_at: string;
}

interface AssigneeUser {
  id: string;
  full_name: string;
  email: string;
  roles: string[];
}

interface RoleRow {
  id: string;
  code: string;
  name: string;
}

const TASK_TEMPLATES: Record<string, Array<{ title: string; priority: 'medium' | 'high' | 'urgent' }>> = {
  accountant: [
    { title: 'Verify UPI / Bank payment', priority: 'high' },
    { title: 'Follow up overdue customer', priority: 'high' },
    { title: "Close today's Cashbook & Daybook", priority: 'medium' },
    { title: 'Collect staff EOD cash handover', priority: 'urgent' },
    { title: 'Export GST / Tally reconciliation', priority: 'medium' },
  ],
  general_manager: [
    { title: 'Check stock availability for order', priority: 'high' },
    { title: 'Complete cutting / alteration work', priority: 'high' },
    { title: 'Arrange vehicle & Form No. 29 pass', priority: 'urgent' },
    { title: 'Confirm dispatch & loading', priority: 'high' },
  ],
  sales_executive: [
    { title: 'Call customer about quotation', priority: 'medium' },
    { title: 'Hand over pending cash to Accountant', priority: 'urgent' },
    { title: 'Collect customer GSTIN & Ship-To', priority: 'medium' },
    { title: 'Follow up balance payment', priority: 'high' },
  ],
};

function roleLabel(code: string | null): string {
  if (!code) return 'Personal';
  return code
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export function TasksBoardPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [statusTab, setStatusTab] = useState<'all' | 'todo' | 'in_progress' | 'review' | 'overdue' | 'done'>('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [openCreate, setOpenCreate] = useState(false);
  const [chatTask, setChatTask] = useState<TaskRow | null>(null);
  const [completeTask, setCompleteTask] = useState<TaskRow | null>(null);
  const [completionNote, setCompletionNote] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'high' as 'low' | 'medium' | 'high' | 'urgent',
    due_date: new Date().toISOString().slice(0, 10),
    assigned_role: 'accountant',
    assigned_to: '',
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks-board', statusTab, roleFilter],
    queryFn: () =>
      apiFetch<{
        data: {
          tasks: TaskRow[];
          summary: {
            total: number;
            pending: number;
            inProgress: number;
            review: number;
            done: number;
            overdue: number;
          };
          isOwnerView: boolean;
        };
      }>(`/tasks?status=${statusTab}&role=${roleFilter}`),
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const assigneesQuery = useQuery({
    queryKey: ['task-assignees'],
    queryFn: () =>
      apiFetch<{ data: { users: AssigneeUser[]; roles: RoleRow[] } }>('/tasks/assignees'),
    staleTime: 60_000,
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['tasks-board'] });
    qc.invalidateQueries({ queryKey: ['tasks-badge'] });
  };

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
        }),
      }),
    onSuccess: () => {
      invalidateAll();
      setOpenCreate(false);
      setForm({
        title: '',
        description: '',
        priority: 'high',
        due_date: new Date().toISOString().slice(0, 10),
        assigned_role: 'accountant',
        assigned_to: '',
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      apiFetch(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    onSuccess: () => {
      invalidateAll();
      setCompleteTask(null);
      setCompletionNote('');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/tasks/${id}`, { method: 'DELETE' }),
    onSuccess: invalidateAll,
  });

  const tasks = tasksQuery.data?.data?.tasks ?? [];
  const summary = tasksQuery.data?.data?.summary;
  const isOwnerView = Boolean(tasksQuery.data?.data?.isOwnerView);
  const users = assigneesQuery.data?.data?.users ?? [];
  const roles = assigneesQuery.data?.data?.roles ?? [];

  const filteredUsers = form.assigned_role
    ? users.filter((u) => u.roles.includes(form.assigned_role))
    : users;

  const priorityBadge = (p: TaskRow['priority']) => {
    if (p === 'urgent') return 'bg-crimson/20 text-crimson';
    if (p === 'high') return 'bg-sandstone/20 text-sandstone';
    if (p === 'low') return 'bg-white/10 text-stoneMuted';
    return 'bg-walnut/20 text-walnut';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-charcoal">
            {isOwnerView ? 'Owner Task Board' : 'My Tasks & Role Queue'}
          </h1>
          <p className="text-sm text-stoneMuted">
            {isOwnerView
              ? 'Assign tasks by role or staff member, use 1-tap templates, and track completions.'
              : 'View and complete tasks assigned to you or your role.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpenCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-walnut px-4 py-2 text-xs font-medium text-white hover:bg-walnut/90"
        >
          <Plus className="h-4 w-4" />
          Assign New Task
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-3.5">
          <div className="text-[11px] text-stoneMuted">Pending</div>
          <div className="mt-1 text-xl font-semibold text-charcoal tabular-nums">
            {summary?.pending ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-3.5">
          <div className="text-[11px] text-stoneMuted">In Progress</div>
          <div className="mt-1 text-xl font-semibold text-walnut tabular-nums">
            {summary?.inProgress ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-3.5">
          <div className="text-[11px] text-stoneMuted">Waiting Review</div>
          <div className="mt-1 text-xl font-semibold text-sandstone tabular-nums">
            {summary?.review ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-3.5">
          <div className="flex items-center gap-1 text-[11px] text-crimson">
            <AlertTriangle className="h-3 w-3" />
            Overdue
          </div>
          <div className="mt-1 text-xl font-semibold text-crimson tabular-nums">
            {summary?.overdue ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-surface p-3.5">
          <div className="text-[11px] text-moss">Completed</div>
          <div className="mt-1 text-xl font-semibold text-moss tabular-nums">
            {summary?.done ?? 0}
          </div>
        </div>
      </div>

      {/* Tabs & Role Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg border border-[var(--color-border)] bg-surface p-1 text-xs">
          {(
            [
              { id: 'all', label: `All (${summary?.total ?? 0})` },
              { id: 'todo', label: `Pending (${summary?.pending ?? 0})` },
              { id: 'in_progress', label: `In Progress (${summary?.inProgress ?? 0})` },
              { id: 'review', label: `Review (${summary?.review ?? 0})` },
              { id: 'overdue', label: `Overdue (${summary?.overdue ?? 0})` },
              { id: 'done', label: `Done (${summary?.done ?? 0})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusTab(tab.id)}
              className={`rounded-md px-3 py-1.5 font-medium ${
                statusTab === tab.id ? 'bg-walnut text-white' : 'text-stoneMuted hover:text-charcoal'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isOwnerView && (
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-lg border border-[var(--color-border)] bg-surface px-3 py-1.5 text-xs text-charcoal"
          >
            <option value="all">All Roles</option>
            <option value="accountant">Accountant</option>
            <option value="general_manager">General Manager</option>
            <option value="sales_executive">Sales Executive</option>
            <option value="warehouse_manager">Warehouse Manager</option>
          </select>
        )}
      </div>

      {/* Task List */}
      <div className="space-y-2.5">
        {tasks.length === 0 ? (
          <div className="rounded-xl border border-[var(--color-border)] bg-surface p-10 text-center text-xs text-stoneMuted">
            No tasks here yet. Click <strong>Assign New Task</strong> to get started.
          </div>
        ) : (
          tasks.map((t) => (
            <div
              key={t.id}
              className={`flex flex-wrap items-start justify-between gap-4 rounded-xl border bg-surface p-4 text-xs ${
                t.is_overdue ? 'border-crimson/50' : 'border-[var(--color-border)]'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${priorityBadge(t.priority)}`}>
                    {t.priority}
                  </span>
                  <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-medium text-charcoal">
                    {roleLabel(t.assigned_role)}
                  </span>
                  {t.assignee_name && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-stoneMuted">
                      <UserCheck className="h-3 w-3 text-walnut" />
                      {t.assignee_name}
                    </span>
                  )}
                  <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] uppercase text-stoneMuted">
                    {t.status.replace('_', ' ')}
                  </span>
                  {t.is_overdue && (
                    <span className="rounded bg-crimson/20 px-1.5 py-0.5 text-[10px] font-semibold text-crimson">
                      OVERDUE
                    </span>
                  )}
                </div>

                <div
                  onClick={() => setChatTask(t)}
                  className="cursor-pointer text-sm font-semibold text-charcoal hover:text-walnut hover:underline"
                >
                  {t.title}
                </div>
                {t.description && <p className="text-stoneMuted">{t.description}</p>}

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-stoneMuted">
                  {t.due_date && (
                    <span className={`inline-flex items-center gap-1 tabular-nums ${t.is_overdue ? 'text-crimson font-semibold' : ''}`}>
                      <Clock className="h-3 w-3" />
                      Due: {t.due_date}
                    </span>
                  )}
                  <span>By: {t.creator_name}</span>
                  {t.linked_url && t.linked_label && (
                    <button
                      type="button"
                      onClick={() => navigate(t.linked_url!)}
                      className="inline-flex items-center gap-1 rounded bg-walnut/15 px-2 py-0.5 font-medium text-walnut hover:bg-walnut/25"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {t.linked_label}
                    </button>
                  )}
                </div>

                {t.completion_note && (
                  <div className="rounded border border-moss/25 bg-moss/10 px-2.5 py-1.5 text-[11px] text-moss">
                    <strong>Note:</strong> {t.completion_note}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setChatTask(t)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-ivory/60 px-2.5 py-1.5 font-medium text-charcoal hover:border-walnut/50 hover:text-walnut"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Chat{(t.comment_count ?? 0) > 0 ? ` (${t.comment_count})` : ''}
                </button>
                {t.status === 'todo' && (
                  <button
                    type="button"
                    onClick={() => updateMutation.mutate({ id: t.id, patch: { status: 'in_progress' } })}
                    className="rounded-lg border border-walnut/40 bg-walnut/10 px-3 py-1.5 font-medium text-walnut hover:bg-walnut/20"
                  >
                    Start
                  </button>
                )}
                {(t.status === 'todo' || t.status === 'in_progress') && (
                  <button
                    type="button"
                    onClick={() => {
                      setCompleteTask(t);
                      setCompletionNote(t.completion_note ?? '');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-moss px-3 py-1.5 font-medium text-white hover:bg-moss/90"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isOwnerView ? 'Mark Done' : 'Submit Done'}
                  </button>
                )}
                {t.status === 'review' && isOwnerView && (
                  <>
                    <button
                      type="button"
                      onClick={() => updateMutation.mutate({ id: t.id, patch: { status: 'done' } })}
                      className="rounded-lg bg-moss px-3 py-1.5 font-medium text-white hover:bg-moss/90"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => updateMutation.mutate({ id: t.id, patch: { status: 'in_progress' } })}
                      className="rounded-lg border border-sandstone/40 px-2.5 py-1.5 text-sandstone hover:bg-ivory"
                    >
                      Send Back
                    </button>
                  </>
                )}
                {isOwnerView && (
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(t.id)}
                    className="rounded-lg p-1.5 text-crimson hover:bg-crimson/10"
                    title="Delete task"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create Task Modal with One-Tap Role Templates */}
      {openCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold text-charcoal">Assign New Task</h2>
              <button onClick={() => setOpenCreate(false)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Assign to Role</label>
                  <select
                    value={form.assigned_role}
                    onChange={(e) =>
                      setForm({ ...form, assigned_role: e.target.value, assigned_to: '' })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="accountant">Accountant</option>
                    <option value="general_manager">General Manager</option>
                    <option value="sales_executive">Sales Executive</option>
                    <option value="warehouse_manager">Warehouse Manager</option>
                    {roles
                      .filter(
                        (r) =>
                          !['accountant', 'general_manager', 'sales_executive', 'warehouse_manager', 'owner', 'super_admin'].includes(r.code)
                      )
                      .map((r) => (
                        <option key={r.id} value={r.code}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Specific Person (optional)</label>
                  <select
                    value={form.assigned_to}
                    onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  >
                    <option value="">All users in this role</option>
                    {filteredUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* One-Tap Templates for Selected Role */}
              {(TASK_TEMPLATES[form.assigned_role] ?? []).length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-stoneMuted">
                    1-Tap Templates ({roleLabel(form.assigned_role)})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {TASK_TEMPLATES[form.assigned_role]!.map((tpl) => (
                      <button
                        key={tpl.title}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({ ...f, title: tpl.title, priority: tpl.priority }))
                        }
                        className="rounded-full border border-walnut/40 bg-walnut/10 px-2.5 py-1 text-[11px] font-medium text-walnut hover:bg-walnut/20"
                      >
                        + {tpl.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block font-medium">Task Title</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Enter task title..."
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-3 py-2 text-charcoal"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium">Details / Instructions (optional)</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Extra instructions..."
                  className="w-full rounded border border-[var(--color-border)] bg-ivory px-3 py-1.5 text-charcoal"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-medium">Priority</label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: e.target.value as 'low' | 'medium' | 'high' | 'urgent' })
                    }
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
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
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                    className="w-full rounded border border-[var(--color-border)] bg-ivory px-2.5 py-1.5 text-charcoal"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={createMutation.isPending}
                className="w-full rounded-lg bg-walnut py-2.5 font-medium text-white hover:bg-walnut/90"
              >
                {createMutation.isPending ? 'Assigning...' : 'Assign Task'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Submit Completion Note Modal */}
      {completeTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[var(--color-border)] bg-surface p-6 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h2 className="text-sm font-semibold text-charcoal">Complete Task</h2>
              <button onClick={() => setCompleteTask(null)} className="text-stoneMuted hover:text-charcoal">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 font-medium text-charcoal">{completeTask.title}</p>
            <textarea
              rows={3}
              value={completionNote}
              onChange={(e) => setCompletionNote(e.target.value)}
              placeholder="Optional completion note (e.g., collected via UPI Ref #1234...)"
              className="mt-2 w-full rounded border border-[var(--color-border)] bg-ivory px-3 py-2 text-charcoal"
            />
            <button
              type="button"
              disabled={updateMutation.isPending}
              onClick={() =>
                updateMutation.mutate({
                  id: completeTask.id,
                  patch: {
                    status: isOwnerView ? 'done' : 'review',
                    completion_note: completionNote || null,
                  },
                })
              }
              className="mt-3 w-full rounded-lg bg-moss py-2 font-medium text-white hover:bg-moss/90"
            >
              {isOwnerView ? 'Mark Done' : 'Submit for Owner Review'}
            </button>
          </div>
        </div>
      )}
      {/* Task Reply Chat & File Attachments Drawer */}
      {chatTask && (
        <TaskChatDrawer
          task={chatTask}
          isOwnerView={isOwnerView}
          onClose={() => setChatTask(null)}
        />
      )}
    </div>
  );
}
