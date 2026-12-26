CREATE TABLE users (
  id            text PRIMARY KEY,
  username      text NOT NULL,
  password_hash text,                       -- null for guests
  avatar        text NOT NULL DEFAULT 'fox',
  frame         text NOT NULL DEFAULT 'plain',
  country       char(2),
  rating        integer NOT NULL DEFAULT 1200,
  peak_rating   integer NOT NULL DEFAULT 1200,
  rated_games   integer NOT NULL DEFAULT 0,
  career        jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_name ON users (lower(username)) WHERE password_hash IS NOT NULL;
CREATE INDEX users_rating ON users (rating DESC) WHERE password_hash IS NOT NULL AND rated_games > 0;
CREATE INDEX users_country ON users (country, rating DESC) WHERE password_hash IS NOT NULL AND rated_games > 0;

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,             -- SHA-256: a leaked table cannot be used to sign in
  user_id    text NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE friendships (                  -- one row per pair, a < b
  a          text NOT NULL REFERENCES users ON DELETE CASCADE,
  b          text NOT NULL REFERENCES users ON DELETE CASCADE,
  status     text NOT NULL CHECK (status IN ('pending', 'accepted', 'blocked')),
  acted_by   text NOT NULL,                 -- who asked, or who blocked
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (a, b), CHECK (a < b)
);
CREATE INDEX friendships_b ON friendships (b);

CREATE TABLE teams (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  tag         text NOT NULL,
  emblem      text NOT NULL,
  captain_id  text NOT NULL REFERENCES users ON DELETE CASCADE,
  rating      integer NOT NULL DEFAULT 1200,
  rated_games integer NOT NULL DEFAULT 0,
  wins        integer NOT NULL DEFAULT 0,
  losses      integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX teams_name ON teams (lower(name));
CREATE TABLE team_members (
  team_id   text NOT NULL REFERENCES teams ON DELETE CASCADE,
  user_id   text NOT NULL REFERENCES users ON DELETE CASCADE,
  status    text NOT NULL CHECK (status IN ('invited', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX team_members_user ON team_members (user_id);

CREATE TABLE tournaments (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  format     text NOT NULL,
  visibility text NOT NULL,
  status     text NOT NULL,
  team_size  integer NOT NULL,
  host_id    text,
  winner     text,
  runner_up  text,
  state      jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at   timestamptz
);
CREATE INDEX tournaments_ended ON tournaments (ended_at DESC) WHERE status = 'done';
CREATE TABLE tournament_players (
  tournament_id text NOT NULL REFERENCES tournaments ON DELETE CASCADE,
  user_id       text NOT NULL REFERENCES users ON DELETE CASCADE,
  place         integer NOT NULL,
  points        integer NOT NULL,
  ended_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, user_id)
);
CREATE INDEX tournament_players_user ON tournament_players (user_id);

CREATE TABLE matches (
  id            text PRIMARY KEY,
  kind          text NOT NULL,
  format        text NOT NULL,
  ranked        boolean NOT NULL,
  team_size     integer NOT NULL,
  rounds        integer NOT NULL,
  duration_ms   bigint NOT NULL,
  seats         jsonb NOT NULL,             -- names as they were, computer players included
  tournament_id text,
  ended_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX matches_ended ON matches (ended_at DESC);
CREATE TABLE match_players (
  match_id     text NOT NULL REFERENCES matches ON DELETE CASCADE,
  user_id      text NOT NULL REFERENCES users ON DELETE CASCADE,
  side         integer NOT NULL,
  place        integer NOT NULL,
  won          boolean NOT NULL,
  forfeited    boolean NOT NULL,
  score        integer NOT NULL,
  xp           integer NOT NULL,
  rating_delta integer,                     -- null when the match was not rated
  stats        jsonb NOT NULL,
  ended_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, user_id)
);
CREATE INDEX match_players_user ON match_players (user_id, ended_at DESC);
CREATE INDEX match_players_rated ON match_players (ended_at) WHERE rating_delta IS NOT NULL;
CREATE TABLE team_matches (
  match_id     text NOT NULL REFERENCES matches ON DELETE CASCADE,
  team_id      text NOT NULL REFERENCES teams ON DELETE CASCADE,
  won          boolean NOT NULL,
  score        integer NOT NULL,
  rating_delta integer NOT NULL,
  opponent     text NOT NULL,
  ended_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, team_id)
);
CREATE INDEX team_matches_team ON team_matches (team_id, ended_at DESC);

CREATE TABLE challenge_progress (
  user_id      text NOT NULL REFERENCES users ON DELETE CASCADE,
  challenge_id text NOT NULL,
  progress     integer NOT NULL,
  attempts     integer NOT NULL,
  completed_at timestamptz,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, challenge_id)
);
CREATE TABLE reports (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter   text REFERENCES users ON DELETE SET NULL,
  target     text REFERENCES users ON DELETE CASCADE,
  reason     text NOT NULL,
  detail     text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE hub_state (id integer PRIMARY KEY, data jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now());
