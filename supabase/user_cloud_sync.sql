-- ==============================================================================
-- المنصة التعليمية الموحدة — جدول المزامنة السحابية الاختيارية لحسابات الطلاب
-- UNIFIED STUDY PLATFORM — OPTIONAL CLOUD SYNC TABLE (RLS Protected)
-- Stores encrypted-at-rest JSON snapshot of study progress, seen slides,
-- user preferences, and GPA/grades per authenticated user (auth.users).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.user_cloud_sync (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_cloud_sync ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own cloud sync" ON public.user_cloud_sync;
CREATE POLICY "Users can select own cloud sync"
  ON public.user_cloud_sync
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own cloud sync" ON public.user_cloud_sync;
CREATE POLICY "Users can insert own cloud sync"
  ON public.user_cloud_sync
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own cloud sync" ON public.user_cloud_sync;
CREATE POLICY "Users can update own cloud sync"
  ON public.user_cloud_sync
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own cloud sync" ON public.user_cloud_sync;
CREATE POLICY "Users can delete own cloud sync"
  ON public.user_cloud_sync
  FOR DELETE
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.touch_user_cloud_sync_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_cloud_sync_updated_at ON public.user_cloud_sync;
CREATE TRIGGER trg_user_cloud_sync_updated_at
  BEFORE UPDATE ON public.user_cloud_sync
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_user_cloud_sync_updated_at();
