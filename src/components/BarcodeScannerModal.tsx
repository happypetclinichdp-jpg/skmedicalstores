import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Keyboard,
  Link2,
  Minus,
  PackageSearch,
  Plus,
  RefreshCw,
  Repeat,
  ScanLine,
  Search,
  ShoppingCart,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { InventoryBatch, Language, Product } from '../types';
import { daysUntilExpiry, formatCurrency, formatDateShort, isBatchExpired } from '../utils/calculations';
import { PackagingLookupResult, resolvePackagingScan } from '../utils/barcodeParser';

export interface ScanResolveResult {
  ok: boolean;
  code: string;
  message: string;
  batch?: InventoryBatch;
  qtyAdded?: number;
}

interface SessionScanEntry {
  id: string;
  productName: string;
  batch: InventoryBatch;
  qtyAdded: number;
  unitPrice: number;
  time: string;
}

interface Props {
  open: boolean;
  inline?: boolean;
  lang: Language;
  products: Product[];
  batches: InventoryBatch[];
  cartQtyByBatchId: Record<string, number>;
  canLinkBarcode?: boolean;
  onClose: () => void;
  onAddBatch: (batch: InventoryBatch, qty: number, rawCode?: string) => ScanResolveResult;
  onLinkBarcodeToProduct?: (product: Product, barcode: string) => Promise<void>;
  onSearchInPos?: (query: string) => void;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
}

interface CameraOption {
  id: string;
  label: string;
}

const SUPPORTED_FORMATS: Html5QrcodeSupportedFormats[] = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
];

export function playScanBeep(success: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = success ? 'sine' : 'triangle';
    osc.frequency.value = success ? 1046 : 330;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (success ? 0.12 : 0.2));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.13 : 0.21));
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore audio context errors on restricted devices
  }
}

export function BarcodeScannerModal({
  open,
  inline = false,
  lang,
  products,
  batches,
  cartQtyByBatchId,
  canLinkBarcode = false,
  onClose,
  onAddBatch,
  onLinkBarcodeToProduct,
  onSearchInPos,
  primaryActionLabel,
  onPrimaryAction,
}: Props) {
  const scannerRegionId = 'sk-vet-billing-scanner-region';
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const productsRef = useRef(products);
  const batchesRef = useRef(batches);
  const onAddBatchRef = useRef(onAddBatch);
  const onCloseRef = useRef(onClose);
  const inlineRef = useRef(inline);
  const scanModeRef = useRef<'instant' | 'lookup'>('instant');
  const continuousRef = useRef(true);
  const soundEnabledRef = useRef(true);
  const lastDecodedRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const isStartingRef = useRef(false);

  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [status, setStatus] = useState<'idle' | 'starting' | 'scanning' | 'error'>('idle');
  const [cameraError, setCameraError] = useState('');
  const [scanMode, setScanMode] = useState<'instant' | 'lookup'>('instant');
  const [continuousMode, setContinuousMode] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const [lastResult, setLastResult] = useState<ScanResolveResult | null>(null);
  const [lookupResult, setLookupResult] = useState<PackagingLookupResult | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [lookupQty, setLookupQty] = useState<number>(1);
  const [sessionEntries, setSessionEntries] = useState<SessionScanEntry[]>([]);
  const [scanCount, setScanCount] = useState(0);
  const [manualCode, setManualCode] = useState('');

  // Quick-link state when an unknown barcode is scanned
  const [linkSearch, setLinkSearch] = useState('');
  const [linkingProductId, setLinkingProductId] = useState<string | null>(null);

  useEffect(() => {
    productsRef.current = products;
  }, [products]);

  useEffect(() => {
    batchesRef.current = batches;
  }, [batches]);

  useEffect(() => {
    onAddBatchRef.current = onAddBatch;
  }, [onAddBatch]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    inlineRef.current = inline;
  }, [inline]);

  useEffect(() => {
    scanModeRef.current = scanMode;
  }, [scanMode]);

  useEffect(() => {
    continuousRef.current = continuousMode;
  }, [continuousMode]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const stopScanner = useCallback(async () => {
    const inst = scannerRef.current;
    if (!inst) return;
    try {
      if (inst.isScanning) {
        await inst.stop();
      }
    } catch {
      // Ignore stop errors if stream was already closed
    }
    try {
      inst.clear();
    } catch {
      // Ignore clear errors
    }
    scannerRef.current = null;
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  const recordSessionEntry = useCallback((batch: InventoryBatch, qtyAdded: number) => {
    const time = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setSessionEntries((prev) => [
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        productName: batch.productName,
        batch,
        qtyAdded,
        unitPrice: batch.sellingPrice || batch.mrp,
        time,
      },
      ...prev.slice(0, 5),
    ]);
    setScanCount((c) => c + qtyAdded);
  }, []);

  const handleDecoded = useCallback(
    (decodedText: string) => {
      const trimmed = decodedText.trim();
      if (!trimmed) return;

      const now = Date.now();
      if (
        lastDecodedRef.current.text === trimmed &&
        now - lastDecodedRef.current.time < 1700
      ) {
        return;
      }
      lastDecodedRef.current = { text: trimmed, time: now };

      const lookup = resolvePackagingScan(trimmed, productsRef.current, batchesRef.current);
      setLookupResult(lookup);
      setLinkSearch('');

      if (!lookup.product && !lookup.recommendedBatch) {
        const msg =
          lang === 'te'
            ? `"${lookup.parsed.code}" కు సరిపోయే మందు లేదా బ్యాచ్ కనుగొనబడలేదు.`
            : `No catalog product or batch matched "${lookup.parsed.code}".`;
        setLastResult({ ok: false, code: lookup.parsed.code, message: msg });
        setSelectedBatchId('');
        if (soundEnabledRef.current) playScanBeep(false);
        return;
      }

      if (lookup.expiredOnly) {
        const prodName = lookup.product?.name || lookup.recommendedBatch?.productName || lookup.parsed.code;
        const msg =
          lang === 'te'
            ? `నిరోధించబడింది: "${prodName}" గడువు ముగిసిన బ్యాచ్‌లు మాత్రమే ఉన్నాయి.`
            : `Blocked: "${prodName}" only has expired batches in stock.`;
        setLastResult({ ok: false, code: lookup.parsed.code, message: msg });
        setSelectedBatchId('');
        if (soundEnabledRef.current) playScanBeep(false);
        return;
      }

      if (lookup.outOfStock || !lookup.recommendedBatch) {
        const prodName = lookup.product?.name || lookup.parsed.code;
        const msg =
          lang === 'te'
            ? `స్టాక్ లేదు: "${prodName}" అందుబాటులో యూనిట్లు లేవు.`
            : `Out of stock: "${prodName}" has 0 units available.`;
        setLastResult({ ok: false, code: lookup.parsed.code, message: msg });
        setSelectedBatchId('');
        if (soundEnabledRef.current) playScanBeep(false);
        return;
      }

      const targetBatch = lookup.recommendedBatch;
      if (isBatchExpired(targetBatch.expiryDate)) {
        const msg = `Blocked: "${targetBatch.productName}" (Batch ${targetBatch.batchNumber}) expired on ${formatDateShort(
          targetBatch.expiryDate
        )}.`;
        setLastResult({ ok: false, code: lookup.parsed.code, message: msg });
        setSelectedBatchId(lookup.availableBatches[0]?.id || '');
        if (soundEnabledRef.current) playScanBeep(false);
        return;
      }

      setSelectedBatchId(targetBatch.id);
      setLookupQty(1);

      if (scanModeRef.current === 'lookup') {
        setLastResult({
          ok: true,
          code: lookup.parsed.code,
          message:
            lang === 'te'
              ? `కనుగొనబడింది: ${targetBatch.productName} [${targetBatch.batchNumber}] — దిగువ బిల్లుకు జోడించండి`
              : `Found ${targetBatch.productName} [${targetBatch.batchNumber}] — review & tap Add to Bill`,
          batch: targetBatch,
        });
        if (soundEnabledRef.current) playScanBeep(true);
        return;
      }

      // Instant Add mode
      const result = onAddBatchRef.current(targetBatch, 1, lookup.parsed.code);
      setLastResult(result);
      if (soundEnabledRef.current) playScanBeep(result.ok);

      if (result.ok) {
        recordSessionEntry(targetBatch, result.qtyAdded || 1);
        if (!inlineRef.current && !continuousRef.current) {
          void stopScanner().then(() => onCloseRef.current());
        }
      }
    },
    [lang, recordSessionEntry, stopScanner]
  );

  const startScanner = useCallback(
    async (preferredCameraId?: string) => {
      if (isStartingRef.current) return;
      isStartingRef.current = true;
      setStatus('starting');
      setCameraError('');
      setTorchSupported(false);
      setTorchOn(false);

      try {
        await stopScanner();

        const container = document.getElementById(scannerRegionId);
        if (!container) {
          isStartingRef.current = false;
          return;
        }

        const instance = new Html5Qrcode(scannerRegionId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
          useBarCodeDetectorIfSupported: true,
        });
        scannerRef.current = instance;

        let cameraArg: string | { facingMode: string } = { facingMode: 'environment' };

        if (preferredCameraId) {
          cameraArg = preferredCameraId;
        } else {
          try {
            const devices = await Html5Qrcode.getCameras();
            if (devices && devices.length > 0) {
              setCameras(devices);
              const rearCam = devices.find((d) =>
                /back|rear|environment/i.test(d.label || '')
              );
              const chosen = rearCam || devices[0];
              setSelectedCameraId(chosen.id);
              cameraArg = chosen.id;
            }
          } catch {
            // Fall back to facingMode: environment when labels are hidden before permission
          }
        }

        await instance.start(
          cameraArg,
          {
            fps: 12,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const boxW = Math.min(Math.floor(viewfinderWidth * 0.82), 340);
              const boxH = Math.min(Math.floor(viewfinderHeight * 0.56), 210);
              return { width: Math.max(180, boxW), height: Math.max(120, boxH) };
            },
            aspectRatio: 1.5,
          },
          (decodedText) => {
            handleDecoded(decodedText);
          },
          () => {
            // Normal per-frame decode miss — ignore silently
          }
        );

        // Check flashlight/torch support on active video track
        try {
          const caps = instance.getRunningTrackCapabilities() as
            | (MediaTrackCapabilities & { torch?: boolean })
            | undefined;
          if (caps && Boolean(caps.torch)) {
            setTorchSupported(true);
          }
        } catch {
          // Torch capability check not supported on this browser
        }

        // Refresh camera list once permission has been granted
        if (!preferredCameraId) {
          try {
            const devices = await Html5Qrcode.getCameras();
            if (devices && devices.length > 0) {
              setCameras(devices);
            }
          } catch {
            // Ignore
          }
        }

        setStatus('scanning');
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err);
        if (/NotAllowedError|Permission denied/i.test(rawMsg)) {
          setCameraError(
            lang === 'te'
              ? 'కెమెరా అనుమతి నిరాకరించబడింది. బ్రౌజర్ సెట్టింగ్‌లలో కెమెరాను అనుమతించి మళ్ళీ ప్రయత్నించండి లేదా లేబుల్ ఫోటో అప్‌లోడ్ చేయండి.'
              : 'Camera permission was denied. Allow camera access in your browser settings and retry, or upload a packaging photo below.'
          );
        } else if (/NotFoundError|Requested device not found|no camera/i.test(rawMsg)) {
          setCameraError(
            lang === 'te'
              ? 'ఈ పరికరంలో కెమెరా కనుగొనబడలేదు. మీరు లేబుల్ ఫోటో అప్‌లోడ్ చేయవచ్చు లేదా కోడ్‌ను నేరుగా నమోదు చేయవచ్చు.'
              : 'No camera was detected on this device. Upload a packaging photo or scan with a USB/manual barcode entry below.'
          );
        } else {
          setCameraError(
            lang === 'te'
              ? `కెమెరాను ప్రారంభించలేకపోయాము: ${rawMsg}`
              : `Unable to start camera scanner: ${rawMsg}`
          );
        }
        setStatus('error');
      } finally {
        isStartingRef.current = false;
      }
    },
    [handleDecoded, lang, stopScanner]
  );

  useEffect(() => {
    if (!open) {
      void stopScanner();
      setStatus('idle');
      setLastResult(null);
      setLookupResult(null);
      setSelectedBatchId('');
      setLookupQty(1);
      setSessionEntries([]);
      setScanCount(0);
      setCameraError('');
      setManualCode('');
      setLinkSearch('');
      setLinkingProductId(null);
      lastDecodedRef.current = { text: '', time: 0 };
      return;
    }

    const timer = window.setTimeout(() => {
      void startScanner();
    }, 60);

    const onKeyDown = (e: KeyboardEvent) => {
      if (!inlineRef.current && e.key === 'Escape') {
        void stopScanner().then(() => onCloseRef.current());
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      void stopScanner();
    };
  }, [open, startScanner, stopScanner]);

  const handleToggleTorch = async () => {
    const inst = scannerRef.current;
    if (!inst || !torchSupported) return;
    const next = !torchOn;
    try {
      await inst.applyVideoConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleSwitchCamera = async (nextCameraId: string) => {
    setSelectedCameraId(nextCameraId);
    await startScanner(nextCameraId);
  };

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      await stopScanner();
      const tempScanner = new Html5Qrcode(scannerRegionId, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      scannerRef.current = tempScanner;
      const decoded = await tempScanner.scanFile(file, false);
      tempScanner.clear();
      scannerRef.current = null;
      lastDecodedRef.current = { text: '', time: 0 };
      handleDecoded(decoded);
      if (continuousRef.current && status !== 'error') {
        void startScanner(selectedCameraId || undefined);
      }
    } catch {
      setLastResult({
        ok: false,
        code: file.name,
        message:
          lang === 'te'
            ? 'ఆ ఫోటోలో స్పష్టమైన QR లేదా బార్‌కోడ్ కనుగొనబడలేదు.'
            : 'No readable QR code or barcode was found in that image.',
      });
      if (soundEnabledRef.current) playScanBeep(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    lastDecodedRef.current = { text: '', time: 0 };
    handleDecoded(code);
    setManualCode('');
  };

  const activeLookupBatch = useMemo(() => {
    if (!lookupResult) return null;
    if (selectedBatchId) {
      const found = lookupResult.availableBatches.find((b) => b.id === selectedBatchId);
      if (found) return found;
    }
    return lookupResult.availableBatches[0] || lookupResult.recommendedBatch;
  }, [lookupResult, selectedBatchId]);

  const handleConfirmAddLookup = () => {
    if (!activeLookupBatch) return;
    const res = onAddBatch(activeLookupBatch, lookupQty, lookupResult?.parsed.code);
    setLastResult(res);
    if (soundEnabled) playScanBeep(res.ok);
    if (res.ok) {
      recordSessionEntry(activeLookupBatch, res.qtyAdded || lookupQty);
      setLookupQty(1);
      if (!inline && !continuousMode) {
        void stopScanner().then(onClose);
      }
    }
  };

  // Candidate products to link an unknown scanned packaging barcode to (Admin only)
  const linkCandidateProducts = useMemo(() => {
    if (!canLinkBarcode || !lookupResult || lookupResult.product) return [];
    const q = linkSearch.trim().toLowerCase();
    const inStockProdIds = new Set(
      batches.filter((b) => b.quantity > 0 && !isBatchExpired(b.expiryDate)).map((b) => b.productId)
    );
    const list = products.filter((p) => {
      if (!q) return inStockProdIds.has(p.id);
      return (
        p.name.toLowerCase().includes(q) ||
        p.manufacturer.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
    return list.slice(0, 5);
  }, [canLinkBarcode, lookupResult, linkSearch, products, batches]);

  const handleLinkAndAdd = async (product: Product) => {
    if (!onLinkBarcodeToProduct || !lookupResult) return;
    const barcodeToSave = lookupResult.parsed.gtin13 || lookupResult.parsed.code;
    setLinkingProductId(product.id);
    try {
      await onLinkBarcodeToProduct(product, barcodeToSave);
      const validBatch = batches
        .filter((b) => b.productId === product.id && b.quantity > 0 && !isBatchExpired(b.expiryDate))
        .sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'))[0];

      if (validBatch) {
        const res = onAddBatch(validBatch, 1, barcodeToSave);
        setLastResult({
          ok: res.ok,
          code: barcodeToSave,
          message: res.ok
            ? `Linked barcode & added ${validBatch.productName} [${validBatch.batchNumber}]`
            : res.message,
          batch: validBatch,
        });
        if (res.ok) {
          recordSessionEntry(validBatch, 1);
          setLookupResult({
            parsed: lookupResult.parsed,
            matchedBy: 'barcode',
            product: { ...product, barcode: barcodeToSave },
            recommendedBatch: validBatch,
            availableBatches: batches.filter(
              (b) => b.productId === product.id && b.quantity > 0 && !isBatchExpired(b.expiryDate)
            ),
            expiredOnly: false,
            outOfStock: false,
          });
          setSelectedBatchId(validBatch.id);
          if (soundEnabled) playScanBeep(true);
        }
      } else {
        setLastResult({
          ok: true,
          code: barcodeToSave,
          message: `Linked barcode ${barcodeToSave} to "${product.name}" (currently out of stock).`,
        });
      }
    } catch (err) {
      setLastResult({
        ok: false,
        code: barcodeToSave,
        message: err instanceof Error ? err.message : 'Failed to save barcode to product.',
      });
      if (soundEnabled) playScanBeep(false);
    } finally {
      setLinkingProductId(null);
    }
  };

  if (!open) return null;

  const currentInCartQty = activeLookupBatch ? cartQtyByBatchId[activeLookupBatch.id] || 0 : 0;
  const maxRemainingForBatch = activeLookupBatch
    ? Math.max(0, activeLookupBatch.quantity - currentInCartQty)
    : 0;
  const batchDaysLeft = activeLookupBatch ? daysUntilExpiry(activeLookupBatch.expiryDate) : 999;

  const scannerControlsBar = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div
        role="tablist"
        aria-label="Scanner workflow mode"
        className="inline-flex p-1 bg-slate-100 rounded-lg gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={scanMode === 'instant'}
          onClick={() => setScanMode('instant')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            scanMode === 'instant'
              ? 'bg-white text-teal-800 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
          {lang === 'te' ? 'తక్షణ జోడింపు' : 'Instant Add'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={scanMode === 'lookup'}
          onClick={() => setScanMode('lookup')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            scanMode === 'lookup'
              ? 'bg-white text-indigo-800 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <PackageSearch className="w-3.5 h-3.5 shrink-0" />
          {lang === 'te' ? 'వివరాలు చూసి జోడించు' : 'Lookup & Confirm'}
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        {torchSupported && status === 'scanning' && (
          <button
            type="button"
            onClick={() => void handleToggleTorch()}
            aria-pressed={torchOn}
            title={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              torchOn
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {torchOn ? (
              <Flashlight className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <FlashlightOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{torchOn ? 'Light On' : 'Light'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setSoundEnabled((s) => !s)}
          aria-pressed={soundEnabled}
          title={soundEnabled ? 'Mute scan beep' : 'Enable scan beep'}
          className="p-1.5 text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg cursor-pointer shrink-0"
        >
          {soundEnabled ? (
            <Volume2 className="w-4 h-4 text-teal-700" />
          ) : (
            <VolumeX className="w-4 h-4 text-slate-500" />
          )}
        </button>
      </div>
    </div>
  );

  const cameraViewport = (
    <div className="relative bg-slate-950 rounded-xl overflow-hidden min-h-[240px] flex items-center justify-center border border-slate-800">
      <div id={scannerRegionId} className="w-full" />

      {status === 'starting' && (
        <div className="absolute inset-0 bg-slate-950/85 flex flex-col items-center justify-center gap-2 text-slate-200 text-xs">
          <Camera className="w-6 h-6 text-teal-400" />
          <span>{lang === 'te' ? 'కెమెరా ప్రారంభమవుతోంది...' : 'Starting camera...'}</span>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 bg-slate-950/95 p-6 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-10 h-10 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <p className="text-xs text-slate-200 max-w-sm leading-relaxed">{cameraError}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void startScanner(selectedCameraId || undefined)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-600 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {lang === 'te' ? 'మళ్ళీ ప్రయత్నించండి' : 'Retry Camera'}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <ImageUp className="w-3.5 h-3.5" />
              {lang === 'te' ? 'ఫోటో నుండి స్కాన్' : 'Scan Label Photo'}
            </button>
          </div>
        </div>
      )}

      {status === 'scanning' && (
        <div className="pointer-events-none absolute top-2.5 left-2.5 px-2.5 py-1 rounded-md bg-slate-900/80 text-[11px] font-medium text-teal-200 border border-teal-500/30">
          {lang === 'te' ? 'కెమెరా సిద్ధం · QR / GS1 / EAN' : 'Live Camera · QR / GS1 / EAN / Code128'}
        </div>
      )}

      {scanCount > 0 && (
        <div className="pointer-events-none absolute top-2.5 right-2.5 px-2.5 py-1 rounded-md bg-teal-700 text-[11px] font-mono-num tabular-nums font-bold text-white">
          +{scanCount} added
        </div>
      )}
    </div>
  );

  const scannerActionRow = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setContinuousMode((v) => !v)}
          aria-pressed={continuousMode}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            continuousMode
              ? 'bg-teal-50 text-teal-800 border-teal-300'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Repeat className="w-3.5 h-3.5 shrink-0" />
          {continuousMode
            ? lang === 'te'
              ? 'నిరంతర స్కాన్: ఆన్'
              : 'Continuous Scan: ON'
            : lang === 'te'
            ? 'ఒకే స్కాన్'
            : 'Single Scan'}
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ImageUp className="w-3.5 h-3.5 shrink-0" />
          {lang === 'te' ? 'ఫోటో స్కాన్' : 'From Photo'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleScanImageFile}
          className="hidden"
        />
      </div>

      {cameras.length > 1 && (
        <select
          value={selectedCameraId}
          onChange={(e) => void handleSwitchCamera(e.target.value)}
          aria-label="Select camera"
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg max-w-[190px] truncate"
        >
          {cameras.map((cam, idx) => (
            <option key={cam.id} value={cam.id}>
              {cam.label || `Camera ${idx + 1}`}
            </option>
          ))}
        </select>
      )}
    </div>
  );

  const manualEntryForm = (
    <form onSubmit={handleManualSubmit} className="flex items-center gap-2 pt-2 border-t border-slate-100">
      <div className="relative flex-1">
        <Keyboard className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          placeholder={
            lang === 'te'
              ? 'లేదా QR / GS1 / బార్‌కోడ్ / బ్యాచ్ నంబర్ టైప్ చేయండి...'
              : 'Or scan with USB reader / type QR, GTIN, barcode, or batch #...'
          }
          className="w-full pl-8 pr-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 bg-white"
        />
      </div>
      <button
        type="submit"
        className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
      >
        {scanMode === 'lookup'
          ? lang === 'te'
            ? 'వెతుకు'
            : 'Lookup'
          : lang === 'te'
          ? 'జోడించు'
          : 'Add'}
      </button>
    </form>
  );

  const feedbackAndResults = (
    <>
      {/* Live Scan Result Feedback Banner */}
      {lastResult && (
        <div
          role="status"
          className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-start gap-2 ${
            lastResult.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {lastResult.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{lastResult.message}</p>
            <p className="font-mono-num text-[11px] opacity-80 truncate">
              Decoded: {lastResult.code}
              {lookupResult?.parsed.batchHint ? ` · Batch Hint: ${lookupResult.parsed.batchHint}` : ''}
              {lookupResult?.parsed.formatHint && lookupResult.parsed.formatHint !== 'plain'
                ? ` · Format: ${lookupResult.parsed.formatHint.toUpperCase()}`
                : ''}
            </p>
          </div>
        </div>
      )}

      {/* Product Packaging Lookup Card (shown when a valid product batch is found) */}
      {lookupResult && activeLookupBatch && !lookupResult.expiredOnly && !lookupResult.outOfStock && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">
                {activeLookupBatch.productName}
              </p>
              <p className="text-xs text-slate-500">
                {lookupResult.product?.manufacturer || 'Catalog Item'}
                {lookupResult.product?.packSize ? ` · ${lookupResult.product.packSize}` : ''}
                {lookupResult.product?.barcode ? (
                  <span className="font-mono-num"> · Code: {lookupResult.product.barcode}</span>
                ) : null}
              </p>
            </div>
            <div className="text-right font-mono-num tabular-nums shrink-0">
              <p className="text-sm font-bold text-teal-800">
                {formatCurrency(activeLookupBatch.sellingPrice || activeLookupBatch.mrp)}
              </p>
              <p className="text-[11px] text-slate-500">
                MRP {formatCurrency(activeLookupBatch.mrp)} · GST {activeLookupBatch.gstPercent}%
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-slate-200/80">
            <div className="flex flex-wrap items-center gap-2">
              {lookupResult.availableBatches.length > 1 ? (
                <select
                  value={activeLookupBatch.id}
                  onChange={(e) => {
                    setSelectedBatchId(e.target.value);
                    setLookupQty(1);
                  }}
                  aria-label="Select inventory batch"
                  className="px-2 py-1 text-xs font-mono-num bg-white border border-slate-300 rounded-md"
                >
                  {lookupResult.availableBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      Batch {b.batchNumber} · Exp {b.expiryDate.slice(0, 7)} (Qty {b.quantity})
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-mono-num text-slate-700">
                  Batch <span className="font-semibold">{activeLookupBatch.batchNumber}</span> · Exp{' '}
                  {activeLookupBatch.expiryDate.slice(0, 7)}
                </span>
              )}

              <span className="text-slate-500 font-mono-num tabular-nums">
                Stock: <strong className="text-slate-800">{activeLookupBatch.quantity}</strong>
                {currentInCartQty > 0 ? ` (${currentInCartQty} in bill)` : ''}
              </span>
              {batchDaysLeft <= 90 && (
                <span className="text-amber-700 font-semibold font-mono-num">
                  · {batchDaysLeft}d left
                </span>
              )}
            </div>

            {/* Quantity Stepper + Add to Bill Action */}
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center bg-white border border-slate-300 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setLookupQty((q) => Math.max(1, q - 1))}
                  className="px-2 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, maxRemainingForBatch)}
                  value={lookupQty}
                  onChange={(e) =>
                    setLookupQty(
                      Math.min(
                        Math.max(1, maxRemainingForBatch),
                        Math.max(1, Number(e.target.value) || 1)
                      )
                    )
                  }
                  aria-label="Quantity to add"
                  className="w-11 text-center text-xs font-mono-num tabular-nums font-semibold text-slate-900 py-1 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setLookupQty((q) => Math.min(Math.max(1, maxRemainingForBatch), q + 1))
                  }
                  className="px-2 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              <button
                type="button"
                disabled={maxRemainingForBatch <= 0}
                onClick={handleConfirmAddLookup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-45 rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                {scanMode === 'instant' ? 'Add More' : 'Add to Bill'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unknown Barcode Recovery: Quick-Link to Product (Admin) or Search in POS */}
      {lookupResult && !lookupResult.product && !lookupResult.recommendedBatch && (
        <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-amber-950">
              {canLinkBarcode && onLinkBarcodeToProduct
                ? 'Packaging code not in catalog yet — link it to a product for instant future scans:'
                : 'Packaging code not found in catalog.'}
            </p>
            {onSearchInPos && (
              <button
                type="button"
                onClick={() => {
                  const q = lookupResult.parsed.code;
                  void stopScanner().then(() => {
                    onSearchInPos(q);
                    if (!inline) onClose();
                  });
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline cursor-pointer whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5" />
                Search in Inventory
              </button>
            )}
          </div>

          {canLinkBarcode && onLinkBarcodeToProduct && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={linkSearch}
                  onChange={(e) => setLinkSearch(e.target.value)}
                  placeholder="Find product in catalog to bind this barcode..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/25"
                />
              </div>
              <div className="divide-y divide-amber-100 bg-white border border-amber-200/80 rounded-lg max-h-36 overflow-y-auto">
                {linkCandidateProducts.length === 0 ? (
                  <p className="p-2.5 text-xs text-slate-500 text-center">
                    No matching catalog products found.
                  </p>
                ) : (
                  linkCandidateProducts.map((prod) => (
                    <div
                      key={prod.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{prod.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {prod.manufacturer || 'Veterinary'} · Stock: {prod.totalStock}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={linkingProductId === prod.id}
                        onClick={() => void handleLinkAndAdd(prod)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <Link2 className="w-3 h-3 shrink-0" />
                        {linkingProductId === prod.id ? 'Linking...' : 'Link & Add'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Session Scan Log */}
      {sessionEntries.length > 0 && (
        <div className="pt-2 border-t border-slate-100 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-semibold text-slate-700">Added in this scan session</span>
            <span className="font-mono-num tabular-nums">{scanCount} units total</span>
          </div>
          <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-lg bg-white">
            {sessionEntries.map((entry) => (
              <div
                key={entry.id}
                className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-slate-900 truncate block">
                    {entry.productName}
                  </span>
                  <span className="text-[11px] font-mono-num text-slate-500">
                    {entry.batch.batchNumber} · +{entry.qtyAdded} · {formatCurrency(entry.unitPrice)}
                  </span>
                </div>
                <span className="text-[11px] font-mono-num tabular-nums text-slate-500 shrink-0">
                  {entry.time}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );

  if (inline) {
    return (
      <div className="bg-white grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        {/* Left: Live Scanner Viewport & Controls */}
        <div className="lg:col-span-7 p-4 sm:p-5 space-y-3.5">
          {scannerControlsBar}
          {cameraViewport}
          {scannerActionRow}
          {manualEntryForm}
        </div>

        {/* Right: Scanned Lookup, Session Queue & Billing Handoff */}
        <div className="lg:col-span-5 p-4 sm:p-5 bg-slate-50/50 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <ScanLine className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                {lang === 'te' ? 'స్కాన్ ఫలితం & క్యూ' : 'Scan Lookup & Sale Queue'}
              </h3>
              <span className="text-[11px] text-slate-500">
                {lang === 'te' ? 'FEFO ఆటో ఎంపిక' : 'FEFO Auto-Select'}
              </span>
            </div>

            {!lastResult && !lookupResult && sessionEntries.length === 0 ? (
              <div className="p-6 text-center bg-white border border-dashed border-slate-300 rounded-xl space-y-2">
                <ScanLine className="w-6 h-6 text-teal-700 mx-auto" />
                <p className="text-xs font-semibold text-slate-800">
                  {lang === 'te'
                    ? 'బార్‌కోడ్ లేదా QR స్కాన్ చేయండి'
                    : 'Ready to scan medicine & pet store packs'}
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed max-w-xs mx-auto">
                  {lang === 'te'
                    ? 'కెమెరా, USB స్కానర్ లేదా లేబుల్ ఫోటోతో స్కాన్ చేసిన వెంటనే FEFO బ్యాచ్ ఎంపిక అవుతుంది.'
                    : 'Scan with camera, USB barcode reader, or upload a label photo. Valid FEFO batches are queued for billing.'}
                </p>
              </div>
            ) : (
              feedbackAndResults
            )}
          </div>

          <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {lang === 'te'
                ? 'గడువు ముగిసిన బ్యాచ్‌లు బ్లాక్ చేయబడతాయి'
                : 'Expired batches automatically blocked'}
            </span>
            {primaryActionLabel && onPrimaryAction && (
              <button
                type="button"
                onClick={() => void stopScanner().then(onPrimaryAction)}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer whitespace-nowrap shadow-xs"
              >
                {primaryActionLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'te' ? 'QR / బార్‌కోడ్ కెమెరా స్కానర్' : 'QR and Barcode Camera Scanner'}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden shadow-xl my-auto">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <ScanLine className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900 truncate">
                {lang === 'te' ? 'QR / బార్‌కోడ్ ప్యాకేజింగ్ స్కానర్' : 'QR & Barcode Packaging Scanner'}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {lang === 'te'
                  ? 'మందు ప్యాకేజింగ్ QR, GS1, EAN-13, Code128 స్కాన్ చేసి బిల్లుకు జోడించండి'
                  : 'Scan medicine & pet product packaging QR, GS1 DataMatrix, EAN-13, or Code128'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void stopScanner().then(onClose)}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
            aria-label="Close scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Bar */}
        <div className="px-4 pt-3.5 pb-1">{scannerControlsBar}</div>

        {/* Camera Viewfinder & Lookup Area */}
        <div className="p-4 pt-2.5 space-y-3.5">
          {cameraViewport}
          {feedbackAndResults}
          {scannerActionRow}
          {manualEntryForm}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-[11px] text-slate-500">
            {lang === 'te'
              ? 'FEFO బ్యాచ్ స్వయంచాలకంగా ఎంపిక · గడువు ముగిసినవి బ్లాక్ చేయబడతాయి'
              : 'FEFO batch selected automatically · Expired batches blocked'}
          </span>
          <div className="flex items-center gap-2 ml-auto shrink-0">
            {primaryActionLabel && onPrimaryAction && (
              <button
                type="button"
                onClick={() => void stopScanner().then(onPrimaryAction)}
                className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer whitespace-nowrap shadow-xs"
              >
                {primaryActionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => void stopScanner().then(onClose)}
              className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {lang === 'te' ? 'పూర్తయింది' : 'Done'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
