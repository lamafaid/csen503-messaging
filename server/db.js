// server/db.js  (Student 4)
// SQLite storage: users, messages (1-to-1 AND group) and group membership.
// Every message has a UNIQUE id -> INSERT OR IGNORE makes saving idempotent.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';   // built into Node 22+/24: nothing to install

const here = path.dirname(fileURLToPath(import.meta.url));
// Under `node --test` we use a throw-away in-memory database so tests never touch real data.
const DB_PATH = process.env.DB_PATH ||
  (process.env.NODE_TEST_CONTEXT ? ':memory:' : path.join(here, '..', 'data', 'chat.db'));
if (DB_PATH !== ':memory:') fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');   // readers don't block the writer
db.exec('PRAGMA synchronous = FULL');   // a saved message survives a server restart/crash

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  username      TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,          -- bcrypt hash, never plain text
  created_at    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id        TEXT PRIMARY KEY,           -- unique message id (dedup key)
  sender    TEXT NOT NULL,
  receiver  TEXT NOT NULL,              -- username OR group name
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
  insertMsg: db.prepare(`INSERT OR IGNORE INTO messages (id, sender, receiver, is_group, ts, body)
                         VALUES (@id, @sender, @receiver, @is_group, @ts, @body)`),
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
  allMembers: db.prepare('SELECT group_id, username FROM group_members'),
};

const toMsg = (r) => ({ cursor: r.cursor, id: r.id, sender: r.sender, receiver: r.receiver,
                        isGroup: !!r.is_group, timestamp: r.ts, body: r.body });

// ---- users (used by auth/auth.js) ----
export function createUser(username, passwordHash) {
  try { q.addUser.run(username, passwordHash, Date.now()); return true; }
  catch (e) { if (/constraint/i.test(String(e.message))) return false; throw e; } // name taken
}
export const getUser = (username) => q.getUser.get(username) || null;

// ---- messages ----
// Returns true if the message is NEW, false if this id was already stored (duplicate).
export function saveMessage(m) {
  const info = q.insertMsg.run({
    id: String(m.id), sender: m.sender, receiver: m.receiver,
    is_group: m.isGroup ? 1 : 0, ts: m.timestamp ?? Date.now(), body: m.body,
  });
  return Number(info.changes) === 1;
}
export const messageExists = (id) => !!db.prepare('SELECT 1 FROM messages WHERE id = ?').get(String(id));

export const getDirectHistory = (a, b, limit = 200) => q.direct.all(a, b, b, a, limit).reverse().map(toMsg);
export const getGroupHistory = (groupId, limit = 200) => q.group.all(groupId, limit).reverse().map(toMsg);
// Everything a user should see (own 1-to-1 chats + groups they belong to) newer than `afterCursor`.
export const getHistoryForUser = (user, afterCursor = 0) => q.forUser.all({ u: user, after: afterCursor }).map(toMsg);

// ---- groups ----
export const addGroupMember = (groupId, user) => Number(q.addMember.run(groupId, user).changes) === 1;
export const getGroupMembers = (groupId) => q.members.all(groupId).map((r) => r.username);
export const getUserGroups = (user) => q.groupsOf.all(user).map((r) => r.group_id);
export const getAllMemberships = () => q.allMembers.all();

// ---- users list (for the chat's user list) ----
const listUsersStmt = db.prepare('SELECT username FROM users ORDER BY username');
export const listUsers = () => listUsersStmt.all().map((r) => r.username);
