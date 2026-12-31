import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { validateBody } from '../../middleware/validate.js';

export const tasksRouter = Router();

tasksRouter.use(authenticateRequest);

function isOwnerOrAdmin(roles: string[]): boolean {
  return roles.includes('owner') || roles.includes('super_admin');
}

function isTaskVisibleToUser(
  task: Record<string, any>,
  userId: string,
  roles: string[]
): boolean {
  if (isOwnerOrAdmin(roles)) return true;
  if (task.assigned_to && task.assigned_to === userId) return true;
  if (task.created_by && task.created_by === userId) return true;
  if (task.assigned_role && roles.includes(task.assigned_role)) return true;
  return false;
}

tasksRouter.get('/assignees', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;

    const [profRes, urRes, rolesRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email, is_active')
        .eq('organization_id', orgId)
        .eq('is_active', true)
        .order('full_name'),
      supabase.from('user_roles').select('user_id, role_id'),
      supabase.from('roles').select('id, code, name').eq('organization_id', orgId),
    ]);

    if (profRes.error) throw new AppError(500, 'ASSIGNEES_FETCH_FAILED', profRes.error.message);

    const roleById = new Map<string, { code: string; name: string }>();
    for (const r of rolesRes.data ?? []) {
      roleById.set(r.id, { code: r.code, name: r.name });
    }

    const userRolesMap = new Map<string, string[]>();
    for (const ur of urRes.data ?? []) {
      const r = roleById.get(ur.role_id);
      if (!r) continue;
      const list = userRolesMap.get(ur.user_id) ?? [];
      if (!list.includes(r.code)) list.push(r.code);
      userRolesMap.set(ur.user_id, list);
    }

    const users = (profRes.data ?? []).map((p) => ({
      id: p.id,
      full_name: p.full_name || p.email,
      email: p.email,
      roles: userRolesMap.get(p.id) ?? [],
    }));

    res.json({ data: { users, roles: rolesRes.data ?? [] } });
  } catch (err) {
    next(err);
  }
});

tasksRouter.get('/badge-count', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const userId = req.auth!.userId;
    const roles = req.auth!.roles;

    const { data, error } = await supabase
      .from('tasks')
      .select('id, status, due_date, assigned_to, assigned_role, created_by')
      .eq('organization_id', orgId)
      .neq('status', 'done');

    if (error) throw new AppError(500, 'BADGE_FETCH_FAILED', error.message);

    const today = new Date().toISOString().slice(0, 10);
    const mine = (data ?? []).filter((t) => isTaskVisibleToUser(t, userId, roles));
    const overdue = mine.filter((t) => t.due_date && t.due_date < today).length;
    const review = mine.filter((t) => t.status === 'review').length;

    res.json({
      data: {
        pendingCount: mine.length,
        overdueCount: overdue,
        reviewCount: review,
      },
    });
  } catch (err) {
    next(err);
  }
});

tasksRouter.get('/', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const userId = req.auth!.userId;
    const roles = req.auth!.roles;
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const [tasksRes, profRes, commentsRes] = await Promise.all([
      supabase
        .from('tasks')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false }),
      supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('organization_id', orgId),
      supabase
        .from('task_comments')
        .select('task_id')
        .eq('organization_id', orgId),
    ]);

    if (tasksRes.error) throw new AppError(500, 'TASKS_FETCH_FAILED', tasksRes.error.message);

    const profMap = new Map<string, string>();
    for (const p of profRes.data ?? []) {
      profMap.set(p.id, p.full_name || p.email || 'Staff');
    }

    const commentCountMap = new Map<string, number>();
    for (const c of commentsRes.data ?? []) {
      commentCountMap.set(c.task_id, (commentCountMap.get(c.task_id) ?? 0) + 1);
    }

    const today = new Date().toISOString().slice(0, 10);
    const visible = (tasksRes.data ?? [])
      .filter((t) => isTaskVisibleToUser(t, userId, roles))
      .map((t) => ({
        ...t,
        assignee_name: t.assigned_to ? (profMap.get(t.assigned_to) ?? 'Staff') : null,
        creator_name: t.created_by ? (profMap.get(t.created_by) ?? 'Owner') : 'System',
        comment_count: commentCountMap.get(t.id) ?? 0,
        is_overdue: t.status !== 'done' && Boolean(t.due_date && t.due_date < today),
      }));

    const summary = {
      total: visible.length,
      pending: visible.filter((t) => t.status === 'todo').length,
      inProgress: visible.filter((t) => t.status === 'in_progress').length,
      review: visible.filter((t) => t.status === 'review').length,
      done: visible.filter((t) => t.status === 'done').length,
      overdue: visible.filter((t) => t.is_overdue).length,
    };

    const filtered = visible.filter((t) => {
      if (roleFilter && roleFilter !== 'all' && t.assigned_role !== roleFilter) return false;
      if (statusFilter === 'overdue') return t.is_overdue;
      if (statusFilter && statusFilter !== 'all' && t.status !== statusFilter) return false;
      return true;
    });

    res.json({
      data: {
        tasks: filtered,
        summary,
        isOwnerView: isOwnerOrAdmin(roles),
      },
    });
  } catch (err) {
    next(err);
  }
});

const CreateTaskSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(1500).optional().nullable(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  due_date: z.string().optional().nullable(),
  assigned_role: z.string().max(80).optional().nullable(),
  assigned_to: z.string().uuid().optional().nullable(),
  linked_entity_type: z.enum(['invoice', 'party', 'order', 'cashbook']).optional().nullable(),
  linked_entity_id: z.string().max(120).optional().nullable(),
  linked_label: z.string().max(200).optional().nullable(),
  linked_url: z.string().max(300).optional().nullable(),
});

tasksRouter.post('/', validateBody(CreateTaskSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const body = req.body as z.infer<typeof CreateTaskSchema>;

    const { data, error } = await supabase
      .from('tasks')
      .insert({
        organization_id: orgId,
        title: body.title.trim(),
        description: body.description?.trim() || null,
        priority: body.priority,
        status: 'todo',
        due_date: body.due_date || null,
        assigned_role: body.assigned_role || null,
        assigned_to: body.assigned_to || (body.assigned_role ? null : req.auth!.userId),
        linked_entity_type: body.linked_entity_type || null,
        linked_entity_id: body.linked_entity_id || null,
        linked_label: body.linked_label || null,
        linked_url: body.linked_url || null,
        created_by: req.auth!.userId,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(400, 'TASK_CREATE_FAILED', error?.message ?? 'Failed to create task');
    }

    await supabase.from('audit_logs').insert({
      organization_id: orgId,
      actor_id: req.auth!.userId,
      action: 'task.created',
      entity_type: 'tasks',
      entity_id: data.id,
      after_state: {
        title: data.title,
        assigned_role: data.assigned_role,
        assigned_to: data.assigned_to,
        priority: data.priority,
      },
    });

    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

const UpdateTaskSchema = z.object({
  status: z.enum(['todo', 'in_progress', 'review', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  due_date: z.string().optional().nullable(),
  assigned_role: z.string().max(80).optional().nullable(),
  assigned_to: z.string().uuid().optional().nullable(),
  completion_note: z.string().max(1000).optional().nullable(),
});

tasksRouter.patch('/:id', validateBody(UpdateTaskSchema), async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const taskId = String(req.params.id);
    const body = req.body as z.infer<typeof UpdateTaskSchema>;

    const { data: existing } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', taskId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!existing) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    if (!isTaskVisibleToUser(existing, req.auth!.userId, req.auth!.roles)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this task');
    }

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.status !== undefined) {
      patch.status = body.status;
      patch.completed_at = body.status === 'done' ? new Date().toISOString() : null;
    }
    if (body.completion_note !== undefined) patch.completion_note = body.completion_note;
    if (isOwnerOrAdmin(req.auth!.roles)) {
      if (body.priority !== undefined) patch.priority = body.priority;
      if (body.due_date !== undefined) patch.due_date = body.due_date || null;
      if (body.assigned_role !== undefined) patch.assigned_role = body.assigned_role || null;
      if (body.assigned_to !== undefined) patch.assigned_to = body.assigned_to || null;
    }

    const { data, error } = await supabase
      .from('tasks')
      .update(patch)
      .eq('id', taskId)
      .select('*')
      .single();

    if (error || !data) {
      throw new AppError(400, 'TASK_UPDATE_FAILED', error?.message ?? 'Update failed');
    }

    res.json({ data });
  } catch (err) {
    next(err);
  }
});

tasksRouter.delete('/:id', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const taskId = String(req.params.id);

    const { data: existing } = await supabase
      .from('tasks')
      .select('id, created_by')
      .eq('id', taskId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!existing) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    if (!isOwnerOrAdmin(req.auth!.roles) && existing.created_by !== req.auth!.userId) {
      throw new AppError(403, 'FORBIDDEN', 'Only Owner or creator can delete this task');
    }

    await supabase.from('tasks').delete().eq('id', taskId).eq('organization_id', orgId);
    res.json({ data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// TASK REPLY CHAT & FILE ATTACHMENTS
// ============================================================================
const TASK_ATTACHMENTS_BUCKET = 'invoice-attachments';

interface TaskAttachmentMeta {
  id: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  storage_path: string;
  public_url: string;
}

const TaskCommentAttachmentInputSchema = z.object({
  file_name: z.string().min(1).max(200),
  mime_type: z.string().min(1).max(120),
  data_base64: z.string().min(1),
});

const CreateTaskCommentSchema = z.object({
  message: z.string().max(3000).optional().nullable(),
  attachments: z.array(TaskCommentAttachmentInputSchema).max(5).optional(),
});

function sanitizeFileName(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120) || 'file';
}

tasksRouter.get('/:id/comments', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const taskId = String(req.params.id);

    const { data: task } = await supabase
      .from('tasks')
      .select('id, assigned_to, assigned_role, created_by')
      .eq('id', taskId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
    if (!isTaskVisibleToUser(task, req.auth!.userId, req.auth!.roles)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this task');
    }

    const [commentsRes, profRes, urRes, rolesRes] = await Promise.all([
      supabase
        .from('task_comments')
        .select('*')
        .eq('organization_id', orgId)
        .eq('task_id', taskId)
        .order('created_at', { ascending: true }),
      supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('organization_id', orgId),
      supabase.from('user_roles').select('user_id, role_id'),
      supabase.from('roles').select('id, code, name').eq('organization_id', orgId),
    ]);

    if (commentsRes.error) {
      throw new AppError(500, 'COMMENTS_FETCH_FAILED', commentsRes.error.message);
    }

    const profMap = new Map<string, { name: string; email: string }>();
    for (const p of profRes.data ?? []) {
      profMap.set(p.id, { name: p.full_name || p.email || 'Staff', email: p.email || '' });
    }

    const roleNameById = new Map<string, string>();
    for (const r of rolesRes.data ?? []) {
      roleNameById.set(r.id, r.name || r.code);
    }

    const userRoleNames = new Map<string, string[]>();
    for (const ur of urRes.data ?? []) {
      const rName = roleNameById.get(ur.role_id);
      if (!rName) continue;
      const list = userRoleNames.get(ur.user_id) ?? [];
      if (!list.includes(rName)) list.push(rName);
      userRoleNames.set(ur.user_id, list);
    }

    const rows = (commentsRes.data ?? []).map((c) => {
      const sender = c.sender_id ? profMap.get(c.sender_id) : undefined;
      return {
        ...c,
        sender_name: sender?.name ?? 'Staff',
        sender_email: sender?.email ?? '',
        sender_role: c.sender_id ? (userRoleNames.get(c.sender_id)?.[0] ?? null) : null,
        is_mine: Boolean(c.sender_id && c.sender_id === req.auth!.userId),
        attachments: Array.isArray(c.attachments) ? c.attachments : [],
      };
    });

    res.json({ data: rows });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post(
  '/:id/comments',
  validateBody(CreateTaskCommentSchema),
  async (req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const orgId = req.auth!.organizationId;
      const taskId = String(req.params.id);
      const body = req.body as z.infer<typeof CreateTaskCommentSchema>;
      const cleanMessage = body.message?.trim() || '';
      const rawFiles = body.attachments ?? [];

      if (!cleanMessage && rawFiles.length === 0) {
        throw new AppError(400, 'EMPTY_COMMENT', 'Enter a message or attach at least one file.');
      }

      const { data: task } = await supabase
        .from('tasks')
        .select('id, assigned_to, assigned_role, created_by')
        .eq('id', taskId)
        .eq('organization_id', orgId)
        .maybeSingle();

      if (!task) throw new AppError(404, 'TASK_NOT_FOUND', 'Task not found');
      if (!isTaskVisibleToUser(task, req.auth!.userId, req.auth!.roles)) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this task');
      }

      const uploaded: TaskAttachmentMeta[] = [];
      for (const file of rawFiles) {
        const base64Clean = file.data_base64.includes(',')
          ? (file.data_base64.split(',')[1] ?? '')
          : file.data_base64;
        const buf = Buffer.from(base64Clean, 'base64');
        if (buf.byteLength === 0) continue;
        if (buf.byteLength > 10 * 1024 * 1024) {
          throw new AppError(400, 'FILE_TOO_LARGE', `"${file.file_name}" exceeds 10 MB limit.`);
        }

        const safeName = sanitizeFileName(file.file_name);
        const fileId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const storagePath = `tasks/${orgId}/${taskId}/${fileId}_${safeName}`;

        const { error: upErr } = await supabase.storage
          .from(TASK_ATTACHMENTS_BUCKET)
          .upload(storagePath, buf, {
            contentType: file.mime_type || 'application/octet-stream',
            upsert: false,
          });

        if (upErr) {
          throw new AppError(500, 'UPLOAD_FAILED', upErr.message);
        }

        const { data: pub } = supabase.storage
          .from(TASK_ATTACHMENTS_BUCKET)
          .getPublicUrl(storagePath);

        uploaded.push({
          id: fileId,
          file_name: file.file_name,
          mime_type: file.mime_type || 'application/octet-stream',
          file_size_bytes: buf.byteLength,
          storage_path: storagePath,
          public_url: pub.publicUrl,
        });
      }

      const { data: inserted, error: insErr } = await supabase
        .from('task_comments')
        .insert({
          organization_id: orgId,
          task_id: taskId,
          sender_id: req.auth!.userId,
          message: cleanMessage || null,
          attachments: uploaded,
        })
        .select('*')
        .single();

      if (insErr || !inserted) {
        throw new AppError(400, 'COMMENT_SAVE_FAILED', insErr?.message ?? 'Failed to save reply');
      }

      await supabase
        .from('tasks')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', taskId)
        .eq('organization_id', orgId);

      // Enrich saved comment immediately so sender sees the full bubble with 0ms lag
      const [profRes, urRes, rolesRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('full_name, email')
          .eq('id', req.auth!.userId)
          .maybeSingle(),
        supabase.from('user_roles').select('role_id').eq('user_id', req.auth!.userId),
        supabase.from('roles').select('id, code, name').eq('organization_id', orgId),
      ]);
      const roleNameById = new Map<string, string>();
      for (const r of rolesRes.data ?? []) {
        roleNameById.set(r.id, r.name || r.code);
      }
      const firstRoleId = urRes.data?.[0]?.role_id;
      const senderRole = firstRoleId ? (roleNameById.get(firstRoleId) ?? null) : null;

      res.status(201).json({
        data: {
          ...inserted,
          sender_name: profRes.data?.full_name || profRes.data?.email || req.auth!.email || 'Staff',
          sender_email: profRes.data?.email || req.auth!.email || '',
          sender_role: senderRole,
          is_mine: true,
          attachments: uploaded,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

tasksRouter.delete('/:id/comments/:commentId', async (req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const orgId = req.auth!.organizationId;
    const taskId = String(req.params.id);
    const commentId = String(req.params.commentId);

    const { data: existing } = await supabase
      .from('task_comments')
      .select('id, sender_id, attachments')
      .eq('id', commentId)
      .eq('task_id', taskId)
      .eq('organization_id', orgId)
      .maybeSingle();

    if (!existing) throw new AppError(404, 'COMMENT_NOT_FOUND', 'Reply not found');
    if (!isOwnerOrAdmin(req.auth!.roles) && existing.sender_id !== req.auth!.userId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the sender or Owner can delete this reply');
    }

    const attList = Array.isArray(existing.attachments)
      ? (existing.attachments as TaskAttachmentMeta[])
      : [];
    const paths = attList.map((a) => a.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from(TASK_ATTACHMENTS_BUCKET).remove(paths).catch(() => {});
    }

    await supabase.from('task_comments').delete().eq('id', commentId).eq('organization_id', orgId);
    res.json({ data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});
