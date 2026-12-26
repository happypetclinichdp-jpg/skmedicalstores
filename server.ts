import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Modality, ThinkingLevel, Type } from '@google/genai';
import { WebSocketServer, WebSocket as WsSocket } from 'ws';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

// Lightweight in-memory sliding-window rate limiter for public endpoints
function createRateLimiter(opts: { windowMs: number; max: number; label: string }): express.RequestHandler {
  const hits = new Map<string, number[]>();
  const MAX_TRACKED_KEYS = 2000;

  return (req, res, next) => {
    const now = Date.now();
    const cutoff = now - opts.windowMs;
    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);

    if (hits.size > MAX_TRACKED_KEYS) {
      for (const [key, timestamps] of hits.entries()) {
        const recent = timestamps.filter((ts) => ts > cutoff);
        if (recent.length === 0) hits.delete(key);
        else hits.set(key, recent);
      }
    }

    const recent = (hits.get(clientIp) || []).filter((ts) => ts > cutoff);
    if (recent.length >= opts.max) {
      res.status(429).json({
        error: `Too many ${opts.label} requests. Please wait a few minutes and try again.`,
        retryable: true,
      });
      return;
    }

    recent.push(now);
    hits.set(clientIp, recent);
    next();
  };
}

const otpSendLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 8, label: 'OTP' });
const otpVerifyLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20, label: 'OTP verification' });
const ocrLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 15, label: 'invoice OCR' });
const forecastLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20, label: 'inventory forecast' });
const rtcJoinLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 80, label: 'tele-vet call join' });
const rtcSignalLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 360, label: 'tele-vet signaling' });
const notificationLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30, label: 'vaccination reminder' });
const aiStudioLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 60, label: 'AI Studio' });

// =========================================================================
// Firebase Admin ID Token Verification (zero IAM needed for verifyIdToken)
// =========================================================================
interface AuthenticatedRequest extends express.Request {
  firebaseUser?: {
    uid: string;
    email?: string;
  };
}

let cachedProjectId: string | null = null;
function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId) {
      cachedProjectId = parsed.projectId;
      return cachedProjectId;
    }
  } catch {
    // Fallback to env var if config file absent
  }
  cachedProjectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || '';
  return cachedProjectId;
}

function getFirebaseAdminAuth() {
  const projectId = getFirebaseProjectId();
  const adminApp = getApps().length
    ? getApp()
    : initializeApp(projectId ? { projectId } : undefined);
  return getAuth(adminApp);
}

async function requireFirebaseAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }
  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(idToken);
    (req as AuthenticatedRequest).firebaseUser = {
      uid: decoded.uid,
      email: decoded.email,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid token. Please refresh and try again.' });
  }
}

// =========================================================================
// Lightweight WebRTC Signaling Store (HTTP POST + SSE for Cloud Run & WhatsApp Group Calls)
// =========================================================================
interface RtcPeerClient {
  peerId: string;
  name: string;
  role: 'doctor' | 'guest';
  mode: 'video' | 'audio';
  joinedAt: number;
  res: express.Response;
  pingTimer: ReturnType<typeof setInterval>;
}

interface RtcRoom {
  roomId: string;
  updatedAt: number;
  peers: Map<string, RtcPeerClient>;
}

const rtcRooms = new Map<string, RtcRoom>();
const MAX_RTC_ROOMS = 200;
const MAX_PEERS_PER_ROOM = 6;
const RTC_ROOM_TTL_MS = 30 * 60 * 1000;
const SAFE_RTC_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;

function pruneRtcRooms() {
  const now = Date.now();
  for (const [roomId, room] of rtcRooms.entries()) {
    if (room.peers.size === 0 || now - room.updatedAt > RTC_ROOM_TTL_MS) {
      for (const peer of room.peers.values()) {
        clearInterval(peer.pingTimer);
        try {
          peer.res.end();
        } catch {
          // Ignore closed streams
        }
      }
      rtcRooms.delete(roomId);
    }
  }
  while (rtcRooms.size >= MAX_RTC_ROOMS) {
    const oldestKey = rtcRooms.keys().next().value;
    if (!oldestKey) break;
    const room = rtcRooms.get(oldestKey);
    if (room) {
      for (const peer of room.peers.values()) {
        clearInterval(peer.pingTimer);
        try {
          peer.res.end();
        } catch {
          // Ignore closed streams
        }
      }
    }
    rtcRooms.delete(oldestKey);
  }
}

function sendSseEvent(res: express.Response, eventName: string, payload: unknown) {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
  } catch {
    // Stream closed by client
  }
}

function removePeerFromRoom(roomId: string, peerId: string, expectedRes?: express.Response) {
  const room = rtcRooms.get(roomId);
  if (!room) return;
  const existing = room.peers.get(peerId);
  if (!existing) return;
  if (expectedRes && existing.res !== expectedRes) return;
  clearInterval(existing.pingTimer);
  room.peers.delete(peerId);
  room.updatedAt = Date.now();
  for (const other of room.peers.values()) {
    sendSseEvent(other.res, 'peer-left', { peerId });
  }
  if (room.peers.size === 0) {
    rtcRooms.delete(roomId);
  }
}

// =========================================================================
// Vaccination Email & SMS Gateway Helpers (strictly server-side process.env)
// =========================================================================
function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getNotificationGatewayStatus() {
  let emailProvider: string | null = null;
  if (process.env.RESEND_API_KEY) emailProvider = 'Resend';
  else if (process.env.SENDGRID_API_KEY) emailProvider = 'SendGrid';
  else if (process.env.BREVO_API_KEY) emailProvider = 'Brevo';

  let smsProvider: string | null = null;
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER) {
    smsProvider = 'Twilio';
  } else if (process.env.FAST2SMS_API_KEY) {
    smsProvider = 'Fast2SMS';
  } else if (process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) {
    smsProvider = 'MSG91';
  }

  return {
    emailConfigured: Boolean(emailProvider),
    emailProvider,
    smsConfigured: Boolean(smsProvider),
    smsProvider,
  };
}

function normalizeSmsNumber(rawPhone: string): { e164: string; indian10: string } {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) {
    return { e164: `+91${digits}`, indian10: digits };
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return { e164: `+${digits}`, indian10: digits.slice(2) };
  }
  return { e164: `+${digits}`, indian10: digits.slice(-10) };
}

async function sendEmailViaConfiguredGateway(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ status: 'sent' | 'failed' | 'not_configured'; provider: string; providerMessageId?: string; errorMessage?: string }> {
  const fromAddress = (process.env.EMAIL_FROM || 'SK Veterinary Clinic <noreply@skvetclinic.in>').trim();

  if (process.env.RESEND_API_KEY) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [params.to],
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await resp.json().catch(() => ({}))) as { id?: string; message?: string; error?: { message?: string } };
      if (!resp.ok) {
        return {
          status: 'failed',
          provider: 'Resend',
          errorMessage: (json.message || json.error?.message || `HTTP ${resp.status}`).slice(0, 350),
        };
      }
      return { status: 'sent', provider: 'Resend', providerMessageId: String(json.id || '').slice(0, 180) };
    } catch (err) {
      return {
        status: 'failed',
        provider: 'Resend',
        errorMessage: (err instanceof Error ? err.message : 'Email request failed').slice(0, 350),
      };
    }
  }

  if (process.env.SENDGRID_API_KEY) {
    try {
      const fromEmailMatch = fromAddress.match(/<([^>]+)>/);
      const fromEmail = fromEmailMatch ? fromEmailMatch[1].trim() : fromAddress;
      const fromName = fromEmailMatch ? fromAddress.replace(/<[^>]+>/, '').trim() : 'SK Veterinary Clinic';
      const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: params.to }] }],
          from: { email: fromEmail, name: fromName || 'SK Veterinary Clinic' },
          subject: params.subject,
          content: [
            { type: 'text/plain', value: params.text },
            { type: 'text/html', value: params.html },
          ],
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        return {
          status: 'failed',
          provider: 'SendGrid',
          errorMessage: (errText || `HTTP ${resp.status}`).slice(0, 350),
        };
      }
      const msgId = resp.headers.get('x-message-id') || '';
      return { status: 'sent', provider: 'SendGrid', providerMessageId: msgId.slice(0, 180) };
    } catch (err) {
      return {
        status: 'failed',
        provider: 'SendGrid',
        errorMessage: (err instanceof Error ? err.message : 'SendGrid request failed').slice(0, 350),
      };
    }
  }

  if (process.env.BREVO_API_KEY) {
    try {
      const fromEmailMatch = fromAddress.match(/<([^>]+)>/);
      const fromEmail = fromEmailMatch ? fromEmailMatch[1].trim() : fromAddress;
      const fromName = fromEmailMatch ? fromAddress.replace(/<[^>]+>/, '').trim() : 'SK Veterinary Clinic';
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { email: fromEmail, name: fromName || 'SK Veterinary Clinic' },
          to: [{ email: params.to }],
          subject: params.subject,
          textContent: params.text,
          htmlContent: params.html,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
      if (!resp.ok) {
        return {
          status: 'failed',
          provider: 'Brevo',
          errorMessage: (json.message || `HTTP ${resp.status}`).slice(0, 350),
        };
      }
      return { status: 'sent', provider: 'Brevo', providerMessageId: String(json.messageId || '').slice(0, 180) };
    } catch (err) {
      return {
        status: 'failed',
        provider: 'Brevo',
        errorMessage: (err instanceof Error ? err.message : 'Brevo request failed').slice(0, 350),
      };
    }
  }

  return {
    status: 'not_configured',
    provider: 'unconfigured',
    errorMessage: 'No email gateway key set. Add RESEND_API_KEY, SENDGRID_API_KEY, or BREVO_API_KEY in Settings > Secrets.',
  };
}

async function sendSmsViaConfiguredGateway(params: {
  toPhone: string;
  body: string;
  patientName: string;
  vaccineName: string;
  dueDate: string;
}): Promise<{ status: 'sent' | 'failed' | 'not_configured'; provider: string; providerMessageId?: string; errorMessage?: string }> {
  const { e164, indian10 } = normalizeSmsNumber(params.toPhone);

  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER) {
    try {
      const sid = process.env.TWILIO_ACCOUNT_SID.trim();
      const authHeader = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN.trim()}`).toString('base64');
      const form = new URLSearchParams({
        To: e164,
        From: process.env.TWILIO_FROM_NUMBER.trim(),
        Body: params.body,
      });
      const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await resp.json().catch(() => ({}))) as { sid?: string; message?: string };
      if (!resp.ok) {
        return {
          status: 'failed',
          provider: 'Twilio',
          errorMessage: (json.message || `HTTP ${resp.status}`).slice(0, 350),
        };
      }
      return { status: 'sent', provider: 'Twilio', providerMessageId: String(json.sid || '').slice(0, 180) };
    } catch (err) {
      return {
        status: 'failed',
        provider: 'Twilio',
        errorMessage: (err instanceof Error ? err.message : 'Twilio SMS request failed').slice(0, 350),
      };
    }
  }

  if (process.env.FAST2SMS_API_KEY) {
    try {
      const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: process.env.FAST2SMS_API_KEY.trim(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'q',
          message: params.body.slice(0, 320),
          language: 'english',
          flash: 0,
          numbers: indian10,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await resp.json().catch(() => ({}))) as { return?: boolean; request_id?: string; message?: string | string[] };
      if (!resp.ok || json.return === false) {
        const errMsg = Array.isArray(json.message) ? json.message.join(', ') : json.message || `HTTP ${resp.status}`;
        return { status: 'failed', provider: 'Fast2SMS', errorMessage: String(errMsg).slice(0, 350) };
      }
      return { status: 'sent', provider: 'Fast2SMS', providerMessageId: String(json.request_id || '').slice(0, 180) };
    } catch (err) {
      return {
        status: 'failed',
        provider: 'Fast2SMS',
        errorMessage: (err instanceof Error ? err.message : 'Fast2SMS request failed').slice(0, 350),
      };
    }
  }

  if (process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) {
    try {
      const resp = await fetch('https://control.msg91.com/api/v5/flow/', {
        method: 'POST',
        headers: {
          authkey: process.env.MSG91_AUTH_KEY.trim(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          template_id: process.env.MSG91_TEMPLATE_ID.trim(),
          recipients: [
            {
              mobiles: e164.replace(/^\+/, ''),
              pet: params.patientName,
              vaccine: params.vaccineName,
              duedate: params.dueDate,
            },
          ],
        }),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await resp.json().catch(() => ({}))) as { type?: string; message?: string };
      if (!resp.ok || json.type === 'error') {
        return { status: 'failed', provider: 'MSG91', errorMessage: String(json.message || `HTTP ${resp.status}`).slice(0, 350) };
      }
      return { status: 'sent', provider: 'MSG91', providerMessageId: String(json.message || '').slice(0, 180) };
    } catch (err) {
      return {
        status: 'failed',
        provider: 'MSG91',
        errorMessage: (err instanceof Error ? err.message : 'MSG91 request failed').slice(0, 350),
      };
    }
  }

  return {
    status: 'not_configured',
    provider: 'unconfigured',
    errorMessage: 'No SMS gateway set. Add TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER, FAST2SMS_API_KEY, or MSG91_AUTH_KEY in Settings > Secrets.',
  };
}

// In-memory OTP store with 5-minute expiration
interface OtpRecord {
  code: string;
  expiresAt: number;
  attempts: number;
}
const otpStore = new Map<string, OtpRecord>();
const MAX_OTP_RECORDS = 1000;

function pruneOtpStore() {
  const now = Date.now();
  for (const [key, record] of otpStore.entries()) {
    if (now > record.expiresAt) {
      otpStore.delete(key);
    }
  }
  while (otpStore.size >= MAX_OTP_RECORDS) {
    const oldestKey = otpStore.keys().next().value;
    if (!oldestKey) break;
    otpStore.delete(oldestKey);
  }
}

// Server-side Gemini clients (module-scope singletons with User-Agent attribution)
let cachedDefaultAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;
let cachedDecisionsAi: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedDefaultAi) {
    cachedDefaultAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedDefaultAi;
}

function getLiveGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: 'v1beta',
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

function getDecisionsGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedDecisionsAi) {
    cachedDecisionsAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: 'v1beta',
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedDecisionsAi;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorStatusAndText(err: unknown): { status: number; text: string } {
  if (!err || typeof err !== 'object') {
    return { status: 0, text: String(err ?? '') };
  }
  const e = err as Record<string, unknown>;
  const rawMessage = typeof e.message === 'string' ? e.message : JSON.stringify(e);
  let status = Number(e.status || e.code || 0) || 0;
  if (!status) {
    const m = rawMessage.match(/"code"\s*:\s*(\d{3})/) || rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
    if (m) status = Number(m[1]);
  }
  return { status, text: rawMessage };
}

function isRetryableGeminiError(err: unknown): boolean {
  const { status, text } = getErrorStatusAndText(err);
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  const upper = text.toUpperCase();
  return (
    upper.includes('UNAVAILABLE') ||
    upper.includes('HIGH DEMAND') ||
    upper.includes('OVERLOADED') ||
    upper.includes('DEADLINE_EXCEEDED') ||
    upper.includes('INTERNAL') ||
    upper.includes('TRY AGAIN LATER') ||
    upper.includes('ECONNRESET') ||
    upper.includes('ETIMEDOUT') ||
    upper.includes('FETCH FAILED')
  );
}

function formatGeminiApiError(err: unknown, contextLabel: string): { httpStatus: number; error: string; retryable: boolean } {
  const { status, text } = getErrorStatusAndText(err);
  const upper = text.toUpperCase();

  if (upper.includes('GEMINI_API_KEY')) {
    return {
      httpStatus: 500,
      error: 'AI service key is not configured on the server. Please verify GEMINI_API_KEY in Settings > Secrets.',
      retryable: false,
    };
  }
  if (status === 403 || status === 401 || upper.includes('PERMISSION_DENIED') || upper.includes('API_KEY_INVALID')) {
    return {
      httpStatus: 403,
      error: 'AI API key is invalid or unauthorized. Please check your key in Settings > Secrets.',
      retryable: false,
    };
  }
  if (status === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
    return {
      httpStatus: 429,
      error: `${contextLabel} quota is temporarily busy. Please wait a few seconds and tap Retry, or check your key in Settings > Secrets.`,
      retryable: true,
    };
  }
  if (status === 503 || status === 502 || status === 504 || upper.includes('UNAVAILABLE') || upper.includes('HIGH DEMAND') || upper.includes('OVERLOADED')) {
    return {
      httpStatus: 503,
      error: `${contextLabel} is experiencing temporary high demand. Please click Retry in a few seconds.`,
      retryable: true,
    };
  }
  return {
    httpStatus: 500,
    error: `${contextLabel} could not complete right now. Please try a clearer image/PDF or click Retry.`,
    retryable: true,
  };
}

function normalizeUploadMimeType(rawMime?: string, base64Data?: string): string {
  const cleaned = (rawMime || '').trim().toLowerCase().split(';')[0];
  if (cleaned === 'image/jpg' || cleaned === 'image/pjpeg') return 'image/jpeg';
  if (['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(cleaned)) {
    return cleaned;
  }
  // Sniff magic bytes from base64 prefix when browser leaves file.type empty
  const head = (base64Data || '').slice(0, 24);
  if (head.startsWith('JVBERi0')) return 'application/pdf';
  if (head.startsWith('/9j/')) return 'image/jpeg';
  if (head.startsWith('iVBORw0KGgo')) return 'image/png';
  if (head.startsWith('UklGR')) return 'image/webp';
  return cleaned;
}

function parseGeminiJson<T = Record<string, unknown>>(rawText: string): T {
  let cleaned = (rawText || '{}').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('AI returned unreadable JSON structure.');
  }
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config?: Record<string, unknown>;
    primaryModel?: string;
    fallbackModel?: string;
  }
) {
  const primary = params.primaryModel || 'gemini-4-hydrogen';
  const fallback = params.fallbackModel || 'gemini-3.1-flash-lite';

  // Fast failover chain: try primary -> immediately switch to fallback on 503/overload -> retry with backoff
  const attempts: Array<{ model: string; delayMs: number; allowThinkingConfig: boolean }> = [
    { model: primary, delayMs: 0, allowThinkingConfig: true },
    { model: fallback, delayMs: 600, allowThinkingConfig: false },
    { model: fallback, delayMs: 1600, allowThinkingConfig: false },
    { model: primary, delayMs: 2200, allowThinkingConfig: true },
  ];

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (attempt.delayMs > 0) {
      await sleepMs(attempt.delayMs);
    }

    const attemptConfig = params.config ? { ...params.config } : undefined;
    if (attemptConfig && !attempt.allowThinkingConfig) {
      delete attemptConfig.thinkingConfig;
    }

    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: params.contents,
        config: attemptConfig,
      });
      return { response, modelUsed: attempt.model };
    } catch (err) {
      lastErr = err;
      console.warn(
        `Gemini attempt ${i + 1}/${attempts.length} (${attempt.model}) failed:`,
        getErrorStatusAndText(err).text.slice(0, 220)
      );
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }
  throw lastErr;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'sk-vet-pharmacy-api' });
});

app.get('/downloads/sk-vet-clinic-web-project.zip', (_req, res) => {
  const zipPath = path.resolve(__dirname, 'exports', 'sk-vet-clinic-web-project.zip');
  if (!fs.existsSync(zipPath)) {
    res.status(404).json({ error: 'Web project ZIP bundle not found.' });
    return;
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="sk-vet-clinic-web-project.zip"');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(zipPath);
});

// Send 6-digit OTP for mobile verification during shop registration
app.post('/api/otp/send', otpSendLimiter, (req, res) => {
  const rawMobile = String(req.body?.mobile ?? '').replace(/\D/g, '');
  if (rawMobile.length < 10 || rawMobile.length > 15) {
    res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
    return;
  }
  pruneOtpStore();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  otpStore.set(rawMobile, {
    code,
    expiresAt: Date.now() + 5 * 60 * 1000,
    attempts: 0,
  });
  res.json({
    sent: true,
    expiresInSeconds: 300,
    // Provided so shop owners testing without an external SMS gateway can verify immediately
    verificationCodePreview: code,
  });
});

// Verify 6-digit OTP
app.post('/api/otp/verify', otpVerifyLimiter, (req, res) => {
  const rawMobile = String(req.body?.mobile ?? '').replace(/\D/g, '');
  const code = String(req.body?.code ?? '').trim();
  const record = otpStore.get(rawMobile);

  if (!record) {
    res.status(400).json({ verified: false, error: 'OTP expired or not requested. Please request a new OTP.' });
    return;
  }
  if (Date.now() > record.expiresAt) {
    otpStore.delete(rawMobile);
    res.status(400).json({ verified: false, error: 'OTP has expired. Please request a new OTP.' });
    return;
  }
  if (record.attempts >= 5) {
    otpStore.delete(rawMobile);
    res.status(429).json({ verified: false, error: 'Too many invalid attempts. Request a fresh OTP.' });
    return;
  }
  if (record.code !== code) {
    record.attempts += 1;
    res.status(400).json({ verified: false, error: 'Invalid OTP code. Please check and try again.' });
    return;
  }

  otpStore.delete(rawMobile);
  res.json({ verified: true });
});

// Real Multimodal OCR for Veterinary Purchase Invoices (JPG, PNG, WEBP, PDF)
app.post('/api/ocr/purchase-invoice', ocrLimiter, async (req, res) => {
  try {
    const { data, mimeType } = req.body as { data?: string; mimeType?: string };
    if (!data || typeof data !== 'string') {
      res.status(400).json({ error: 'Missing invoice file data. Please select a bill image or PDF.' });
      return;
    }

    const normalizedMime = normalizeUploadMimeType(mimeType, data);
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowedMimes.includes(normalizedMime)) {
      res.status(400).json({
        error: 'Unsupported file format. Please upload a JPG, PNG, WEBP image or PDF bill.',
      });
      return;
    }

    const ai = getGeminiClient();

    const promptText = `You are an expert Indian pharmaceutical and veterinary wholesale purchase invoice OCR extraction engine.
Carefully inspect this purchase invoice image or PDF and extract EVERY header field and EVERY line item accurately.
Rules:
1. Convert expiry dates to YYYY-MM-DD format (if only MM/YY or MM/YYYY is printed, use the last day of that month, e.g. 08/27 -> 2027-08-31).
2. Convert invoiceDate to YYYY-MM-DD format.
3. Extract all numeric columns cleanly (quantity, freeQuantity, mrp, purchaseRate, discountPercent, gstPercent). If a numeric field is blank or N/A, return 0.
4. For GST %, if CGST % and SGST % are printed separately (e.g., 6% + 6%), sum them into gstPercent (e.g. 12). Common Indian vet pharmacy GST slabs are 0, 5, 12, 18.
5. Extract manufacturer (MFR) and pack size (e.g., 100ml, 1x4 Bolus, 30ml Vial, 1kg) when present.
6. Do not fabricate items not present on the invoice.`;

    const { response, modelUsed } = await generateContentWithFallback(ai, {
      primaryModel: 'gemini-4-hydrogen',
      fallbackModel: 'gemini-3.1-flash-lite',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: normalizedMime,
              data,
            },
          },
          { text: promptText },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            supplierName: { type: Type.STRING, description: 'Wholesale supplier or distributor name' },
            supplierGstin: { type: Type.STRING, description: 'Supplier 15-character GSTIN if present' },
            supplierInvoiceNo: { type: Type.STRING, description: 'Invoice number printed on the bill' },
            invoiceDate: { type: Type.STRING, description: 'Invoice date in YYYY-MM-DD format' },
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  itemName: { type: Type.STRING },
                  hsnCode: { type: Type.STRING },
                  mfr: { type: Type.STRING },
                  pack: { type: Type.STRING },
                  batchNumber: { type: Type.STRING },
                  expiryDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
                  quantity: { type: Type.NUMBER },
                  freeQuantity: { type: Type.NUMBER },
                  mrp: { type: Type.NUMBER },
                  purchaseRate: { type: Type.NUMBER },
                  discountPercent: { type: Type.NUMBER },
                  gstPercent: { type: Type.NUMBER },
                },
              },
            },
          },
        },
      },
    });

    const parsed = parseGeminiJson(response.text ?? '{}');
    res.json({ ok: true, modelUsed, extracted: parsed });
  } catch (err) {
    console.error('OCR extraction failed:', err);
    const formatted = formatGeminiApiError(err, 'Supplier Bill AI OCR');
    res.status(formatted.httpStatus).json({ error: formatted.error, retryable: formatted.retryable });
  }
});

// AI-Driven Veterinary Inventory Demand Forecasting & Reorder Suggestions
app.post('/api/forecast/inventory', forecastLimiter, async (req, res) => {
  try {
    const body = req.body as {
      shopName?: string;
      today?: string;
      horizonDays?: number;
      leadTimeDays?: number;
      language?: 'en' | 'te';
      totalInvoicesAnalyzed?: number;
      products?: Array<{
        productId: string;
        name: string;
        category: string;
        medicineType: string;
        manufacturer: string;
        packSize: string;
        unit: string;
        currentStock: number;
        minStockLevel: number;
        nearExpiryUnits: number;
        soldLast7d: number;
        soldLast30d: number;
        soldLast90d: number;
        soldTotal: number;
        invoiceCount30d: number;
        avgDailyVelocity: number;
        trendPercent: number;
      }>;
    };

    const items = Array.isArray(body?.products) ? body.products.slice(0, 40) : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'No active inventory products provided for forecasting.' });
      return;
    }

    const horizonDays = Math.min(90, Math.max(7, Math.round(Number(body.horizonDays) || 30)));
    const leadTimeDays = Math.min(30, Math.max(1, Math.round(Number(body.leadTimeDays) || 7)));
    const language = body.language === 'te' ? 'te' : 'en';
    const today = typeof body.today === 'string' && body.today.length >= 10 ? body.today.slice(0, 10) : new Date().toISOString().slice(0, 10);

    const ai = getGeminiClient();

    const systemInstruction = `You are a senior veterinary pharmacy supply-chain analyst for an Indian veterinary clinic and pharmacy.
Analyze the shop's real historical sales trends, velocity, stock cover, minimum thresholds, and near-expiry units to generate practical, data-grounded reorder recommendations for high-velocity and at-risk veterinary medicines.
Rules:
1. Only reference products present in the provided JSON input using their exact productId and productName. Never invent products.
2. Calculate suggestedReorderQty as a whole integer (>= 0) that covers expected demand over the requested horizonDays plus a safety buffer for leadTimeDays, minus durable usable stock (currentStock minus nearExpiryUnits that will expire soon).
3. Prioritize high-velocity items (highest soldLast30d / avgDailyVelocity / rising trend) and products whose estimatedDaysOfCover is near or below leadTimeDays.
4. Keep executiveSummary (max 2 sentences), seasonalNote (1 sentence relevant to Indian livestock/pet veterinary demand for the given date/month), and each item's rationale (1 concise sentence citing real figures) crisp and practical.
5. Output text fields in ${language === 'te' ? 'Telugu (keeping medicine names and numbers readable)' : 'English'}.
6. Return up to 10 highest-priority recommendations sorted by urgency (critical first, then soon, then plan) and velocity.`;

    const promptPayload = JSON.stringify({
      shopName: body.shopName || 'Veterinary Pharmacy',
      today,
      horizonDays,
      leadTimeDays,
      totalInvoicesAnalyzed: Number(body.totalInvoicesAnalyzed) || 0,
      products: items,
    });

    const { response } = await generateContentWithFallback(ai, {
      primaryModel: 'gemini-4-hydrogen',
      fallbackModel: 'gemini-3.1-flash-lite',
      contents: `Analyze this veterinary pharmacy's historical sales and stock metrics and produce a reorder forecast:\n${promptPayload}`,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: {
              type: Type.STRING,
              description: 'Concise 1-2 sentence overview of demand velocity and immediate stock priorities.',
            },
            seasonalNote: {
              type: Type.STRING,
              description: 'Brief veterinary seasonal demand note relevant to the current month.',
            },
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  productId: { type: Type.STRING },
                  productName: { type: Type.STRING },
                  velocityTier: {
                    type: Type.STRING,
                    description: 'One of: high, medium, steady',
                  },
                  trendDirection: {
                    type: Type.STRING,
                    description: 'One of: rising, stable, declining',
                  },
                  projectedDemandUnits: { type: Type.NUMBER },
                  estimatedDaysOfCover: { type: Type.NUMBER },
                  suggestedReorderQty: { type: Type.INTEGER },
                  urgency: {
                    type: Type.STRING,
                    description: 'One of: critical, soon, plan',
                  },
                  rationale: { type: Type.STRING },
                },
                required: [
                  'productId',
                  'productName',
                  'velocityTier',
                  'trendDirection',
                  'projectedDemandUnits',
                  'estimatedDaysOfCover',
                  'suggestedReorderQty',
                  'urgency',
                  'rationale',
                ],
              },
            },
          },
          required: ['executiveSummary', 'seasonalNote', 'recommendations'],
        },
      },
    });

    const parsed = parseGeminiJson(response.text ?? '{}');
    res.json({
      ok: true,
      generatedAt: new Date().toISOString(),
      horizonDays,
      leadTimeDays,
      forecast: parsed,
    });
  } catch (err) {
    console.error('Inventory forecast failed:', err);
    const formatted = formatGeminiApiError(err, 'AI Inventory Forecasting');
    res.status(formatted.httpStatus).json({ error: formatted.error, retryable: formatted.retryable });
  }
});

// =========================================================================
// Live Two-Way WebRTC Signaling Routes (Supports 1-on-1 & WhatsApp Group Calls)
// =========================================================================
app.get('/api/rtc/rooms/:roomId/events', rtcJoinLimiter, (req, res) => {
  const roomId = String(req.params.roomId || '').trim();
  const peerId = String(req.query.peerId || '').trim();
  const name = String(req.query.name || 'Participant').trim().slice(0, 80) || 'Participant';
  const role = req.query.role === 'doctor' ? 'doctor' : 'guest';
  const mode = req.query.mode === 'audio' ? 'audio' : 'video';

  if (!SAFE_RTC_ID_RE.test(roomId) || !SAFE_RTC_ID_RE.test(peerId)) {
    res.status(400).json({ error: 'Invalid room or participant identifier.' });
    return;
  }

  pruneRtcRooms();

  let room = rtcRooms.get(roomId);
  if (!room) {
    room = { roomId, updatedAt: Date.now(), peers: new Map() };
    rtcRooms.set(roomId, room);
  }

  if (!room.peers.has(peerId) && room.peers.size >= MAX_PEERS_PER_ROOM) {
    res.status(429).json({ error: 'Consultation room is full (maximum 6 participants).' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  // If peerId reconnects, clean up prior stream silently
  const prevPeer = room.peers.get(peerId);
  if (prevPeer) {
    clearInterval(prevPeer.pingTimer);
    try {
      prevPeer.res.end();
    } catch {
      // Ignore
    }
    room.peers.delete(peerId);
  }

  const existingPeers = Array.from(room.peers.values()).map((p) => ({
    peerId: p.peerId,
    name: p.name,
    role: p.role,
    mode: p.mode,
  }));

  const pingTimer = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      removePeerFromRoom(roomId, peerId, res);
    }
  }, 20000);

  const client: RtcPeerClient = {
    peerId,
    name,
    role,
    mode,
    joinedAt: Date.now(),
    res,
    pingTimer,
  };

  room.peers.set(peerId, client);
  room.updatedAt = Date.now();

  // Notify newcomer of everyone currently in the room
  sendSseEvent(res, 'room-state', {
    roomId,
    selfPeerId: peerId,
    peers: existingPeers,
  });

  // Broadcast newcomer to existing participants
  for (const other of room.peers.values()) {
    if (other.peerId !== peerId) {
      sendSseEvent(other.res, 'peer-joined', {
        peerId,
        name,
        role,
        mode,
      });
    }
  }

  req.on('close', () => {
    removePeerFromRoom(roomId, peerId, res);
  });
});

app.post('/api/rtc/rooms/:roomId/signal', rtcSignalLimiter, (req, res) => {
  const roomId = String(req.params.roomId || '').trim();
  const body = req.body as {
    fromPeerId?: string;
    toPeerId?: string;
    signalType?: string;
    payload?: unknown;
  };
  const fromPeerId = String(body?.fromPeerId || '').trim();
  const toPeerId = String(body?.toPeerId || '').trim();
  const signalType = String(body?.signalType || '').trim();

  if (
    !SAFE_RTC_ID_RE.test(roomId) ||
    !SAFE_RTC_ID_RE.test(fromPeerId) ||
    !SAFE_RTC_ID_RE.test(toPeerId) ||
    !['offer', 'answer', 'ice'].includes(signalType)
  ) {
    res.status(400).json({ error: 'Invalid signaling payload.' });
    return;
  }

  let serializedSize = 0;
  try {
    serializedSize = JSON.stringify(body.payload ?? null).length;
  } catch {
    res.status(400).json({ error: 'Unserializable signaling payload.' });
    return;
  }
  if (serializedSize > 65536) {
    res.status(413).json({ error: 'Signaling payload too large.' });
    return;
  }

  const room = rtcRooms.get(roomId);
  if (!room) {
    res.status(404).json({ error: 'Consultation room not active.' });
    return;
  }
  const sender = room.peers.get(fromPeerId);
  const target = room.peers.get(toPeerId);
  if (!sender || !target) {
    res.status(404).json({ error: 'Target participant is no longer connected.' });
    return;
  }

  room.updatedAt = Date.now();
  sendSseEvent(target.res, 'signal', {
    fromPeerId,
    fromName: sender.name,
    fromRole: sender.role,
    signalType,
    payload: body.payload,
  });

  res.json({ ok: true });
});

app.post('/api/rtc/rooms/:roomId/leave', rtcJoinLimiter, (req, res) => {
  const roomId = String(req.params.roomId || '').trim();
  const peerId = String(req.body?.peerId || '').trim();
  if (!SAFE_RTC_ID_RE.test(roomId) || !SAFE_RTC_ID_RE.test(peerId)) {
    res.status(400).json({ error: 'Invalid room or peer ID.' });
    return;
  }
  removePeerFromRoom(roomId, peerId);
  res.json({ ok: true });
});

// =========================================================================
// Automated Pet Vaccination Email & SMS Notification Service
// =========================================================================
app.get('/api/notifications/status', requireFirebaseAuth, (_req, res) => {
  res.json({
    ok: true,
    ...getNotificationGatewayStatus(),
  });
});

app.post(
  '/api/notifications/vaccination-reminders/send',
  requireFirebaseAuth,
  notificationLimiter,
  async (req, res) => {
    try {
      const body = req.body as {
        shopName?: string;
        shopMobile?: string;
        customFooter?: string;
        items?: Array<{
          vaccinationId: string;
          channel: 'email' | 'sms';
          recipient: string;
          ownerName: string;
          patientName: string;
          species?: string;
          vaccineName: string;
          recordType?: 'vaccination' | 'deworming';
          dueDate: string;
          daysUntilDue?: number;
        }>;
      };

      const rawItems = Array.isArray(body?.items) ? body.items : [];
      if (rawItems.length === 0 || rawItems.length > 25) {
        res.status(400).json({ error: 'Provide between 1 and 25 reminder items per batch.' });
        return;
      }

      const shopName = String(body.shopName || 'SK Veterinary Clinic').trim().slice(0, 120);
      const shopMobile = String(body.shopMobile || '').trim().slice(0, 24);
      const customFooter = String(body.customFooter || '').trim().slice(0, 240);

      const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

      const results: Array<{
        vaccinationId: string;
        channel: 'email' | 'sms';
        recipient: string;
        status: 'sent' | 'failed' | 'not_configured';
        provider: string;
        providerMessageId?: string;
        errorMessage?: string;
      }> = [];

      for (const item of rawItems) {
        const vaccinationId = String(item?.vaccinationId || '').trim().slice(0, 128);
        const channel = item?.channel === 'email' ? 'email' : item?.channel === 'sms' ? 'sms' : null;
        const recipient = String(item?.recipient || '').trim().slice(0, 160);
        const ownerName = String(item?.ownerName || 'Pet Owner').trim().slice(0, 120);
        const patientName = String(item?.patientName || 'Pet').trim().slice(0, 120);
        const species = String(item?.species || '').trim().slice(0, 60);
        const vaccineName = String(item?.vaccineName || 'Vaccination').trim().slice(0, 160);
        const dueDate = String(item?.dueDate || '').trim().slice(0, 20);
        const kindLabel = item?.recordType === 'deworming' ? 'Deworming' : 'Vaccination';
        const daysUntilDue = Number.isFinite(Number(item?.daysUntilDue)) ? Number(item?.daysUntilDue) : null;

        if (!vaccinationId || !channel || !recipient || !dueDate) {
          results.push({
            vaccinationId: vaccinationId || 'unknown',
            channel: channel || 'sms',
            recipient,
            status: 'failed',
            provider: 'validation',
            errorMessage: 'Missing required vaccination reminder fields.',
          });
          continue;
        }

        const urgencyText =
          daysUntilDue !== null && daysUntilDue < 0
            ? `overdue by ${Math.abs(daysUntilDue)} day(s)`
            : daysUntilDue === 0
              ? 'due today'
              : daysUntilDue !== null
                ? `due in ${daysUntilDue} day(s)`
                : `due on ${dueDate}`;

        if (channel === 'email') {
          if (!EMAIL_RE.test(recipient)) {
            results.push({
              vaccinationId,
              channel: 'email',
              recipient,
              status: 'failed',
              provider: 'validation',
              errorMessage: 'Invalid email address format.',
            });
            continue;
          }

          const subject = `${shopName}: ${patientName}'s ${kindLabel} Reminder (${dueDate})`;
          const textLines = [
            `Hello ${ownerName},`,
            '',
            `This is an automated ${kindLabel.toLowerCase()} reminder from ${shopName}.`,
            `Pet / Animal: ${patientName}${species ? ` (${species})` : ''}`,
            `${kindLabel}: ${vaccineName}`,
            `Due Date: ${dueDate} (${urgencyText})`,
            '',
            shopMobile ? `To confirm or book your visit, call/WhatsApp: ${shopMobile}` : 'Please visit the clinic to keep your pet protected.',
            customFooter || '',
          ]
            .filter(Boolean)
            .join('\n');

          const html = `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
              <div style="background: #047857; color: #ffffff; padding: 18px 22px;">
                <h2 style="margin: 0; font-size: 18px;">${escapeHtml(shopName)}</h2>
                <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">Automated Pet ${escapeHtml(kindLabel)} Reminder</p>
              </div>
              <div style="padding: 20px 22px; font-size: 14px; line-height: 1.55;">
                <p style="margin: 0 0 12px;">Hello <strong>${escapeHtml(ownerName)}</strong>,</p>
                <p style="margin: 0 0 16px;">Your pet's upcoming <strong>${escapeHtml(kindLabel.toLowerCase())}</strong> appointment is <strong>${escapeHtml(urgencyText)}</strong>.</p>
                <table style="width: 100%; border-collapse: collapse; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 16px;">
                  <tr><td style="padding: 8px 12px; color: #475569; font-size: 12px;">Pet / Animal</td><td style="padding: 8px 12px; font-weight: 600;">${escapeHtml(patientName)}${species ? ` (${escapeHtml(species)})` : ''}</td></tr>
                  <tr><td style="padding: 8px 12px; color: #475569; font-size: 12px; border-top: 1px solid #e2e8f0;">${escapeHtml(kindLabel)}</td><td style="padding: 8px 12px; font-weight: 600; border-top: 1px solid #e2e8f0;">${escapeHtml(vaccineName)}</td></tr>
                  <tr><td style="padding: 8px 12px; color: #475569; font-size: 12px; border-top: 1px solid #e2e8f0;">Next Due Date</td><td style="padding: 8px 12px; font-weight: 700; color: #047857; border-top: 1px solid #e2e8f0;">${escapeHtml(dueDate)}</td></tr>
                </table>
                ${shopMobile ? `<p style="margin: 0 0 8px;">Clinic Helpline / WhatsApp: <strong>${escapeHtml(shopMobile)}</strong></p>` : ''}
                ${customFooter ? `<p style="margin: 8px 0 0; color: #475569; font-size: 12px;">${escapeHtml(customFooter)}</p>` : ''}
              </div>
            </div>
          `;

          const delivery = await sendEmailViaConfiguredGateway({
            to: recipient,
            subject,
            text: textLines,
            html,
          });
          results.push({ vaccinationId, channel: 'email', recipient, ...delivery });
        } else {
          const digits = recipient.replace(/\D/g, '');
          if (digits.length < 10 || digits.length > 15) {
            results.push({
              vaccinationId,
              channel: 'sms',
              recipient,
              status: 'failed',
              provider: 'validation',
              errorMessage: 'Invalid mobile number format.',
            });
            continue;
          }

          const smsBody = [
            `${shopName} Reminder: ${patientName}'s ${vaccineName} (${kindLabel}) is ${urgencyText} (${dueDate}).`,
            shopMobile ? `Call/WA: ${shopMobile}.` : '',
            customFooter ? customFooter.slice(0, 80) : '',
          ]
            .filter(Boolean)
            .join(' ');

          const delivery = await sendSmsViaConfiguredGateway({
            toPhone: recipient,
            body: smsBody,
            patientName,
            vaccineName,
            dueDate,
          });
          results.push({ vaccinationId, channel: 'sms', recipient, ...delivery });
        }
      }

      res.json({
        ok: true,
        gateway: getNotificationGatewayStatus(),
        results,
      });
    } catch (err) {
      console.error('Vaccination reminder dispatch error:', err);
      res.status(500).json({ error: 'Unable to dispatch vaccination reminders right now.' });
    }
  }
);

// =========================================================================
// Microsoft OneDrive Cloud Backup OAuth 2.0 & Graph Upload Routes
// =========================================================================
interface OneDriveTokenRecord {
  accessToken: string;
  expiresAt: number;
}

const oneDriveOAuthStates = new Map<string, { uid: string; expiresAt: number }>();
const oneDriveTokensByUid = new Map<string, OneDriveTokenRecord>();

function getAppBaseUrl(): string {
  const raw = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  return raw || `http://localhost:${PORT}`;
}

function getOneDriveCallbackUrl(): string {
  return `${getAppBaseUrl()}/auth/onedrive/callback`;
}

function isOneDriveConfigured(): boolean {
  return Boolean(
    process.env.ONEDRIVE_CLIENT_ID?.trim() && process.env.ONEDRIVE_CLIENT_SECRET?.trim()
  );
}

function getValidOneDriveToken(uid: string): string | null {
  const rec = oneDriveTokensByUid.get(uid);
  if (!rec) return null;
  if (Date.now() >= rec.expiresAt) {
    oneDriveTokensByUid.delete(uid);
    return null;
  }
  return rec.accessToken;
}

app.get('/api/cloud/onedrive/status', requireFirebaseAuth, (req, res) => {
  const uid = (req as AuthenticatedRequest).firebaseUser?.uid || '';
  res.json({
    ok: true,
    configured: isOneDriveConfigured(),
    connected: Boolean(uid && getValidOneDriveToken(uid)),
    callbackUrl: getOneDriveCallbackUrl(),
  });
});

app.get('/api/cloud/onedrive/auth-url', requireFirebaseAuth, (req, res) => {
  const uid = (req as AuthenticatedRequest).firebaseUser?.uid || '';
  if (!isOneDriveConfigured()) {
    res.status(503).json({
      error:
        'Microsoft OneDrive OAuth is not configured yet. Add ONEDRIVE_CLIENT_ID and ONEDRIVE_CLIENT_SECRET in Settings > Secrets, or use the direct file upload option.',
    });
    return;
  }

  // Prune expired states
  const now = Date.now();
  for (const [key, val] of oneDriveOAuthStates.entries()) {
    if (now > val.expiresAt) oneDriveOAuthStates.delete(key);
  }

  const state = crypto.randomBytes(24).toString('hex');
  oneDriveOAuthStates.set(state, { uid, expiresAt: now + 10 * 60 * 1000 });

  const callbackUrl = getOneDriveCallbackUrl();
  const params = new URLSearchParams({
    client_id: process.env.ONEDRIVE_CLIENT_ID!.trim(),
    response_type: 'code',
    redirect_uri: callbackUrl,
    response_mode: 'query',
    scope: 'Files.ReadWrite User.Read',
    state,
  });

  res.json({
    ok: true,
    url: `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`,
    callbackUrl,
  });
});

const handleOneDriveCallback: express.RequestHandler = async (req, res) => {
  const code = String(req.query.code || '').trim();
  const state = String(req.query.state || '').trim();
  const errDesc = String(req.query.error_description || req.query.error || '').trim();

  const sendPopupResult = (ok: boolean, message: string) => {
    const safeMsg = message.replace(/[<>"'&]/g, '');
    res.status(ok ? 200 : 400).send(`<!DOCTYPE html>
<html>
  <head><meta charset="utf-8" /><title>OneDrive Connection</title></head>
  <body style="font-family:sans-serif;padding:24px;color:#0f172a;">
    <p>${safeMsg}</p>
    <script>
      if (window.opener) {
        window.opener.postMessage({ type: '${ok ? 'ONEDRIVE_OAUTH_SUCCESS' : 'ONEDRIVE_OAUTH_ERROR'}', message: ${JSON.stringify(safeMsg)} }, '*');
        window.close();
      }
    </script>
  </body>
</html>`);
  };

  if (errDesc) {
    sendPopupResult(false, `OneDrive authorization declined: ${errDesc}`);
    return;
  }

  const stateRec = oneDriveOAuthStates.get(state);
  oneDriveOAuthStates.delete(state);
  if (!code || !stateRec || Date.now() > stateRec.expiresAt) {
    sendPopupResult(false, 'Invalid or expired OneDrive authorization state. Please try again.');
    return;
  }

  if (!isOneDriveConfigured()) {
    sendPopupResult(false, 'OneDrive OAuth credentials are missing on the server.');
    return;
  }

  try {
    const body = new URLSearchParams({
      client_id: process.env.ONEDRIVE_CLIENT_ID!.trim(),
      client_secret: process.env.ONEDRIVE_CLIENT_SECRET!.trim(),
      code,
      redirect_uri: getOneDriveCallbackUrl(),
      grant_type: 'authorization_code',
      scope: 'Files.ReadWrite User.Read',
    });

    const tokenRes = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(12000),
    });

    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenJson.access_token) {
      sendPopupResult(
        false,
        tokenJson.error_description || `OneDrive token exchange failed (HTTP ${tokenRes.status}).`
      );
      return;
    }

    const ttlMs = Math.max(300, Number(tokenJson.expires_in) || 3500) * 1000;
    oneDriveTokensByUid.set(stateRec.uid, {
      accessToken: tokenJson.access_token,
      expiresAt: Date.now() + ttlMs - 60_000,
    });

    sendPopupResult(true, 'Microsoft OneDrive connected! You can close this window.');
  } catch {
    sendPopupResult(false, 'Network error while completing Microsoft OneDrive sign-in.');
  }
};

app.get(['/auth/onedrive/callback', '/auth/onedrive/callback/'], handleOneDriveCallback);

app.get('/api/cloud/onedrive/files', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).firebaseUser?.uid || '';
  const accessToken = getValidOneDriveToken(uid);
  if (!accessToken) {
    res.status(401).json({ error: 'OneDrive is not connected.' });
    return;
  }

  try {
    const graphRes = await fetch(
      'https://graph.microsoft.com/v1.0/me/drive/root:/SK%20Vet%20Clinic%20Records:/children?$top=12&$select=id,name,size,lastModifiedDateTime,webUrl',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(12000),
      }
    );

    if (graphRes.status === 404) {
      res.json({ ok: true, files: [] });
      return;
    }
    if (graphRes.status === 401) {
      oneDriveTokensByUid.delete(uid);
      res.status(401).json({ error: 'OneDrive session expired. Please reconnect.' });
      return;
    }
    if (!graphRes.ok) {
      res.status(502).json({ error: `Unable to load OneDrive backups (HTTP ${graphRes.status}).` });
      return;
    }

    const data = (await graphRes.json()) as {
      value?: Array<{
        id: string;
        name: string;
        size?: number;
        lastModifiedDateTime?: string;
        webUrl?: string;
      }>;
    };
    const jsonFiles = (data.value || [])
      .filter((f) => f.name.toLowerCase().endsWith('.json'))
      .sort((a, b) =>
        String(b.lastModifiedDateTime || '').localeCompare(String(a.lastModifiedDateTime || ''))
      );

    res.json({ ok: true, files: jsonFiles });
  } catch {
    res.status(500).json({ error: 'Failed to reach Microsoft OneDrive.' });
  }
});

app.post('/api/cloud/onedrive/upload', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).firebaseUser?.uid || '';
  const accessToken = getValidOneDriveToken(uid);
  if (!accessToken) {
    res.status(401).json({ error: 'Connect Microsoft OneDrive first.' });
    return;
  }

  const rawFilename = String(req.body?.filename || '').trim();
  const content = typeof req.body?.content === 'string' ? req.body.content : '';
  const safeName = rawFilename.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 120);

  if (!safeName || !safeName.toLowerCase().endsWith('.json')) {
    res.status(400).json({ error: 'Backup filename must end with .json.' });
    return;
  }
  if (!content || Buffer.byteLength(content, 'utf8') > 4 * 1024 * 1024) {
    res.status(400).json({ error: 'Backup content must be non-empty and under 4 MB.' });
    return;
  }

  try {
    const uploadUrl = `https://graph.microsoft.com/v1.0/me/drive/root:/SK%20Vet%20Clinic%20Records/${encodeURIComponent(
      safeName
    )}:/content`;

    const graphRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: content,
      signal: AbortSignal.timeout(20000),
    });

    if (graphRes.status === 401) {
      oneDriveTokensByUid.delete(uid);
      res.status(401).json({ error: 'OneDrive session expired. Please reconnect.' });
      return;
    }
    if (!graphRes.ok) {
      res.status(502).json({ error: `OneDrive upload failed (HTTP ${graphRes.status}).` });
      return;
    }

    const uploaded = (await graphRes.json()) as {
      id?: string;
      name?: string;
      size?: number;
      lastModifiedDateTime?: string;
      webUrl?: string;
    };

    res.json({
      ok: true,
      file: uploaded,
    });
  } catch {
    res.status(500).json({ error: 'Failed to upload backup to Microsoft OneDrive.' });
  }
});

app.post('/api/cloud/onedrive/disconnect', requireFirebaseAuth, (req, res) => {
  const uid = (req as AuthenticatedRequest).firebaseUser?.uid || '';
  if (uid) {
    oneDriveTokensByUid.delete(uid);
  }
  res.json({ ok: true });
});

app.get('/api/cloud/onedrive/download/:fileId', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).firebaseUser?.uid || '';
  const accessToken = getValidOneDriveToken(uid);
  if (!accessToken) {
    res.status(401).json({ error: 'OneDrive is not connected.' });
    return;
  }

  const fileId = String(req.params.fileId || '').trim();
  if (!fileId || !/^[a-zA-Z0-9!._-]{4,200}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid OneDrive file ID.' });
    return;
  }

  try {
    const graphRes = await fetch(
      `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(fileId)}/content`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
      }
    );

    if (graphRes.status === 401) {
      oneDriveTokensByUid.delete(uid);
      res.status(401).json({ error: 'OneDrive session expired. Please reconnect.' });
      return;
    }
    if (!graphRes.ok) {
      res.status(502).json({ error: `Unable to download OneDrive backup (HTTP ${graphRes.status}).` });
      return;
    }

    const content = await graphRes.text();
    if (Buffer.byteLength(content, 'utf8') > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'Backup file exceeds the 8 MB recovery limit.' });
      return;
    }

    res.json({ ok: true, content });
  } catch {
    res.status(500).json({ error: 'Failed to download backup from Microsoft OneDrive.' });
  }
});

// =========================================================================
// Public Google Maps Platform Browser Key Provider (never exposes Gemini key)
// =========================================================================
app.get('/api/config/maps', (_req, res) => {
  const raw = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const apiKey = raw && raw !== 'MY_GOOGLE_MAPS_API_KEY' ? raw : '';
  res.json({ apiKey });
});

// =========================================================================
// AI Studio Suite: Chat, Google Search & Maps Grounding, Doc Analyzer,
// Decisions API (gemini-decision-1), and Multimodal Embeddings (gemini-embedding-2)
// =========================================================================

// 1. Multi-turn Gemini Vet Chatbot with optional Google Search / Google Maps Grounding
app.post('/api/ai/chat', aiStudioLimiter, async (req, res) => {
  try {
    const body = req.body as {
      messages?: Array<{ role?: string; text?: string }>;
      model?: string;
      systemInstruction?: string;
      groundingMode?: 'none' | 'googleSearch' | 'googleMaps';
      userLocation?: { latitude?: number; longitude?: number } | null;
    };

    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const cleanedMessages = rawMessages
      .filter((m) => (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
      .slice(-24)
      .map((m) => ({
        role: m.role as 'user' | 'model',
        parts: [{ text: m.text!.trim().slice(0, 8000) }],
      }));

    if (cleanedMessages.length === 0) {
      res.status(400).json({ error: 'Please enter a message to ask the veterinary AI assistant.' });
      return;
    }

    const groundingMode =
      body.groundingMode === 'googleSearch' || body.groundingMode === 'googleMaps'
        ? body.groundingMode
        : 'none';

    const requestedModel =
      body.model === 'gemini-3.5-flash-lite' && groundingMode === 'none'
        ? 'gemini-3.5-flash-lite'
        : 'gemini-4-hydrogen';

    const ai = getGeminiClient();

    const defaultSystem =
      'You are an experienced Veterinary Clinical & Pharmacy Assistant for SK Veterinary Clinic & Pharmacy in India. Give clear, concise, practical veterinary clinical, dosage-reference, nutrition, and pharmacy workflow guidance. Always remind users that final clinical diagnosis and prescriptions must be confirmed by a licensed veterinarian.';

    const config: Record<string, unknown> = {
      systemInstruction: (body.systemInstruction || defaultSystem).trim().slice(0, 2000),
    };

    if (requestedModel === 'gemini-4-hydrogen') {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }

    if (groundingMode === 'googleSearch') {
      config.tools = [{ googleSearch: {} }];
    } else if (groundingMode === 'googleMaps') {
      // Never set responseMimeType or responseSchema when googleMaps tool is active
      config.tools = [{ googleMaps: {} }];
      const lat = Number(body.userLocation?.latitude);
      const lng = Number(body.userLocation?.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        config.toolConfig = {
          retrievalConfig: {
            latLng: { latitude: lat, longitude: lng },
          },
        };
      }
    }

    const response = await ai.models.generateContent({
      model: requestedModel,
      contents: cleanedMessages,
      config,
    });

    const candidate = response.candidates?.[0];
    const groundingChunks = (candidate?.groundingMetadata?.groundingChunks ?? []) as Array<{
      web?: { uri?: string; title?: string };
      maps?: {
        uri?: string;
        title?: string;
        placeId?: string;
        placeAnswerSources?: {
          reviewSnippets?: Array<{ uri?: string; title?: string; text?: string }>;
        };
      };
    }>;

    const webSources = groundingChunks
      .filter((c) => Boolean(c.web?.uri))
      .map((c) => ({
        title: c.web?.title || c.web?.uri || 'Web Source',
        uri: c.web!.uri!,
      }));

    const mapSources = groundingChunks
      .filter((c) => Boolean(c.maps?.uri))
      .map((c) => ({
        title: c.maps?.title || 'Google Maps Place',
        uri: c.maps!.uri!,
        placeId: c.maps?.placeId || '',
        reviewSnippets: (c.maps?.placeAnswerSources?.reviewSnippets ?? [])
          .filter((r) => Boolean(r.uri || r.text))
          .map((r) => ({
            title: r.title || 'Review',
            uri: r.uri || '',
            text: r.text || '',
          })),
      }));

    res.json({
      ok: true,
      modelUsed: requestedModel,
      groundingMode,
      text: response.text ?? '',
      webSources,
      mapSources,
    });
  } catch (err) {
    console.error('AI chat error:', err);
    const formatted = formatGeminiApiError(err, 'Veterinary AI Chat');
    res.status(formatted.httpStatus).json({ error: formatted.error, retryable: formatted.retryable });
  }
});

// 2. Document & File Analyzer (.pdf, .docx, .xlsx, .pptx, images, text)
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function resolveDocumentMimeType(fileName: string, rawMime?: string): string {
  const cleaned = (rawMime || '').trim().toLowerCase().split(';')[0];
  if (cleaned === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_DOC_MIMES.has(cleaned)) return cleaned;
  const ext = path.extname(fileName || '').toLowerCase();
  switch (ext) {
    case '.pdf':
      return 'application/pdf';
    case '.docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case '.xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case '.pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case '.csv':
      return 'text/csv';
    case '.txt':
      return 'text/plain';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    default:
      return cleaned;
  }
}

app.post('/api/ai/analyze-doc', aiStudioLimiter, async (req, res) => {
  try {
    const body = req.body as {
      fileName?: string;
      mimeType?: string;
      data?: string;
      prompt?: string;
      mode?: 'summary' | 'extract' | 'qa';
    };

    const fileName = String(body.fileName || 'document').slice(0, 180);
    const data = String(body.data || '').trim();
    if (!data) {
      res.status(400).json({ error: 'Please upload a document file to analyze.' });
      return;
    }

    const resolvedMime = resolveDocumentMimeType(fileName, body.mimeType);
    if (!ALLOWED_DOC_MIMES.has(resolvedMime)) {
      res.status(400).json({
        error: 'Unsupported document type. Upload PDF, DOCX, XLSX, PPTX, CSV, TXT, or an image.',
      });
      return;
    }

    const defaultPrompts: Record<string, string> = {
      summary:
        'Summarize this document clearly for a veterinary clinic and pharmacy team. Highlight key clinical findings, medicine names, dosages, financials, dates, and action items in structured bullet points.',
      extract:
        'Extract all structured data (tables, drug/product names, quantities, prices, lab values, dates, and contact details) from this document cleanly in markdown sections and tables.',
      qa: 'Analyze this document and answer the user question accurately, citing the specific section or table from the file.',
    };

    const mode = body.mode === 'extract' || body.mode === 'qa' ? body.mode : 'summary';
    const userPrompt = (body.prompt || '').trim() || defaultPrompts[mode];

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: resolvedMime,
                data,
              },
            },
            {
              text: `File name: ${fileName}\nTask: ${userPrompt.slice(0, 4000)}`,
            },
          ],
        },
      ],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    res.json({
      ok: true,
      modelUsed: 'gemini-4-hydrogen',
      mimeType: resolvedMime,
      analysis: response.text ?? '',
    });
  } catch (err) {
    console.error('Document analyzer error:', err);
    const formatted = formatGeminiApiError(err, 'Document Analyzer');
    res.status(formatted.httpStatus).json({ error: formatted.error, retryable: formatted.retryable });
  }
});

// 3. Decisions API (gemini-decision-1) — Calibrated yes/no (noul), routing (choice), & severity (score)
app.post('/api/ai/decide', aiStudioLimiter, async (req, res) => {
  try {
    const body = req.body as {
      caseText?: string;
      preset?: 'vet_triage' | 'rx_check' | 'stock_priority';
    };

    const caseText = String(body.caseText || '').trim().slice(0, 6000);
    if (caseText.length < 8) {
      res.status(400).json({ error: 'Please enter a veterinary case, prescription note, or alert to evaluate.' });
      return;
    }

    const preset =
      body.preset === 'rx_check' || body.preset === 'stock_priority' ? body.preset : 'vet_triage';

    const questionSets = {
      vet_triage: {
        urgent_care: {
          type: 'noul' as const,
          instructions:
            'Does this animal require urgent same-day veterinary examination or emergency stabilization?',
          criteria: {
            true_description: 'Acute distress, high fever, breathing difficulty, bloat, trauma, poisoning, severe dehydration, or non-ambulatory state.',
            false_description: 'Routine wellness, mild chronic issue, vaccination inquiry, or non-urgent follow-up.',
          },
        },
        department: {
          type: 'choice' as const,
          instructions: 'Route this case to the single best SK Veterinary Clinic department.',
          criteria: {
            Emergency_IPD: 'Immediate stabilization, IV fluids, surgery, or obstetric emergency.',
            OPD_Consultation: 'Standard veterinary doctor diagnosis and medicine prescription.',
            Vaccination_Preventive: 'Scheduled vaccine, deworming, or preventive herd care.',
            Pharmacy_Refill: 'Straightforward OTC supplement, pet food, or repeat pharmacy refill.',
            Lab_Diagnostics: 'Primary request is blood smear, CMT mastitis test, fecal exam, or lab screening.',
          },
        },
        severity: {
          type: 'score' as const,
          instructions: 'Rate clinical urgency on a 0 to 4 veterinary triage rubric.',
          criteria: [
            '0 - Routine wellness or informational query',
            '1 - Mild symptoms; can schedule within 2-3 days',
            '2 - Moderate clinical concern; advise same-day OPD visit',
            '3 - High urgency; prioritize veterinarian review immediately',
            '4 - Life-threatening emergency; immediate stabilization required',
          ],
        },
      },
      rx_check: {
        vet_signoff_required: {
          type: 'noul' as const,
          instructions:
            'Does this pharmacy request require licensed veterinarian prescription verification before dispensing?',
          criteria: {
            true_description: 'Involves prescription antibiotics, injectables, steroids, hormones, sedatives, or uncertain dosing.',
            false_description: 'Standard OTC supplements, pet food, grooming supplies, or general accessories.',
          },
        },
        dispense_category: {
          type: 'choice' as const,
          instructions: 'Classify the primary dispensing category for this order.',
          criteria: {
            Prescription_Antibiotic_Injectable: 'Scheduled antibiotics, injectables, or critical clinical drugs.',
            Dewormer_Vaccine: 'Anthelmintics, tick/flea control, or biological vaccines requiring cold-chain.',
            Vitamin_Mineral_Tonic: 'Nutritional supplements, calcium, liver tonics, or electrolytes.',
            Pet_Food_Accessories: 'Commercial pet food, treats, collars, bowls, or grooming items.',
          },
        },
        safety_risk: {
          type: 'score' as const,
          instructions: 'Score potential medication safety or dosing risk from 0 (lowest) to 3 (highest).',
          criteria: [
            '0 - Very low risk (standard accessory or routine food)',
            '1 - Low risk (OTC supplement with clear label)',
            '2 - Moderate risk (species/weight dosing or withdrawal period applies)',
            '3 - High risk (narrow therapeutic index, possible overdose, or contraindication)',
          ],
        },
      },
      stock_priority: {
        immediate_reorder: {
          type: 'noul' as const,
          instructions: 'Should the pharmacy manager trigger an immediate supplier purchase order today?',
          criteria: {
            true_description: 'Stockout or near-stockout of essential clinical/fast-moving items or expired critical batch.',
            false_description: 'Adequate stock on hand or slow-moving item that can wait for regular cycle.',
          },
        },
        action_queue: {
          type: 'choice' as const,
          instructions: 'Select the best inventory management action.',
          criteria: {
            Emergency_Purchase_Order: 'Order immediately from wholesale distributor.',
            Expiry_Clearance_Return: 'Quarantine near-expiry batch and initiate supplier credit return.',
            Seasonal_Stock_Build: 'Increase buffer stock ahead of seasonal demand.',
            Monitor_Only: 'No immediate purchase action required.',
          },
        },
        business_impact: {
          type: 'score' as const,
          instructions: 'Rate operational impact on clinic care and revenue (0 to 3).',
          criteria: [
            '0 - Minimal impact',
            '1 - Minor inconvenience',
            '2 - Notable clinic or sales disruption',
            '3 - Critical patient care or high-revenue stockout risk',
          ],
        },
      },
    };

    const decisionsAi = getDecisionsGeminiClient();
    const response = await decisionsAi.decisions.create({
      model: 'gemini-decision-1',
      input: caseText,
      questions: questionSets[preset],
    });

    res.json({
      ok: true,
      modelUsed: 'gemini-decision-1',
      preset,
      answers: response.answers ?? {},
    });
  } catch (err) {
    console.error('Decisions API error:', err);
    const formatted = formatGeminiApiError(err, 'Smart Triage Decisions');
    res.status(formatted.httpStatus).json({ error: formatted.error, retryable: formatted.retryable });
  }
});

// 4. Smart Search & Match (Multimodal Embeddings with gemini-embedding-2)
function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

const ALLOWED_EMBED_MEDIA_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'application/pdf',
]);

app.post('/api/ai/embed-search', aiStudioLimiter, async (req, res) => {
  try {
    const body = req.body as {
      queryText?: string;
      queryMedia?: { mimeType?: string; data?: string } | null;
      candidates?: Array<{
        id: string;
        title: string;
        subtitle?: string;
        category?: string;
        text: string;
      }>;
    };

    const queryText = String(body.queryText || '').trim().slice(0, 1200);
    const queryMedia = body.queryMedia && body.queryMedia.data ? body.queryMedia : null;

    if (!queryText && !queryMedia) {
      res.status(400).json({ error: 'Provide a search description, image, or audio clip to match.' });
      return;
    }

    const candidates = (Array.isArray(body.candidates) ? body.candidates : [])
      .filter((c) => c && typeof c.id === 'string' && typeof c.text === 'string' && c.text.trim())
      .slice(0, 40);

    if (candidates.length === 0) {
      res.status(400).json({ error: 'No catalog items available to match against.' });
      return;
    }

    const ai = getGeminiClient();

    const queryParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (queryMedia?.data) {
      const cleanedMime = String(queryMedia.mimeType || '').trim().toLowerCase().split(';')[0];
      const mimeType = cleanedMime === 'image/jpg' ? 'image/jpeg' : cleanedMime;
      if (!ALLOWED_EMBED_MEDIA_MIMES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported media format for embedding search. Use JPG, PNG, WEBP, PDF, or audio.' });
        return;
      }
      queryParts.push({ inlineData: { mimeType, data: queryMedia.data } });
    }
    if (queryText) {
      queryParts.push({ text: queryText });
    }

    const queryEmbedRes = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [{ role: 'user', parts: queryParts }],
      config: {
        taskType: 'RETRIEVAL_QUERY',
      },
    });

    const queryVector = queryEmbedRes.embeddings?.[0]?.values ?? [];
    if (queryVector.length === 0) {
      res.status(502).json({ error: 'Embedding model did not return a query vector.' });
      return;
    }

    const candidateEmbedRes = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: candidates.map((c) => c.text.slice(0, 800)),
      config: {
        taskType: 'RETRIEVAL_DOCUMENT',
      },
    });

    const candidateVectors = candidateEmbedRes.embeddings ?? [];
    const ranked = candidates
      .map((item, idx) => {
        const vec = candidateVectors[idx]?.values ?? [];
        const similarity = cosineSimilarity(queryVector, vec);
        return {
          id: item.id,
          title: item.title,
          subtitle: item.subtitle || '',
          category: item.category || '',
          similarity: Number(similarity.toFixed(4)),
          scorePercent: Math.max(0, Math.min(100, Math.round(similarity * 100))),
        };
      })
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 12);

    res.json({
      ok: true,
      modelUsed: 'gemini-embedding-2',
      dimensions: queryVector.length,
      totalEvaluated: candidates.length,
      matches: ranked,
    });
  } catch (err) {
    console.error('Embedding search error:', err);
    const formatted = formatGeminiApiError(err, 'Smart Embedding Search');
    res.status(formatted.httpStatus).json({ error: formatted.error, retryable: formatted.retryable });
  }
});

// Return clean JSON 404 for unmatched API routes instead of SPA HTML
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const hasBuiltDist = fs.existsSync(distIndexPath);
  const isProductionMode =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && hasBuiltDist);

  if (!isProductionMode) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, allowedHosts: true },
      appType: 'spa',
    });

    // Serve a WebSocket-free /@vite/client shim when HMR/WS is disabled so Vite
    // CSS injection & hot-context imports work cleanly without failing WS connections.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const search = url.slice(pathname.length).replace(/#.*$/, '');
  const hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + hash;
}
export function createHotContext(ownerPath) {
  return {
    ownerPath,
    data: {},
    accept() {},
    acceptDeps() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distAssetsPath = path.join(distPath, 'assets');
    if (fs.existsSync(distAssetsPath)) {
      app.use(
        '/assets',
        express.static(distAssetsPath, {
          maxAge: '1y',
          immutable: true,
        })
      );
    }

    app.use(
      express.static(distPath, {
        index: false,
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (base === 'index.html' || base === 'sw.js' || base === 'manifest.webmanifest') {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );

    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndexPath);
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  const ALLOWED_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir', 'Aoede']);
  const ALLOWED_TRANSLATE_LANGS = new Set(['te', 'hi', 'en', 'ta', 'kn', 'ml', 'mr', 'es', 'fr']);

  function sendWsJson(ws: WsSocket, payload: Record<string, unknown>) {
    if (ws.readyState === WsSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  wss.on('connection', async (clientWs: WsSocket, req: http.IncomingMessage) => {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const isTranslate = parsedUrl.pathname === '/ws/live-translate';
    const rawVoice = parsedUrl.searchParams.get('voice') || (isTranslate ? 'Kore' : 'Zephyr');
    const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : isTranslate ? 'Kore' : 'Zephyr';

    type LiveSessionHandle = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;
    let liveSession: LiveSessionHandle | null = null;
    let isClosed = false;

    const cleanup = () => {
      if (isClosed) return;
      isClosed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    try {
      const liveAi = getLiveGeminiClient();
      const model = isTranslate ? 'gemini-4-live-translate' : 'gemini-4-live';

      const liveConfig: Record<string, unknown> = {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      };

      if (isTranslate) {
        const rawTarget = (parsedUrl.searchParams.get('targetLang') || 'te').toLowerCase();
        const targetLanguageCode = ALLOWED_TRANSLATE_LANGS.has(rawTarget) ? rawTarget : 'te';
        // CRITICAL: Never pass tools or thinkingConfig to gemini-4-live-translate
        liveConfig.translationConfig = {
          targetLanguageCode,
          echoTargetLanguage: false,
        };
      } else {
        const rawLang = parsedUrl.searchParams.get('lang') === 'te' ? 'te' : 'en';
        const rawThinking = (parsedUrl.searchParams.get('thinkingLevel') || 'MINIMAL').toUpperCase();
        const thinkingMap: Record<string, ThinkingLevel> = {
          MINIMAL: ThinkingLevel.MINIMAL,
          LOW: ThinkingLevel.LOW,
          MEDIUM: ThinkingLevel.MEDIUM,
        };
        liveConfig.thinkingConfig = {
          thinkingLevel: thinkingMap[rawThinking] ?? ThinkingLevel.MINIMAL,
        };
        liveConfig.systemInstruction =
          rawLang === 'te'
            ? 'You are a helpful, friendly veterinary clinic voice assistant for SK Veterinary Clinic & Pharmacy. Speak naturally and concisely in Telugu (or English if spoken to in English). Give practical animal health guidance and remind pet owners or farmers to confirm prescriptions with the clinic doctor.'
            : 'You are a helpful, friendly veterinary clinic voice assistant for SK Veterinary Clinic & Pharmacy. Speak naturally and concisely. Give practical animal health, vaccination, and pharmacy guidance, and remind callers to confirm final prescriptions with the clinic veterinarian.';
      }

      liveSession = await liveAi.live.connect({
        model,
        config: liveConfig,
        callbacks: {
          onopen() {
            sendWsJson(clientWs, { type: 'ready', model, voiceName });
          },
          onmessage(message) {
            if (isClosed) return;
            const sc = message.serverContent;
            if (!sc) return;
            if (sc.interrupted) {
              sendWsJson(clientWs, { type: 'interrupted' });
            }
            if (sc.inputTranscription?.text) {
              sendWsJson(clientWs, { type: 'inputTranscript', text: sc.inputTranscription.text });
            }
            if (sc.outputTranscription?.text) {
              sendWsJson(clientWs, { type: 'outputTranscript', text: sc.outputTranscription.text });
            }
            const parts = sc.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data && (!part.inlineData.mimeType || part.inlineData.mimeType.startsWith('audio/'))) {
                sendWsJson(clientWs, { type: 'audio', data: part.inlineData.data });
              }
            }
            if (sc.turnComplete) {
              sendWsJson(clientWs, { type: 'turnComplete' });
            }
          },
          onerror(errEvent) {
            console.error('Gemini Live error:', errEvent);
            sendWsJson(clientWs, {
              type: 'error',
              message: 'Live audio session encountered an error. Please reconnect.',
            });
          },
          onclose() {
            sendWsJson(clientWs, { type: 'closed' });
            if (clientWs.readyState === WsSocket.OPEN) {
              clientWs.close();
            }
          },
        },
      });

      clientWs.on('message', (raw) => {
        if (!liveSession || isClosed) return;
        try {
          const msg = JSON.parse(raw.toString()) as {
            type?: string;
            data?: string;
            text?: string;
          };
          if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
            liveSession.sendRealtimeInput({
              audio: {
                data: msg.data,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
            liveSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: msg.text.trim().slice(0, 2000) }] }],
              turnComplete: true,
            });
          }
        } catch {
          // Ignore malformed client frames
        }
      });
    } catch (err) {
      console.error('Failed to establish Gemini Live session:', err);
      const formatted = formatGeminiApiError(err, isTranslate ? 'Live Speech Translation' : 'Live Voice Assistant');
      sendWsJson(clientWs, { type: 'error', message: formatted.error });
      clientWs.close();
    }
  });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const parsed = new URL(req.url || '/', 'http://localhost');
      if (parsed.pathname === '/ws/live-voice' || parsed.pathname === '/ws/live-translate') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
        return;
      }
    } catch {
      // Fall through
    }
    socket.destroy();
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `SK Veterinary Clinic & Pharmacy server listening on http://0.0.0.0:${PORT} (${isProductionMode ? 'production' : 'development'})`
    );
  });
}

startServer();
