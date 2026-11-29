-- 0027_event_revisions.sql – händelseflödets historik (docs/plans/handelseflode-granskning.md, Fas 2).
--
-- 1) Every stored version of a source event is kept as a revision, so the event page can say what
--    changed ("Ny beräknad sluttid 16:30, tidigare 14:00") after the next update has replaced the
--    current text. Revisions outlive the 7-day removal of ended source events: no foreign key, their
--    own 30-day retention like the feed rows.
-- 2) A feed row keeps the id of its event after the source event has been removed, and its version,
--    so an older row still opens its own page with what was saved.
-- 3) What this person has read is stored per event and version (feed_event_reads): the newest
--    version opened, on any device. A newer version stays unread.
SET LOCAL lock_timeout = '5s';

CREATE TABLE source_event_revisions (
  id               bigserial PRIMARY KEY,
  event_id         uuid NOT NULL,
  source_id        text NOT NULL,
  version          integer NOT NULL,
  -- When FastighetsRadar registered the version; the source's own time when it gives one.
  recorded_at      timestamptz NOT NULL DEFAULT now(),
  source_issued_at timestamptz,
  status           text NOT NULL,
  level            text,
  severity         text NOT NULL,
  headline         text NOT NULL,
  description      text,
  area_label       text,
  valid_from       timestamptz,
  valid_to         timestamptz,
  -- Outage facts (power, water/sewage): state, kind, planned window, estimated end, restoration.
  outage           jsonb,
  UNIQUE (event_id, version)
);
CREATE INDEX idx_source_event_revisions_recorded ON source_event_revisions (recorded_at);

-- Keep the event id on feed rows when the source event is removed (it used to be set to NULL).
DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'monitoring_changes'::regclass AND contype = 'f'
              AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'monitoring_changes'::regclass AND attname = 'event_id')]
  LOOP
    EXECUTE format('ALTER TABLE monitoring_changes DROP CONSTRAINT %I', c);
  END LOOP;
END $$;

ALTER TABLE monitoring_changes ADD COLUMN event_version integer;

-- Older rows: the event id and version are in the de-duplication key ("<property>:<event>:v<n>…").
UPDATE monitoring_changes
   SET event_id = COALESCE(event_id, substring(dedup_key from '^[0-9a-f-]{36}:([0-9a-f-]{36}):v[0-9]+')::uuid),
       event_version = substring(dedup_key from '^[0-9a-f-]{36}:[0-9a-f-]{36}:v([0-9]+)')::integer
 WHERE dedup_key ~ '^[0-9a-f-]{36}:[0-9a-f-]{36}:v[0-9]+';

-- The current version of every stored event: earlier versions were not kept and are not invented.
INSERT INTO source_event_revisions (event_id, source_id, version, recorded_at, source_issued_at, status, level, severity,
       headline, description, area_label, valid_from, valid_to, outage)
SELECT e.id, e.source_id, e.version, COALESCE(e.source_updated_at, e.last_seen_at),
       CASE WHEN e.source_id = 'utility_outages' THEN CASE WHEN e.version = 1 THEN u.reported_at END
            ELSE COALESCE(e.source_updated_at, e.published_at) END,
       e.status, e.level, e.severity, e.headline, e.description, e.area_label, e.valid_from, e.valid_to,
       CASE WHEN u.event_id IS NOT NULL THEN jsonb_build_object(
         'utility', u.utility, 'noticeKind', u.notice_kind, 'kind', u.kind, 'state', u.state,
         'restoredInferred', u.restored_inferred, 'plannedStart', u.planned_start, 'plannedEnd', u.planned_end,
         'actualStart', u.actual_start, 'estimatedRestore', u.estimated_restore, 'restoredAt', u.restored_at,
         'operatorName', e.extra->>'operatorName') END
  FROM source_events e LEFT JOIN utility_outages u ON u.event_id = e.id
ON CONFLICT (event_id, version) DO NOTHING;

CREATE TABLE feed_event_reads (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  viewer_id       text NOT NULL,
  event_id        uuid NOT NULL,
  version         integer NOT NULL,
  read_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, viewer_id, event_id)
);
CREATE INDEX idx_feed_event_reads_event ON feed_event_reads (event_id);
