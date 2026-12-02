let socket = null;

function connect() {
  socket = new WebSocket("ws://localhost:8080");

  socket.addEventListener("open", function () {
    console.log("Connected to server");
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