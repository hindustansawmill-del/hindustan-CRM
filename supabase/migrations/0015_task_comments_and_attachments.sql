-- 0015: Task Reply Chat Thread & File Attachments

CREATE TABLE IF NOT EXISTS public.task_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  message TEXT,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_task_comments_task_created
  ON public.task_comments (task_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_task_comments_org
  ON public.task_comments (organization_id, created_at DESC);

ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_full_task_comments" ON public.task_comments;
CREATE POLICY "service_role_full_task_comments"
  ON public.task_comments FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "task_comments_org" ON public.task_comments;
CREATE POLICY "task_comments_org" ON public.task_comments
  FOR ALL TO authenticated
  USING (organization_id = public.current_user_org_id())
  WITH CHECK (organization_id = public.current_user_org_id());

GRANT ALL ON public.task_comments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_comments TO authenticated;

NOTIFY pgrst, 'reload schema';
