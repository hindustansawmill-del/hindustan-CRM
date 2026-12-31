import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  ExternalLink,
  FileText,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '@/services/api';

interface TaskAttachment {
  id: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  storage_path: string;
  public_url: string;
}

interface TaskComment {
  id: string;
  task_id: string;
  sender_id: string | null;
  sender_name: string;
  sender_email: string;
  sender_role: string | null;
  is_mine: boolean;
  message: string | null;
  attachments: TaskAttachment[];
  created_at: string;
}

interface TaskBrief {
  id: string;
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'review' | 'done';
  due_date: string | null;
  assigned_role: string | null;
  assignee_name: string | null;
  creator_name: string;
  linked_label: string | null;
  linked_url: string | null;
  completion_note: string | null;
  is_overdue: boolean;
}

interface PendingFile {
  file_name: string;
  mime_type: string;
  size: number;
  data_base64: string;
}

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function fmtTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function TaskChatDrawer({
  task,
  isOwnerView,
  onClose,
}: {
  task: TaskBrief;
  isOwnerView: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const [message, setMessage] = useState('');
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const commentsQuery = useQuery({
    queryKey: ['task-comments', task.id],
    queryFn: () => apiFetch<{ data: TaskComment[] }>(`/tasks/${task.id}/comments`),
    refetchInterval: 4_000,
    refetchOnWindowFocus: true,
    refetchOnMount: 'always',
    retry: 1,
    staleTime: 0,
  });

  const comments = commentsQuery.data?.data ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [comments.length]);

  const sendMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ data: TaskComment }>(`/tasks/${task.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          message: message.trim() || null,
          attachments: pendingFiles.map((f) => ({
            file_name: f.file_name,
            mime_type: f.mime_type,
            data_base64: f.data_base64,
          })),
        }),
      }),
    onSuccess: (res) => {
      // Immediately append the saved DB row into the thread so it shows instantly
      if (res?.data?.id) {
        qc.setQueryData<{ data: TaskComment[] }>(['task-comments', task.id], (old) => {
          const prev = old?.data ?? [];
          if (prev.some((m) => m.id === res.data.id)) return old;
          return { data: [...prev, { ...res.data, is_mine: true }] };
        });
      }
      setMessage('');
      setPendingFiles([]);
      setErrorMsg(null);
      qc.invalidateQueries({ queryKey: ['task-comments', task.id] });
      qc.invalidateQueries({ queryKey: ['tasks-board'] });
      qc.invalidateQueries({ queryKey: ['tasks-badge'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send reply');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (commentId: string) =>
      apiFetch(`/tasks/${task.id}/comments/${commentId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['task-comments', task.id] });
      qc.invalidateQueries({ queryKey: ['tasks-board'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete reply');
    },
  });

  const handlePickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0) return;
    setErrorMsg(null);

    if (pendingFiles.length + picked.length > 5) {
      setErrorMsg('You can attach up to 5 files per reply.');
      e.target.value = '';
      return;
    }

    for (const file of picked) {
      if (file.size > 10 * 1024 * 1024) {
        setErrorMsg(`"${file.name}" is larger than 10 MB.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setPendingFiles((prev) => [
          ...prev,
          {
            file_name: file.name,
            mime_type: file.type || 'application/octet-stream',
            size: file.size,
            data_base64: String(reader.result ?? ''),
          },
        ]);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const canSend = (message.trim().length > 0 || pendingFiles.length > 0) && !sendMutation.isPending;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-[var(--color-border)] bg-[#1f2023] shadow-2xl">
        {/* Header */}
        <div className="shrink-0 border-b border-[var(--color-border)] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="rounded bg-walnut/20 px-1.5 py-0.5 font-bold uppercase text-walnut">
                  {task.priority}
                </span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 uppercase text-stoneMuted">
                  {task.status.replace('_', ' ')}
                </span>
                {task.is_overdue && (
                  <span className="rounded bg-crimson/20 px-1.5 py-0.5 font-semibold text-crimson">
                    OVERDUE
                  </span>
                )}
              </div>
              <h2 className="mt-1 truncate text-sm font-semibold text-charcoal">{task.title}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-stoneMuted">
                <span>By: {task.creator_name}</span>
                {task.assignee_name && (
                  <span className="inline-flex items-center gap-1">
                    <UserCheck className="h-3 w-3 text-walnut" />
                    {task.assignee_name}
                  </span>
                )}
                {task.due_date && (
                  <span className={`inline-flex items-center gap-1 ${task.is_overdue ? 'text-crimson' : ''}`}>
                    <Clock className="h-3 w-3" />
                    Due: {task.due_date}
                  </span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void commentsQuery.refetch()}
                title="Refresh replies"
                className="rounded-lg border border-[var(--color-border)] p-1.5 text-stoneMuted hover:text-charcoal"
              >
                <RefreshCw className={`h-4 w-4 ${commentsQuery.isFetching ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--color-border)] p-1.5 text-stoneMuted hover:text-charcoal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {(task.description || task.linked_url) && (
            <div className="mt-3 rounded-lg border border-[var(--color-border)] bg-ivory/40 p-2.5 text-xs text-stoneMuted">
              {task.description && <p className="text-charcoal/90">{task.description}</p>}
              {task.linked_url && task.linked_label && (
                <button
                  type="button"
                  onClick={() => navigate(task.linked_url!)}
                  className="mt-2 inline-flex items-center gap-1 rounded bg-walnut/15 px-2 py-0.5 text-[11px] font-medium text-walnut hover:bg-walnut/25"
                >
                  <ExternalLink className="h-3 w-3" />
                  {task.linked_label}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Chat Messages Thread */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {commentsQuery.isLoading ? (
            <div className="py-10 text-center text-xs text-stoneMuted">Loading conversation...</div>
          ) : commentsQuery.isError ? (
            <div className="rounded-lg border border-crimson/30 bg-crimson/10 p-4 text-center text-xs text-crimson">
              <div className="font-medium">
                {commentsQuery.error instanceof Error
                  ? commentsQuery.error.message
                  : 'Unable to load replies.'}
              </div>
              <button
                type="button"
                onClick={() => void commentsQuery.refetch()}
                className="mt-2 inline-flex items-center gap-1 rounded border border-crimson/40 px-3 py-1 text-[11px] font-medium hover:bg-crimson/10"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            </div>
          ) : comments.length === 0 ? (
            <div className="py-12 text-center text-xs text-stoneMuted">
              <MessageSquare className="mx-auto mb-2 h-6 w-6 opacity-40" />
              No replies yet. Send a message or attach receipts, photos, or PDFs below.
            </div>
          ) : (
            comments.map((c) => (
              <div
                key={c.id}
                className={`flex flex-col ${c.is_mine ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-1 flex items-center gap-1.5 text-[10px] text-stoneMuted">
                  <span className="font-semibold text-charcoal">
                    {c.is_mine ? 'You' : c.sender_name}
                  </span>
                  {!c.is_mine && c.sender_role && (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-stoneMuted">
                      {c.sender_role}
                    </span>
                  )}
                  <span>{fmtTime(c.created_at)}</span>
                  {(c.is_mine || isOwnerView) && (
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(c.id)}
                      title="Delete reply"
                      className="ml-1 opacity-60 hover:text-crimson hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div
                  className={`max-w-[85%] rounded-2xl border px-3.5 py-2.5 text-xs ${
                    c.is_mine
                      ? 'rounded-tr-sm border-walnut/40 bg-walnut/20 text-charcoal'
                      : 'rounded-tl-sm border-[var(--color-border)] bg-surface text-charcoal'
                  }`}
                >
                  {c.message && (
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{c.message}</p>
                  )}

                  {c.attachments.length > 0 && (
                    <div className={`${c.message ? 'mt-2' : ''} space-y-2`}>
                      {c.attachments.map((att) => {
                        const isImage = att.mime_type.startsWith('image/');
                        if (isImage) {
                          return (
                            <a
                              key={att.id}
                              href={att.public_url}
                              target="_blank"
                              rel="noreferrer"
                              className="block overflow-hidden rounded-lg border border-[var(--color-border)]"
                            >
                              <img
                                src={att.public_url}
                                alt={att.file_name}
                                className="max-h-52 w-full object-cover transition-transform hover:scale-[1.02]"
                              />
                              <div className="truncate bg-black/40 px-2 py-1 text-[10px] text-charcoal">
                                {att.file_name} • {fmtSize(att.file_size_bytes)}
                              </div>
                            </a>
                          );
                        }
                        return (
                          <a
                            key={att.id}
                            href={att.public_url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-ivory/50 px-2.5 py-2 text-[11px] hover:border-walnut/50"
                          >
                            <FileText className="h-4 w-4 shrink-0 text-walnut" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-medium text-charcoal">{att.file_name}</div>
                              <div className="text-[10px] text-stoneMuted">
                                {fmtSize(att.file_size_bytes)}
                              </div>
                            </div>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-stoneMuted" />
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-[var(--color-border)] bg-surface/60 px-4 py-3">
          {errorMsg && (
            <div className="mb-2 rounded border border-crimson/30 bg-crimson/10 px-2.5 py-1.5 text-[11px] text-crimson">
              {errorMsg}
            </div>
          )}

          {pendingFiles.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {pendingFiles.map((f, idx) => (
                <div
                  key={`${f.file_name}-${idx}`}
                  className="inline-flex max-w-[200px] items-center gap-1.5 rounded-lg border border-walnut/40 bg-walnut/10 px-2 py-1 text-[10px] text-charcoal"
                >
                  <FileText className="h-3 w-3 shrink-0 text-walnut" />
                  <span className="truncate">{f.file_name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-stoneMuted hover:text-crimson"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={handlePickFiles}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              title="Attach images, PDFs, or files (max 5, 10 MB each)"
              className="rounded-lg border border-[var(--color-border)] bg-ivory p-2.5 text-stoneMuted hover:border-walnut/50 hover:text-charcoal"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (canSend) sendMutation.mutate();
                }
              }}
              placeholder="Write a reply... (Enter to send, Shift+Enter for new line)"
              className="flex-1 resize-none rounded-lg border border-[var(--color-border)] bg-ivory px-3 py-2 text-xs text-charcoal focus:border-walnut focus:outline-none"
            />
            <button
              type="button"
              disabled={!canSend}
              onClick={() => sendMutation.mutate()}
              className="inline-flex items-center gap-1 rounded-lg bg-walnut px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-walnut/90 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {sendMutation.isPending ? '...' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
