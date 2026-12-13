// ============================================================
//  media.js: microphone and camera (WebRTC)
//  Audio and video go straight between browsers, never through a server.
// ============================================================
import { settings } from './store.js';

// A clear reason for each way opening the mic or camera can fail, in Arabic.
export function deviceError(err, kind) {
  const what = kind === 'cam' ? 'الكاميرا' : 'المايك';
  switch (err?.name) {
    case 'InsecureContext': return `${what} محتاج الموقع يتفتح بـ https (من اللينك الأصلي للموقع)`;
    case 'NotAllowedError': case 'SecurityError': return `المتصفح مانع ${what}. دوس على القفل جنب اللينك فوق واسمح بـ${what}، وبعدين جرب تاني`;
    case 'NotFoundError': case 'OverconstrainedError': return `مش لاقي ${what} في الجهاز ده`;
    case 'NotReadableError': case 'AbortError': return `${what} شغال في برنامج تاني (زي Zoom أو Teams). اقفله وجرب تاني`;
    default: return `مقدرتش أفتح ${what}. جرب تاني`;
  }
}
function needDevices() {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('insecure'), { name: 'InsecureContext' });
}

export function createMedia(net, { onRemoteVideo, onLocalVideo, onSpeaking, onScreen, onDeviceLost }) {
  const { room } = net;
  let micStream = null, camStream = null, micOn = false;
  const remoteAudio = new Map(); // userId -> <audio>
  const analyzers = new Map();   // used to tell who is speaking
  let actx = null;
  // a click while the same permission prompt is still open waits for it instead of asking twice.
  // Each button has its own: clicking the mic while the camera prompt is open must not return the camera's answer.
  const once = fn => { let busy = null; return async () => { if (busy) return busy; busy = fn(); try { return await busy; } finally { busy = null; } }; };

  const audioBox = document.createElement('div');
  audioBox.hidden = true; document.body.appendChild(audioBox);

  // Phones (Safari above all) may refuse to start sound until you touch the page.
  // On every touch or key, start any friend's voice that is still stopped.
  const unlock = () => {
    for (const a of remoteAudio.values()) if (a.paused && a.srcObject) a.play().catch(() => {});
    if (actx?.state === 'suspended') actx.resume().catch(() => {});
  };
  addEventListener('pointerdown', unlock, true);
  addEventListener('keydown', unlock, true);

  // anyone who joins later needs our running streams too
  room.onPeerJoin(({ peerId }) => {
    if (micStream) Promise.allSettled([].concat(room.addStream(micStream, { target: peerId, metadata: { kind: 'mic' } })));
    if (camStream) Promise.allSettled([].concat(room.addStream(camStream, { target: peerId, metadata: { kind: 'cam' } })));
  });

  room.onPeerStream((stream, { userId, metadata }) => {
    const kind = metadata?.kind;
    // a shared screen has its own player (screenshare.js); without this it would be treated as a mic
    if (kind === 'screen') { onScreen?.(userId, stream); return; }
    if (kind === 'cam') {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.autoplay = true; v.srcObject = stream;
      v.play().catch(() => {});
      onRemoteVideo(userId, v);
      stream.getVideoTracks().forEach(tr => tr.addEventListener('ended', () => onRemoteVideo(userId, null)));
    } else {
      let a = remoteAudio.get(userId);
      if (!a) { a = document.createElement('audio'); a.autoplay = true; audioBox.appendChild(a); remoteAudio.set(userId, a); }
      a.srcObject = stream; a.play().catch(() => {});
      watchSpeaking(userId, stream);
    }
  });

  room.onUserLeave(({ userId }) => {
    remoteAudio.get(userId)?.remove(); remoteAudio.delete(userId);
    analyzers.delete(userId);
    onRemoteVideo(userId, null);
  });

  function watchSpeaking(userId, stream) {
    try {
      actx ??= new AudioContext();
      if (actx.state === 'suspended') actx.resume().catch(() => {});
      const src = actx.createMediaStreamSource(stream);
      const an = actx.createAnalyser(); an.fftSize = 512;
      src.connect(an);
      analyzers.set(userId, { an, buf: new Uint8Array(an.fftSize) });
    } catch {}
  }

  // check who is speaking every 150ms (draws the green ring)
  setInterval(() => {
    for (const [id, { an, buf }] of analyzers) {
      an.getByteTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += (v - 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      onSpeaking(id, rms > 6 && (id !== net.self.userId || micOn));
    }
  }, 150);

  return {
    get micOn() { return micOn; },
    get camOn() { return !!camStream; },
    get hasMic() { return !!micStream; },

    toggleMic: once(async () => {
      if (!micStream) {
        needDevices();
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        micStream = stream;
        // unplugged, or the permission was taken back: forget it so the next click opens it again
        stream.getAudioTracks().forEach(t => t.addEventListener('ended', () => {
          if (micStream !== stream) return;
          try { room.removeStream(stream); } catch {}
          micStream = null; micOn = false; analyzers.delete(net.self.userId);
          onDeviceLost?.('mic');
        }));
        try { await room.addStream(stream, { metadata: { kind: 'mic' } }); }
        catch (err) { stream.getTracks().forEach(t => t.stop()); micStream = null; throw err; }
        micOn = true;
        watchSpeaking(net.self.userId, stream);
      } else {
        micOn = !micOn;
        micStream.getAudioTracks().forEach(t => (t.enabled = micOn));
      }
      return micOn;
    }),

    toggleCam: once(async () => {
      if (camStream) {
        try { room.removeStream(camStream); } catch {}
        camStream.getTracks().forEach(t => t.stop());
        camStream = null;
        onLocalVideo(null);
        return false;
      }
      needDevices();
      const stream = await navigator.mediaDevices.getUserMedia({
        // facingMode: on a phone, the front camera (some phones default to the back one)
        video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 20 } },
      });
      camStream = stream;
      stream.getVideoTracks().forEach(t => t.addEventListener('ended', () => {
        if (camStream !== stream) return;
        try { room.removeStream(stream); } catch {}
        camStream = null; onLocalVideo(null);
        onDeviceLost?.('cam');
      }));
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.srcObject = camStream; v.play().catch(() => {});
      onLocalVideo(v);
      try { await room.addStream(stream, { metadata: { kind: 'cam' } }); }
      catch (err) { stream.getTracks().forEach(t => t.stop()); camStream = null; onLocalVideo(null); throw err; }
      return true;
    }),

    // per-room volume: in "same room" mode you only hear people next to you.
    // `always` = people you hear at full volume wherever they are (a screen share you are in).
    updateVolumes(myRoom, roomOf, always) {
      for (const [id, a] of remoteAudio) {
        const same = roomOf(id) === myRoom || !!always?.has(id);
        a.volume = settings.hearMode === 'all' ? (same ? 1 : 0.55) : (same ? 1 : 0);
      }
    },

    stopAll() {
      micStream?.getTracks().forEach(t => t.stop());
      camStream?.getTracks().forEach(t => t.stop());
    },
  };
}
