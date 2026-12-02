let socket = null;

function setStatus(online) {
  const el = document.getElementById("connection-status");
  el.textContent = online ? "Connected" : "Offline";
  el.classList.toggle("online", online);
}

function connect() {
  socket = new WebSocket("ws://localhost:8080");

  socket.addEventListener("open", function () {
    setStatus(true);
  });

  socket.addEventListener("close", function () {
    setStatus(false);
  });

  socket.addEventListener("message", function (event) {
    const msg = JSON.parse(event.data);
    handleIncoming(msg);
  });
}

function sendToServer(msg) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(msg));
  }
}