import { Shop, VetConsultation } from '../types';
import { formatCurrency } from './calculations';
import { extractClinicalCaseSheet } from '../data/vetClinicalPresets';

/**
 * Normalizes a phone number for wa.me links.
 * Strips non-digits and prepends '91' for standard 10-digit Indian mobile numbers.
 */
export function normalizeWhatsAppPhone(mobile?: string): string {
  const digits = (mobile || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/**
 * Builds a clickable, zero-login live two-way WebRTC video/audio call join link
 * inside this app so both 1-on-1 farmers and WhatsApp Group participants can tap
 * and join live audio/video directly with the clinic doctor.
 */
export function buildLiveVetCallJoinUrl(params: {
  roomCode: string;
  channel: 'video' | 'audio' | 'in_clinic';
  shopName: string;
  doctorName: string;
  consultationCode?: string;
}): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : '';
  const mode = params.channel === 'audio' ? 'audio' : 'video';
  const safeRoom = params.roomCode.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64) || 'SKV-LIVE';
  const qs = new URLSearchParams({
    vetCall: safeRoom,
    mode,
    clinic: params.shopName.slice(0, 80),
    doctor: params.doctorName.slice(0, 60),
  });
  if (params.consultationCode) {
    qs.set('code', params.consultationCode.slice(0, 40));
  }
  return `${origin}/?${qs.toString()}`;
}

/**
 * Builds a wa.me link to invite either a direct customer chat (`target: 'direct'`)
 * or ANY WhatsApp Group (`target: 'group'`, which omits the phone number so WhatsApp
 * opens its Group & Contact Picker). Always embeds the clickable Live Call Link
 * (or a custom WhatsApp Call Link / Google Meet URL if supplied).
 */
export function buildWhatsAppConsultationInviteUrl(params: {
  consultation: Pick<
    VetConsultation,
    | 'consultationCode'
    | 'channel'
    | 'customerName'
    | 'customerMobile'
    | 'animalCategory'
    | 'animalDetails'
    | 'doctorName'
    | 'scheduledDate'
    | 'scheduledTime'
    | 'roomCode'
  >;
  shop: Pick<Shop, 'shopName' | 'mobile'>;
  meetingLink?: string;
  target?: 'direct' | 'group';
}): string {
  const { consultation, shop, meetingLink, target = 'direct' } = params;
  const isVideo = consultation.channel === 'video';
  const waPhone = target === 'group' ? '' : normalizeWhatsAppPhone(consultation.customerMobile);
  const roomCode = consultation.roomCode || (isVideo ? 'SKV-VID-LIVE' : 'SKV-AUD-LIVE');
  const trimmedCustomLink = (meetingLink || '').trim();
  const liveJoinUrl =
    /^https?:\/\//i.test(trimmedCustomLink)
      ? trimmedCustomLink
      : buildLiveVetCallJoinUrl({
          roomCode,
          channel: isVideo ? 'video' : 'audio',
          shopName: shop.shopName,
          doctorName: consultation.doctorName,
          consultationCode: consultation.consultationCode,
        });

  const lines = [
    `*${shop.shopName} — Live ${isVideo ? 'Video' : 'Audio'} Vet Consultation*`,
    target === 'group'
      ? `Doctor ${consultation.doctorName} has started a live ${isVideo ? 'Video' : 'Audio'} consultation room.`
      : `Hello ${consultation.customerName}, your ${isVideo ? 'Video' : 'Audio'} consultation with ${consultation.doctorName} is live now.`,
    '',
    `Consultation: ${consultation.consultationCode}`,
    `Patient: ${consultation.animalCategory}${consultation.animalDetails ? ` (${consultation.animalDetails})` : ''}`,
    `Room ID: ${roomCode}`,
    `Tap to Join Live ${isVideo ? 'Video' : 'Audio'} Call:`,
    liveJoinUrl,
    '',
    'No login needed — tap the link above and allow Mic/Camera (open in Chrome/Safari if prompted).',
    shop.mobile ? `Clinic Helpline: ${shop.mobile}` : '',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();

  const encoded = encodeURIComponent(lines);
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

/**
 * Builds a wa.me link carrying the completed Veterinary Clinical Case Sheet & Prescription summary.
 */
export function buildWhatsAppPrescriptionUrl(
  consultation: VetConsultation,
  shop: Pick<Shop, 'shopName' | 'mobile'>,
  overrides?: {
    vitals?: string;
    followUpDate?: string;
    paymentStatus?: 'paid' | 'pending';
    paymentMode?: 'Cash' | 'UPI' | 'Credit';
    caseSheet?: ReturnType<typeof extractClinicalCaseSheet>;
    target?: 'direct' | 'group';
  }
): string {
  const waPhone =
    overrides?.target === 'group' ? '' : normalizeWhatsAppPhone(consultation.customerMobile);
  const cs = overrides?.caseSheet || extractClinicalCaseSheet(consultation);
  const vitals = overrides?.vitals !== undefined ? overrides.vitals : consultation.vitals;
  const followUpDate =
    overrides?.followUpDate !== undefined ? overrides.followUpDate : consultation.followUpDate;
  const paymentStatus = overrides?.paymentStatus || consultation.paymentStatus;
  const paymentMode = overrides?.paymentMode || consultation.paymentMode;

  const lines = [
    `*${shop.shopName}* — Veterinary Clinical Case Sheet & Rx`,
    `Consultation: ${consultation.consultationCode} (${consultation.scheduledDate} ${consultation.scheduledTime})`,
    `Owner: ${consultation.customerName}`,
    `Animal: ${consultation.animalCategory}${consultation.animalDetails ? ` (${consultation.animalDetails})` : ''}`,
    `Doctor: ${consultation.doctorName}`,
    vitals ? `Vitals: ${vitals}` : '',
    cs.clinicalHistory ? `1. History: ${cs.clinicalHistory}` : '',
    cs.clinicalFindings ? `2. Clinical Findings: ${cs.clinicalFindings}` : '',
    cs.confirmatoryDiagnosis ? `3. Differential Diagnosis: ${cs.confirmatoryDiagnosis}` : '',
    cs.tentativeDiagnosis ? `4. Tentative Diagnosis: ${cs.tentativeDiagnosis}` : '',
    cs.sampleCollection ? `5. Samples: ${cs.sampleCollection}` : '',
    cs.treatment ? `6. Treatment (Rx):\n${cs.treatment}` : '',
    cs.prognosis ? `7. Prognosis: ${cs.prognosis}` : '',
    cs.preventiveMeasures ? `8. Owner Advice: ${cs.preventiveMeasures}` : '',
    followUpDate ? `Follow-up Date: ${followUpDate}` : '',
    `Fee: ${formatCurrency(consultation.consultationFee)} (${paymentStatus.toUpperCase()} · ${paymentMode})`,
  ]
    .filter(Boolean)
    .join('\n');

  const encoded = encodeURIComponent(lines);
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
