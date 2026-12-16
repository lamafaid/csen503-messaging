let socket = null;
let retryDelay = 1000;
let reconnectTimer = null;
let blocked = false;      // true after "logged in on another device": do not fight the newer session
let lastForced = 0;       // when the watchdog last forced a reconnect

function setStatus(online, text) {
  const el = document.getElementById("connection-status");
  el.textContent = text;
  el.classList.toggle("online", online);
}

function wire(msg) {
  return protocolModules[currentProtocol].encode(msg);
}

function flushOutbox() {
  outbox.forEach(function (msg) {
    socket.send(wire(msg));
  });
}

function connect() {
  blocked = false;
  clearTimeout(reconnectTimer);
  const host = location.hostname || "localhost";
  const proto = currentProtocol === 2 ? "text" : "json";
  const url =
    "ws://" + host + ":8080/?user=" + encodeURIComponent(myName) +
    "&token=" + encodeURIComponent(authToken) + "&proto=" + proto;
  // Close any older socket first (e.g. "Log in" tapped twice), so only one is ever live.
  if (socket) {
    const previous = socket;
    socket = null;
    previous.close();
  }
  const ws = new WebSocket(url);
  socket = ws;

  socket.addEventListener("open", function () {
    retryDelay = 1000;
    setStatus(true, "Connected");
    // Re-join the groups first, then re-send what was never acked (oldest first).
    const unacked = outbox.slice();
    contacts.forEach(function (c) {
      if (c.isGroup) {
        joinGroup(c.name);
      }
    });
    unacked.forEach(function (msg) {
      socket.send(wire(msg));
    });
    loadUsers();
    loadHistory();
  });

  socket.addEventListener("close", function (event) {
    if (ws !== socket) {
      return; // an old socket we replaced ourselves: do not reconnect
    }
    if (event.code === 4002) {
      setStatus(false, "Logged in on another device");
      blocked = true; // so "online", wake-up and the watchdog do not reconnect either
      socket = null;
      return; // the same user opened a newer session; reconnecting would kick it out
    }
    if (event.code === 4001) {
      setStatus(false, "Offline");
      backToLogin();
      return;
    }
    setStatus(false, "Reconnecting...");
    reconnectTimer = setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 10000);
  });

  socket.addEventListener("message", function (event) {
    const result = protocolModules[currentProtocol].decode(event.data);
    if (result.error) {
      console.log("Bad message:", result.error);
      return;
    }
    handleIncoming(result.message);
  });
}

function sendToServer(msg) {
  outbox.push(msg);
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(wire(msg));
  }
}

// Start a brand-new connection right now (used when the network comes back, when the
// phone wakes up, and when sent messages are not being acked). A phone that went into
// airplane mode often still thinks its old socket is open, so we do not trust it.
function reconnectNow() {
  if (!authToken || blocked) {
    return;
  }
  retryDelay = 1000;
  setStatus(false, "Reconnecting...");
  connect();
}

window.addEventListener("online", reconnectNow);

window.addEventListener("offline", function () {
  setStatus(false, "Offline");
});

document.addEventListener("visibilitychange", function () {
  if (!document.hidden) {
    reconnectNow(); // screen unlocked or tab opened again
  }
});

window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    reconnectNow();
  }
});

// If a message is still not acked after 6 s the connection is probably dead: reconnect.
function checkOutboxAge() {
  if (!authToken || blocked || !socket || socket.readyState !== WebSocket.OPEN) {
    return;
  }
  const stuck = outbox.some(function (m) {
    return Date.now() - m.timestamp > 6000;
  });
  if (stuck && Date.now() - lastForced > 15000) {
    lastForced = Date.now();
    reconnectNow();
  }
}
setInterval(checkOutboxAge, 3000);

function apiBase() {
  if (location.port === "8080") {
    return "";
  }
  return "http://" + (location.hostname || "localhost") + ":8080";
}

async function authRequest(path, username, password) {
  try {
    const res = await fetch(apiBase() + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: username, password: password }),
    });
    return await res.json();
  } catch (e) {
    return { error: "Cannot reach the server" };
  }
}

function sendAck(msg) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(wire({
      type: "ack",
      id: msg.id,
      sender: myName,
      receiver: "server",
      timestamp: Date.now(),
      body: "",
    }));
  }
}