-- Up Migration

-- Work queue: "this page changed, refresh what is derived from it".
-- Append-only, so a slow worker never blocks an edit. The worker deletes the ids it read.
CREATE TABLE page_changes (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  page_id    uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX page_changes_page_idx ON page_changes (page_id, id);

-- Derived from the documents. Can be dropped and rebuilt at any time.
CREATE TABLE tasks (
  page_id      uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  task_id      uuid NOT NULL,
  body         text NOT NULL,
  done         boolean NOT NULL,
  assignee_id  text REFERENCES "user"(id) ON DELETE SET NULL,
  due_at       timestamptz,                   -- due at a time
  due_on       date,                          -- due on a day
  time_zone    text,                          -- zone the due date was chosen in
  due_conflict boolean NOT NULL DEFAULT false,
  remind_at    timestamptz,
  PRIMARY KEY (page_id, task_id),
  CHECK (due_at IS NULL OR due_on IS NULL),
  CHECK ((due_at IS NULL AND due_on IS NULL) = (time_zone IS NULL))
);
CREATE INDEX tasks_assignee_idx ON tasks (assignee_id) WHERE NOT done;

CREATE TABLE reminders (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id    uuid NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  task_id    uuid NOT NULL,
  user_id    text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  fire_at    timestamptz NOT NULL,
  generation integer NOT NULL DEFAULT 1,      -- goes up when fire_at or user_id changes
  status     text NOT NULL CHECK (status IN ('scheduled', 'dispatched', 'missed', 'cancelled')),
  -- No foreign key to tasks: tasks is rebuildable, reminder history is not.
  UNIQUE (page_id, task_id)
);
CREATE INDEX reminders_due_idx ON reminders (fire_at) WHERE status = 'scheduled';

CREATE TABLE push_subscriptions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  endpoint        text NOT NULL UNIQUE,       -- one per browser on one device
  p256dh          text NOT NULL,
  auth            text NOT NULL,
  device_label    text NOT NULL,              -- "Chrome on Mac", shown in settings
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_success_at timestamptz
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);

CREATE TABLE notification_deliveries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id     uuid NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  generation      integer NOT NULL,
  subscription_id uuid NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts        integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),  -- also the lease expiry while 'sending'
  last_error      text,
  sent_at         timestamptz,
  UNIQUE (reminder_id, generation, subscription_id)
);
CREATE INDEX deliveries_ready_idx ON notification_deliveries (next_attempt_at)
  WHERE status IN ('pending', 'sending');

-- Pages written before this migration have tasks too.
INSERT INTO page_changes (page_id)
SELECT page_id FROM page_updates UNION SELECT page_id FROM page_snapshots;

-- Down Migration

DROP TABLE notification_deliveries, push_subscriptions, reminders, tasks, page_changes;
