# csen503-messaging

## Tech Stack

- Language: JavaScript (Node.js LTS), used for both server and client
- Server: `express` + `ws` (WebSocket)
- Client: plain HTML, CSS and JavaScript (mobile browser, nothing to install)
- Protocol 1: WebSocket + JSON
- Protocol 2: WebSocket + custom text format
- Database: SQLite (`better-sqlite3`)
- Passwords: `bcryptjs`
- Encryption: AES-GCM via `@noble/ciphers`
- Transport: TCP (via WebSocket) on the local Wi-Fi

## Application Layer: Message Structure (Student 2)

- All messages share one structure, defined in `protocols/message.js`
- Fields: `type`, `id`, `sender`, `receiver`, `timestamp`, `body`
- `id` is a unique string (UUID), so ids from different clients never collide
- `receiver` is a username, or a group name for group chat
- Types:
  - `msg`: normal chat message
  - `ack`: server confirms receipt (same `id`); clients re-send until they get one
  - `error`: reply to a malformed message; `body` holds the reason
- `validateMessage()` checks every decoded message and returns `null` if valid, or an error string
- Strict validation means malformed input gets an `error` reply instead of crashing the server