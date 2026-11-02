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

## Application Layer: Protocols (Student 2)

- Protocol 1: WebSocket + JSON
  - Each message is sent as a JSON string
  - Example: `{"type":"msg","id":"1","sender":"hala","receiver":"sara","timestamp":1793616564156,"body":"hi"}`
  - Larger on the wire, because every field name is sent in every message
- Protocol 2: WebSocket + custom text format
  - Format: `TYPE|id|sender|receiver|timestamp|body`
  - Example: `MSG|1|hala|sara|1793616564156|hi`
  - Smaller on the wire, because the position of a field decides its meaning
  - The body is last because it is the only field that can contain `|`. The decoder splits off the first 5 fields and treats everything after as the body
  - Usernames cannot contain `|`
- Both modules export `encode(message)` and `decode(data)`, so the server can switch protocols without other changes
- `decode()` returns `{ message }` on success or `{ error }` on failure, for both protocols
- Strict decoding:
  - Protocol 1 catches invalid JSON; protocol 2 rejects messages with fewer than 6 fields
  - Both then run `validateMessage()`
  - Malformed input gets an `error` reply instead of crashing the server
- Unit tests in `protocols/protocols.test.js` (run with `node --test`)

## Encryption (Student 2)

- AES-256-GCM, done on the client with `@noble/ciphers`
- Key: derived from a shared passphrase with PBKDF2-SHA256 (`@noble/hashes`)
  - Fixed salt and 100,000 iterations, giving a 32-byte key
  - The same passphrase gives the same key on every phone, so the key never travels over the network
  - One passphrase per group chat
- Nonce: 12 random bytes generated for every message
  - AES-GCM breaks if a nonce is reused with the same key
  - It is not secret, so it is sent in front of the ciphertext
  - `body` = nonce (hex) + ciphertext (hex)
- Pipeline:
  - Sender: `encrypt()` the body, then `encode()` the message
  - Receiver: `decode()` the message, then `decrypt()` the body
- The server only sees ciphertext in `body`
  - Sender, receiver and timestamp are not encrypted, since the server needs them to route messages
- GCM adds an integrity tag
  - A wrong key or a tampered body makes `decrypt()` return `null` instead of garbage, and nothing crashes
- Why not Web Crypto: `crypto.subtle` only works on HTTPS or localhost, and the phones load the page over plain HTTP

## Registration and Login (Student 2)

- Passwords are hashed with `bcryptjs` and never stored as plain text
  - A random salt is added to every password and stored inside the hash, so two users with the same password get different hashes
  - Cost 10 means 2^10 rounds of work, which makes bcrypt deliberately slow and guessing passwords expensive
- Usernames: `validateUsername()` accepts 3-20 characters, using letters, digits and `_`
  - `|` is not allowed because it would break field splitting in protocol 2
- `register(username, password)` returns `{ ok: true }` or `{ error }`
  - Checks, in order: valid username, password of at least 6 characters, username not already taken
- `login(username, password)` returns `{ ok: true }` or `{ error }`
  - A wrong username and a wrong password give the same error, so an attacker cannot find out which usernames exist
- Storage: currently an in-memory `Map` behind `getUser()` and `saveUser()`
  - Moving to SQLite changes only those two functions; `register`, `login` and their tests stay the same
- Every function returns an error object instead of throwing, so bad input cannot crash the server

## Running Encryption in the Phone Browser (Student 2)

- Web Crypto (`crypto.subtle`) only exists on HTTPS or localhost, and the phones load the page over plain HTTP
- We use `@noble/ciphers` and `@noble/hashes` instead, which run in any browser
- The server serves `node_modules/` as static files, and an import map in the page tells the browser where the `@noble` packages live
- Tested on a phone over HTTP: encryption and decryption work while `crypto.subtle` is `undefined`