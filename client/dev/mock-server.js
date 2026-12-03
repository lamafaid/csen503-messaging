const { WebSocketServer, WebSocket } = require("ws");

const server = new WebSocketServer({ port: 8080 });

server.on("connection", function (socket) {
  console.log("Client connected");

  socket.on("message", function (data) {
    console.log("Received:", data.toString());
    server.clients.forEach(function (client) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data.toString());
      }
    });
  });

  socket.on("close", function () {
    console.log("Client disconnected");
  });
});

console.log("Mock server running on ws://localhost:8080");