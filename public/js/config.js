/**
 * VideoCall Russia - Configuration
 * Конфигурация STUN/TURN серверов
 */

// STUN/TURN серверы
// Для работы в России рекомендуется использовать российские или ближайшие серверы
const config = {
  // WebSocket сервер (текущий хост)
  wsServer: `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`,
  
  // STUN серверы (бесплатные, публичные)
  // Используем несколько STUN серверов для надежности
  stunServers: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      // Российские STUN серверы
      { urls: 'stun:stun.ruvoip.com:3478' },
      { urls: 'stun:stun.sipnet.ru:3478' }
    ]
  },
  
  // TURN серверы (платные, для работы за NAT)
  // IMPORTANT: Для продакшена нужно настроить свой TURN сервер
  // Можно использовать бесплатные ограниченные или платные сервисы:
  // - https://www.twilio.com (бесплатные кредиты)
  // - https://metered.ca (бесплатные 500MB)
  // - https://xirsys.com (бесплатные 500MB)
  turnServers: {
    iceServers: [
      // Пример настройки TURN - раскомментируйте и заполните свои данные
      // {
      //   urls: 'turn:your-turn-server.com:3478',
      //   username: 'your-username',
      //   credential: 'your-password'
      // },
      // {
      //   urls: 'turns:your-turn-server.com:5349',
      //   username: 'your-username', 
      //   credential: 'your-password'
      // }
    ],
    // Количество попыток перебора TURN серверов
    iceCandidatePoolSize: 10
  },
  
  // Объединяем STUN и TURN
  get iceServers() {
    return [
      ...this.stunServers.iceServers,
      ...this.turnServers.iceServers.iceServers
    ];
  },
  
  // Опции для RTCPeerConnection
  RTCPeerConnection: {
    iceServers: this.iceServers,
    iceCandidatePoolSize: this.turnServers.iceCandidatePoolSize
  },
  
  // Настройки медиа
  mediaConstraints: {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      sampleRate: 48000,
      channelCount: 1
    },
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
      facingMode: 'user'
    }
  },
  
  // Настройки демонстрации экрана
  screenConstraints: {
    video: {
      displaySurface: 'monitor', // 'monitor', 'window', 'browser'
      logicalSurface: true,
      cursor: 'always'
    },
    audio: false // Включить захват звука при демонстрации
  },
  
  // Интервал отправки ICE candidates (мс)
  iceCandidateInterval: 100,
  
  // Таймаут ожидания ответа (мс)
  connectionTimeout: 30000,
  
  // Включить объединение ICE candidates перед отправкой
  trickleIce: true
};

// Экспорт для использования в других файлах
window.VIDEO_CALL_CONFIG = config;