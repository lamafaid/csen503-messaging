let socket = null;
let retryDelay = 1000;

function setStatus(online, text) {
  const el = document.getElementById("connection-status");
  el.textContent = text;
  el.classList.toggle("online", online);
}

function flushOutbox() {
  outbox.forEach(function (msg) {
    socket.send(JSON.stringify(msg));
  });
}

function connect() {
  const host = location.hostname || "localhost";
  socket = new WebSocket("ws://" + host + ":8080");

  socket.addEventListener("open", function () {
    retryDelay = 1000;
    setStatus(true, "Connected");
    flushOutbox();
  });

  socket.addEventListener("close", function () {
    setStatus(false, "Reconnecting...");
    setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 10000);
  });

  socket.addEventListener("message", function (event) {
    const msg = JSON.parse(event.data);
    handleIncoming(msg);
  });
}

function sendToServer(msg) {
  outbox.push(msg);
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(msg));
  }
}

window.addEventListener("online", function () {
    
  if (socket && socket.readyState !== WebSocket.OPEN && socket.readyState !== WebSocket.CONNECTING) {
    retryDelay = 1000;
    connect();
  }
});