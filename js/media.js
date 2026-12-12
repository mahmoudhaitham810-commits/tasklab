// ============================================================
//  media.js: microphone and camera (WebRTC)
//  Audio and video go straight between browsers, never through a server.
// ============================================================
import { settings } from './store.js';

export function createMedia(net, { onRemoteVideo, onLocalVideo, onSpeaking, onScreen }) {
  const { room } = net;
  let micStream = null, camStream = null, micOn = false;
  const remoteAudio = new Map(); // userId -> <audio>
  const analyzers = new Map();   // used to tell who is speaking
  let actx = null;
  let busy = null; // a getUserMedia call that is still waiting for permission
  const once = fn => async () => { if (busy) return busy; busy = fn(); try { return await busy; } finally { busy = null; } };

  const audioBox = document.createElement('div');
  audioBox.hidden = true; document.body.appendChild(audioBox);

  // anyone who joins later needs our running streams too
  room.onPeerJoin(({ peerId }) => {
    if (micStream) room.addStream(micStream, { target: peerId, metadata: { kind: 'mic' } });
    if (camStream) room.addStream(camStream, { target: peerId, metadata: { kind: 'cam' } });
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
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        await room.addStream(micStream, { metadata: { kind: 'mic' } });
        watchSpeaking(net.self.userId, micStream);
        micOn = true;
      } else {
        micOn = !micOn;
        micStream.getAudioTracks().forEach(t => (t.enabled = micOn));
      }
      return micOn;
    }),

    toggleCam: once(async () => {
      if (camStream) {
        room.removeStream(camStream);
        camStream.getTracks().forEach(t => t.stop());
        camStream = null;
        onLocalVideo(null);
        return false;
      }
      camStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 20 } },
      });
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.srcObject = camStream; v.play().catch(() => {});
      onLocalVideo(v);
      await room.addStream(camStream, { metadata: { kind: 'cam' } });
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
