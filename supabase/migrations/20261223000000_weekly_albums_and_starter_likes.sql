-- Weekly album ranking and automatic starter likes.

-- ============================================
-- Weekly album ranking
-- ============================================
CREATE TABLE public.weekly_album_rankings (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start_date    DATE NOT NULL,
  scheduled_album_id UUID NOT NULL
    REFERENCES public.scheduled_albums(id) ON DELETE CASCADE,
  final_rank         INTEGER NOT NULL CHECK (final_rank BETWEEN 1 AND 5),
  score              INTEGER NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (week_start_date, final_rank)
);

COMMENT ON TABLE public.weekly_album_rankings IS 'The Monday to Friday albums of each week, ranked once the week ends';
COMMENT ON COLUMN public.weekly_album_rankings.score IS 'Likes on the album''s five most liked songs, on the day it was featured';

CREATE INDEX idx_weekly_album_rankings_album
  ON public.weekly_album_rankings(scheduled_album_id);

ALTER TABLE public.weekly_album_rankings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can view weekly album rankings"
ON public.weekly_album_rankings FOR SELECT
USING (true);

GRANT SELECT ON public.weekly_album_rankings TO anon, authenticated;
GRANT ALL ON public.weekly_album_rankings TO service_role;

-- ============================================
-- Starter likes
-- ============================================
ALTER TABLE public.song_votes
  ADD COLUMN is_starter BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.song_votes.is_starter IS 'Added automatically by add_starter_likes, not cast by a visitor';

CREATE INDEX idx_song_votes_starter
  ON public.song_votes(scheduled_date, scheduled_track_id)
  WHERE is_starter;

ALTER TABLE public.scheduled_album_tracks
  ADD COLUMN popularity INTEGER CHECK (popularity BETWEEN 0 AND 100);

COMMENT ON COLUMN public.scheduled_album_tracks.popularity IS 'Optional 0 to 100 hint that gives better known songs more starter likes';

-- One row holds the settings.
CREATE TABLE public.starter_like_settings (
  id         BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  enabled    BOOLEAN NOT NULL DEFAULT false,
  min_likes  INTEGER NOT NULL DEFAULT 5,
  max_likes  INTEGER NOT NULL DEFAULT 25,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (min_likes >= 0 AND min_likes <= max_likes AND max_likes <= 50)
);

INSERT INTO public.starter_like_settings (id) VALUES (true);

ALTER TABLE public.starter_like_settings ENABLE ROW LEVEL SECURITY;

-- Public, because the chart tells visitors when starter likes are on.
CREATE POLICY "Anyone can view starter like settings"
ON public.starter_like_settings FOR SELECT
USING (true);

CREATE POLICY "Admins can update starter like settings"
ON public.starter_like_settings FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = (SELECT auth.uid())::text
    AND user_roles.is_admin = true
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = (SELECT auth.uid())::text
    AND user_roles.is_admin = true
  )
);

GRANT SELECT ON public.starter_like_settings TO anon, authenticated;
GRANT UPDATE ON public.starter_like_settings TO authenticated;
GRANT ALL ON public.starter_like_settings TO service_role;

-- Gives every song that is up for voting on a date its starter likes, once.
-- Weekdays use that day's album, Saturday the bracket, Sunday the finalists.
-- Runs hourly, so a song that joins the bracket late still gets its likes and
-- one that drops out loses them.
CREATE OR REPLACE FUNCTION public.add_starter_likes(p_date DATE)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  settings   public.starter_like_settings%ROWTYPE;
  week_start DATE := date_trunc('week', p_date)::date;
  candidates UUID[];
  added      INTEGER;
BEGIN
  SELECT * INTO settings FROM public.starter_like_settings;
  IF NOT FOUND OR NOT settings.enabled THEN
    RETURN 0;
  END IF;

  -- Two overlapping runs must not both add likes for the same date.
  PERFORM pg_advisory_xact_lock(hashtext('add_starter_likes'), p_date - DATE '2000-01-01');

  candidates := CASE EXTRACT(ISODOW FROM p_date)::int
    WHEN 6 THEN ARRAY(
      SELECT scheduled_track_id FROM public.weekend_bracket_tracks
      WHERE week_start_date = week_start)
    WHEN 7 THEN ARRAY(
      SELECT scheduled_track_id FROM public.sunday_finalists
      WHERE week_start_date = week_start)
    ELSE ARRAY(
      SELECT t.id FROM public.scheduled_album_tracks t
      JOIN public.scheduled_albums a ON a.id = t.scheduled_album_id
      WHERE a.scheduled_date = p_date)
  END;

  DELETE FROM public.song_votes
  WHERE is_starter
    AND scheduled_date = p_date
    AND NOT (scheduled_track_id = ANY (candidates));

  -- Popular songs usually come first, with enough chance that the order
  -- changes. Likes then fall from the maximum towards the minimum by place,
  -- so a long album gets no advantage over a short one.
  WITH placed AS (
    SELECT id, row_number() OVER (
      ORDER BY COALESCE(popularity, 50) * (0.5 + random()) DESC
    ) AS place
    FROM public.scheduled_album_tracks
    WHERE id = ANY (candidates)
  ),
  amounts AS (
    SELECT id, round(
      settings.min_likes
      + (settings.max_likes - settings.min_likes)
        * power(0.8, place - 1) * (0.7 + 0.3 * random())
    )::int AS likes
    FROM placed
  )
  INSERT INTO public.song_votes (device_id, scheduled_track_id, scheduled_date, is_bot, is_starter)
  SELECT gen_random_uuid(), amounts.id, p_date, true, true
  FROM amounts
  CROSS JOIN LATERAL generate_series(1, amounts.likes)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.song_votes v
    WHERE v.is_starter
      AND v.scheduled_date = p_date
      AND v.scheduled_track_id = amounts.id
  );

  GET DIAGNOSTICS added = ROW_COUNT;
  RETURN added;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.add_starter_likes(DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_starter_likes(DATE) TO service_role;
