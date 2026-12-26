-- Menuju Halal — Relational Schema for Cloudflare D1 (SQLite)
-- Safe & idempotent migration: preserves any existing tables (e.g. legacy 001.sql).

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS wedding_projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  groom_name TEXT NOT NULL DEFAULT '',
  bride_name TEXT NOT NULL DEFAULT '',
  wedding_date TEXT DEFAULT '',
  target_budget INTEGER NOT NULL DEFAULT 0,
  estimated_guests INTEGER NOT NULL DEFAULT 0,
  wedding_concept TEXT DEFAULT '',
  story_notes TEXT DEFAULT '',
  onboarded INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wedding_members (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','partner','family','wo','treasurer','viewer')),
  label TEXT NOT NULL DEFAULT '',
  city_scope TEXT DEFAULT 'all',
  event_scope TEXT DEFAULT 'all',
  created_at TEXT NOT NULL,
  UNIQUE(project_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_wedding_members_user ON wedding_members(user_id);
CREATE INDEX IF NOT EXISTS idx_wedding_members_project ON wedding_members(project_id);

CREATE TABLE IF NOT EXISTS wedding_invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  code_hint TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  invited_email TEXT DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('partner','family','wo','treasurer','viewer')),
  label TEXT NOT NULL DEFAULT '',
  city_scope TEXT DEFAULT 'all',
  event_scope TEXT DEFAULT 'all',
  expires_at TEXT NOT NULL,
  used_by TEXT REFERENCES users(id),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wedding_invites_project ON wedding_invites(project_id);

CREATE TABLE IF NOT EXISTS cities (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  side_label TEXT DEFAULT 'Bersama',
  budget_allocation INTEGER NOT NULL DEFAULT 0,
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  sort_order INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cities_project ON cities(project_id);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'Resepsi',
  event_date TEXT DEFAULT '',
  start_time TEXT DEFAULT '',
  end_time TEXT DEFAULT '',
  venue_name TEXT DEFAULT '',
  venue_address TEXT DEFAULT '',
  budget_allocation INTEGER NOT NULL DEFAULT 0,
  target_guests INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_project ON events(project_id);
CREATE INDEX IF NOT EXISTS idx_events_city ON events(city_id);

CREATE TABLE IF NOT EXISTS budget_categories (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT DEFAULT '◈',
  budget_limit INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(project_id, name)
);

CREATE INDEX IF NOT EXISTS idx_budget_categories_project ON budget_categories(project_id);

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  city_id TEXT REFERENCES cities(id) ON DELETE SET NULL,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  category_id TEXT REFERENCES budget_categories(id) ON DELETE SET NULL,
  service_type TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  contact_name TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  social_media TEXT DEFAULT '',
  package_name TEXT DEFAULT '',
  quoted_price INTEGER NOT NULL DEFAULT 0,
  agreed_price INTEGER,
  dp_amount INTEGER NOT NULL DEFAULT 0,
  payment_due_date TEXT DEFAULT '',
  contract_url TEXT DEFAULT '',
  contract_status TEXT DEFAULT 'Belum ada',
  negotiation_notes TEXT DEFAULT '',
  rating INTEGER NOT NULL DEFAULT 0,
  pros_notes TEXT DEFAULT '',
  cons_notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Dalam pencarian',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vendors_project ON vendors(project_id);
CREATE INDEX IF NOT EXISTS idx_vendors_city ON vendors(city_id);
CREATE INDEX IF NOT EXISTS idx_vendors_event ON vendors(event_id);

CREATE TABLE IF NOT EXISTS vendor_events (
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  PRIMARY KEY (vendor_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_vendor_events_project ON vendor_events(project_id);

CREATE TABLE IF NOT EXISTS vendor_quotations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  package_title TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  inclusions TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  is_selected INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vendor_quotations_vendor ON vendor_quotations(vendor_id);

CREATE TABLE IF NOT EXISTS dowry_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  city_id TEXT REFERENCES cities(id) ON DELETE SET NULL,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  item_kind TEXT NOT NULL DEFAULT 'seserahan' CHECK (item_kind IN ('mahar','seserahan')),
  title TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  photo_url TEXT DEFAULT '',
  shop_url TEXT DEFAULT '',
  estimated_price INTEGER NOT NULL DEFAULT 0,
  actual_price INTEGER,
  purchase_status TEXT NOT NULL DEFAULT 'Belum dibeli',
  packaging_status TEXT NOT NULL DEFAULT 'Belum dikemas',
  pic TEXT DEFAULT '',
  sync_budget INTEGER NOT NULL DEFAULT 1,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dowry_items_project ON dowry_items(project_id);

CREATE TABLE IF NOT EXISTS budget_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  city_id TEXT REFERENCES cities(id) ON DELETE SET NULL,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  category_id TEXT REFERENCES budget_categories(id) ON DELETE SET NULL,
  vendor_id TEXT REFERENCES vendors(id) ON DELETE SET NULL,
  dowry_item_id TEXT REFERENCES dowry_items(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  estimated_amount INTEGER NOT NULL DEFAULT 0,
  agreed_amount INTEGER,
  due_date TEXT DEFAULT '',
  pic TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  proof_url TEXT DEFAULT '',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_budget_items_project ON budget_items(project_id);
CREATE INDEX IF NOT EXISTS idx_budget_items_city ON budget_items(city_id);
CREATE INDEX IF NOT EXISTS idx_budget_items_event ON budget_items(event_id);
CREATE INDEX IF NOT EXISTS idx_budget_items_vendor ON budget_items(vendor_id);
CREATE INDEX IF NOT EXISTS idx_budget_items_dowry ON budget_items(dowry_item_id);

CREATE TABLE IF NOT EXISTS funding_sources (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'other' CHECK (source_type IN ('groom','bride','family','other')),
  target_amount INTEGER NOT NULL DEFAULT 0,
  initial_balance INTEGER NOT NULL DEFAULT 0,
  monthly_saving_target INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_funding_sources_project ON funding_sources(project_id);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  budget_item_id TEXT NOT NULL REFERENCES budget_items(id) ON DELETE CASCADE,
  funding_source_id TEXT REFERENCES funding_sources(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL,
  payment_type TEXT NOT NULL DEFAULT 'installment' CHECK (payment_type IN ('dp','installment','final','refund')),
  payment_date TEXT NOT NULL,
  method TEXT DEFAULT 'Transfer Bank',
  reference TEXT DEFAULT '',
  proof_url TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_project ON payments(project_id);
CREATE INDEX IF NOT EXISTS idx_payments_budget_item ON payments(budget_item_id);

CREATE TABLE IF NOT EXISTS savings_transactions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  funding_source_id TEXT NOT NULL REFERENCES funding_sources(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  direction TEXT NOT NULL DEFAULT 'in' CHECK (direction IN ('in','out')),
  transaction_date TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'Setoran tabungan',
  notes TEXT DEFAULT '',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_savings_tx_project ON savings_transactions(project_id);
CREATE INDEX IF NOT EXISTS idx_savings_tx_source ON savings_transactions(funding_source_id);

CREATE TABLE IF NOT EXISTS guests (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  address TEXT DEFAULT '',
  origin_city TEXT DEFAULT '',
  guest_group TEXT NOT NULL DEFAULT 'Keluarga',
  side TEXT NOT NULL DEFAULT 'Bersama',
  relationship TEXT DEFAULT '',
  default_pax INTEGER NOT NULL DEFAULT 2,
  is_vip INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_guests_project ON guests(project_id);

CREATE TABLE IF NOT EXISTS event_invitations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  pax_invited INTEGER NOT NULL DEFAULT 2,
  invitation_status TEXT NOT NULL DEFAULT 'Belum dikirim',
  rsvp_status TEXT NOT NULL DEFAULT 'Belum konfirmasi',
  pax_estimated INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  updated_at TEXT NOT NULL,
  UNIQUE(guest_id, event_id)
);

CREATE INDEX IF NOT EXISTS idx_event_invitations_project ON event_invitations(project_id);
CREATE INDEX IF NOT EXISTS idx_event_invitations_event ON event_invitations(event_id);
CREATE INDEX IF NOT EXISTS idx_event_invitations_guest ON event_invitations(guest_id);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  city_id TEXT REFERENCES cities(id) ON DELETE SET NULL,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category TEXT DEFAULT 'Umum',
  timeline_phase TEXT NOT NULL DEFAULT '3 Bulan Sebelum',
  priority TEXT NOT NULL DEFAULT 'Sedang',
  due_date TEXT DEFAULT '',
  assignee_role TEXT DEFAULT 'Bersama',
  assignee_name TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Belum mulai',
  completed_at TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_event ON tasks(event_id);

CREATE TABLE IF NOT EXISTS timeline_activities (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  city_id TEXT REFERENCES cities(id) ON DELETE SET NULL,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  activity_type TEXT NOT NULL DEFAULT 'Meeting Vendor',
  activity_date TEXT NOT NULL,
  start_time TEXT DEFAULT '',
  end_time TEXT DEFAULT '',
  location TEXT DEFAULT '',
  pic TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Terjadwal',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_timeline_activities_project ON timeline_activities(project_id);

CREATE TABLE IF NOT EXISTS event_rundowns (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  start_time TEXT NOT NULL,
  end_time TEXT DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  title TEXT NOT NULL,
  segment TEXT DEFAULT 'Acara Utama',
  pic TEXT DEFAULT '',
  location_area TEXT DEFAULT '',
  technical_notes TEXT DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_event_rundowns_event ON event_rundowns(event_id);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  city_id TEXT REFERENCES cities(id) ON DELETE SET NULL,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  doc_category TEXT NOT NULL DEFAULT 'Administrasi KUA',
  owner_side TEXT DEFAULT 'Bersama',
  title TEXT NOT NULL,
  due_date TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Belum mulai',
  file_url TEXT DEFAULT '',
  is_private INTEGER NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_documents_project ON documents(project_id);

CREATE TABLE IF NOT EXISTS moodboard_items (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  city_id TEXT REFERENCES cities(id) ON DELETE SET NULL,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'Dekorasi',
  title TEXT NOT NULL,
  image_url TEXT DEFAULT '',
  color_palette TEXT DEFAULT '',
  source_link TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_moodboard_items_project ON moodboard_items(project_id);

CREATE TABLE IF NOT EXISTS notification_states (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reminder_key TEXT NOT NULL,
  dismissed INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  UNIQUE(project_id, user_id, reminder_key)
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES wedding_projects(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT '',
  actor_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_project ON activity_logs(project_id, created_at DESC);
