CREATE TABLE friends_users (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  CHECK (body->>'id' = id::text)
);
CREATE UNIQUE INDEX friends_users_username ON friends_users (lower(body->>'username'))
  WHERE nullif(body->>'username', '') IS NOT NULL;
CREATE UNIQUE INDEX friends_users_email ON friends_users (lower(body->>'email'))
  WHERE nullif(body->>'email', '') IS NOT NULL;
CREATE UNIQUE INDEX friends_users_phone ON friends_users ((body->>'phoneNumber'))
  WHERE nullif(body->>'phoneNumber', '') IS NOT NULL;

CREATE TABLE friends_celebrities (
  id uuid PRIMARY KEY REFERENCES friends_users(id) ON DELETE CASCADE,
  body jsonb NOT NULL CHECK (body->>'userId' = id::text)
);
CREATE TABLE friends_organisations (
  id uuid PRIMARY KEY REFERENCES friends_users(id) ON DELETE CASCADE,
  body jsonb NOT NULL CHECK (body->>'userId' = id::text)
);
CREATE TABLE friends_media (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  celebrity_id uuid GENERATED ALWAYS AS ((body->>'celebrityId')::uuid) STORED
    NOT NULL REFERENCES friends_celebrities(id) ON DELETE CASCADE
);
CREATE TABLE friends_events (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  organisation_id uuid GENERATED ALWAYS AS ((body->>'organisationId')::uuid) STORED
    NOT NULL REFERENCES friends_organisations(id)
);
CREATE TABLE friends_bookings (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  event_id uuid GENERATED ALWAYS AS ((body->>'eventId')::uuid) STORED
    NOT NULL REFERENCES friends_events(id),
  user_id uuid GENERATED ALWAYS AS ((body->>'userId')::uuid) STORED
    NOT NULL REFERENCES friends_users(id)
);
CREATE UNIQUE INDEX friends_booking_qr ON friends_bookings ((body->>'qrCodeHash'));
CREATE TABLE friends_calls (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  caller_id uuid GENERATED ALWAYS AS ((body->>'callerId')::uuid) STORED
    NOT NULL REFERENCES friends_users(id),
  callee_id uuid GENERATED ALWAYS AS ((body->>'calleeId')::uuid) STORED
    NOT NULL REFERENCES friends_users(id)
);
CREATE TABLE friends_tickets (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  requester_id uuid GENERATED ALWAYS AS ((body->>'requesterId')::uuid) STORED
    NOT NULL REFERENCES friends_users(id)
);
CREATE TABLE friends_messages (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  ticket_id uuid GENERATED ALWAYS AS ((body->>'ticketId')::uuid) STORED
    NOT NULL REFERENCES friends_tickets(id) ON DELETE CASCADE,
  sender_id uuid GENERATED ALWAYS AS ((body->>'senderId')::uuid) STORED
    NOT NULL REFERENCES friends_users(id)
);
CREATE TABLE friends_audit (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  admin_id uuid GENERATED ALWAYS AS ((body->>'adminId')::uuid) STORED
    NOT NULL REFERENCES friends_users(id)
);
CREATE TABLE friends_sessions (
  id uuid PRIMARY KEY,
  body jsonb NOT NULL,
  user_id uuid GENERATED ALWAYS AS ((body->>'userId')::uuid) STORED
    NOT NULL REFERENCES friends_users(id) ON DELETE CASCADE
);
CREATE TABLE friends_blocks (
  id text PRIMARY KEY,
  body jsonb NOT NULL
);
CREATE TABLE auth_challenges (
  key text PRIMARY KEY,
  code_hash text NOT NULL,
  payload jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0
);
CREATE TABLE auth_limits (
  key text PRIMARY KEY,
  count integer NOT NULL,
  reset_at timestamptz NOT NULL
);
CREATE INDEX friends_messages_ticket ON friends_messages(ticket_id);
CREATE INDEX friends_bookings_user ON friends_bookings(user_id);
