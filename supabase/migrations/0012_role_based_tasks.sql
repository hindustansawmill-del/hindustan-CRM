-- ============================================================================
-- Migration 0012: Role-Based Owner Tasks, Templates & Record Links
-- ============================================================================

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS assigned_role TEXT,
  ADD COLUMN IF NOT EXISTS linked_entity_type TEXT,
  ADD COLUMN IF NOT EXISTS linked_entity_id TEXT,
  ADD COLUMN IF NOT EXISTS linked_label TEXT,
  ADD COLUMN IF NOT EXISTS linked_url TEXT,
  ADD COLUMN IF NOT EXISTS completion_note TEXT,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_tasks_org_role_status
  ON public.tasks (organization_id, status, assigned_role, assigned_to);
