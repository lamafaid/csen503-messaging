const http = require("http");
const { randomUUID } = require("crypto");
const { WebSocketServer } = require("ws");

const users = new Map();   // username -> password (mock only)
const tokens = new Map();  // token -> username
const clients = new Map(); // username -> { socket, proto }
const rooms = new Map();   // room -> Set of usernames
const queue = new Map();   // username -> messages waiting
const seen = new Set();    // ids already accepted

function encode(proto, m) {
  if (proto === "text") {
    return [m.type.toUpperCase(), m.id, m.sender, m.receiver, m.timestamp, m.body].join("|");
  }
  return JSON.stringify(m);
}

function decode(proto, data) {
  if (proto === "text") {
    const p = data.split("|");
    if (p.length < 6) return null;
    return {
      type: p[0].toLowerCase(),
      id: p[1],
      sender: p[2],
      receiver: p[3],
      timestamp: Number(p[4]),
      body: p.slice(5).join("|"),
    };
  }
  try { return JSON.parse(data); } catch (e) { return null; }
}

function makeMsg(type, receiver, body, id) {
  return { type: type, id: id || randomUUID(), sender: "server", receiver: receiver, timestamp: Date.now(), body: body };
}

function sendTo(user, m) {
  const c = clients.get(user);
  if (c && c.socket.readyState === 1) {
    c.socket.send(encode(c.proto, m));
    return true;
  }
  return false;
}

function deliver(user, m) {
  if (!sendTo(user, m)) {
    if (!queue.has(user)) queue.set(user, []);
    queue.get(user).push(m);
  }
}

function readBody(req, done) {
  let text = "";
  req.on("data", function (chunk) { text += chunk; });
  req.on("end", function () {
    try { done(JSON.parse(text || "{}")); } catch (e) { done({}); }
  });
}

function reply(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(function (req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

  if (req.method === "POST" && req.url === "/api/register") {
    readBody(req, function (b) {
      const name = b.username;
      if (typeof name !== "string" || name.length < 3 || name.length > 20) {
        return reply(res, 400, { error: "username must be 3-20 characters" });
      }
      if (!/^[a-zA-Z0-9_]+$/.test(name)) {
        return reply(res, 400, { error: "username can only use letters, digits and _" });
      }
      if (typeof b.password !== "string" || b.password.length < 6) {
        return reply(res, 400, { error: "password must be at least 6 characters" });
      }
      if (users.has(name)) {
        return reply(res, 400, { error: "username already taken" });
      }
      users.set(name, b.password);
      reply(res, 200, { ok: true });
    });
    return;
  }

  if (req.method === "POST" && req.url === "/api/login") {
    readBody(req, function (b) {
      if (!users.has(b.username) || users.get(b.username) !== b.password) {
        return reply(res, 401, { error: "invalid username or password" });
      }
      const token = randomUUID();
      tokens.set(token, b.username);
      reply(res, 200, { ok: true, token: token });
    });
    return;
  }

  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server: server });

wss.on("connection", function (socket, req) {
  const url = new URL(req.url, "http://x");
  const username = url.searchParams.get("user") || "";
  const token = url.searchParams.get("token") || "";
  const proto = url.searchParams.get("proto") === "text" ? "text" : "json";

  if (!username || tokens.get(token) !== username) {
    socket.close(4001, "not logged in");
    return;
  }

  const old = clients.get(username);
  if (old) old.socket.terminate();
  clients.set(username, { socket: socket, proto: proto });
  console.log("+ " + username + " connected (" + proto + ")");

  const waiting = queue.get(username) || [];
  queue.delete(username);
  waiting.forEach(function (m) { deliver(username, m); });

  socket.on("message", function (data) {
    const m = decode(proto, data.toString());
    if (!m) {
      sendTo(username, makeMsg("error", username, "malformed message"));
      return;
    }
    m.sender = username;
    if (m.type === "ack") return;

    if (m.type === "join") {
      if (!rooms.has(m.receiver)) rooms.set(m.receiver, new Set());
      rooms.get(m.receiver).add(username);
      const names = (m.body || "").split(",").filter(function (n) { return n; });
      names.forEach(function (n) {
        if (users.has(n)) rooms.get(m.receiver).add(n);
      });
      console.log("join", username, "->", m.receiver, "members:", names.join(","));
      sendTo(username, makeMsg("ack", username, "", m.id));
      return;
    }

    if (m.type !== "msg") return;

    if (seen.has(m.id)) {
      sendTo(username, makeMsg("ack", username, "", m.id));
      return;
    }

    const room = rooms.get(m.receiver);
    if (room && !room.has(username)) {
      sendTo(username, makeMsg("error", username, "join the group first", m.id));
      return;
    }
    if (!room && !users.has(m.receiver)) {
      sendTo(username, makeMsg("error", username, "unknown receiver", m.id));
      return;
    }

    seen.add(m.id);
    console.log("msg", m.sender, "->", m.receiver, m.body);
    sendTo(username, makeMsg("ack", username, "", m.id));

    if (room) {
      room.forEach(function (member) {
        if (member !== username) deliver(member, m);
      });
    } else {
      deliver(m.receiver, m);
    }
  });

  socket.on("close", function () {
    const c = clients.get(username);
    if (c && c.socket === socket) {
      clients.delete(username);
      console.log("- " + username + " disconnected");
    }
  });
});

server.listen(8080, "0.0.0.0", function () {
  console.log("Mock server on port 8080");
});