import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlipHorizontal2,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Stethoscope,
  Users,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { RemoteRtcPeer, useWebRtcRoom } from '../hooks/useWebRtcRoom';

interface GuestVetCallPageProps {
  roomCode: string;
  mode: 'video' | 'audio';
  clinicName: string;
  doctorName: string;
  consultationCode?: string;
}

function RemoteMediaTile({ peer, isAudioOnlyRoom }: { peer: RemoteRtcPeer; isAudioOnlyRoom: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasVideoTrack = Boolean(peer.stream && peer.stream.getVideoTracks().length > 0);

  useEffect(() => {
    if (videoRef.current && peer.stream && hasVideoTrack) {
      videoRef.current.srcObject = peer.stream;
      videoRef.current.play().catch(() => {});
    }
    if (audioRef.current && peer.stream) {
      audioRef.current.srcObject = peer.stream;
      audioRef.current.play().catch(() => {});
    }
  }, [peer.stream, hasVideoTrack]);

  return (
    <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-700/80 min-h-[240px] flex flex-col items-center justify-center">
      {hasVideoTrack && !isAudioOnlyRoom ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="flex flex-col items-center justify-center p-6 text-center">
          <div className="w-20 h-20 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg mb-3">
            {peer.role === 'doctor' ? (
              <Stethoscope className="w-9 h-9 text-white" />
            ) : (
              <Volume2 className="w-9 h-9 text-white" />
            )}
          </div>
          <p className="font-display text-base font-bold text-white">{peer.name}</p>
          <p className="text-xs text-emerald-300 mt-1">
            {peer.connectionState === 'connected'
              ? 'Live audio connected'
              : 'Connecting live stream...'}
          </p>
        </div>
      )}
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      <div className="absolute bottom-3 left-3 bg-slate-950/80 backdrop-blur-sm border border-white/15 rounded-lg px-2.5 py-1 text-xs text-white flex items-center gap-1.5">
        <span
          className={`w-2 h-2 rounded-full ${
            peer.connectionState === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
          }`}
        />
        <span className="font-semibold">{peer.name}</span>
        {peer.role === 'doctor' && (
          <span className="text-[11px] text-emerald-300 font-semibold uppercase">Vet</span>
        )}
      </div>
    </div>
  );
}

export function GuestVetCallPage({
  roomCode,
  mode,
  clinicName,
  doctorName,
  consultationCode,
}: GuestVetCallPageProps) {
  const isVideo = mode === 'video';
  const [guestName, setGuestName] = useState('');
  const [joined, setJoined] = useState(false);
  const [ended, setEnded] = useState(false);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [mediaState, setMediaState] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [mediaError, setMediaError] = useState('');
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');

  const localStreamRef = useRef<MediaStream | null>(null);
  const selfVideoRef = useRef<HTMLVideoElement | null>(null);

  const stopMedia = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    if (selfVideoRef.current) {
      selfVideoRef.current.srcObject = null;
    }
  }, []);

  const startMedia = useCallback(
    async (requestedFacing: 'user' | 'environment') => {
      stopMedia();
      setMediaState('connecting');
      setMediaError('');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMediaState('error');
        setMediaError('Camera or microphone is not supported in this browser. Open this link in Chrome or Safari.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia(
          isVideo
            ? {
                audio: true,
                video: {
                  facingMode: requestedFacing,
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
              }
            : { audio: true, video: false }
        );
        localStreamRef.current = stream;
        setLocalStream(stream);
        setMicMuted(false);
        setCamOff(false);
        setMediaState('connected');
      } catch (err) {
        setMediaState('error');
        setMediaError(
          err instanceof Error
            ? err.message
            : 'Please allow Microphone and Camera access in your browser to join the consultation.'
        );
      }
    },
    [isVideo, stopMedia]
  );

  useEffect(() => {
    if (selfVideoRef.current && localStream && isVideo) {
      selfVideoRef.current.srcObject = localStream;
      selfVideoRef.current.play().catch(() => {});
    }
  }, [localStream, isVideo]);

  useEffect(() => {
    return () => stopMedia();
  }, [stopMedia]);

  const { remotePeers, participantCount, signalingStatus } = useWebRtcRoom({
    roomId: roomCode,
    localStream,
    displayName: guestName.trim() || 'Customer',
    role: 'guest',
    mode,
    enabled: joined && !ended && Boolean(localStream),
  });

  const handleJoinNow = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnded(false);
    setJoined(true);
    await startMedia(facingMode);
  };

  const handleToggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const handleToggleCam = () => {
    if (!isVideo) return;
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const handleFlipCamera = () => {
    if (!isVideo) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    void startMedia(nextFacing);
  };

  const handleLeaveCall = () => {
    stopMedia();
    setJoined(false);
    setEnded(true);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      {/* Clinic Call Header */}
      <header className="px-4 sm:px-6 py-3.5 border-b border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
            {isVideo ? (
              <Video className="w-5 h-5 text-emerald-400" />
            ) : (
              <Phone className="w-5 h-5 text-sky-400" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
              {clinicName}
            </h1>
            <p className="text-xs text-slate-300 truncate">
              {isVideo ? 'Live Video' : 'Live Audio'} Vet Consultation · {doctorName}
              {consultationCode ? ` · ${consultationCode}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 font-mono-num text-slate-200">
            Room: {roomCode}
          </span>
          {joined && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold">
              <Users className="w-3.5 h-3.5" />
              {participantCount}
            </span>
          )}
        </div>
      </header>

      {/* Main Call Body */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        {!joined ? (
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="text-center space-y-2">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg">
                {isVideo ? (
                  <Video className="w-8 h-8 text-white" />
                ) : (
                  <Phone className="w-8 h-8 text-white" />
                )}
              </div>
              <h2 className="font-display text-lg font-bold text-white">
                {ended
                  ? 'You Left the Consultation Call'
                  : `Join ${isVideo ? 'Video' : 'Audio'} Vet Consultation`}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {ended
                  ? 'Thank you for consulting with us. You can rejoin anytime while the room is open.'
                  : 'No login required. Works for 1-on-1 and WhatsApp Group participants — tap Join to connect live with the doctor.'}
              </p>
            </div>

            <form onSubmit={handleJoinNow} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Your Name (Customer / Group Member)
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g., Ramesh / Dairy Group Member"
                  maxLength={60}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {isVideo ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                {ended ? 'Rejoin Live Consultation' : `Join ${isVideo ? 'Video' : 'Audio'} Call Now`}
              </button>
            </form>

            <p className="text-[11px] text-center text-slate-300">
              Tip: If opened inside WhatsApp in-app browser and camera/mic does not start, tap the
              three dots (⋮) and choose <span className="text-white font-semibold">Open in Chrome / Safari</span>.
            </p>
          </div>
        ) : (
          <div className="w-full max-w-5xl flex-1 flex flex-col justify-between gap-4">
            {/* Remote Participants Grid */}
            <div className="relative flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 min-h-[360px]">
              {remotePeers.length > 0 ? (
                remotePeers.map((peer) => (
                  <RemoteMediaTile
                    key={peer.peerId}
                    peer={peer}
                    isAudioOnlyRoom={!isVideo}
                  />
                ))
              ) : (
                <div className="md:col-span-2 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center p-8 text-center">
                  {mediaState === 'connecting' ? (
                    <>
                      <Loader2 className="w-10 h-10 text-emerald-400 animate-spin mb-3" />
                      <p className="font-display text-base font-semibold text-white">
                        Starting your {isVideo ? 'camera and microphone' : 'microphone'}...
                      </p>
                    </>
                  ) : mediaState === 'error' ? (
                    <>
                      <VideoOff className="w-10 h-10 text-rose-400 mb-3" />
                      <p className="font-display text-base font-semibold text-white">
                        Permission Needed
                      </p>
                      <p className="text-xs text-rose-300 mt-1 max-w-sm">{mediaError}</p>
                      <button
                        type="button"
                        onClick={() => void startMedia(facingMode)}
                        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry Access
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="w-20 h-20 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center mb-4">
                        <Stethoscope className="w-10 h-10 text-emerald-400" />
                      </div>
                      <p className="font-display text-base font-bold text-white">
                        Connected to Room {roomCode}
                      </p>
                      <p className="text-xs text-slate-300 mt-1 max-w-md">
                        {signalingStatus === 'connecting'
                          ? 'Connecting to clinic call server...'
                          : `Waiting for ${doctorName} or other WhatsApp Group participants to join the room. Your ${isVideo ? 'camera & mic are' : 'microphone is'} ready.`}
                      </p>
                    </>
                  )}
                </div>
              )}

              {/* Local Self Preview PiP (for Video Mode) */}
              {isVideo && localStream && !camOff && (
                <div className="fixed bottom-24 right-4 sm:right-6 w-32 sm:w-44 aspect-video rounded-xl overflow-hidden border-2 border-emerald-500/70 shadow-2xl bg-slate-950 z-20">
                  <video
                    ref={selfVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1.5 text-[11px] font-semibold bg-slate-950/75 px-1.5 py-0.5 rounded text-white">
                    You
                  </span>
                </div>
              )}
            </div>

            {/* Bottom Call Control Deck */}
            <div className="flex flex-wrap items-center justify-center gap-3 py-2">
              <button
                type="button"
                onClick={handleToggleMic}
                className={`inline-flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  micMuted
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                }`}
              >
                {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4 text-emerald-400" />}
                {micMuted ? 'Unmute Mic' : 'Mute Mic'}
              </button>

              {isVideo && (
                <>
                  <button
                    type="button"
                    onClick={handleToggleCam}
                    className={`inline-flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      camOff
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                    }`}
                  >
                    {camOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4 text-sky-400" />}
                    {camOff ? 'Camera On' : 'Pause Camera'}
                  </button>

                  <button
                    type="button"
                    onClick={handleFlipCamera}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-4 h-4 text-violet-300" />
                    Flip Camera
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleLeaveCall}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                Leave Call
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
