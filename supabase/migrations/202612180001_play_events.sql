-- Gameplay telemetry is client reported and never establishes account identity.
BEGIN;

-- Some installations have no legacy marketing collector. Only its event table is shared.
SET LOCAL lock_timeout = '4s';
CREATE TABLE IF NOT EXISTS public.marketing_events (
  event_id uuid PRIMARY KEY,
  name text NOT NULL,
  occurred_at timestamptz NOT NULL,
  analytics_id uuid NOT NULL,
  session_id uuid NOT NULL,
  environment text NOT NULL,
  platform text NOT NULL,
  build text NOT NULL,
  mode text NOT NULL,
  match_id text,
  campaign jsonb,
  details jsonb,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS marketing_events_recorded_at_idx ON public.marketing_events(recorded_at);
CREATE INDEX IF NOT EXISTS marketing_events_analytics_idx ON public.marketing_events(analytics_id, occurred_at);
ALTER TABLE public.marketing_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.marketing_events TO service_role;

ALTER TABLE public.marketing_events ADD COLUMN IF NOT EXISTS is_play boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.record_play_events(p_events jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  e jsonb;
  d jsonb;
  event_time timestamptz;
  accepted integer := 0;
  event_name text;
  event_mode text;
  allowed_details text[];
  key text;
BEGIN
  IF jsonb_typeof(p_events) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_events) NOT BETWEEN 1 AND 50
    OR octet_length(p_events::text) > 65536 THEN
    RAISE EXCEPTION 'Invalid play event batch' USING ERRCODE = '22023';
  END IF;

  FOR e IN SELECT value FROM jsonb_array_elements(p_events) LOOP
    IF jsonb_typeof(e) IS DISTINCT FROM 'object'
      OR NOT (e ?& ARRAY['event_id','name','occurred_at','analytics_id','session_id','environment','platform','build','mode','match_id','campaign','details'])
      OR (SELECT count(*) FROM jsonb_object_keys(e)) <> 12 THEN
      RAISE EXCEPTION 'Invalid play event fields' USING ERRCODE = '22023';
    END IF;
    event_name := e->>'name';
    event_mode := e->>'mode';
    IF jsonb_typeof(e->'event_id') IS DISTINCT FROM 'string' OR e->>'event_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      OR jsonb_typeof(e->'analytics_id') IS DISTINCT FROM 'string' OR e->>'analytics_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      OR jsonb_typeof(e->'session_id') IS DISTINCT FROM 'string' OR e->>'session_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      OR jsonb_typeof(e->'name') IS DISTINCT FROM 'string'
      OR event_name NOT IN ('session_start','session_activity','game_ready','first_shot','tutorial_start','tutorial_skip','tutorial_complete','match_start','match_shot','first_ringout','match_end','match_abort','upgrade_offer','upgrade_pick','rematch_start','input_issue','shot_result','turn_timeout','connection_state','frame_sample')
      OR jsonb_typeof(e->'environment') IS DISTINCT FROM 'string' OR e->>'environment' NOT IN ('production','development','qa')
      OR jsonb_typeof(e->'platform') IS DISTINCT FROM 'string' OR e->>'platform' NOT IN ('web','android','itch')
      OR jsonb_typeof(e->'mode') IS DISTINCT FROM 'string' OR event_mode NOT IN ('menu','ai','friend','hotseat','tutorial','puzzle','weekly','ranked')
      OR jsonb_typeof(e->'build') IS DISTINCT FROM 'string' OR e->>'build' !~ '^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$'
      OR jsonb_typeof(e->'campaign') IS DISTINCT FROM 'null'
      OR (jsonb_typeof(e->'match_id') IS DISTINCT FROM 'null' AND
        (jsonb_typeof(e->'match_id') IS DISTINCT FROM 'string' OR e->>'match_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')) THEN
      RAISE EXCEPTION 'Invalid play event value' USING ERRCODE = '22023';
    END IF;
    IF (event_name IN ('session_start','session_activity','game_ready') AND event_mode <> 'menu')
      OR (event_name IN ('tutorial_start','tutorial_skip','tutorial_complete') AND event_mode <> 'tutorial')
      OR (event_name IN ('match_start','match_shot','match_end','match_abort','frame_sample') AND event_mode NOT IN ('ai','friend','hotseat','ranked'))
      OR (event_name IN ('first_ringout','upgrade_offer','upgrade_pick') AND event_mode <> 'ai')
      OR (event_name = 'rematch_start' AND event_mode NOT IN ('friend','ranked'))
      OR (event_name = 'first_shot' AND event_mode = 'menu')
      OR (event_name = 'input_issue' AND event_mode NOT IN ('ai','friend','hotseat','ranked','tutorial'))
      OR (event_name IN ('shot_result','turn_timeout') AND event_mode <> 'ai')
      OR (event_name = 'connection_state' AND event_mode NOT IN ('friend','ranked'))
      OR (event_name = 'input_issue' AND (event_mode = 'tutorial') <> (jsonb_typeof(e->'match_id') = 'null'))
      OR (event_name IN ('shot_result','turn_timeout','connection_state','frame_sample') AND jsonb_typeof(e->'match_id') <> 'string')
      OR (event_name IN ('session_start','session_activity','game_ready','tutorial_start','tutorial_skip','tutorial_complete','upgrade_offer','upgrade_pick') AND jsonb_typeof(e->'match_id') <> 'null')
      OR (event_name IN ('match_start','match_shot','first_ringout','match_end','match_abort','rematch_start') AND jsonb_typeof(e->'match_id') <> 'string') THEN
      RAISE EXCEPTION 'Invalid play event mode or match' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(e->'occurred_at') IS DISTINCT FROM 'string'
      OR e->>'occurred_at' !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$' THEN
      RAISE EXCEPTION 'Expected ISO UTC occurred_at' USING ERRCODE = '22023';
    END IF;
    event_time := (e->>'occurred_at')::timestamptz;
    IF event_time > now() + interval '5 minutes' OR event_time < now() - interval '90 days' THEN
      RAISE EXCEPTION 'Play event outside retention window' USING ERRCODE = '22023';
    END IF;
    d := e->'details';
    IF jsonb_typeof(d) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Invalid play event details' USING ERRCODE = '22023';
    END IF;
    allowed_details := CASE event_name
      WHEN 'session_start' THEN ARRAY['first_session']
      WHEN 'tutorial_start' THEN ARRAY['tutorial']
      WHEN 'tutorial_skip' THEN ARRAY['tutorial']
      WHEN 'tutorial_complete' THEN ARRAY['tutorial']
      WHEN 'match_end' THEN ARRAY['outcome','resigned']
      WHEN 'match_abort' THEN ARRAY['reason']
      WHEN 'rematch_start' THEN ARRAY['previous_match_id']
      WHEN 'upgrade_offer' THEN ARRAY['stage']
      WHEN 'upgrade_pick' THEN ARRAY['stage']
      WHEN 'first_ringout' THEN ARRAY['stage']
      WHEN 'input_issue' THEN ARRAY['issue','control']
      WHEN 'shot_result' THEN ARRAY['stage','power','own_out','enemy_out']
      WHEN 'turn_timeout' THEN ARRAY['stage']
      WHEN 'connection_state' THEN ARRAY['state']
      WHEN 'frame_sample' THEN ARRAY['quality']
      ELSE ARRAY[]::text[] END;
    IF event_mode = 'ai' AND event_name IN ('match_start','match_shot','match_end','match_abort','input_issue','frame_sample') THEN
      allowed_details := allowed_details || ARRAY['stage'];
    END IF;
    IF NOT (d ?& allowed_details) OR EXISTS
      (SELECT 1 FROM jsonb_object_keys(d) AS keys(k) WHERE k <> ALL(allowed_details)) THEN
      RAISE EXCEPTION 'Invalid play event details' USING ERRCODE = '22023';
    END IF;
    FOR key IN SELECT jsonb_object_keys(d) LOOP
      IF (key = 'first_session' AND jsonb_typeof(d->key) <> 'boolean')
        OR (key = 'tutorial' AND (jsonb_typeof(d->key) <> 'string' OR d->>key NOT IN ('basic','advanced','quick')))
        OR (key = 'outcome' AND (jsonb_typeof(d->key) <> 'string' OR d->>key NOT IN ('win','loss','draw')))
        OR (key = 'resigned' AND jsonb_typeof(d->key) <> 'boolean')
        OR (key = 'reason' AND (jsonb_typeof(d->key) <> 'string' OR d->>key NOT IN ('menu_exit','restart','disconnected','error')))
        OR (key = 'previous_match_id' AND (jsonb_typeof(d->key) <> 'string' OR d->>key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'))
        OR (key = 'stage' AND (jsonb_typeof(d->key) <> 'number' OR d->>key !~ '^(10|[1-9])$'))
        OR (key = 'issue' AND (jsonb_typeof(d->key) <> 'string' OR d->>key NOT IN ('weak','rejected','cancelled','interrupted','error')))
        OR (key = 'control' AND (jsonb_typeof(d->key) <> 'string' OR d->>key NOT IN ('classic','billiards')))
        OR (key = 'power' AND (jsonb_typeof(d->key) <> 'string' OR d->>key NOT IN ('low','medium','high')))
        OR (key IN ('own_out','enemy_out') AND jsonb_typeof(d->key) <> 'boolean')
        OR (key = 'state' AND (jsonb_typeof(d->key) <> 'string' OR d->>key NOT IN ('lost','restored','protocol_error')))
        OR (key = 'quality' AND (jsonb_typeof(d->key) <> 'string' OR d->>key NOT IN ('slow','normal'))) THEN
        RAISE EXCEPTION 'Invalid play event details' USING ERRCODE = '22023';
      END IF;
    END LOOP;
    INSERT INTO public.marketing_events(event_id,name,occurred_at,analytics_id,session_id,environment,platform,build,mode,match_id,campaign,details,is_play)
    VALUES ((e->>'event_id')::uuid,event_name,event_time,(e->>'analytics_id')::uuid,(e->>'session_id')::uuid,
      e->>'environment',e->>'platform',e->>'build',event_mode,e->>'match_id',NULL,d,true)
    ON CONFLICT (event_id) DO NOTHING;
    IF FOUND THEN accepted := accepted + 1; END IF;
  END LOOP;
  RETURN accepted;
END $$;
REVOKE ALL ON FUNCTION public.record_play_events(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_play_events(jsonb) TO anon, authenticated;
-- Only the new opt-in records are in scope. No access to accounts or the legacy linking table.
DO $retention$
BEGIN
  IF EXISTS (SELECT FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    PERFORM cron.schedule('purge_play_events_daily', '17 3 * * *',
      $job$DELETE FROM public.marketing_events WHERE is_play AND
        (occurred_at < now() - interval '90 days' OR recorded_at < now() - interval '90 days')$job$);
  END IF;
END $retention$;
COMMIT;
