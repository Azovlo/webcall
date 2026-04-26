/**
 * VideoCall Russia - Signaling Server
 * Сервер для управления сигналингом WebRTC звонков
 */

const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3000;

// Хранилище комнат и участников
const rooms = new Map();
const clients = new Map();

// CORS заголовки для production
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  next();
});

// Статика
app.use(express.static(path.join(__dirname, 'public')));

// Главная страница - редирект на случайную комнату или создать новую
app.get('/', (req, res) => {
  const roomId = uuidv4().substring(0, 8);
  res.redirect(`/${roomId}`);
});

// Страница комнаты
app.get('/:roomId', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// WebSocket обработка
wss.on('connection', (ws, req) => {
  const clientId = uuidv4();
  let currentRoom = null;
  let username = null;

  console.log(`[WS] Новый клиент: ${clientId}`);

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      handleMessage(ws, data);
    } catch (e) {
      console.error('[WS] Ошибка парсинга:', e.message);
    }
  });

  ws.on('close', () => {
    if (currentRoom) {
      leaveRoom(clientId, currentRoom);
    }
    console.log(`[WS] Клиент отключился: ${clientId}`);
  });

  ws.on('error', (error) => {
    console.error('[WS] Ошибка:', error.message);
  });

  function handleMessage(ws, data) {
    const { type, payload } = data;

    switch (type) {
      case 'join':
        // Присоединение к комнате
        username = payload.username || `User-${clientId.substring(0, 4)}`;
        currentRoom = payload.roomId;
        
        if (!rooms.has(currentRoom)) {
          rooms.set(currentRoom, new Map());
        }
        
        const room = rooms.get(currentRoom);
        room.set(clientId, { ws, username, username });
        clients.set(clientId, { roomId: currentRoom, username });
        
        // Уведомляем участников
        broadcastToRoom(currentRoom, {
          type: 'user-joined',
          payload: {
            userId: clientId,
            username: username,
            users: getRoomUsers(currentRoom)
          }
        }, clientId);
        
        // Отправляем список участников новому участнику
        ws.send(JSON.stringify({
          type: 'room-joined',
          payload: {
            roomId: currentRoom,
            userId: clientId,
            users: getRoomUsers(currentRoom)
          }
        }));
        
        console.log(`[ROOM] Пользователь ${username} присоединился к ${currentRoom}`);
        break;

      case 'offer':
        // WebRTC offer
        broadcastToRoom(currentRoom, {
          type: 'offer',
          payload: {
            sdp: payload.sdp,
            from: clientId,
            fromUsername: username
          }
        }, payload.targetId);
        break;

      case 'answer':
        // WebRTC answer
        broadcastToRoom(currentRoom, {
          type: 'answer',
          payload: {
            sdp: payload.sdp,
            from: clientId,
            fromUsername: username
          }
        }, payload.targetId);
        break;

      case 'ice-candidate':
        // ICE candidate
        broadcastToRoom(currentRoom, {
          type: 'ice-candidate',
          payload: {
            candidate: payload.candidate,
            from: clientId,
            fromUsername: username
          }
        }, payload.targetId);
        break;

      case 'leave':
        // Выход из комнаты
        if (currentRoom) {
          leaveRoom(clientId, currentRoom);
        }
        break;

      case 'chat-message':
        // Сообщение в чат
        broadcastToRoom(currentRoom, {
          type: 'chat-message',
          payload: {
            message: payload.message,
            from: username,
            timestamp: Date.now()
          }
        });
        break;

      default:
        console.log(`[WS] Неизвестный тип сообщения: ${type}`);
    }
  }

  function broadcastToRoom(roomId, message, excludeClientId = null) {
    const room = rooms.get(roomId);
    if (!room) return;

    const messageStr = JSON.stringify(message);
    room.forEach((client, id) => {
      if (id !== excludeClientId && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(messageStr);
      }
    });
  }

  function leaveRoom(clientId, roomId) {
    const room = rooms.get(roomId);
    if (!room) return;

    const client = room.get(clientId);
    room.delete(clientId);
    clients.delete(clientId);

    // Уведомляем остальных
    broadcastToRoom(roomId, {
      type: 'user-left',
      payload: {
        userId: clientId,
        username: client?.username,
        users: getRoomUsers(roomId)
      }
    });

    // Удаляем пустую комнату
    if (room.size === 0) {
      rooms.delete(roomId);
    }

    console.log(`[ROOM] Пользователь покинул комнату ${roomId}`);
  }

  function getRoomUsers(roomId) {
    const room = rooms.get(roomId);
    if (!room) return [];

    const users = [];
    room.forEach((client, id) => {
      users.push({
        userId: id,
        username: client.username
      });
    });
    return users;
  }
}

// Запуск сервера
server.listen(PORT, () => {
  console.log(`=======================================`);
  console.log(`  VideoCall Russia Server`);
  console.log(`  http://localhost:${PORT}`);
  console.log(`=======================================`);
});