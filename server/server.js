import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';

const PORT = 8080;

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.get('/', (req, res) => {
  res.send('Server is running');
});

wss.on('connection', (socket) => {
  console.log('client connected');

  socket.on('message', (data) => {
    socket.send(data.toString());
  });

  socket.on('close', () => {
    console.log('client disconnected');
  });

  socket.on('error', (err) => {
    console.log('socket error:', err.message);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
});