// server/db.js  (Student 4)
// SQLite storage: users, messages (1-to-1 AND group) and group membership.
// Every message has a UNIQUE id -> INSERT OR IGNORE makes saving idempotent
// (this is also the server-side de-duplication Student 1 needs).
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'chat.db');
if (DB_PATH !== ':memory:') fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');   // readers don't block the writer
db.pragma('synchronous = FULL');   // a saved message survives a server restart/crash

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  username      TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,          -- bcrypt hash from Student 2, never plain text
  created_at    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id        TEXT PRIMARY KEY,           -- unique message id (dedup key)
  seq       INTEGER,                    -- sender's sequence number
  sender    TEXT NOT NULL,
  receiver  TEXT NOT NULL,              -- username OR group id
  is_group  INTEGER NOT NULL DEFAULT 0, -- 0 = one-to-one, 1 = group
  ts        INTEGER NOT NULL,
  body      TEXT NOT NULL               -- stored exactly as received (ciphertext if E2E)
);
CREATE INDEX IF NOT EXISTS idx_msg_receiver ON messages(receiver);
CREATE INDEX IF NOT EXISTS idx_msg_sender   ON messages(sender);
CREATE TABLE IF NOT EXISTS group_members (
  group_id TEXT NOT NULL,
  username TEXT NOT NULL,
  PRIMARY KEY (group_id, username)
);
`);

const q = {
  addUser:   db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)'),
  getUser:   db.prepare('SELECT username, password_hash FROM users WHERE username = ?'),
  insertMsg: db.prepare(`INSERT OR IGNORE INTO messages (id, seq, sender, receiver, is_group, ts, body)
                         VALUES (@id, @seq, @sender, @receiver, @is_group, @ts, @body)`),
  direct:    db.prepare(`SELECT rowid AS cursor, * FROM messages
                         WHERE is_group = 0 AND ((sender = ? AND receiver = ?) OR (sender = ? AND receiver = ?))
                         ORDER BY rowid DESC LIMIT ?`),
  group:     db.prepare(`SELECT rowid AS cursor, * FROM messages
                         WHERE is_group = 1 AND receiver = ? ORDER BY rowid DESC LIMIT ?`),
  forUser:   db.prepare(`SELECT rowid AS cursor, * FROM messages
                         WHERE rowid > @after AND (
                           (is_group = 0 AND (sender = @u OR receiver = @u))
                           OR (is_group = 1 AND receiver IN (SELECT group_id FROM group_members WHERE username = @u)))
                         ORDER BY rowid`),
  addMember: db.prepare('INSERT OR IGNORE INTO group_members (group_id, username) VALUES (?, ?)'),
  members:   db.prepare('SELECT username FROM group_members WHERE group_id = ?'),
  groupsOf:  db.prepare('SELECT group_id FROM group_members WHERE username = ?'),
};

const toMsg = (r) => ({ cursor: r.cursor, id: r.id, seq: r.seq, sender: r.sender, receiver: r.receiver,
                        isGroup: !!r.is_group, timestamp: r.ts, body: r.body });

// ---- users (Student 2 calls these from register/login) ----
function createUser(username, passwordHash) {
  try { q.addUser.run(username, passwordHash, Date.now()); return true; }
  catch (e) { if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return false; throw e; } // name taken
}
const getUser = (username) => q.getUser.get(username) || null;

// ---- messages ----
// Returns true if the message is NEW, false if this id was already stored (duplicate).
function saveMessage(m) {
  const info = q.insertMsg.run({
    id: String(m.id), seq: m.seq ?? null, sender: m.sender, receiver: m.receiver,
    is_group: m.isGroup ? 1 : 0, ts: m.timestamp ?? Date.now(), body: m.body,
  });
  return info.changes === 1;
}
const messageExists = (id) => !!db.prepare('SELECT 1 FROM messages WHERE id = ?').get(String(id));

// Chat log between two users, oldest first.
const getDirectHistory = (a, b, limit = 200) => q.direct.all(a, b, b, a, limit).reverse().map(toMsg);
// Group chat log, oldest first.
const getGroupHistory = (groupId, limit = 200) => q.group.all(groupId, limit).reverse().map(toMsg);
// Everything a user should see (own 1-to-1 chats + groups they belong to) newer than `afterCursor`.
// Use afterCursor = last cursor the client has -> reconnect sync with no loss and no duplicates.
const getHistoryForUser = (user, afterCursor = 0) => q.forUser.all({ u: user, after: afterCursor }).map(toMsg);

// ---- groups ----
const addGroupMember = (groupId, user) => q.addMember.run(groupId, user).changes === 1;
const getGroupMembers = (groupId) => q.members.all(groupId).map((r) => r.username);
const getUserGroups = (user) => q.groupsOf.all(user).map((r) => r.group_id);

module.exports = { createUser, getUser, saveMessage, messageExists, getDirectHistory, getGroupHistory,
                   getHistoryForUser, addGroupMember, getGroupMembers, getUserGroups, db };
