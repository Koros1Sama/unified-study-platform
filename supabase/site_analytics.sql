-- ==============================================================================
-- المنصة التعليمية الموحدة — نظام الإحصائيات الموحّد بدون تكرار + تتبّع تقدّم الفيديو
-- Deduplicated Unique Visitors · Exact Per-Video Progress & 20-Slice Retention
-- Strict RLS (Zero Public SELECT) · Verified auth.uid() · Atomic Upsert RPCs
-- Works seamlessly on BOTH Vercel (/api/analytics) AND GitHub Pages (Direct RPC)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. جدول الزوار الفريدين للموقع (صف واحد فقط لكل شخص — مستحيل التكرار!)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.analytics_visitors (
  person_key TEXT PRIMARY KEY, -- 'u:<auth_uid>' أو 'v:<visitor_uuid>'
  visitor_id TEXT NOT NULL,
  user_id UUID NULL,
  display_name TEXT NOT NULL DEFAULT '',
  device_type TEXT NOT NULL DEFAULT 'unknown' CHECK (device_type IN ('mobile', 'tablet', 'desktop', 'unknown')),
  is_pwa BOOLEAN NOT NULL DEFAULT FALSE,
  origin_host TEXT NOT NULL DEFAULT '',
  last_subject TEXT NOT NULL DEFAULT '',
  last_view TEXT NOT NULL DEFAULT '',
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_visit_date DATE NOT NULL DEFAULT CURRENT_DATE,
  visit_days INT NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_analytics_visitors_last_seen
  ON public.analytics_visitors (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_visitors_visitor_id
  ON public.analytics_visitors (visitor_id);
CREATE INDEX IF NOT EXISTS idx_analytics_visitors_last_date
  ON public.analytics_visitors (last_visit_date DESC);

-- ------------------------------------------------------------------------------
-- 2. جدول تقدّم مشاهدة الفيديوهات لكل مشاهد فريد (صف واحد لكل شخص × فيديو)
--    segments_mask: قناع 20-بت (كل بت = شريحة 5% من مدة الفيديو تمت مشاهدتها فعلياً)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.analytics_video_progress (
  person_key TEXT NOT NULL,
  video_slug TEXT NOT NULL,
  subject_code TEXT NOT NULL DEFAULT '',
  duration_sec REAL NOT NULL DEFAULT 0,
  max_sec REAL NOT NULL DEFAULT 0,
  last_sec REAL NOT NULL DEFAULT 0,
  max_pct SMALLINT NOT NULL DEFAULT 0 CHECK (max_pct BETWEEN 0 AND 100),
  segments_mask INT NOT NULL DEFAULT 0 CHECK (segments_mask BETWEEN 0 AND 1048575),
  watched_sec REAL NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  downloaded BOOLEAN NOT NULL DEFAULT FALSE,
  play_sessions INT NOT NULL DEFAULT 0,
  first_opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_watched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (person_key, video_slug)
);

CREATE INDEX IF NOT EXISTS idx_analytics_video_slug
  ON public.analytics_video_progress (video_slug, last_watched_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_video_subject
  ON public.analytics_video_progress (subject_code, last_watched_at DESC);

-- ------------------------------------------------------------------------------
-- 3. دالة مساعدة لحساب عدد البتات المفعّلة في قناع 20-بت (دقة 5%)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.usp_popcount20(mask INT)
RETURNS INT
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT length(replace((GREATEST(0, LEAST(1048575, COALESCE(mask, 0)))::bit(20))::text, '0', ''));
$$;

-- ------------------------------------------------------------------------------
-- 4. دالة ذرية لتسجيل زيارة الموقع بدون تكرار + دمج آمن وموثّق عبر auth.uid()
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_site_visit(
  p_visitor_id TEXT,
  p_user_id UUID DEFAULT NULL,
  p_display_name TEXT DEFAULT '',
  p_subject TEXT DEFAULT '',
  p_view TEXT DEFAULT '',
  p_device_type TEXT DEFAULT 'unknown',
  p_is_pwa BOOLEAN DEFAULT FALSE,
  p_origin_host TEXT DEFAULT ''
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vid TEXT := left(btrim(COALESCE(p_visitor_id, '')), 64);
  -- أمن حرج: لا نثق أبداً بـ p_user_id القادم من العميل؛ نقبله فقط لـ service_role، وإلا نأخذ auth.uid() الموثّق!
  v_uid UUID := CASE
    WHEN COALESCE(auth.role(), '') = 'service_role' THEN p_user_id
    ELSE auth.uid()
  END;
  v_key TEXT;
  v_anon_key TEXT;
  v_dev TEXT := CASE
    WHEN p_device_type IN ('mobile', 'tablet', 'desktop') THEN p_device_type
    ELSE 'unknown'
  END;
  -- لا نسمح للزوار المجهولين بحقن أسماء عشوائية؛ الاسم يُحفظ فقط للحسابات الموثّقة
  v_name TEXT := CASE WHEN v_uid IS NOT NULL THEN left(btrim(COALESCE(p_display_name, '')), 80) ELSE '' END;
  v_sub TEXT := left(btrim(COALESCE(p_subject, '')), 32);
  v_view TEXT := left(btrim(COALESCE(p_view, '')), 32);
  v_host TEXT := left(btrim(COALESCE(p_origin_host, '')), 120);
  v_old public.analytics_visitors%ROWTYPE;
BEGIN
  IF char_length(v_vid) < 8 THEN
    RETURN;
  END IF;

  v_anon_key := 'v:' || v_vid;
  v_key := CASE WHEN v_uid IS NOT NULL THEN 'u:' || v_uid::text ELSE v_anon_key END;

  -- عند تسجيل دخول طالب كان يتصفح مجهولاً، ندمج سجله ذرياً عبر DELETE ... RETURNING منعاً لسباق التزامن!
  IF v_uid IS NOT NULL THEN
    DELETE FROM public.analytics_visitors
    WHERE person_key = v_anon_key
    RETURNING * INTO v_old;

    IF FOUND THEN
      INSERT INTO public.analytics_visitors (
        person_key, visitor_id, user_id, display_name, device_type, is_pwa, origin_host,
        last_subject, last_view, first_seen_at, last_seen_at, last_visit_date, visit_days
      ) VALUES (
        v_key, v_vid, v_uid, v_name, v_dev, COALESCE(p_is_pwa, FALSE), v_host,
        v_sub, v_view, v_old.first_seen_at, NOW(), CURRENT_DATE,
        GREATEST(1, v_old.visit_days) + CASE WHEN v_old.last_visit_date < CURRENT_DATE THEN 1 ELSE 0 END
      )
      ON CONFLICT (person_key) DO UPDATE SET
        visitor_id = EXCLUDED.visitor_id,
        user_id = EXCLUDED.user_id,
        display_name = CASE WHEN EXCLUDED.display_name <> '' THEN EXCLUDED.display_name ELSE public.analytics_visitors.display_name END,
        device_type = EXCLUDED.device_type,
        is_pwa = public.analytics_visitors.is_pwa OR EXCLUDED.is_pwa,
        origin_host = CASE WHEN EXCLUDED.origin_host <> '' THEN EXCLUDED.origin_host ELSE public.analytics_visitors.origin_host END,
        last_subject = CASE WHEN EXCLUDED.last_subject <> '' THEN EXCLUDED.last_subject ELSE public.analytics_visitors.last_subject END,
        last_view = CASE WHEN EXCLUDED.last_view <> '' THEN EXCLUDED.last_view ELSE public.analytics_visitors.last_view END,
        first_seen_at = LEAST(public.analytics_visitors.first_seen_at, EXCLUDED.first_seen_at),
        last_seen_at = NOW(),
        visit_days = GREATEST(public.analytics_visitors.visit_days, EXCLUDED.visit_days)
          + CASE WHEN public.analytics_visitors.last_visit_date < CURRENT_DATE THEN 1 ELSE 0 END,
        last_visit_date = CURRENT_DATE;

      -- نقل ودمج سجلات الفيديو ذرياً عبر CTE DELETE ... RETURNING (مستحيل مضاعفة play_sessions!)
      WITH moved AS (
        DELETE FROM public.analytics_video_progress
        WHERE person_key = v_anon_key
        RETURNING *
      )
      INSERT INTO public.analytics_video_progress (
        person_key, video_slug, subject_code, duration_sec, max_sec, last_sec, max_pct,
        segments_mask, watched_sec, completed, downloaded, play_sessions, first_opened_at, last_watched_at
      )
      SELECT
        v_key, video_slug, subject_code, duration_sec, max_sec, last_sec, max_pct,
        segments_mask, watched_sec, completed, downloaded, play_sessions, first_opened_at, last_watched_at
      FROM moved
      ON CONFLICT (person_key, video_slug) DO UPDATE SET
        duration_sec = GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec),
        max_sec = GREATEST(public.analytics_video_progress.max_sec, EXCLUDED.max_sec),
        last_sec = CASE
          WHEN EXCLUDED.last_watched_at >= public.analytics_video_progress.last_watched_at AND EXCLUDED.last_sec > 0 THEN EXCLUDED.last_sec
          ELSE public.analytics_video_progress.last_sec
        END,
        max_pct = CASE
          WHEN GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec) > 0 THEN
            LEAST(100, GREATEST(0, ROUND((GREATEST(public.analytics_video_progress.max_sec, EXCLUDED.max_sec) / GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec)) * 100)::INT))::SMALLINT
          ELSE GREATEST(public.analytics_video_progress.max_pct, EXCLUDED.max_pct)
        END,
        segments_mask = (public.analytics_video_progress.segments_mask | EXCLUDED.segments_mask),
        watched_sec = LEAST(
          GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec, 1),
          (public.usp_popcount20(public.analytics_video_progress.segments_mask | EXCLUDED.segments_mask) / 20.0)
            * GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec)
        ),
        completed = public.analytics_video_progress.completed
          OR EXCLUDED.completed
          OR (public.usp_popcount20(public.analytics_video_progress.segments_mask | EXCLUDED.segments_mask) >= 17),
        downloaded = public.analytics_video_progress.downloaded OR EXCLUDED.downloaded,
        play_sessions = public.analytics_video_progress.play_sessions + EXCLUDED.play_sessions,
        first_opened_at = LEAST(public.analytics_video_progress.first_opened_at, EXCLUDED.first_opened_at),
        last_watched_at = GREATEST(public.analytics_video_progress.last_watched_at, EXCLUDED.last_watched_at);

      RETURN;
    END IF;
  END IF;

  INSERT INTO public.analytics_visitors (
    person_key, visitor_id, user_id, display_name, device_type, is_pwa, origin_host,
    last_subject, last_view, first_seen_at, last_seen_at, last_visit_date, visit_days
  ) VALUES (
    v_key, v_vid, v_uid, v_name, v_dev, COALESCE(p_is_pwa, FALSE), v_host,
    v_sub, v_view, NOW(), NOW(), CURRENT_DATE, 1
  )
  ON CONFLICT (person_key) DO UPDATE SET
    visitor_id = EXCLUDED.visitor_id,
    user_id = COALESCE(EXCLUDED.user_id, public.analytics_visitors.user_id),
    display_name = CASE WHEN EXCLUDED.display_name <> '' THEN EXCLUDED.display_name ELSE public.analytics_visitors.display_name END,
    device_type = EXCLUDED.device_type,
    is_pwa = public.analytics_visitors.is_pwa OR EXCLUDED.is_pwa,
    origin_host = CASE WHEN EXCLUDED.origin_host <> '' THEN EXCLUDED.origin_host ELSE public.analytics_visitors.origin_host END,
    last_subject = CASE WHEN EXCLUDED.last_subject <> '' THEN EXCLUDED.last_subject ELSE public.analytics_visitors.last_subject END,
    last_view = CASE WHEN EXCLUDED.last_view <> '' THEN EXCLUDED.last_view ELSE public.analytics_visitors.last_view END,
    last_seen_at = NOW(),
    visit_days = public.analytics_visitors.visit_days
      + CASE WHEN public.analytics_visitors.last_visit_date < CURRENT_DATE THEN 1 ELSE 0 END,
    last_visit_date = CURRENT_DATE;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. دالة ذرية لتحديث تقدّم الفيديو بدقة (منع التضخيم بالقفز + توثيق auth.uid())
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_video_progress(
  p_visitor_id TEXT,
  p_user_id UUID DEFAULT NULL,
  p_video_slug TEXT DEFAULT '',
  p_subject_code TEXT DEFAULT '',
  p_duration_sec REAL DEFAULT 0,
  p_current_sec REAL DEFAULT 0,
  p_max_sec REAL DEFAULT 0,
  p_segments_mask INT DEFAULT 0,
  p_downloaded BOOLEAN DEFAULT FALSE,
  p_is_new_open BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vid TEXT := left(btrim(COALESCE(p_visitor_id, '')), 64);
  v_uid UUID := CASE
    WHEN COALESCE(auth.role(), '') = 'service_role' THEN p_user_id
    ELSE auth.uid()
  END;
  v_slug TEXT := left(btrim(COALESCE(p_video_slug, '')), 96);
  v_sub TEXT := left(btrim(COALESCE(p_subject_code, '')), 32);
  v_key TEXT;
  v_dur REAL := GREATEST(0, LEAST(14400, COALESCE(p_duration_sec, 0)));
  v_cur REAL := GREATEST(0, LEAST(14400, COALESCE(p_current_sec, 0)));
  -- max_sec يعكس أقصى نقطة مشاهدة حقيقية فقط (لا نرفعه قسراً بقيمة القفز v_cur!)
  v_max REAL := GREATEST(0, LEAST(14400, COALESCE(p_max_sec, 0)));
  v_mask INT := GREATEST(0, LEAST(1048575, COALESCE(p_segments_mask, 0)));
  v_pct SMALLINT;
  v_watched REAL;
  v_done BOOLEAN;
  v_sessions INT := CASE WHEN p_is_new_open THEN 1 ELSE 0 END;
BEGIN
  IF char_length(v_vid) < 8 OR char_length(v_slug) < 2 THEN
    RETURN;
  END IF;

  IF v_dur > 0 THEN
    v_cur := LEAST(v_dur, v_cur);
    v_max := LEAST(v_dur, v_max);
    v_pct := LEAST(100, GREATEST(0, ROUND((v_max / v_dur) * 100)::INT))::SMALLINT;
    v_watched := LEAST(v_dur, (public.usp_popcount20(v_mask) / 20.0) * v_dur);
  ELSE
    v_pct := 0;
    v_watched := 0;
  END IF;

  -- الاكتمال يُحتسب فقط بمشاهدة فعلية لـ >= 85% من شرائح الفيديو (17 من 20 شريحة) لمنع تضخيم القفز للنهاية
  v_done := (public.usp_popcount20(v_mask) >= 17);
  v_key := CASE WHEN v_uid IS NOT NULL THEN 'u:' || v_uid::text ELSE 'v:' || v_vid END;

  -- تأكد من وجود سجل الزائر أولاً
  INSERT INTO public.analytics_visitors (
    person_key, visitor_id, user_id, last_subject, last_view, first_seen_at, last_seen_at, last_visit_date, visit_days
  ) VALUES (
    v_key, v_vid, v_uid, v_sub, 'videos', NOW(), NOW(), CURRENT_DATE, 1
  )
  ON CONFLICT (person_key) DO UPDATE SET
    last_seen_at = NOW(),
    last_subject = CASE WHEN EXCLUDED.last_subject <> '' THEN EXCLUDED.last_subject ELSE public.analytics_visitors.last_subject END,
    last_view = 'videos',
    visit_days = public.analytics_visitors.visit_days
      + CASE WHEN public.analytics_visitors.last_visit_date < CURRENT_DATE THEN 1 ELSE 0 END,
    last_visit_date = CURRENT_DATE;

  INSERT INTO public.analytics_video_progress (
    person_key, video_slug, subject_code, duration_sec, max_sec, last_sec, max_pct,
    segments_mask, watched_sec, completed, downloaded, play_sessions, first_opened_at, last_watched_at
  ) VALUES (
    v_key, v_slug, v_sub, v_dur, v_max, v_cur, v_pct,
    v_mask, v_watched, v_done, COALESCE(p_downloaded, FALSE), v_sessions, NOW(), NOW()
  )
  ON CONFLICT (person_key, video_slug) DO UPDATE SET
    subject_code = CASE WHEN EXCLUDED.subject_code <> '' THEN EXCLUDED.subject_code ELSE public.analytics_video_progress.subject_code END,
    duration_sec = GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec),
    max_sec = GREATEST(public.analytics_video_progress.max_sec, EXCLUDED.max_sec),
    -- لا نصفر last_sec عند نبضة تحميل فقط (downloaded-only) بدون تشغيل!
    last_sec = CASE
      WHEN EXCLUDED.last_sec > 0 OR p_is_new_open OR NOT COALESCE(p_downloaded, FALSE) THEN EXCLUDED.last_sec
      ELSE public.analytics_video_progress.last_sec
    END,
    max_pct = CASE
      WHEN GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec) > 0 THEN
        LEAST(100, GREATEST(0, ROUND((GREATEST(public.analytics_video_progress.max_sec, EXCLUDED.max_sec) / GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec)) * 100)::INT))::SMALLINT
      ELSE GREATEST(public.analytics_video_progress.max_pct, EXCLUDED.max_pct)
    END,
    segments_mask = (public.analytics_video_progress.segments_mask | EXCLUDED.segments_mask),
    watched_sec = LEAST(
      GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec, 1),
      (public.usp_popcount20(public.analytics_video_progress.segments_mask | EXCLUDED.segments_mask) / 20.0)
        * GREATEST(public.analytics_video_progress.duration_sec, EXCLUDED.duration_sec)
    ),
    completed = public.analytics_video_progress.completed
      OR (public.usp_popcount20(public.analytics_video_progress.segments_mask | EXCLUDED.segments_mask) >= 17),
    downloaded = public.analytics_video_progress.downloaded OR EXCLUDED.downloaded,
    play_sessions = public.analytics_video_progress.play_sessions + CASE WHEN p_is_new_open THEN 1 ELSE 0 END,
    last_watched_at = NOW();
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. سياسات الأمان الصارمة (RLS): لا قراءة للعامة نهائياً — القراءة حصراً عبر المشرف!
-- ------------------------------------------------------------------------------
ALTER TABLE public.analytics_visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_video_progress ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.analytics_visitors, public.analytics_video_progress FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.analytics_visitors, public.analytics_video_progress TO service_role;

GRANT EXECUTE ON FUNCTION public.record_site_visit(TEXT, UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT)
  TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_video_progress(TEXT, UUID, TEXT, TEXT, REAL, REAL, REAL, INT, BOOLEAN, BOOLEAN)
  TO anon, authenticated, service_role;
