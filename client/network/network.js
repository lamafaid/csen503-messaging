let socket = null;
let retryDelay = 1000;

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
  const host = location.hostname || "localhost";
  const proto = currentProtocol === 2 ? "text" : "json";
  const url =
    "ws://" + host + ":8080/?user=" + encodeURIComponent(myName) +
    "&token=" + encodeURIComponent(authToken) + "&proto=" + proto;
  socket = new WebSocket(url);

  socket.addEventListener("open", function () {
    retryDelay = 1000;
    setStatus(true, "Connected");
    flushOutbox();
    loadHistory();
        contacts.forEach(function (c) {
      if (c.isGroup) {
        joinGroup(c.name);
      }
    });
  });

  socket.addEventListener("close", function (event) {
    if (event.code === 4001) {
      setStatus(false, "Offline");
      backToLogin();
      return;
    }
    setStatus(false, "Reconnecting...");
    setTimeout(connect, retryDelay);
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

window.addEventListener("online", function () {
  if (socket && socket.readyState !== WebSocket.OPEN && socket.readyState !== WebSocket.CONNECTING) {
    retryDelay = 1000;
    connect();
  }
});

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