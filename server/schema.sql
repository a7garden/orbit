PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=5000;
PRAGMA journal_mode=WAL;

CREATE TABLE IF NOT EXISTS groups_tree (
  id TEXT PRIMARY KEY,
  parent TEXT REFERENCES groups_tree(id),
  instructions TEXT NOT NULL,
  CHECK (parent IS NULL OR parent <> id)
) STRICT;
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  folder TEXT UNIQUE NOT NULL,
  group_id TEXT REFERENCES groups_tree(id)
) STRICT;
CREATE TABLE IF NOT EXISTS project_apps (
  project TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL,
  manifest TEXT NOT NULL,
  PRIMARY KEY(project,id)
) STRICT;
CREATE TABLE IF NOT EXISTS plugin_releases (
  project TEXT NOT NULL,
  app TEXT NOT NULL,
  version INTEGER NOT NULL,
  digest TEXT NOT NULL,
  manifest TEXT NOT NULL,
  PRIMARY KEY(project,app,version),
  FOREIGN KEY(project,app) REFERENCES project_apps(project,id) ON DELETE CASCADE
) STRICT;
CREATE TABLE IF NOT EXISTS project_pages (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL REFERENCES projects(id),
  app TEXT NOT NULL,
  action TEXT NOT NULL,
  name TEXT NOT NULL,
  revision TEXT NOT NULL,
  items TEXT NOT NULL DEFAULT '[]'
) STRICT;
CREATE TABLE IF NOT EXISTS extension_values (
  page TEXT NOT NULL, extension TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
  PRIMARY KEY(page,extension,key)
) STRICT;
CREATE TABLE IF NOT EXISTS studio_versions (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, html TEXT NOT NULL,
  parent TEXT REFERENCES studio_versions(id), draft TEXT REFERENCES projects(id), created INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS studio_archived (
  app TEXT NOT NULL, action TEXT NOT NULL, token TEXT NOT NULL, PRIMARY KEY(app,action)
) STRICT;
CREATE TABLE IF NOT EXISTS studio_checks (
  draft TEXT PRIMARY KEY REFERENCES studio_versions(id) ON DELETE CASCADE,
  run TEXT UNIQUE, report TEXT, repair TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS studio_channels (
  source TEXT PRIMARY KEY, catalog TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS studio_sources (
  id TEXT PRIMARY KEY REFERENCES studio_versions(id) ON DELETE CASCADE, source TEXT NOT NULL, version TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS studio_features (
  id TEXT PRIMARY KEY REFERENCES studio_versions(id) ON DELETE CASCADE, spec TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS studio_plans (
  id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), release TEXT NOT NULL REFERENCES studio_versions(id), spec TEXT NOT NULL, page TEXT
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS studio_plan_page ON studio_plans(page) WHERE page IS NOT NULL;
CREATE TABLE IF NOT EXISTS studio_network (
  project TEXT NOT NULL REFERENCES projects(id), target TEXT NOT NULL, release TEXT NOT NULL REFERENCES studio_versions(id),
  origin TEXT NOT NULL, PRIMARY KEY(project,target,release,origin)
) STRICT;
CREATE TABLE IF NOT EXISTS studio_rows (
 page TEXT NOT NULL, app TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL,
 data TEXT NOT NULL, PRIMARY KEY(page,app,collection,id)
) STRICT;
CREATE TABLE IF NOT EXISTS studio_private (
  page TEXT NOT NULL, app TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(page,app)
) STRICT;
CREATE TABLE IF NOT EXISTS studio_icons (
  id TEXT PRIMARY KEY REFERENCES studio_versions(id) ON DELETE CASCADE, icon TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS studio_states (
  project TEXT NOT NULL REFERENCES projects(id), target TEXT NOT NULL,
  revision TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(project,target)
) STRICT;
CREATE TABLE IF NOT EXISTS studio_catalog (
  release TEXT PRIMARY KEY REFERENCES studio_versions(id), app TEXT NOT NULL,
  action TEXT NOT NULL, provider TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS studio_app_lookup ON studio_catalog(app,action);
CREATE TABLE IF NOT EXISTS studio_views (
  project TEXT NOT NULL REFERENCES projects(id), target TEXT NOT NULL,
  release TEXT NOT NULL REFERENCES studio_versions(id), PRIMARY KEY(project,target)
) STRICT;
CREATE TABLE IF NOT EXISTS page_trash (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL REFERENCES projects(id),
  app TEXT NOT NULL,
  action TEXT NOT NULL,
  name TEXT NOT NULL,
  revision TEXT NOT NULL,
  items TEXT NOT NULL,
  definition TEXT NOT NULL,
  removed INTEGER NOT NULL
) STRICT;
-- Project mutation and its Durable task receipt commit in the same transaction.
CREATE TABLE IF NOT EXISTS page_tool_receipts (
  run TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  task INTEGER NOT NULL,
  fingerprint TEXT NOT NULL,
  result TEXT NOT NULL,
  PRIMARY KEY(run, task)
) STRICT;
CREATE INDEX IF NOT EXISTS pages_by_app ON project_pages(project,app);
CREATE TABLE IF NOT EXISTS marks (
  owner TEXT PRIMARY KEY,
  icon TEXT NOT NULL,
  picture BLOB
) STRICT;
CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS packs (id TEXT PRIMARY KEY, instructions TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS membership (
  project TEXT NOT NULL REFERENCES projects(id),
  pack TEXT NOT NULL REFERENCES packs(id),
  PRIMARY KEY(project, pack)
) STRICT;
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('staff','project')),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  project TEXT REFERENCES projects(id),
  paused INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  session TEXT UNIQUE
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS staff_name ON threads(name) WHERE kind='staff';
-- The parent row is a folderless conversation, not another bot. Older databases
-- keep their original threads.kind constraint. Only the room's seats own sessions.
CREATE TABLE IF NOT EXISTS rooms (
  thread TEXT PRIMARY KEY REFERENCES threads(id),
  revision TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS room_members (
  room TEXT NOT NULL REFERENCES rooms(thread),
  bot TEXT NOT NULL REFERENCES threads(id),
  position INTEGER,
  session TEXT UNIQUE,
  PRIMARY KEY(room,bot),
  UNIQUE(room,position)
) STRICT;
CREATE TABLE IF NOT EXISTS automations (
  id TEXT PRIMARY KEY,
  thread TEXT NOT NULL REFERENCES threads(id),
  name TEXT NOT NULL,
  prompt TEXT NOT NULL,
  schedule TEXT NOT NULL,
  approval INTEGER NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  paused INTEGER NOT NULL DEFAULT 0,
  due INTEGER
) STRICT;
CREATE TABLE IF NOT EXISTS automation_sessions (
  run TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE,
  session TEXT UNIQUE
) STRICT;
CREATE TABLE IF NOT EXISTS automation_skips (
  id TEXT PRIMARY KEY REFERENCES automations(id) ON DELETE CASCADE,
  skipped_at INTEGER NOT NULL,
  skip_reason TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS due_at ON automations(due) WHERE paused=0;
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  thread TEXT NOT NULL REFERENCES threads(id),
  automation TEXT REFERENCES automations(id),
  title TEXT,
  native_app TEXT,
  engine TEXT,
  computer TEXT,
  model TEXT,
  thinking TEXT,
  resume_at INTEGER,
  automation_deadline INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  round_id TEXT,
  speaker TEXT REFERENCES threads(id),
  speaker_name TEXT,
  connector INTEGER NOT NULL DEFAULT 0,
  queue_item INTEGER NOT NULL DEFAULT 0,
  parent_run TEXT REFERENCES runs(id),
  depth INTEGER NOT NULL DEFAULT 0,
  prompt TEXT NOT NULL,
  context TEXT NOT NULL,
  created INTEGER NOT NULL,
  phase TEXT NOT NULL CHECK(phase IN ('approval','queued','starting','running','done','failed','cancelled','rejected','uncertain')),
  revision TEXT NOT NULL,
  result TEXT,
  tool_activity TEXT,
  unread INTEGER NOT NULL DEFAULT 0,
  finished INTEGER
) STRICT;
CREATE TABLE IF NOT EXISTS message_images (
  run TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 999),
  png BLOB NOT NULL,
  PRIMARY KEY(run,slot)
) STRICT;
CREATE TABLE IF NOT EXISTS reply_visuals (
  run TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  png BLOB NOT NULL,
  PRIMARY KEY(run,name)
) STRICT;
CREATE TABLE IF NOT EXISTS isolated_runs (
  run TEXT PRIMARY KEY REFERENCES runs(id),
  project TEXT NOT NULL REFERENCES projects(id),
  kind TEXT NOT NULL CHECK(kind IN ('studio','event')),
  session TEXT UNIQUE,
  app TEXT,
  version INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS isolated_by_project ON isolated_runs(project,kind);
CREATE TABLE IF NOT EXISTS project_events (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 project TEXT NOT NULL REFERENCES projects(id), at INTEGER NOT NULL, topic TEXT NOT NULL,
 actor TEXT NOT NULL, subject TEXT NOT NULL, details TEXT NOT NULL, dedup TEXT,
 UNIQUE(project,dedup)
) STRICT;
CREATE INDEX IF NOT EXISTS events_scope ON project_events(project,seq);
CREATE TABLE IF NOT EXISTS agent_jobs (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL REFERENCES projects(id), agent TEXT NOT NULL,
  phase TEXT NOT NULL CHECK(phase IN ('queued','running','stopping','uncertain','cancelled','done','failed')),
  created INTEGER NOT NULL,started INTEGER,finished INTEGER,
  revision TEXT NOT NULL, lease TEXT,session TEXT,code INTEGER,
  prompt TEXT NOT NULL, result TEXT, interactive INTEGER NOT NULL,
  page TEXT,page_revision TEXT,source TEXT REFERENCES agent_jobs(id),resume TEXT REFERENCES agent_jobs(id)
) STRICT;
CREATE INDEX IF NOT EXISTS jobs_by_project ON agent_jobs(project,phase);
CREATE INDEX IF NOT EXISTS jobs_by_session ON agent_jobs(project,agent,session);
CREATE INDEX IF NOT EXISTS jobs_by_parent ON agent_jobs(resume);
CREATE TABLE IF NOT EXISTS event_rules (
 id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(id),body TEXT NOT NULL,
 enabled INTEGER NOT NULL,revision TEXT NOT NULL,target TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS rules_scope ON event_rules(project,enabled);
CREATE TABLE IF NOT EXISTS event_effects (
 event INTEGER NOT NULL REFERENCES project_events(seq),rule TEXT NOT NULL,
 status TEXT NOT NULL,run TEXT REFERENCES runs(id),PRIMARY KEY(event,rule)
) STRICT;
CREATE INDEX IF NOT EXISTS effects_rule ON event_effects(rule,event);
CREATE TABLE IF NOT EXISTS bot_offers (
  id TEXT PRIMARY KEY,
  run TEXT NOT NULL REFERENCES runs(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  project TEXT REFERENCES projects(id),
  icon TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','created','dismissed')),
  bot TEXT UNIQUE REFERENCES threads(id),
  CHECK((status='created') = (bot IS NOT NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS offers_by_run ON bot_offers(run);
CREATE UNIQUE INDEX IF NOT EXISTS single_writer ON runs(thread) WHERE phase IN ('starting','running');
CREATE INDEX IF NOT EXISTS queue ON runs(phase,thread);
CREATE INDEX IF NOT EXISTS latest_automation ON runs(automation) WHERE automation IS NOT NULL;
CREATE INDEX IF NOT EXISTS completed_runs ON runs(finished) WHERE finished IS NOT NULL;
CREATE INDEX IF NOT EXISTS unread_runs ON runs(unread) WHERE unread=1;
CREATE INDEX IF NOT EXISTS conversation_runs ON runs(thread);
CREATE INDEX IF NOT EXISTS thread_runs ON runs(thread,created);
