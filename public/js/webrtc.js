/**
 * VideoCall Russia - WebRTC Module
 * Модуль управления WebRTC соединениями
 */

class VideoCallClient {
  constructor() {
    this.localStream = null;
    this.screenStream = null;
    this.peerConnections = new Map();
    this.dataChannels = new Map();
    
    // Состояние локальных медиа
    this.isMicEnabled = true;
    this.isCameraEnabled = true;
    this.isScreenSharing = false;
    
    // Колбэки
    this.onRemoteStream = null;
    this.onRemoteHangup = null;
    this.onConnectionStateChange = null;
    this.onDataChannelMessage = null;
  }

  /**
   * Инициализация локального медиапотока
   */
  async initLocalMedia(video = true, audio = true) {
    const constraints = {
      audio: audio ? window.VIDEO_CALL_CONFIG.mediaConstraints.audio : false,
      video: video ? window.VIDEO_CALL_CONFIG.mediaConstraints.video : false
    };
    
    console.log('[WebRTC] Запрос медиапотока:', constraints);
    
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia(constraints);
      console.log('[WebRTC] Медиапоток получен');
      return this.localStream;
    } catch (error) {
      console.error('[WebRTC] Ошибка получения медиапотока:', error);
      throw error;
    }
  }

  /**
   * Остановка всех медиапотоков
   */
  stopAllMedia() {
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => track.stop());
      this.localStream = null;
    }
    if (this.screenStream) {
      this.screenStream.getTracks().forEach(track => track.stop());
      this.screenStream = null;
    }
  }

  /**
   * Переключение микрофона
   */
  toggleMic() {
    if (this.localStream) {
      const audioTrack = this.localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        this.isMicEnabled = audioTrack.enabled;
        console.log('[WebRTC] Микрофон:', this.isMicEnabled ? 'включен' : 'выключен');
        return this.isMicEnabled;
      }
    }
    return false;
  }

  /**
   * Переключение камеры
   */
  toggleCamera() {
    if (this.localStream) {
      const videoTrack = this.localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        this.isCameraEnabled = videoTrack.enabled;
        console.log('[WebRTC] Камера:', this.isCameraEnabled ? 'включена' : 'выключена');
        return this.isCameraEnabled;
      }
    }
    return false;
  }

  /**
   * Начало демонстрации экрана
   */
  async startScreenShare() {
    try {
      this.screenStream = await navigator.mediaDevices.getDisplayMedia(
        window.VIDEO_CALL_CONFIG.screenConstraints
      );
      
      // Обработчик завершения демонстрации (пользователь нажал Stop в браузере)
      this.screenStream.getVideoTracks()[0].onended = () => {
        this.stopScreenShare();
        if (this.onScreenShareEnd) {
          this.onScreenShareEnd();
        }
      };
      
      this.isScreenSharing = true;
      console.log('[WebRTC] Демонстрация экрана начата');
      return this.screenStream;
    } catch (error) {
      console.error('[WebRTC] Ошибка демонстрации экрана:', error);
      throw error;
    }
  }

  /**
   * Остановка демонстрации экрана
   */
  stopScreenShare() {
    if (this.screenStream) {
      this.screenStream.getTracks().forEach(track => track.stop());
      this.screenStream = null;
    }
    this.isScreenSharing = false;
    console.log('[WebRTC] Демонстрация экрана остановлена');
  }

  /**
   * Замена видеодорожки (при демонстрации экрана)
   */
  replaceVideoTrack(newTrack) {
    this.peerConnections.forEach((pc, peerId) => {
      const sender = pc.getSenders().find(s => s.track?.kind === 'video');
      if (sender) {
        sender.replaceTrack(newTrack);
        console.log('[WebRTC] Видеодорожка заменена для:', peerId);
      }
    });
  }

  /**
   * Создание пирового соединения
   */
  createPeerConnection(peerId, isOfferer) {
    console.log('[WebRTC] Создание соединения с:', peerId, 'isOfferer:', isOfferer);
    
    const pc = new RTCPeerConnection(window.VIDEO_CALL_CONFIG.stunServers);
    
    // Добавление локальных треков
    if (this.localStream) {
      this.localStream.getTracks().forEach(track => {
        pc.addTrack(track, this.localStream);
      });
    }
    
    // Обработка входящих треков
    pc.ontrack = (event) => {
      console.log('[WebRTC] Получен трек от:', peerId);
      if (this.onRemoteStream) {
        this.onRemoteStream(peerId, event.streams[0]);
      }
    };
    
    // Обработка ICE кандидатов
    pc.onicecandidate = (event) => {
      if (event.candidate && this.onIceCandidate) {
        this.onIceCandidate(peerId, event.candidate);
      }
    };
    
    // Обработка изменения состояния ICE
    pc.oniceconnectionstatechange = () => {
      console.log('[WebRTC] ICE состояние:', pc.iceConnectionState);
      if (this.onConnectionStateChange) {
        this.onConnectionStateChange(peerId, pc.iceConnectionState);
      }
    };
    
    // Создание Data Channel (если оффер)
    if (isOfferer) {
      const dc = pc.createDataChannel('data');
      this.setupDataChannel(dc, peerId);
      this.dataChannels.set(peerId, dc);
    }
    
    // Обработка входящего Data Channel
    pc.ondatachannel = (event) => {
      this.setupDataChannel(event.channel, peerId);
      this.dataChannels.set(peerId, event.channel);
    };
    
    this.peerConnections.set(peerId, pc);
    return pc;
  }

  /**
   * Настройка Data Channel
   */
  setupDataChannel(dc, peerId) {
    dc.onopen = () => {
      console.log('[WebRTC] Data Channel открыт:', peerId);
    };
    
    dc.onclose = () => {
      console.log('[WebRTC] Data Channel закрыт:', peerId);
      this.dataChannels.delete(peerId);
    };
    
    dc.onmessage = (event) => {
      if (this.onDataChannelMessage) {
        this.onDataChannelMessage(peerId, JSON.parse(event.data));
      }
    };
    
    dc.onerror = (error) => {
      console.error('[WebRTC] Data Channel ошибка:', error);
    };
  }

  /**
   * Создание оффера
   */
  async createOffer(peerId) {
    const pc = this.peerConnections.get(peerId);
    if (!pc) throw new Error('Нет пирового соединения');
    
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    console.log('[WebRTC] Оффер создан');
    return offer;
  }

  /**
   * Создание ответа на оффер
   */
  async createAnswer(peerId) {
    const pc = this.peerConnections.get(peerId);
    if (!pc) throw new Error('Нет пирового соединения');
    
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    console.log('[WebRTC] Ответ создан');
    return answer;
  }

  /**
   * Установка удаленного описания
   */
  async setRemoteDescription(peerId, description) {
    const pc = this.peerConnections.get(peerId);
    if (!pc) throw new Error('Нет пирового соединения');
    
    await pc.setRemoteDescription(new RTCSessionDescription(description));
    console.log('[WebRTC] Удаленное описание установлено');
  }

  /**
   * Добавление ICE кандидата
   */
  async addIceCandidate(peerId, candidate) {
    const pc = this.peerConnections.get(peerId);
    if (!pc) return;
    
    await pc.addIceCandidate(new RTCIceCandidate(candidate));
  }

  /**
   * Закрытие пирового соединения
   */
  closePeerConnection(peerId) {
    const pc = this.peerConnections.get(peerId);
    if (pc) {
      pc.close();
      this.peerConnections.delete(peerId);
    }
    
    const dc = this.dataChannels.get(peerId);
    if (dc) {
      dc.close();
      this.dataChannels.delete(peerId);
    }
    
    console.log('[WebRTC] Соединение закрыто:', peerId);
  }

  /**
   * Закрытие всех соединений
   */
  closeAllConnections() {
    this.peerConnections.forEach((pc, peerId) => {
      this.closePeerConnection(peerId);
    });
  }

  /**
   * Отправка сообщения через Data Channel
   */
  sendDataMessage(peerId, message) {
    const dc = this.dataChannels.get(peerId);
    if (dc && dc.readyState === 'open') {
      dc.send(JSON.stringify(message));
      return true;
    }
    return false;
  }

  /**
   * Проверка доступности камеры и микрофона
   */
  async checkMediaPermissions() {
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      return { audio: true, video: true };
    } catch (error) {
      console.error('[WebRTC] Ошибка проверки разрешений:', error);
      return { audio: false, video: false };
    }
  }

  /**
   * Получение списка доступных устройств
   */
  async getDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return {
      audioInputs: devices.filter(d => d.kind === 'audioinput'),
      videoInputs: devices.filter(d => d.kind === 'videoinput'),
      audioOutputs: devices.filter(d => d.kind === 'audiooutput')
    };
  }
}

// Экспорт
window.VideoCallClient = VideoCallClient;