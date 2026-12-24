-- The parts of the live Supabase database that the chart needs, for a local
-- practice copy. Rebuilt from supabase/migrations, src/integrations/supabase/
-- types.ts and the Sprint 04 brief, because the weekend tables were never
-- committed. Never run this on the live database.
DO $$
DECLARE role_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', role_name);
    END IF;
  END LOOP;
END $$;
ALTER ROLE service_role BYPASSRLS;

CREATE SCHEMA auth;
CREATE TABLE auth.users (id UUID PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
  SELECT (NULLIF(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  is_admin BOOLEAN NOT NULL DEFAULT false
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read their own role" ON public.user_roles
  FOR SELECT USING (user_id = auth.uid()::text);

CREATE TABLE public.scheduled_albums (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  spotify_album_id TEXT NOT NULL,
  album_name TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  artwork_url TEXT NOT NULL,
  track_count INTEGER NOT NULL,
  scheduled_date DATE NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'current', 'completed')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id)
);

CREATE TABLE public.scheduled_album_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheduled_album_id UUID NOT NULL REFERENCES public.scheduled_albums(id) ON DELETE CASCADE,
  spotify_track_id TEXT NOT NULL,
  track_name TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  track_number INTEGER NOT NULL,
  duration_ms INTEGER,
  artwork_url TEXT,
  preview_url TEXT,
  spotify_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX ON public.scheduled_album_tracks(scheduled_album_id);

CREATE TABLE public.song_votes (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id TEXT NOT NULL,
  ip_address TEXT,
  fingerprint_hash TEXT,
  is_bot BOOLEAN NOT NULL DEFAULT false,
  voted_at TIMESTAMPTZ DEFAULT NOW(),
  scheduled_date DATE,
  scheduled_track_id UUID REFERENCES public.scheduled_album_tracks(id)
);
CREATE INDEX ON public.song_votes(scheduled_date);

CREATE TABLE public.weekend_bracket_tracks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start_date DATE NOT NULL,
  source_date DATE NOT NULL,
  scheduled_track_id UUID NOT NULL REFERENCES public.scheduled_album_tracks(id) ON DELETE CASCADE,
  day_rank INTEGER NOT NULL CHECK (day_rank BETWEEN 1 AND 2),
  vote_count INTEGER NOT NULL DEFAULT 0,
  tiebreak_used BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (week_start_date, source_date, day_rank)
);

CREATE TABLE public.sunday_finalists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start_date DATE NOT NULL,
  scheduled_track_id UUID NOT NULL REFERENCES public.scheduled_album_tracks(id) ON DELETE CASCADE,
  saturday_rank INTEGER NOT NULL CHECK (saturday_rank BETWEEN 1 AND 10),
  vote_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (week_start_date, saturday_rank)
);

CREATE TABLE public.weekly_champions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start_date DATE NOT NULL,
  scheduled_track_id UUID NOT NULL REFERENCES public.scheduled_album_tracks(id) ON DELETE CASCADE,
  final_rank INTEGER NOT NULL CHECK (final_rank BETWEEN 1 AND 3),
  vote_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (week_start_date, final_rank)
);

DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'scheduled_albums', 'scheduled_album_tracks', 'song_votes',
    'weekend_bracket_tracks', 'sunday_finalists', 'weekly_champions'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('CREATE POLICY "Anyone can read" ON public.%I FOR SELECT USING (true)', table_name);
  END LOOP;
END $$;
CREATE POLICY "Allow admins to delete votes" ON public.song_votes FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid()::text AND r.is_admin));

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT DELETE ON public.song_votes TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
