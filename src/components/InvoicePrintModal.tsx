import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Flag,
  MessageCircle,
  MessageSquarePlus,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { Customer, InventoryBatch, Product, SalesInvoice, Shop } from '../types';
import { formatCurrency, formatDateShort } from '../utils/calculations';
import { buildWhatsAppInvoiceText, downloadSalesInvoicePDF } from '../utils/exportUtils';
import { createSalesReturn } from '../services/shopService';
import { useShop } from '../context/ShopContext';
import { QuickFeedbackForm, SatisfactionBadge } from './FeedbackModule';

const DEFAULT_LOGO_PATH = '/src/assets/images/sk_vet_logo_1795198075347.jpg';

interface Props {
  invoice: SalesInvoice;
  shop: Shop;
  products: Product[];
  batches: InventoryBatch[];
  customers: Customer[];
  initialFormat?: 'a4' | 'thermal';
  autoPrint?: boolean;
  onClose: () => void;
}

export function InvoicePrintModal({
  invoice,
  shop,
  products,
  batches,
  customers,
  initialFormat = 'a4',
  autoPrint = false,
  onClose,
}: Props) {
  const { operator, isAdmin, lang, customerFeedback } = useShop();
  const [format, setFormat] = useState<'a4' | 'thermal'>(initialFormat);
  const [copyType, setCopyType] = useState<'CUSTOMER COPY' | 'SHOP COPY'>('CUSTOMER COPY');
  const [copiedWa, setCopiedWa] = useState(false);
  const autoPrintedInvoiceRef = useRef<string | null>(null);

  useEffect(() => {
    setFormat(initialFormat);
  }, [invoice.id, initialFormat]);

  useEffect(() => {
    if (!autoPrint) return;
    const printKey = `${invoice.id}:${initialFormat}`;
    if (autoPrintedInvoiceRef.current === printKey) return;
    autoPrintedInvoiceRef.current = printKey;
    const timer = window.setTimeout(() => {
      window.print();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [autoPrint, invoice.id, initialFormat]);

  // Post-sale interaction feedback state
  const linkedCustomer = useMemo(
    () => (invoice.customerId ? customers.find((c) => c.id === invoice.customerId) || null : null),
    [customers, invoice.customerId]
  );
  const existingFeedback = useMemo(
    () => customerFeedback.filter((f) => f.saleId === invoice.id),
    [customerFeedback, invoice.id]
  );
  const [showFeedbackPanel, setShowFeedbackPanel] = useState(() => Boolean(invoice.customerId));

  // Sales return state
  const [showReturnPanel, setShowReturnPanel] = useState(false);
  const [returnReason, setReturnReason] = useState('Customer returned unopened medicine');
  const [returnQtys, setReturnQtys] = useState<Record<number, number>>({});
  const [returnBusy, setReturnBusy] = useState(false);
  const [returnError, setReturnError] = useState('');
  const [returnSuccess, setReturnSuccess] = useState('');

  const waText = buildWhatsAppInvoiceText(invoice, shop);
  const cleanPhone = (invoice.customerMobile || '').replace(/\D/g, '');
  const waHref = `https://wa.me/${cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone}?text=${encodeURIComponent(
    waText
  )}`;

  const handleCopyWhatsApp = async () => {
    try {
      await navigator.clipboard.writeText(waText);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = waText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedWa(true);
        setTimeout(() => setCopiedWa(false), 2000);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const canReturn =
    invoice.status !== 'returned' &&
    (isAdmin || operator?.permissions.canProcessReturns);

  const handleProcessReturn = async () => {
    if (!operator) return;
    setReturnError('');
    setReturnBusy(true);
    try {
      const cust = customers.find((c) => c.id === invoice.customerId);
      const cn = await createSalesReturn({
        shop,
        operator,
        sale: invoice,
        reason: returnReason,
        returnQuantities: returnQtys,
        batches,
        products,
        customer: cust,
      });
      setReturnSuccess(`Credit Note ${cn.creditNoteNumber} issued for ${formatCurrency(cn.totalRefund)}. Batch stock restored.`);
      setShowReturnPanel(false);
    } catch (err) {
      setReturnError(err instanceof Error ? err.message : 'Return failed.');
    } finally {
      setReturnBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Toolbar (no-print) */}
        <div className="no-print px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 bg-white border border-slate-200 rounded-lg">
              <button
                onClick={() => setFormat('a4')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  format === 'a4' ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A4 Tax Invoice
              </button>
              <button
                onClick={() => setFormat('thermal')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  format === 'thermal' ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                80mm Thermal
              </button>
            </div>

            <div className="inline-flex p-1 bg-white border border-slate-200 rounded-lg">
              <button
                onClick={() => setCopyType('CUSTOMER COPY')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  copyType === 'CUSTOMER COPY' ? 'bg-sky-600 text-white' : 'text-slate-600'
                }`}
              >
                Customer Copy
              </button>
              <button
                onClick={() => setCopyType('SHOP COPY')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  copyType === 'SHOP COPY' ? 'bg-sky-600 text-white' : 'text-slate-600'
                }`}
              >
                Shop Copy
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              onClick={() => downloadSalesInvoicePDF(invoice, shop, copyType)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
            <button
              onClick={handleCopyWhatsApp}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              title="Copy bill summary text"
            >
              {copiedWa ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            {linkedCustomer && (
              <button
                type="button"
                onClick={() => setShowFeedbackPanel((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border whitespace-nowrap cursor-pointer ${
                  showFeedbackPanel
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'text-sky-800 bg-sky-50 hover:bg-sky-100 border-sky-200'
                }`}
              >
                <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
                {lang === 'te' ? 'ఫీడ్‌బ్యాక్' : 'Feedback'}
                {existingFeedback.length > 0 && ` (${existingFeedback.length})`}
              </button>
            )}
            {canReturn && (
              <button
                onClick={() => setShowReturnPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Return / Credit Note
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 cursor-pointer"
              aria-label="Close invoice preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Post-Sale Staff Feedback Panel (no-print) */}
        {showFeedbackPanel && linkedCustomer && operator && (
          <div className="no-print mx-5 mt-4 space-y-2">
            {existingFeedback.length > 0 && (
              <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-950">
                    {lang === 'te'
                      ? 'ఈ బిల్లు కోసం నమోదు చేసిన ఫీడ్‌బ్యాక్:'
                      : 'Logged Feedback for this Interaction:'}
                  </span>
                  <span className="text-[11px] text-emerald-700">
                    {lang === 'te' ? 'కస్టమర్ ప్రొఫైల్‌లో కనిపిస్తుంది' : 'Visible on customer profile'}
                  </span>
                </div>
                {existingFeedback.map((fb) => (
                  <div key={fb.id} className="flex flex-wrap items-center gap-2 text-slate-800">
                    <SatisfactionBadge level={fb.satisfaction} lang={lang} compact />
                    {fb.followUpNeeded && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-md">
                        <Flag className="w-2.5 h-2.5" />
                        {lang === 'te' ? 'ఫాలో-అప్' : 'Follow-up'}
                      </span>
                    )}
                    {fb.note && <span>{fb.note}</span>}
                    <span className="text-[11px] text-slate-500">— {fb.loggedByName}</span>
                  </div>
                ))}
              </div>
            )}

            <QuickFeedbackForm
              shop={shop}
              operator={operator}
              customerId={linkedCustomer.id}
              customerName={linkedCustomer.name}
              saleId={invoice.id}
              invoiceNumber={invoice.invoiceNumber}
              lang={lang}
              compact
            />
          </div>
        )}

        {/* Return / Credit Note Inline Form */}
        {returnSuccess && (
          <div className="no-print mx-5 mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
            {returnSuccess}
          </div>
        )}
        {showReturnPanel && (
          <div className="no-print mx-5 mt-4 p-4 rounded-xl bg-red-50/70 border border-red-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-red-900">Issue Sales Return &amp; Credit Note</h3>
              <button onClick={() => setShowReturnPanel(false)} className="text-xs text-red-700 underline cursor-pointer">
                Cancel
              </button>
            </div>
            {returnError && <p className="text-xs text-red-700 font-medium">{returnError}</p>}
            <div className="overflow-x-auto bg-white rounded-lg border border-red-100">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="text-left px-3 py-2">Medicine</th>
                    <th className="text-left px-3 py-2">Batch</th>
                    <th className="text-right px-3 py-2">Sold Qty</th>
                    <th className="text-right px-3 py-2">Return Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoice.items.map((item, idx) => (
                    <tr key={`${item.batchId}-${idx}`}>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.productName}</td>
                      <td className="px-3 py-2 font-mono-num text-slate-600">{item.batchNumber}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{item.qty}</td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={item.qty}
                          value={returnQtys[idx] ?? 0}
                          onChange={(e) =>
                            setReturnQtys({ ...returnQtys, [idx]: Math.min(item.qty, Math.max(0, Number(e.target.value) || 0)) })
                          }
                          className="w-20 px-2 py-1 text-right font-mono-num border border-slate-300 rounded"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <input
                type="text"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Reason for return..."
                className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <button
                onClick={handleProcessReturn}
                disabled={returnBusy}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {returnBusy ? 'Processing...' : 'Confirm Return & Restore Stock'}
              </button>
            </div>
          </div>
        )}

        {/* Printable Invoice Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-100/80 flex justify-center">
          <div
            id="printable-invoice"
            className={`bg-white border border-slate-200 text-slate-900 ${
              format === 'thermal'
                ? 'thermal-80mm w-[310px] p-4 text-[11px] leading-snug'
                : 'w-full max-w-[780px] p-8 text-xs'
            }`}
          >
            {format === 'a4' ? (
              // ==================== A4 TAX INVOICE ====================
              <div>
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-emerald-200">
                  <div className="flex items-start gap-3">
                    <img
                      src={shop.logoUrl || DEFAULT_LOGO_PATH}
                      alt={shop.shopName}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-lg object-cover border border-emerald-200"
                    />
                    <div>
                      <h2 className="font-display text-xl font-bold text-emerald-800">{shop.shopName}</h2>
                      <p className="text-slate-600 mt-0.5 max-w-sm">{shop.address}</p>
                      <p className="text-slate-600 mt-0.5">
                        Mobile: <span className="font-mono-num">{shop.mobile}</span>
                        {shop.gstin && (
                          <>
                            {' · '}GSTIN: <span className="font-mono-num font-semibold">{shop.gstin}</span>
                          </>
                        )}
                      </p>
                      {shop.pharmacyLicense && (
                        <p className="text-slate-500">Drug License / Reg: {shop.pharmacyLicense}</p>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-sm font-bold text-slate-900">TAX INVOICE</p>
                    <p className="text-[11px] font-semibold text-blue-700">{copyType}</p>
                    <p className="mt-2 font-mono-num font-semibold text-slate-900">{invoice.invoiceNumber}</p>
                    <p className="text-slate-600">Date: {formatDateShort(invoice.invoiceDate)}</p>
                    <p className="text-slate-500">Staff: {invoice.createdByName}</p>
                  </div>
                </div>

                {/* Customer Info Row */}
                <div className="py-3 border-b border-slate-100 flex flex-wrap justify-between gap-4">
                  <div>
                    <span className="text-slate-500">Billed To: </span>
                    <span className="font-semibold text-slate-900">{invoice.customerName}</span>
                    {invoice.customerMobile && (
                      <span className="text-slate-600"> · Ph: {invoice.customerMobile}</span>
                    )}
                    {invoice.customerVillage && (
                      <span className="text-slate-600"> · {invoice.customerVillage}</span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500">Payment Mode: </span>
                    <span className="font-semibold text-emerald-800">{invoice.paymentMode}</span>
                  </div>
                </div>

                {/* Itemized Table */}
                <table className="w-full mt-4 border-collapse">
                  <thead>
                    <tr className="bg-emerald-50 text-emerald-950 border-y border-emerald-200 text-[11px]">
                      <th className="py-2 px-2 text-left">#</th>
                      <th className="py-2 px-2 text-left">Medicine / Item</th>
                      <th className="py-2 px-2 text-left">HSN</th>
                      <th className="py-2 px-2 text-left">Batch / Exp</th>
                      <th className="py-2 px-2 text-right">Qty</th>
                      <th className="py-2 px-2 text-right">MRP</th>
                      <th className="py-2 px-2 text-right">Rate</th>
                      <th className="py-2 px-2 text-right">Disc%</th>
                      <th className="py-2 px-2 text-right">Taxable</th>
                      <th className="py-2 px-2 text-right">GST%</th>
                      <th className="py-2 px-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoice.items.map((item, idx) => (
                      <tr key={`${item.batchId}-${idx}`}>
                        <td className="py-2 px-2 font-mono-num text-slate-500">{idx + 1}</td>
                        <td className="py-2 px-2 font-medium text-slate-900">{item.productName}</td>
                        <td className="py-2 px-2 font-mono-num text-slate-600">{item.hsnCode || '-'}</td>
                        <td className="py-2 px-2 font-mono-num text-slate-600">
                          {item.batchNumber} · {item.expiryDate.slice(0, 7)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num">
                          {item.qty}
                          {item.freeQty > 0 ? `+${item.freeQty}F` : ''}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num">{item.mrp.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right font-mono-num">{item.sellingPrice.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right font-mono-num">{item.itemDiscountPercent}%</td>
                        <td className="py-2 px-2 text-right font-mono-num">{item.taxableValue.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right font-mono-num">{item.gstPercent}%</td>
                        <td className="py-2 px-2 text-right font-mono-num font-semibold">
                          {item.totalAmount.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals Footer */}
                <div className="mt-6 pt-4 border-t border-slate-200 grid grid-cols-2 gap-6">
                  <div className="space-y-1.5 text-slate-600">
                    <p className="font-semibold text-slate-900">Payment Summary</p>
                    {invoice.paymentMode === 'Split' && (
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono-num text-slate-700">
                        {invoice.cashAmount > 0 && <span>Cash: {formatCurrency(invoice.cashAmount)}</span>}
                        {invoice.upiAmount > 0 && <span>UPI: {formatCurrency(invoice.upiAmount)}</span>}
                        {invoice.creditAmount > 0 && (
                          <span className="text-rose-700 font-semibold">
                            Credit: {formatCurrency(invoice.creditAmount)}
                          </span>
                        )}
                      </div>
                    )}
                    <p>
                      Amount Received:{' '}
                      <span className="font-mono-num font-semibold text-emerald-700">
                        {formatCurrency(invoice.amountReceived)}
                      </span>
                    </p>
                    <p>
                      Balance Due:{' '}
                      <span
                        className={`font-mono-num font-semibold ${
                          invoice.balanceDue > 0 ? 'text-red-700' : 'text-slate-700'
                        }`}
                      >
                        {formatCurrency(invoice.balanceDue)}
                      </span>
                    </p>
                    {invoice.returnedAmount > 0 && (
                      <p className="text-red-700 font-medium">
                        Returned / Credit Note: {formatCurrency(invoice.returnedAmount)}
                      </p>
                    )}
                    <p className="pt-4 text-[11px] text-slate-400">
                      Note: Store veterinary medicines in a cool, dry place. Goods once opened cannot be returned.
                    </p>
                  </div>

                  <div className="space-y-1.5 font-mono-num text-right">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span>{formatCurrency(invoice.subtotal)}</span>
                    </div>
                    {invoice.itemDiscountsTotal > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Item Discounts</span>
                        <span>-{formatCurrency(invoice.itemDiscountsTotal)}</span>
                      </div>
                    )}
                    {invoice.billDiscountAmount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Bill Discount ({invoice.billDiscountPercent}%)</span>
                        <span>-{formatCurrency(invoice.billDiscountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-700">
                      <span>Taxable Amount</span>
                      <span>{formatCurrency(invoice.taxableTotal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>CGST</span>
                      <span>{formatCurrency(invoice.totalCgst)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>SGST</span>
                      <span>{formatCurrency(invoice.totalSgst)}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Round Off</span>
                      <span>
                        {invoice.roundOff >= 0 ? '+' : ''}
                        {invoice.roundOff.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-emerald-200 text-base font-bold text-emerald-800">
                      <span>Grand Total</span>
                      <span>{formatCurrency(invoice.grandTotal)}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              // ==================== 80MM THERMAL RECEIPT ====================
              <div className="font-mono-num">
                <div className="text-center border-b border-dashed border-slate-400 pb-2">
                  <p className="font-bold text-sm">{shop.shopName}</p>
                  <p className="text-[10px] text-slate-700">{shop.address}</p>
                  <p className="text-[10px]">Ph: {shop.mobile}</p>
                  {shop.gstin && <p className="text-[10px]">GSTIN: {shop.gstin}</p>}
                  <p className="text-[10px] font-bold mt-1">{copyType}</p>
                </div>

                <div className="py-2 border-b border-dashed border-slate-400 text-[10px] space-y-0.5">
                  <div className="flex justify-between">
                    <span>Inv: {invoice.invoiceNumber}</span>
                    <span>{formatDateShort(invoice.invoiceDate)}</span>
                  </div>
                  <div>Cust: {invoice.customerName}</div>
                  {invoice.customerMobile && <div>Mob: {invoice.customerMobile}</div>}
                  <div>By: {invoice.createdByName}</div>
                </div>

                <div className="py-2 border-b border-dashed border-slate-400 space-y-1.5">
                  <div className="flex justify-between font-bold text-[10px]">
                    <span>Item / Batch</span>
                    <span>Amt</span>
                  </div>
                  {invoice.items.map((item, idx) => (
                    <div key={`${item.batchId}-${idx}`} className="text-[10px]">
                      <div className="font-semibold truncate">{item.productName}</div>
                      <div className="flex justify-between text-slate-700">
                        <span>
                          {item.batchNumber} · {item.qty}x{item.sellingPrice.toFixed(2)} ({item.gstPercent}%)
                        </span>
                        <span>{item.totalAmount.toFixed(2)}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="py-2 border-b border-dashed border-slate-400 text-[10px] space-y-0.5">
                  <div className="flex justify-between">
                    <span>Taxable</span>
                    <span>{invoice.taxableTotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>CGST + SGST</span>
                    <span>{(invoice.totalCgst + invoice.totalSgst).toFixed(2)}</span>
                  </div>
                  {invoice.billDiscountAmount > 0 && (
                    <div className="flex justify-between">
                      <span>Bill Disc ({invoice.billDiscountPercent}%)</span>
                      <span>-{invoice.billDiscountAmount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-xs pt-1">
                    <span>TOTAL</span>
                    <span>{formatCurrency(invoice.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Paid ({invoice.paymentMode})</span>
                    <span>{formatCurrency(invoice.amountReceived)}</span>
                  </div>
                  {invoice.paymentMode === 'Split' && (
                    <div className="text-[9.5px] text-slate-600 space-y-0.5 pl-2">
                      {invoice.cashAmount > 0 && (
                        <div className="flex justify-between">
                          <span>Cash</span>
                          <span>{formatCurrency(invoice.cashAmount)}</span>
                        </div>
                      )}
                      {invoice.upiAmount > 0 && (
                        <div className="flex justify-between">
                          <span>UPI</span>
                          <span>{formatCurrency(invoice.upiAmount)}</span>
                        </div>
                      )}
                      {invoice.creditAmount > 0 && (
                        <div className="flex justify-between">
                          <span>Credit</span>
                          <span>{formatCurrency(invoice.creditAmount)}</span>
                        </div>
                      )}
                    </div>
                  )}
                  {invoice.balanceDue > 0 && (
                    <div className="flex justify-between font-bold">
                      <span>Balance Due</span>
                      <span>{formatCurrency(invoice.balanceDue)}</span>
                    </div>
                  )}
                </div>

                <p className="text-center text-[10px] pt-2 text-slate-600">
                  Thank you! Wishing healthy livestock &amp; pets.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
