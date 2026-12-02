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