/**
 * VideoCall Russia - Main Application
 * Главный файл приложения
 */

// Глобальное состояние
const App = {
  // Комната и пользователь
  roomId: null,
  userId: null,
  username: null,
  
  // WebRTC клиент
  client: null,
  
  // WebSocket соединение
  ws: null,
  
  // Список участников
  participants: new Map(),
  
  // Состояние UI
  ui: {
    isChatOpen: false,
    isJoined: false
  },
  
  // URL комнаты из пути
  getRoomIdFromURL() {
    const path = window.location.pathname;
    if (path && path !== '/') {
      return path.replace('/', '');
    }
    return null;
  }
};

// Инициализация при загрузке
document.addEventListener('DOMContentLoaded', () => {
  console.log('[App] Инициализация...');
  
  // Получаем ID комнаты из URL
  App.roomId = App.getRoomIdFromURL();
  if (App.roomId) {
    document.getElementById('currentRoomId').textContent = App.roomId;
  }
  
  // Показываем модальное окно присоединения
  if (App.roomId) {
    App.showJoinModal();
  }
  
  // Назначаем обработчики событий
  App.bindEvents();
  
  // Загружаем конфигурацию
  console.log('[App] Конфигурация загружена');
});

/**
 * Привязка обработчиков событий
 */
App.bindEvents = function() {
  // Кнопка копирования ссылки
  document.getElementById('copyLinkBtn').addEventListener('click', () => {
    const url = window.location.href;
    navigator.clipboard.writeText(url).then(() => {
      App.showToast('Ссылка скопирована!', 'success');
    });
  });
  
  // Кнопка присоединения
  document.getElementById('joinBtn').addEventListener('click', () => {
    App.joinRoom();
  });
  
  // Ввод имени - Enter
  document.getElementById('usernameInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      App.joinRoom();
    }
  });
  
  // Управление микрофоном
  document.getElementById('micToggle').addEventListener('click', () => {
    App.toggleMic();
  });
  
  // Управление камерой
  document.getElementById('cameraToggle').addEventListener('click', () => {
    App.toggleCamera();
  });
  
  // Демонстрация экрана
  document.getElementById('screenShareBtn').addEventListener('click', () => {
    App.toggleScreenShare();
  });
  
  // Завершение звонка
  document.getElementById('endCallBtn').addEventListener('click', () => {
    App.leaveRoom();
  });
  
  // Открытие/закрытие чата
  document.getElementById('toggleChatBtn').addEventListener('click', () => {
    App.toggleChat();
  });
  
  document.getElementById('closeChatBtn').addEventListener('click', () => {
    App.toggleChat();
  });
  
  // Отправка сообщения в чат
  document.getElementById('sendChatBtn').addEventListener('click', () => {
    App.sendChatMessage();
  });
  
  document.getElementById('chatInput').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      App.sendChatMessage();
    }
  });
  
  // Закрытие модального окна ошибки
  document.getElementById('closeErrorBtn').addEventListener('click', () => {
    App.hideErrorModal();
  });
  
  // Обработка закрытия вкладки
  window.addEventListener('beforeunload', () => {
    App.leaveRoom();
  });
};

/**
 * Показать модальное окно присоединения
 */
App.showJoinModal = function() {
  document.getElementById('joinModal').classList.add('open');
  document.getElementById('usernameInput').focus();
};

/**
 * Скрыть модальное окно присоединения
 */
App.hideJoinModal = function() {
  document.getElementById('joinModal').classList.remove('open');
};

/**
 * Присоединение к комнате
 */
App.joinRoom = async function() {
  const username = document.getElementById('usernameInput').value.trim();
  if (!username) {
    App.showError('Пожалуйста, введите ваше имя');
    return;
  }
  
  App.username = username;
  document.getElementById('localUsername').textContent = username;
  
  // Скрываем модальное окно
  App.hideJoinModal();
  
  // Обновляем статус
  App.setConnectionStatus('Подключение...');
  
  try {
    // Инициализируем WebRTC клиент
    App.client = new VideoCallClient();
    
    // Инициализируем локальное видео/аудио
    await App.client.initLocalMedia(true, true);
    
    // Показываем локальное видео
    const localVideo = document.getElementById('localVideo');
    localVideo.srcObject = App.client.localStream;
    
    // Устанавливаем обработчики WebRTC событий
    App.setupWebRTCHandlers();
    
    // Подключаемся к WebSocket
    await App.connectWebSocket();
    
    App.ui.isJoined = true;
    App.setConnectionStatus('Подключено');
    App.showToast('Вы присоединились к комнате', 'success');
    
  } catch (error) {
    console.error('[App] Ошибка присоединения:', error);
    App.showError('Не удалось присоединиться: ' + error.message);
  }
};

/**
 * Настройка обработчиков WebRTC событий
 */
App.setupWebRTCHandlers = function() {
  const client = App.client;
  
  // Входящий медиапоток
  client.onRemoteStream = (peerId, stream) => {
    App.addRemoteVideo(peerId, stream);
  };
  
  // ICE кандидат
  client.onIceCandidate = (peerId, candidate) => {
    App.sendWSMessage({
      type: 'ice-candidate',
      payload: {
        targetId: peerId,
        candidate: candidate
      }
    });
  };
  
  // Изменение состояния соединения
  client.onConnectionStateChange = (peerId, state) => {
    console.log('[App] Состояние ICE:', peerId, state);
    
    if (state === 'connected' || state === 'completed') {
      App.showToast('Соединение установлено', 'success');
    } else if (state === 'disconnected' || state === 'failed') {
      App.removeRemoteVideo(peerId);
    }
  };
  
  // Входящие сообщения через Data Channel
  client.onDataChannelMessage = (peerId, message) => {
    console.log('[App] Сообщение DC:', message);
  };
  
  // Завершение демонстрации экрана
  client.onScreenShareEnd = () => {
    App.updateScreenShareButton(false);
  };
};

/**
 * Подключение к WebSocket
 */
App.connectWebSocket = async function() {
  return new Promise((resolve, reject) => {
    const wsUrl = window.VIDEO_CALL_CONFIG.wsServer;
    console.log('[App] Подключение к WebSocket:', wsUrl);
    
    App.ws = new WebSocket(wsUrl);
    
    App.ws.onopen = () => {
      console.log('[App] WebSocket открыт');
      
      // Отправляем сообщение присоединения
      App.sendWSMessage({
        type: 'join',
        payload: {
          roomId: App.roomId,
          username: App.username
        }
      });
      
      resolve();
    };
    
    App.ws.onmessage = (event) => {
      App.handleWSMessage(JSON.parse(event.data));
    };
    
    App.ws.onerror = (error) => {
      console.error('[App] WebSocket ошибка:', error);
      reject(error);
    };
    
    App.ws.onclose = () => {
      console.log('[App] WebSocket закрыт');
      App.setConnectionStatus('Отключено', 'error');
      
      if (App.ui.isJoined) {
        App.showToast('Соединение потеряно. Попытка переподключения...');
        // Здесь можно добавить автоматическое переподключение
      }
    };
    
    // Таймаут подключения
    setTimeout(() => {
      if (App.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Таймаут подключения'));
      }
    }, 10000);
  });
};

/**
 * Обработка входящих WebSocket сообщений
 */
App.handleWSMessage = function(data) {
  const { type, payload } = data;
  
  console.log('[App] WS сообщение:', type, payload);
  
  switch (type) {
    case 'room-joined':
      // Мы присоединились к комнате
      App.userId = payload.userId;
      App.updateParticipants(payload.users);
      break;
      
    case 'user-joined':
      // Новый пользователь присоединился
      App.showToast(`${payload.username} присоединился`, 'success');
      App.updateParticipants(payload.users);
      
      // Создаем пировое соединение (мы оффер)
      App.createPeerConnection(payload.userId, true);
      break;
      
    case 'user-left':
      // Пользователь вышел
      App.showToast(`${payload.username} вышел`);
      App.removeRemoteVideo(payload.userId);
      App.client.closePeerConnection(payload.userId);
      App.updateParticipants(payload.users);
      break;
      
    case 'offer':
      // Входящий оффер
      App.handleOffer(payload);
      break;
      
    case 'answer':
      // Входящий ответ
      App.handleAnswer(payload);
      break;
      
    case 'ice-candidate':
      // Входящий ICE кандидат
      App.handleIceCandidate(payload);
      break;
      
    case 'chat-message':
      // Сообщение в чате
      App.displayChatMessage(payload);
      break;
      
    default:
      console.log('[App] Неизвестный тип сообщения:', type);
  }
};

/**
 * Создание пирового соединения
 */
App.createPeerConnection = async function(peerId, isOfferer) {
  const client = App.client;
  
  // Создаем соединение
  const pc = client.createPeerConnection(peerId, isOfferer);
  
  // Устанавливаем удаленный медиапоток для нового участника
  pc.ontrack = (event) => {
    App.addRemoteVideo(peerId, event.streams[0]);
  };
  
  if (isOfferer) {
    // Создаем и отправляем оффер
    const offer = await client.createOffer(peerId);
    App.sendWSMessage({
      type: 'offer',
      payload: {
        targetId: peerId,
        sdp: offer.sdp
      }
    });
  }
};

/**
 * Обработка входящего оффера
 */
App.handleOffer = async function(payload) {
  const { from, sdp, fromUsername } = payload;
  
  console.log('[App] Обработка оффера от:', fromUsername);
  
  // Создаем соединение (мы отвечающий)
  App.createPeerConnection(from, false);
  
  const client = App.client;
  
  // Устанавливаем удаленное описание
  await client.setRemoteDescription(from, sdp);
  
  // Создаем ответ
  const answer = await client.createAnswer(from);
  
  // Отправляем ответ
  App.sendWSMessage({
    type: 'answer',
    payload: {
      targetId: from,
      sdp: answer.sdp
    }
  });
};

/**
 * Обработка входящего ответа
 */
App.handleAnswer = async function(payload) {
  const { from, sdp } = payload;
  
  console.log('[App] Обработка ответа от:', from);
  
  const client = App.client;
  await client.setRemoteDescription(from, sdp);
};

/**
 * Обработка входящего ICE кандидата
 */
App.handleIceCandidate = async function(payload) {
  const { from, candidate } = payload;
  
  const client = App.client;
  await client.addIceCandidate(from, candidate);
};

/**
 * Отправка WebSocket сообщения
 */
App.sendWSMessage = function(message) {
  if (App.ws && App.ws.readyState === WebSocket.OPEN) {
    App.ws.send(JSON.stringify(message));
  }
};

/**
 * Переключение микрофона
 */
App.toggleMic = function() {
  if (App.client) {
    const enabled = App.client.toggleMic();
    App.updateMicButton(enabled);
  }
};

/**
 * Переключение камеры
 */
App.toggleCamera = function() {
  if (App.client) {
    const enabled = App.client.toggleCamera();
    App.updateCameraButton(enabled);
  }
};

/**
 * Переключение демонстрации экрана
 */
App.toggleScreenShare = async function() {
  if (!App.client) return;
  
  if (App.client.isScreenSharing) {
    // Останавливаем демонстрацию
    App.client.stopScreenShare();
    App.updateScreenShareButton(false);
    
    // Возвращаем обычное видео
    if (App.client.localStream) {
      const videoTrack = App.client.localStream.getVideoTracks()[0];
      App.client.replaceVideoTrack(videoTrack);
    }
  } else {
    try {
      // Начинаем демонстрацию
      const screenStream = await App.client.startScreenShare();
      const screenTrack = screenStream.getVideoTracks()[0];
      
      // Заменяем видео на демонстрацию
      App.client.replaceVideoTrack(screenTrack);
      App.updateScreenShareButton(true);
    } catch (error) {
      if (error.name !== 'AbortError') {
        App.showToast('Не удалось начать демонстрацию', 'error');
      }
    }
  }
};

/**
 * Выход из комнаты
 */
App.leaveRoom = function() {
  if (App.client) {
    App.client.stopAllMedia();
    App.client.closeAllConnections();
  }
  
  if (App.ws) {
    App.sendWSMessage({ type: 'leave' });
    App.ws.close();
  }
  
  App.ui.isJoined = false;
  App.setConnectionStatus('Отключено');
  
  // Перезагружаем страницу
  window.location.href = '/';
};

/**
 * Переключение чата
 */
App.toggleChat = function() {
  const sidebar = document.getElementById('chatSidebar');
  sidebar.classList.toggle('open');
  App.ui.isChatOpen = sidebar.classList.contains('open');
};

/**
 * Отправка сообщения в чат
 */
App.sendChatMessage = function() {
  const input = document.getElementById('chatInput');
  const message = input.value.trim();
  
  if (!message) return;
  
  // Отправляем на сервер
  App.sendWSMessage({
    type: 'chat-message',
    payload: { message }
  });
  
  // Показываем локально
  App.displayChatMessage({
    from: App.username,
    message: message,
    timestamp: Date.now(),
    self: true
  });
  
  input.value = '';
};

/**
 * Отображение сообщения в чате
 */
App.displayChatMessage = function(data) {
  const messagesEl = document.getElementById('chatMessages');
  
  const messageEl = document.createElement('div');
  messageEl.className = 'chat-message' + (data.self ? ' self' : '');
  
  const time = new Date(data.timestamp).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit'
  });
  
  messageEl.innerHTML = `
    <div class="message-author">${data.from}</div>
    <div class="message-text">${data.message}</div>
    <div class="message-time">${time}</div>
  `;
  
  messagesEl.appendChild(messageEl);
  messagesEl.scrollTop = messagesEl.scrollHeight;
};

/**
 * Добавление удаленного видео
 */
App.addRemoteVideo = function(peerId, stream) {
  // Проверяем, существует ли уже
  let container = document.querySelector(`[data-user-id="${peerId}"]`);
  
  if (!container) {
    // Создаем новый контейнер
    const template = document.getElementById('remoteVideoTemplate');
    container = template.content.cloneNode(true).querySelector('.video-container');
    container.dataset.userId = peerId;
    
    document.getElementById('videoGrid').appendChild(container);
  }
  
  const video = container.querySelector('video');
  video.srcObject = stream;
};

/**
 * Удаление удаленного видео
 */
App.removeRemoteVideo = function(peerId) {
  const container = document.querySelector(`[data-user-id="${peerId}"]`);
  if (container) {
    container.remove();
  }
};

/**
 * Обновление списка участников
 */
App.updateParticipants = function(users) {
  App.participants.clear();
  users.forEach(user => {
    App.participants.set(user.userId, user);
  });
  
  console.log('[App] Участники:', App.participants.size);
};

/**
 * Обновление кнопки микрофона
 */
App.updateMicButton = function(enabled) {
  const btn = document.getElementById('micToggle');
  const indicator = document.getElementById('localMicIndicator');
  
  if (enabled) {
    btn.classList.add('active');
    indicator.classList.add('active');
    indicator.title = 'Микрофон включен';
  } else {
    btn.classList.remove('active');
    indicator.classList.remove('active');
    indicator.classList.add('muted');
    indicator.title = 'Микрофон выключен';
  }
};

/**
 * Обновление кнопки камеры
 */
App.updateCameraButton = function(enabled) {
  const btn = document.getElementById('cameraToggle');
  const indicator = document.getElementById('localCameraIndicator');
  
  if (enabled) {
    btn.classList.add('active');
    indicator.classList.add('active');
    indicator.title = 'Камера включена';
  } else {
    btn.classList.remove('active');
    indicator.classList.remove('active');
    indicator.title = 'Камера выключена';
  }
};

/**
 * Обновление кнопки демонстрации экрана
 */
App.updateScreenShareButton = function(sharing) {
  const btn = document.getElementById('screenShareBtn');
  
  if (sharing) {
    btn.classList.add('active');
    btn.classList.add('screen-sharing');
    btn.querySelector('.btn-text').textContent = 'Стоп';
  } else {
    btn.classList.remove('active');
    btn.classList.remove('screen-sharing');
    btn.querySelector('.btn-text').textContent = 'Экран';
  }
};

/**
 * Установка статуса соединения
 */
App.setConnectionStatus = function(text, state = 'connecting') {
  const statusEl = document.getElementById('connectionStatus');
  const textEl = statusEl.querySelector('.status-text');
  const dotEl = statusEl.querySelector('.status-dot');
  
  textEl.textContent = text;
  
  statusEl.classList.remove('status-connected', 'status-error');
  if (state === 'connected') {
    statusEl.classList.add('status-connected');
  } else if (state === 'error') {
    statusEl.classList.add('status-error');
  }
};

/**
 * Показать тост-уведомление
 */
App.showToast = function(message, type = '') {
  // Удаляем старое уведомление
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  
  const toast = document.createElement('div');
  toast.className = 'toast' + (type ? ' ' + type : '');
  toast.textContent = message;
  
  document.body.appendChild(toast);
  
  // Удаляем через 3 секунды
  setTimeout(() => {
    toast.remove();
  }, 3000);
};

/**
 * Показать модальное окно ошибки
 */
App.showError = function(message) {
  document.getElementById('errorMessage').textContent = message;
  document.getElementById('errorModal').classList.add('open');
};

/**
 * Скрыть модальное окно ошибки
 */
App.hideErrorModal = function() {
  document.getElementById('errorModal').classList.remove('open');
};

// Экспорт
window.App = App;