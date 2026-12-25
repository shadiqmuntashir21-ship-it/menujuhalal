CREATE TABLE IF NOT EXISTS wedding_workspaces (id text PRIMARY KEY, data jsonb NOT NULL, version integer NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS wedding_accounts (email text PRIMARY KEY, password_hash text NOT NULL, workspace_id text NOT NULL REFERENCES wedding_workspaces(id), role text NOT NULL DEFAULT 'owner', scope text NOT NULL DEFAULT 'all');
CREATE TABLE IF NOT EXISTS wedding_sessions (token_hash text PRIMARY KEY, email text NOT NULL REFERENCES wedding_accounts(email), expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS wedding_invites (code_hash text PRIMARY KEY, workspace_id text NOT NULL REFERENCES wedding_workspaces(id), role text NOT NULL, scope text NOT NULL, expires_at timestamptz NOT NULL);
