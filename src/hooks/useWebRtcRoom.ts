import { useCallback, useEffect, useRef, useState } from 'react';

export interface RemoteRtcPeer {
  peerId: string;
  name: string;
  role: 'doctor' | 'guest';
  mode: 'video' | 'audio';
  stream: MediaStream | null;
  connectionState: RTCPeerConnectionState | 'connecting';
}

interface UseWebRtcRoomOptions {
  roomId: string;
  localStream: MediaStream | null;
  displayName: string;
  role: 'doctor' | 'guest';
  mode: 'video' | 'audio';
  enabled: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 4,
};

function sanitizeRoomId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return cleaned.length >= 3 ? cleaned : 'SKV-LIVE-ROOM';
}

function createPeerId(role: 'doctor' | 'guest'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36).slice(-5);
  return `${role === 'doctor' ? 'doc' : 'gst'}_${ts}_${rand}`;
}

export function useWebRtcRoom({
  roomId,
  localStream,
  displayName,
  role,
  mode,
  enabled,
}: UseWebRtcRoomOptions) {
  const safeRoomId = sanitizeRoomId(roomId);
  const selfPeerIdRef = useRef<string>(createPeerId(role));
  const localStreamRef = useRef<MediaStream | null>(localStream);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const peerMetaRef = useRef<
    Map<string, { name: string; role: 'doctor' | 'guest'; mode: 'video' | 'audio' }>
  >(new Map());
  const eventSourceRef = useRef<EventSource | null>(null);

  const [remotePeers, setRemotePeers] = useState<RemoteRtcPeer[]>([]);
  const [signalingStatus, setSignalingStatus] = useState<
    'idle' | 'connecting' | 'waiting' | 'connected' | 'error'
  >('idle');
  const [signalingError, setSignalingError] = useState('');

  // Keep localStreamRef fresh and hot-swap tracks on existing RTCPeerConnections (e.g. camera flip)
  useEffect(() => {
    localStreamRef.current = localStream;
    if (!localStream) return;
    const videoTrack = localStream.getVideoTracks()[0] || null;
    const audioTrack = localStream.getAudioTracks()[0] || null;

    pcsRef.current.forEach((pc) => {
      const senders = pc.getSenders();
      if (videoTrack) {
        const vSender = senders.find((s) => s.track?.kind === 'video');
        if (vSender) {
          vSender.replaceTrack(videoTrack).catch(() => {});
        } else {
          try {
            pc.addTrack(videoTrack, localStream);
          } catch {
            // Track already attached
          }
        }
      }
      if (audioTrack) {
        const aSender = senders.find((s) => s.track?.kind === 'audio');
        if (aSender) {
          aSender.replaceTrack(audioTrack).catch(() => {});
        } else {
          try {
            pc.addTrack(audioTrack, localStream);
          } catch {
            // Track already attached
          }
        }
      }
    });
  }, [localStream]);

  const upsertRemotePeer = useCallback(
    (
      peerId: string,
      patch: Partial<Omit<RemoteRtcPeer, 'peerId'>> & {
        name?: string;
        role?: 'doctor' | 'guest';
        mode?: 'video' | 'audio';
      }
    ) => {
      setRemotePeers((prev) => {
        const idx = prev.findIndex((p) => p.peerId === peerId);
        const meta = peerMetaRef.current.get(peerId);
        if (idx === -1) {
          return [
            ...prev,
            {
              peerId,
              name: patch.name || meta?.name || 'Participant',
              role: patch.role || meta?.role || 'guest',
              mode: patch.mode || meta?.mode || 'video',
              stream: patch.stream ?? null,
              connectionState: patch.connectionState || 'connecting',
            },
          ];
        }
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          ...patch,
          name: patch.name || next[idx].name || meta?.name || 'Participant',
          role: patch.role || next[idx].role || meta?.role || 'guest',
          mode: patch.mode || next[idx].mode || meta?.mode || 'video',
        };
        return next;
      });
    },
    []
  );

  const removeRemotePeer = useCallback((peerId: string) => {
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {
        // Ignore
      }
      pcsRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    peerMetaRef.current.delete(peerId);
    setRemotePeers((prev) => prev.filter((p) => p.peerId !== peerId));
  }, []);

  const postSignal = useCallback(
    async (
      toPeerId: string,
      signalType: 'offer' | 'answer' | 'ice',
      payload: unknown
    ) => {
      try {
        await fetch(`/api/rtc/rooms/${encodeURIComponent(safeRoomId)}/signal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fromPeerId: selfPeerIdRef.current,
            toPeerId,
            signalType,
            payload,
          }),
        });
      } catch {
        // Transient network hiccup; ICE restarts/retries handle recovery
      }
    },
    [safeRoomId]
  );

  const getOrCreatePeerConnection = useCallback(
    (remotePeerId: string): RTCPeerConnection => {
      const existing = pcsRef.current.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcsRef.current.set(remotePeerId, pc);

      // Attach local audio/video tracks
      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      const remoteStream = new MediaStream();

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((track) => {
            if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
              remoteStream.addTrack(track);
            }
          });
        } else if (event.track) {
          if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
            remoteStream.addTrack(event.track);
          }
        }
        upsertRemotePeer(remotePeerId, { stream: remoteStream });
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void postSignal(remotePeerId, 'ice', event.candidate.toJSON());
        }
      };

      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        upsertRemotePeer(remotePeerId, { connectionState: st });
        if (st === 'failed') {
          try {
            pc.restartIce();
          } catch {
            // Ignore if unsupported
          }
        }
      };

      return pc;
    },
    [postSignal, upsertRemotePeer]
  );

  const flushPendingIce = useCallback(async (remotePeerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(remotePeerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(remotePeerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const initiateOfferToPeer = useCallback(
    async (remotePeerId: string) => {
      try {
        const pc = getOrCreatePeerConnection(remotePeerId);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        await postSignal(remotePeerId, 'offer', pc.localDescription);
      } catch {
        // Handled cleanly if peer disconnects mid-negotiation
      }
    },
    [getOrCreatePeerConnection, postSignal]
  );

  const handleIncomingSignal = useCallback(
    async (data: {
      fromPeerId: string;
      fromName?: string;
      fromRole?: 'doctor' | 'guest';
      signalType: 'offer' | 'answer' | 'ice';
      payload: unknown;
    }) => {
      const { fromPeerId, fromName, fromRole, signalType, payload } = data;
      if (!fromPeerId || fromPeerId === selfPeerIdRef.current) return;

      if (!peerMetaRef.current.has(fromPeerId)) {
        peerMetaRef.current.set(fromPeerId, {
          name: fromName || 'Participant',
          role: fromRole || 'guest',
          mode: 'video',
        });
      }
      upsertRemotePeer(fromPeerId, {
        name: fromName,
        role: fromRole,
      });

      const pc = getOrCreatePeerConnection(fromPeerId);

      try {
        if (signalType === 'offer') {
          const desc = payload as RTCSessionDescriptionInit;
          await pc.setRemoteDescription(new RTCSessionDescription(desc));
          await flushPendingIce(fromPeerId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await postSignal(fromPeerId, 'answer', pc.localDescription);
        } else if (signalType === 'answer') {
          const desc = payload as RTCSessionDescriptionInit;
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(desc));
            await flushPendingIce(fromPeerId, pc);
          }
        } else if (signalType === 'ice') {
          const cand = payload as RTCIceCandidateInit;
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } else {
            const list = pendingIceRef.current.get(fromPeerId) || [];
            list.push(cand);
            pendingIceRef.current.set(fromPeerId, list);
          }
        }
      } catch {
        // Ignore race conditions on disconnect
      }
    },
    [flushPendingIce, getOrCreatePeerConnection, postSignal, upsertRemotePeer]
  );

  useEffect(() => {
    if (!enabled || !localStream) {
      setSignalingStatus('idle');
      return;
    }

    const selfPeerId = selfPeerIdRef.current;
    setSignalingStatus('connecting');
    setSignalingError('');

    const qs = new URLSearchParams({
      peerId: selfPeerId,
      name: displayName.trim().slice(0, 80) || (role === 'doctor' ? 'Doctor' : 'Customer'),
      role,
      mode,
    });
    const url = `/api/rtc/rooms/${encodeURIComponent(safeRoomId)}/events?${qs.toString()}`;
    const es = new EventSource(url);
    eventSourceRef.current = es;

    es.addEventListener('room-state', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as {
          peers?: Array<{
            peerId: string;
            name: string;
            role: 'doctor' | 'guest';
            mode: 'video' | 'audio';
          }>;
        };
        const peers = parsed.peers || [];
        setSignalingStatus(peers.length > 0 ? 'connected' : 'waiting');

        for (const p of peers) {
          if (p.peerId === selfPeerId) continue;
          peerMetaRef.current.set(p.peerId, { name: p.name, role: p.role, mode: p.mode });
          upsertRemotePeer(p.peerId, {
            name: p.name,
            role: p.role,
            mode: p.mode,
            connectionState: 'connecting',
          });
          // Newcomer deterministically initiates WebRTC offer to existing peers
          void initiateOfferToPeer(p.peerId);
        }
      } catch {
        // Ignore malformed event
      }
    });

    es.addEventListener('peer-joined', (evt) => {
      try {
        const p = JSON.parse((evt as MessageEvent).data) as {
          peerId: string;
          name: string;
          role: 'doctor' | 'guest';
          mode: 'video' | 'audio';
        };
        if (!p.peerId || p.peerId === selfPeerId) return;
        peerMetaRef.current.set(p.peerId, { name: p.name, role: p.role, mode: p.mode });
        upsertRemotePeer(p.peerId, {
          name: p.name,
          role: p.role,
          mode: p.mode,
          connectionState: 'connecting',
        });
        setSignalingStatus('connected');
      } catch {
        // Ignore
      }
    });

    es.addEventListener('peer-left', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as { peerId?: string };
        if (parsed.peerId) {
          removeRemotePeer(parsed.peerId);
        }
      } catch {
        // Ignore
      }
    });

    es.addEventListener('signal', (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent).data);
        void handleIncomingSignal(data);
      } catch {
        // Ignore
      }
    });

    es.onerror = () => {
      setSignalingError('Reconnecting live call signaling...');
    };

    const handleBeforeUnload = () => {
      try {
        const blob = new Blob([JSON.stringify({ peerId: selfPeerId })], {
          type: 'application/json',
        });
        navigator.sendBeacon(`/api/rtc/rooms/${encodeURIComponent(safeRoomId)}/leave`, blob);
      } catch {
        // Ignore
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      es.close();
      eventSourceRef.current = null;
      fetch(`/api/rtc/rooms/${encodeURIComponent(safeRoomId)}/leave`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ peerId: selfPeerId }),
        keepalive: true,
      }).catch(() => {});

      pcsRef.current.forEach((pc) => {
        try {
          pc.close();
        } catch {
          // Ignore
        }
      });
      pcsRef.current.clear();
      pendingIceRef.current.clear();
      peerMetaRef.current.clear();
      setRemotePeers([]);
      setSignalingStatus('idle');
    };
  }, [
    displayName,
    enabled,
    handleIncomingSignal,
    initiateOfferToPeer,
    localStream,
    mode,
    removeRemotePeer,
    role,
    safeRoomId,
    upsertRemotePeer,
  ]);

  useEffect(() => {
    if (signalingStatus === 'connected' || signalingStatus === 'waiting') {
      setSignalingStatus(remotePeers.length > 0 ? 'connected' : 'waiting');
    }
  }, [remotePeers.length, signalingStatus]);

  return {
    selfPeerId: selfPeerIdRef.current,
    remotePeers,
    participantCount: remotePeers.length + (enabled && localStream ? 1 : 0),
    signalingStatus,
    signalingError,
  };
}
