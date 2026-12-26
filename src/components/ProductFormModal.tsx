import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  MEDICINE_TYPES,
  Product,
  PRODUCT_CATEGORIES,
  ProductCategory,
} from '../types';
import { saveProductWithOptionalBatch } from '../services/shopService';
import { generateEan13Barcode } from '../utils/barcodeLabelPdf';

interface ProductFormModalProps {
  open: boolean;
  editingProduct?: Product | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

export function ProductFormModal({
  open,
  editingProduct = null,
  onClose,
  onSaved,
}: ProductFormModalProps) {
  const { shop, operator, products } = useShop();

  const [pName, setPName] = useState('');
  const [pCategory, setPCategory] = useState<ProductCategory>('cattle_buffalo');
  const [pMedType, setPMedType] = useState(MEDICINE_TYPES[0]);
  const [pMfr, setPMfr] = useState('');
  const [pHsn, setPHsn] = useState('30049099');
  const [pPack, setPPack] = useState('');
  const [pUnit, setPUnit] = useState('Bottle');
  const [pMrp, setPMrp] = useState('');
  const [pPurchaseRate, setPPurchaseRate] = useState('');
  const [pSellingPrice, setPSellingPrice] = useState('');
  const [pGst, setPGst] = useState('12');
  const [pBarcode, setPBarcode] = useState('');
  const [pMinStock, setPMinStock] = useState('10');
  const [pInitBatch, setPInitBatch] = useState('');
  const [pInitExpiry, setPInitExpiry] = useState('2027-12-31');
  const [pInitQty, setPInitQty] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editingProduct) {
      setPName(editingProduct.name);
      setPCategory(editingProduct.category);
      setPMedType(editingProduct.medicineType);
      setPMfr(editingProduct.manufacturer);
      setPHsn(editingProduct.hsnCode);
      setPPack(editingProduct.packSize);
      setPUnit(editingProduct.unit);
      setPMrp(String(editingProduct.mrp));
      setPPurchaseRate(String(editingProduct.purchaseRate));
      setPSellingPrice(String(editingProduct.sellingPrice));
      setPGst(String(editingProduct.gstPercent));
      setPBarcode(editingProduct.barcode || '');
      setPMinStock(String(editingProduct.minStockLevel));
      setPInitBatch('');
      setPInitExpiry('2027-12-31');
      setPInitQty('0');
    } else {
      setPName('');
      setPCategory('cattle_buffalo');
      setPMedType(MEDICINE_TYPES[0]);
      setPMfr('');
      setPHsn('30049099');
      setPPack('');
      setPUnit('Bottle');
      setPMrp('');
      setPPurchaseRate('');
      setPSellingPrice('');
      setPGst('12');
      setPBarcode('');
      setPMinStock('10');
      setPInitBatch(`B${Date.now().toString().slice(-5)}`);
      setPInitExpiry('2027-12-31');
      setPInitQty('0');
    }
  }, [open, editingProduct]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator) return;
    setBusy(true);
    setError('');
    try {
      await saveProductWithOptionalBatch(shop, operator, {
        id: editingProduct?.id,
        name: pName,
        category: pCategory,
        medicineType: pMedType,
        manufacturer: pMfr,
        hsnCode: pHsn,
        packSize: pPack,
        unit: pUnit,
        mrp: Number(pMrp) || 0,
        purchaseRate: Number(pPurchaseRate) || 0,
        sellingPrice: Number(pSellingPrice) || Number(pMrp) || 0,
        gstPercent: Number(pGst) || 0,
        barcode: pBarcode,
        minStockLevel: Number(pMinStock) || 0,
        initialBatchNumber: pInitBatch,
        initialExpiryDate: pInitExpiry,
        initialStockQty: Number(pInitQty) || 0,
      });
      onSaved?.(editingProduct ? 'Product updated.' : 'Product created.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 space-y-4 my-auto"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="font-display text-lg font-bold text-slate-900">
            {editingProduct ? 'Edit Product' : 'New Product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product modal"
            className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Product Name *
            </label>
            <input
              type="text"
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Category *</label>
            <select
              value={pCategory}
              onChange={(e) => setPCategory(e.target.value as ProductCategory)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.en}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Product Type *</label>
            <select
              value={pMedType}
              onChange={(e) => setPMedType(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {MEDICINE_TYPES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Brand / Manufacturer
            </label>
            <input
              type="text"
              value={pMfr}
              onChange={(e) => setPMfr(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">HSN Code</label>
            <input
              type="text"
              value={pHsn}
              onChange={(e) => setPHsn(e.target.value)}
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Pack Size</label>
            <input
              type="text"
              value={pPack}
              onChange={(e) => setPPack(e.target.value)}
              placeholder="100ml Vial / 1kg Pack"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
            <input
              type="text"
              required
              value={pUnit}
              onChange={(e) => setPUnit(e.target.value)}
              placeholder="Bottle / Strip / Pack"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">MRP (₹) *</label>
            <input
              type="number"
              step="0.01"
              required
              value={pMrp}
              onChange={(e) => setPMrp(e.target.value)}
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Purchase Rate (₹) *
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={pPurchaseRate}
              onChange={(e) => setPPurchaseRate(e.target.value)}
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Selling Price (₹) *
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={pSellingPrice}
              onChange={(e) => setPSellingPrice(e.target.value)}
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">GST %</label>
            <select
              value={pGst}
              onChange={(e) => setPGst(e.target.value)}
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg bg-white"
            >
              <option value="0">0%</option>
              <option value="5">5%</option>
              <option value="12">12%</option>
              <option value="18">18%</option>
              <option value="28">28%</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Barcode</label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={pBarcode}
                onChange={(e) => setPBarcode(e.target.value)}
                placeholder="EAN-13 / Code128"
                className="flex-1 min-w-0 px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() =>
                  setPBarcode(
                    generateEan13Barcode(
                      new Set(products.map((pr) => (pr.barcode || '').trim()).filter(Boolean))
                    )
                  )
                }
                title="Auto-generate valid clinic EAN-13 barcode"
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                Auto
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Minimum Stock Level
            </label>
            <input
              type="number"
              min={0}
              value={pMinStock}
              onChange={(e) => setPMinStock(e.target.value)}
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>

          {!editingProduct && (
            <>
              <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-800">
                  Opening Stock Batch (Optional)
                </p>
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Batch Number</label>
                <input
                  type="text"
                  value={pInitBatch}
                  onChange={(e) => setPInitBatch(e.target.value)}
                  className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Expiry Date</label>
                  <input
                    type="date"
                    value={pInitExpiry}
                    onChange={(e) => setPInitExpiry(e.target.value)}
                    className="w-full px-2 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Opening Qty</label>
                  <input
                    type="number"
                    min={0}
                    value={pInitQty}
                    onChange={(e) => setPInitQty(e.target.value)}
                    className="w-full px-2 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            {busy ? 'Saving...' : 'Save Product'}
          </button>
        </div>
      </form>
    </div>
  );
}
