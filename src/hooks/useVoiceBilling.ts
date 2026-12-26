import { useCallback, useEffect, useRef, useState } from 'react';

export type VoiceRecognitionLang = 'en-IN' | 'en-US' | 'te-IN';

// Minimal strongly-typed Web Speech API declarations for cross-browser TS compatibility
interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: ((this: SpeechRecognitionInstanceLike, ev: Event) => void) | null;
  onend: ((this: SpeechRecognitionInstanceLike, ev: Event) => void) | null;
  onerror: ((this: SpeechRecognitionInstanceLike, ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((this: SpeechRecognitionInstanceLike, ev: SpeechRecognitionEventLike) => void) | null;
}

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructorLike | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructorLike;
    webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export interface UseVoiceBillingOptions {
  recognitionLang: VoiceRecognitionLang;
  continuous: boolean;
  onFinalTranscript: (transcript: string, confidence: number) => void;
}

export interface UseVoiceBillingReturn {
  isSupported: boolean;
  isListening: boolean;
  interimTranscript: string;
  lastTranscript: string;
  error: string;
  startListening: () => void;
  stopListening: () => void;
  toggleListening: () => void;
  clearError: () => void;
}

export function useVoiceBilling({
  recognitionLang,
  continuous,
  onFinalTranscript,
}: UseVoiceBillingOptions): UseVoiceBillingReturn {
  const isSupported = getSpeechRecognitionCtor() !== null;

  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [error, setError] = useState('');

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const continuousRef = useRef(continuous);
  const langRef = useRef(recognitionLang);
  const onFinalRef = useRef(onFinalTranscript);

  useEffect(() => {
    continuousRef.current = continuous;
  }, [continuous]);

  useEffect(() => {
    langRef.current = recognitionLang;
  }, [recognitionLang]);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const stopListening = useCallback(() => {
    shouldKeepListeningRef.current = false;
    setInterimTranscript('');
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Already stopped
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Web Speech API is not supported in this browser. Try Chrome, Edge, or Safari.');
      return;
    }

    // Stop any previous active session cleanly
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }

    setError('');
    setInterimTranscript('');
    shouldKeepListeningRef.current = continuousRef.current;

    const recognition = new Ctor();
    recognition.lang = langRef.current;
    recognition.continuous = continuousRef.current;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setError('');
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const alt = res[0];
        if (!alt) continue;
        if (res.isFinal) {
          const finalText = alt.transcript.trim();
          if (finalText) {
            setLastTranscript(finalText);
            setInterimTranscript('');
            onFinalRef.current(finalText, alt.confidence || 0);
          }
        } else {
          interim += alt.transcript;
        }
      }
      if (interim) {
        setInterimTranscript(interim.trim());
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      const code = event.error;
      if (code === 'aborted') {
        return;
      }
      if (code === 'no-speech') {
        // In continuous mode, let onend silently restart without alarming user
        if (!shouldKeepListeningRef.current) {
          setError('No speech detected. Tap the mic and speak a medicine name clearly.');
        }
        return;
      }
      shouldKeepListeningRef.current = false;
      setIsListening(false);
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setError('Microphone permission denied. Please allow microphone access in your browser settings.');
      } else if (code === 'audio-capture') {
        setError('No microphone detected. Connect a microphone and try again.');
      } else if (code === 'network') {
        setError('Speech recognition network error. Check your internet connection.');
      } else {
        setError(`Voice recognition error (${code}). Please try again.`);
      }
    };

    recognition.onend = () => {
      setInterimTranscript('');
      // Auto-restart seamlessly in continuous mode if user hasn't stopped
      if (shouldKeepListeningRef.current && continuousRef.current && recognitionRef.current === recognition) {
        try {
          recognition.lang = langRef.current;
          recognition.start();
          return;
        } catch {
          // Fall through to stopped state
        }
      }
      setIsListening(false);
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (err) {
      setIsListening(false);
      shouldKeepListeningRef.current = false;
      setError(err instanceof Error ? err.message : 'Unable to start voice recognition.');
    }
  }, []);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  // Restart with new language if changed while actively listening
  useEffect(() => {
    if (isListening) {
      startListening();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recognitionLang, continuous]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      shouldKeepListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  return {
    isSupported,
    isListening,
    interimTranscript,
    lastTranscript,
    error,
    startListening,
    stopListening,
    toggleListening,
    clearError: () => setError(''),
  };
}

/**
 * Play a subtle short audio tone for hands-free voice confirmation (Web Audio API).
 */
export function playVoiceTone(kind: 'success' | 'error') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(kind === 'success' ? 880 : 320, ctx.currentTime);
    if (kind === 'success') {
      osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.08);
    }
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    osc.onended = () => {
      ctx.close().catch(() => {});
    };
  } catch {
    // Audio feedback is purely optional
  }
}
