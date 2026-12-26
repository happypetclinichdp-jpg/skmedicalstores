import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  FlaskConical,
  FlipHorizontal2,
  Link2,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Save,
  Share2,
  Stethoscope,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import { Language, Shop, VetConsultation } from '../types';
import { formatCurrency } from '../utils/calculations';
import {
  ClinicalCaseSheetData,
  extractClinicalCaseSheet,
} from '../data/vetClinicalPresets';
import { ClinicalCaseSheetBoxes } from './ClinicalCaseSheetBoxes';
import {
  buildLiveVetCallJoinUrl,
  buildWhatsAppConsultationInviteUrl,
  buildWhatsAppPrescriptionUrl,
} from '../utils/whatsappConsultation';
import { RemoteRtcPeer, useWebRtcRoom } from '../hooks/useWebRtcRoom';

interface OnlineConsultationRoomModalProps {
  consultation: VetConsultation;
  shop: Shop;
  lang: Language;
  onSaveSession: (patch: {
    status: VetConsultation['status'];
    symptoms: string;
    vitals: string;
    diagnosis: string;
    prescription: string;
    chiefComplaint: string;
    clinicalHistory: string;
    clinicalFindings: string;
    tentativeDiagnosis: string;
    sampleCollection: string;
    confirmatoryDiagnosis: string;
    treatment: string;
    prognosis: string;
    preventiveMeasures: string;
    followUpDate: string;
    paymentStatus: 'paid' | 'pending';
    paymentMode: 'Cash' | 'UPI' | 'Credit';
    callDurationSeconds: number;
  }) => Promise<void>;
  onOrderLab?: (consultation: VetConsultation) => void;
  onCreateRx?: (consultation: VetConsultation) => void;
  onClose: () => void;
}

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}

function DoctorRemotePeerTile({
  peer,
  isAudioOnly,
}: {
  peer: RemoteRtcPeer;
  isAudioOnly: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasVideo = Boolean(peer.stream && peer.stream.getVideoTracks().length > 0);

  useEffect(() => {
    if (videoRef.current && peer.stream && hasVideo) {
      videoRef.current.srcObject = peer.stream;
      videoRef.current.play().catch(() => {});
    }
    if (audioRef.current && peer.stream) {
      audioRef.current.srcObject = peer.stream;
      audioRef.current.play().catch(() => {});
    }
  }, [peer.stream, hasVideo]);

  return (
    <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-700/80 flex items-center justify-center min-h-[180px] h-full">
      {hasVideo && !isAudioOnly ? (
        <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
      ) : (
        <div className="flex flex-col items-center justify-center p-4 text-center">
          <div className="w-14 h-14 rounded-full bg-emerald-600/25 border border-emerald-500/40 flex items-center justify-center mb-2">
            <Volume2 className="w-6 h-6 text-emerald-300" />
          </div>
          <p className="text-xs font-bold text-white">{peer.name}</p>
          <p className="text-[11px] text-emerald-300 mt-0.5">
            {peer.connectionState === 'connected' ? 'Audio Live' : 'Connecting...'}
          </p>
        </div>
      )}
      <audio ref={audioRef} autoPlay playsInline className="hidden" />
      <div className="absolute bottom-2 left-2 bg-slate-950/80 border border-white/10 rounded-md px-2 py-0.5 text-[11px] text-white flex items-center gap-1.5">
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            peer.connectionState === 'connected' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
          }`}
        />
        <span className="font-semibold truncate max-w-[140px]">{peer.name}</span>
      </div>
    </div>
  );
}

export function OnlineConsultationRoomModal({
  consultation,
  shop,
  lang,
  onSaveSession,
  onOrderLab,
  onCreateRx,
  onClose,
}: OnlineConsultationRoomModalProps) {
  const isVideo = consultation.channel === 'video';
  const roomCode = consultation.roomCode || (isVideo ? 'SKV-VID-LIVE' : 'SKV-AUD-LIVE');

  // Media stream & Web Audio visualizer refs
  const streamRef = useRef<MediaStream | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const [mediaState, setMediaState] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [mediaError, setMediaError] = useState('');
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [audioLevels, setAudioLevels] = useState<number[]>(Array(16).fill(12));
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(consultation.callDurationSeconds || 0);
  const [snapshots, setSnapshots] = useState<string[]>([]);
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [meetingLink, setMeetingLink] = useState('');

  // Clinical notes state (10-box auto-fed case sheet)
  const [caseSheet, setCaseSheet] = useState<ClinicalCaseSheetData>(() =>
    extractClinicalCaseSheet(consultation)
  );
  const [vitals, setVitals] = useState(consultation.vitals || '');
  const [followUpDate, setFollowUpDate] = useState(consultation.followUpDate || '');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending'>(consultation.paymentStatus);
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Credit'>(consultation.paymentMode);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [saveError, setSaveError] = useState('');

  const stopMedia = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setLocalStream(null);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startMedia = useCallback(
    async (requestedFacing: 'user' | 'environment') => {
      stopMedia();
      setMediaState('connecting');
      setMediaError('');

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMediaState('error');
        setMediaError(
          lang === 'te'
            ? 'ఈ బ్రౌజర్‌లో మైక్రోఫోన్ / కెమెరా యాక్సెస్ అందుబాటులో లేదు.'
            : 'Camera/microphone access is not available in this browser.'
        );
        return;
      }

      try {
        const constraints: MediaStreamConstraints = isVideo
          ? {
              audio: true,
              video: {
                facingMode: requestedFacing,
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
            }
          : {
              audio: true,
              video: false,
            };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        setLocalStream(stream);

        if (isVideo && videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        // Start Web Audio level analyzer for live waveform meter
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            audioCtxRef.current = ctx;
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            analyserRef.current = analyser;

            const freqData = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              if (!analyserRef.current) return;
              analyserRef.current.getByteFrequencyData(freqData);
              const bars: number[] = [];
              for (let i = 0; i < 16; i++) {
                const raw = freqData[i] || 0;
                const pct = Math.max(10, Math.min(100, Math.round((raw / 220) * 100)));
                bars.push(pct);
              }
              setAudioLevels(bars);
              rafRef.current = requestAnimationFrame(tick);
            };
            rafRef.current = requestAnimationFrame(tick);
          }
        } catch {
          // Audio visualizer is optional; keep call active even if AudioContext is restricted
        }

        setMicMuted(false);
        setCamOff(false);
        setMediaState('connected');
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not access microphone or camera. Check browser permissions.';
        setMediaState('error');
        setMediaError(msg);
      }
    },
    [isVideo, lang, stopMedia]
  );

  // Initialize live media on mount
  useEffect(() => {
    startMedia('user');
    return () => {
      stopMedia();
    };
  }, [startMedia, stopMedia]);

  // Live two-way multi-participant WebRTC room (supports 1-on-1 & WhatsApp Group calls)
  const { remotePeers, participantCount, signalingStatus } = useWebRtcRoom({
    roomId: roomCode,
    localStream,
    displayName: consultation.doctorName || `Dr. ${shop.ownerName}`,
    role: 'doctor',
    mode: isVideo ? 'video' : 'audio',
    enabled: mediaState === 'connected' && Boolean(localStream),
  });

  // Re-bind self video element whenever layout switches between solo and PiP
  useEffect(() => {
    if (isVideo && videoRef.current && localStream) {
      videoRef.current.srcObject = localStream;
      videoRef.current.play().catch(() => {});
    }
  }, [isVideo, localStream, remotePeers.length, camOff]);

  // Live call duration timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const toggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
  };

  const toggleCamera = () => {
    if (!isVideo) return;
    const nextOff = !camOff;
    setCamOff(nextOff);
    if (streamRef.current) {
      streamRef.current.getVideoTracks().forEach((track) => {
        track.enabled = !nextOff;
      });
    }
  };

  const switchCamera = () => {
    if (!isVideo) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    startMedia(nextFacing);
  };

  const captureVideoSnapshot = () => {
    if (!isVideo || !videoRef.current) return;
    const videoEl = videoRef.current;
    if (videoEl.videoWidth === 0 || videoEl.videoHeight === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setSnapshots((prev) => [dataUrl, ...prev].slice(0, 4));
  };

  const liveCallJoinUrl = buildLiveVetCallJoinUrl({
    roomCode,
    channel: isVideo ? 'video' : 'audio',
    shopName: shop.shopName,
    doctorName: consultation.doctorName,
    consultationCode: consultation.consultationCode,
  });

  const handleCopyRoomInvite = async () => {
    const activeLink = /^https?:\/\//i.test(meetingLink.trim())
      ? meetingLink.trim()
      : liveCallJoinUrl;
    const text = [
      `${shop.shopName} - Live ${isVideo ? 'Video' : 'Audio'} Vet Consultation`,
      `Code: ${consultation.consultationCode}`,
      `Room ID: ${roomCode}`,
      `Doctor: ${consultation.doctorName}`,
      `Patient: ${consultation.customerName} (${consultation.animalCategory})`,
      `Tap to Join Live Call: ${activeLink}`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRoom(true);
      setTimeout(() => setCopiedRoom(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleCopyLiveCallLink = async () => {
    const activeLink = /^https?:\/\//i.test(meetingLink.trim())
      ? meetingLink.trim()
      : liveCallJoinUrl;
    try {
      await navigator.clipboard.writeText(activeLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const whatsappGroupInviteUrl = buildWhatsAppConsultationInviteUrl({
    consultation,
    shop,
    meetingLink,
    target: 'group',
  });

  const whatsappDirectInviteUrl = buildWhatsAppConsultationInviteUrl({
    consultation,
    shop,
    meetingLink,
    target: 'direct',
  });

  const whatsappRxUrl = buildWhatsAppPrescriptionUrl(consultation, shop, {
    vitals,
    followUpDate,
    paymentStatus,
    paymentMode,
    caseSheet,
  });

  const safeExternalMeetingHref = /^https?:\/\//i.test(meetingLink.trim())
    ? meetingLink.trim()
    : '';

  const buildSessionPayload = (nextStatus: VetConsultation['status']) => ({
    status: nextStatus,
    symptoms: (caseSheet.symptoms.trim() || caseSheet.chiefComplaint.trim()).slice(0, 600),
    vitals,
    diagnosis: (
      caseSheet.tentativeDiagnosis.trim() || caseSheet.confirmatoryDiagnosis.trim()
    ).slice(0, 600),
    prescription: caseSheet.treatment.trim().slice(0, 1000),
    chiefComplaint: caseSheet.chiefComplaint,
    clinicalHistory: caseSheet.clinicalHistory,
    clinicalFindings: caseSheet.clinicalFindings,
    tentativeDiagnosis: caseSheet.tentativeDiagnosis,
    sampleCollection: caseSheet.sampleCollection,
    confirmatoryDiagnosis: caseSheet.confirmatoryDiagnosis,
    treatment: caseSheet.treatment,
    prognosis: caseSheet.prognosis,
    preventiveMeasures: caseSheet.preventiveMeasures,
    followUpDate,
    paymentStatus,
    paymentMode,
    callDurationSeconds: elapsedSeconds,
  });

  const handleSaveNotesOnly = async (): Promise<boolean> => {
    setSaving(true);
    setSavedNotice('');
    setSaveError('');
    try {
      await onSaveSession(buildSessionPayload('in_progress'));
      setSavedNotice(lang === 'te' ? 'నోట్స్ సేవ్ చేయబడ్డాయి' : 'Session notes saved');
      setTimeout(() => setSavedNotice(''), 2000);
      return true;
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save session notes.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteAndEnd = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await onSaveSession(buildSessionPayload('completed'));
      stopMedia();
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to complete consultation.');
    } finally {
      setSaving(false);
    }
  };

  const handleExitWithoutCompleting = () => {
    stopMedia();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="online-consult-room-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-6xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Top Studio Bar */}
        <div
          className={`px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-white ${
            isVideo
              ? 'bg-gradient-to-r from-violet-700 via-indigo-700 to-sky-700'
              : 'bg-gradient-to-r from-sky-700 via-cyan-700 to-teal-700'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              {isVideo ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2
                id="online-consult-room-title"
                className="font-display text-sm sm:text-base font-bold truncate"
              >
                {isVideo
                  ? lang === 'te'
                    ? 'ఆన్‌లైన్ వీడియో వెట్ కన్సల్టేషన్ స్టూడియో'
                    : 'Online Video Vet Consultation Studio'
                  : lang === 'te'
                    ? 'ఆన్‌లైన్ ఆడియో వెట్ కన్సల్టేషన్ స్టూడియో'
                    : 'Online Audio Vet Consultation Studio'}
              </h2>
              <p className="text-xs text-white/85 truncate">
                {consultation.customerName} · {consultation.animalCategory} · {consultation.doctorName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950/30 border border-white/15 font-mono-num text-xs font-semibold">
              <Clock className="w-3.5 h-3.5 text-emerald-300" />
              <span>{formatDuration(elapsedSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={handleCopyRoomInvite}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium transition-colors cursor-pointer"
              title="Copy room invite details"
            >
              {copiedRoom ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="font-mono-num">{roomCode}</span>
            </button>

            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/30 border border-white/15 font-mono-num text-xs font-semibold">
              <Users className="w-3.5 h-3.5 text-emerald-300" />
              <span>{participantCount}</span>
            </div>

            <a
              href={whatsappGroupInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold transition-colors cursor-pointer"
              title="Opens WhatsApp Group & Contact Picker with clickable live call link"
            >
              <Users className="w-3.5 h-3.5" />
              <span>{lang === 'te' ? 'వాట్సాప్ గ్రూప్' : 'WhatsApp Group'}</span>
            </a>

            <button
              type="button"
              onClick={handleExitWithoutCompleting}
              className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              aria-label="Close consultation studio"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main 2-Column Body: Left Live Audio/Video Stage, Right Clinical Notes */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Left Column: Audio / Video Call Stage */}
          <div className="lg:col-span-7 bg-slate-950 text-white p-4 sm:p-5 flex flex-col justify-between gap-4">
            {/* Stage Display (Live Two-Way Remote Peers + Doctor Self View) */}
            <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 flex-1 min-h-[300px] sm:min-h-[380px] flex flex-col items-center justify-center">
              {isVideo ? (
                <>
                  {remotePeers.length > 0 ? (
                    <div
                      className={`w-full h-full p-2.5 grid gap-2.5 ${
                        remotePeers.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
                      }`}
                    >
                      {remotePeers.map((peer) => (
                        <DoctorRemotePeerTile key={peer.peerId} peer={peer} isAudioOnly={false} />
                      ))}
                    </div>
                  ) : null}

                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={
                      mediaState === 'connected' && !camOff
                        ? remotePeers.length > 0
                          ? 'absolute bottom-3 right-3 w-32 sm:w-40 aspect-video object-cover rounded-xl border-2 border-emerald-400/80 shadow-xl z-20 bg-slate-950'
                          : 'w-full h-full object-cover'
                        : 'hidden'
                    }
                  />

                  {remotePeers.length === 0 && (mediaState !== 'connected' || camOff) && (
                    <div className="flex flex-col items-center justify-center text-center p-6 max-w-sm">
                      <div className="w-20 h-20 rounded-2xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center mb-4">
                        {mediaState === 'connecting' ? (
                          <Loader2 className="w-9 h-9 text-violet-300 animate-spin" />
                        ) : (
                          <VideoOff className="w-9 h-9 text-violet-300" />
                        )}
                      </div>
                      <p className="font-display text-base font-semibold text-white">
                        {mediaState === 'connecting'
                          ? 'Starting HD Camera & Microphone...'
                          : camOff
                            ? 'Camera Paused (Audio Still Active)'
                            : 'Camera Unavailable'}
                      </p>
                      {mediaError && (
                        <p className="mt-2 text-xs text-rose-300 leading-relaxed">{mediaError}</p>
                      )}
                      {mediaState === 'error' && (
                        <button
                          type="button"
                          onClick={() => startMedia(facingMode)}
                          className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Retry Camera & Mic
                        </button>
                      )}
                    </div>
                  )}

                  {/* Corner Patient & Room Live Status Overlay */}
                  <div className="absolute top-3 left-3 bg-slate-950/75 backdrop-blur-sm border border-white/10 rounded-xl px-3 py-2 text-xs z-10">
                    <p className="font-semibold text-white">{consultation.customerName}</p>
                    <p className="text-[11px] text-slate-200">
                      {consultation.animalCategory}
                      {consultation.villageTown ? ` · ${consultation.villageTown}` : ''}
                    </p>
                    <p className="text-[11px] mt-1 font-semibold text-emerald-300">
                      {remotePeers.length > 0
                        ? `${remotePeers.length} live participant${remotePeers.length > 1 ? 's' : ''} connected`
                        : signalingStatus === 'waiting'
                          ? 'Room live — share WhatsApp Group link below so members tap & join'
                          : 'Initializing live room...'}
                    </p>
                  </div>

                  {/* Subtle Live Audio Level Indicator on Video */}
                  {mediaState === 'connected' && !micMuted && (
                    <div className="absolute bottom-3 left-3 bg-slate-950/75 backdrop-blur-sm border border-white/10 rounded-lg px-2.5 py-1.5 flex items-end gap-0.5 h-7 z-10">
                      {audioLevels.slice(0, 8).map((lvl, idx) => (
                        <span
                          key={idx}
                          className="w-1 rounded-full bg-emerald-400 transition-all duration-75"
                          style={{ height: `${Math.max(20, Math.round(lvl * 0.85))}%` }}
                        />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                /* Audio Consultant Stage */
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                  {remotePeers.length > 0 && (
                    <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4">
                      {remotePeers.map((peer) => (
                        <DoctorRemotePeerTile key={peer.peerId} peer={peer} isAudioOnly />
                      ))}
                    </div>
                  )}

                  <div className="w-20 h-20 rounded-full bg-gradient-to-br from-sky-500 to-teal-500 flex items-center justify-center shadow-lg shadow-sky-900/50 mb-3">
                    <Stethoscope className="w-10 h-10 text-white" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">
                    {consultation.customerName}
                  </h3>
                  <p className="text-xs text-sky-300 mt-0.5">
                    {consultation.animalCategory}
                    {consultation.animalDetails ? ` · ${consultation.animalDetails}` : ''}
                  </p>
                  {consultation.customerMobile && (
                    <a
                      href={`tel:${consultation.customerMobile}`}
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-mono-num text-emerald-300 hover:text-emerald-200 underline underline-offset-2"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      {consultation.customerMobile}
                    </a>
                  )}

                  {/* Real-time Web Audio Equalizer */}
                  <div className="mt-5 flex items-end justify-center gap-1.5 h-16 w-full max-w-xs px-4 py-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
                    {audioLevels.map((lvl, i) => (
                      <div
                        key={i}
                        className={`flex-1 rounded-full transition-all duration-75 ${
                          micMuted || mediaState !== 'connected'
                            ? 'bg-slate-700'
                            : 'bg-gradient-to-t from-teal-500 to-sky-400'
                        }`}
                        style={{
                          height:
                            micMuted || mediaState !== 'connected'
                              ? '14%'
                              : `${Math.max(14, lvl)}%`,
                        }}
                      />
                    ))}
                  </div>

                  <p className="mt-3 text-xs text-slate-200 flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-sky-400" />
                    {mediaState === 'connecting'
                      ? 'Connecting clinic microphone...'
                      : mediaState === 'error'
                        ? mediaError || 'Microphone permission required'
                        : micMuted
                          ? 'Microphone muted'
                          : remotePeers.length > 0
                            ? `${remotePeers.length} live audio participant${remotePeers.length > 1 ? 's' : ''} connected`
                            : 'Live Audio Room ready — share link in WhatsApp Group to connect'}
                  </p>

                  {mediaState === 'error' && (
                    <button
                      type="button"
                      onClick={() => startMedia('user')}
                      className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry Microphone
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Video Snapshots Strip (when captured) */}
            {isVideo && snapshots.length > 0 && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5">
                <p className="text-[11px] font-medium text-slate-300 mb-2">
                  Captured Visual Snapshots ({snapshots.length})
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {snapshots.map((src, i) => (
                    <a
                      key={i}
                      href={src}
                      download={`${consultation.consultationCode}-snap-${i + 1}.jpg`}
                      title="Download inspection snapshot"
                      className="block rounded-lg overflow-hidden border border-slate-700 hover:border-violet-400 transition-colors"
                    >
                      <img src={src} alt={`Snapshot ${i + 1}`} className="w-full h-14 object-cover" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* WhatsApp Group & Live Two-Way Call Connection Panel */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    {lang === 'te'
                      ? 'వాట్సాప్ గ్రూప్ / డైరెక్ట్ లైవ్ వీడియో & ఆడియో కనెక్ట్'
                      : `Live ${isVideo ? 'Video' : 'Audio'} Call — Share to WhatsApp Group or Direct`}
                  </p>
                  <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                    {lang === 'te'
                      ? '1. "Share to WhatsApp Group" నొక్కి మీ గ్రూప్ ఎంచుకోండి → 2. గ్రూప్ సభ్యులు లైవ్ లింక్ నొక్కితే లాగిన్ లేకుండా ఇక్కడే రెండు-వైపులా మాట్లాడగలరు.'
                      : 'Tap "Share to WhatsApp Group" to pick any WhatsApp Group. Members tap the live call link to join two-way audio/video here with zero login (up to 6 participants).'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={whatsappGroupInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  title="Opens WhatsApp Group & Contact Picker with this room's live join link"
                >
                  <Users className="w-3.5 h-3.5" />
                  {lang === 'te' ? 'వాట్సాప్ గ్రూప్‌లో షేర్ చేయండి' : 'Share to WhatsApp Group'}
                </a>

                <a
                  href={whatsappDirectInviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600/25 hover:bg-teal-600/35 border border-teal-500/40 text-teal-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  {consultation.customerMobile
                    ? `Direct WA (${consultation.customerMobile})`
                    : 'Direct WhatsApp'}
                </a>

                <button
                  type="button"
                  onClick={handleCopyLiveCallLink}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-sky-300" />
                  )}
                  {copiedLink ? 'Live Link Copied!' : 'Copy Live Call Link'}
                </button>

                {consultation.customerMobile && (
                  <a
                    href={`tel:${consultation.customerMobile}`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-200 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Phone
                  </a>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Link2 className="w-3.5 h-3.5 text-slate-300 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    value={meetingLink}
                    onChange={(e) => setMeetingLink(e.target.value)}
                    placeholder="Optional override: paste native WhatsApp Call Link (call.whatsapp.com/...) or Google Meet URL"
                    className="w-full pl-8 pr-3 py-1.5 text-[11px] bg-slate-950 border border-slate-700 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                {safeExternalMeetingHref && (
                  <a
                    href={safeExternalMeetingHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Open
                  </a>
                )}
              </div>
            </div>

            {/* Studio Control Deck */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={toggleMic}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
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
                    onClick={toggleCamera}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      camOff
                        ? 'bg-rose-600 hover:bg-rose-700 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                    }`}
                  >
                    {camOff ? (
                      <VideoOff className="w-4 h-4" />
                    ) : (
                      <Video className="w-4 h-4 text-sky-400" />
                    )}
                    {camOff ? 'Turn Camera On' : 'Pause Camera'}
                  </button>

                  <button
                    type="button"
                    onClick={switchCamera}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-colors cursor-pointer"
                    title="Switch Front / Rear Camera"
                  >
                    <FlipHorizontal2 className="w-4 h-4 text-violet-300" />
                    Flip
                  </button>

                  <button
                    type="button"
                    onClick={captureVideoSnapshot}
                    disabled={mediaState !== 'connected' || camOff}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 disabled:opacity-40 transition-colors cursor-pointer"
                    title="Capture symptom photo snapshot"
                  >
                    <Camera className="w-4 h-4 text-amber-300" />
                    Snapshot
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleCompleteAndEnd}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                <PhoneOff className="w-4 h-4" />
                End &amp; Complete
              </button>
            </div>
          </div>

          {/* Right Column: Live Veterinary Clinical Notes & Prescription */}
          <div className="lg:col-span-5 bg-white p-4 sm:p-5 flex flex-col justify-between gap-4 border-t lg:border-t-0 lg:border-l border-slate-200">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    {lang === 'te' ? 'లైవ్ క్లినికల్ నోట్స్ & ప్రిస్క్రిప్షన్' : 'Live Clinical Notes & Prescription'}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono-num">
                    {consultation.consultationCode} · Fee: {formatCurrency(consultation.consultationFee)}
                  </p>
                </div>
                {savedNotice && (
                  <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {savedNotice}
                  </span>
                )}
              </div>

              {saveError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {saveError}
                </div>
              )}

              <div className="max-h-[52vh] overflow-y-auto pr-1">
                <ClinicalCaseSheetBoxes
                  value={caseSheet}
                  onChange={setCaseSheet}
                  animalCategory={consultation.animalCategory}
                  vitals={vitals}
                  onVitalsChange={setVitals}
                  compact
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Follow-Up Date
                  </label>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Fee Status
                  </label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'pending')}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                  >
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as 'Cash' | 'UPI' | 'Credit')}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-pink-500/30"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Credit">Credit</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {onOrderLab && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await handleSaveNotesOnly();
                      if (ok) onOrderLab(consultation);
                    }}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <FlaskConical className="w-3.5 h-3.5 text-slate-600" />
                    {lang === 'te' ? 'ల్యాబ్ ఆర్డర్' : 'Order Lab'}
                  </button>
                )}
                {onCreateRx && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await handleSaveNotesOnly();
                      if (ok) onCreateRx(consultation);
                    }}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-600" />
                    {lang === 'te' ? 'ప్రిస్క్రిప్షన్ (Rx)' : 'Prescription (Rx)'}
                  </button>
                )}
                <a
                  href={whatsappRxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {lang === 'te' ? 'వాట్సాప్ Rx' : 'WhatsApp Rx'}
                </a>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveNotesOnly}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={handleCompleteAndEnd}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  Complete &amp; Save
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
