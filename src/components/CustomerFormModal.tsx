import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { useGoogleContactsSync } from '../hooks/useGoogleContactsSync';
import { ANIMAL_CATEGORIES, Customer } from '../types';
import { saveCustomer } from '../services/shopService';
import { enqueueCustomerForGoogleContactsSync } from '../services/googleContactsSyncService';
import {
  ANIMAL_SEX_OPTIONS,
  AlteredStatus,
  formatAnimalDetails,
  getAlteredLabel,
  parseAnimalDetails,
} from '../utils/animalDetails';

interface Props {
  open: boolean;
  editingCustomer?: Customer | null;
  initialName?: string;
  initialMobile?: string;
  onClose: () => void;
  onSaved: (customer: Customer, message: string) => void;
}

export function CustomerFormModal({
  open,
  editingCustomer = null,
  initialName = '',
  initialMobile = '',
  onClose,
  onSaved,
}: Props) {
  const { shop, operator, lang } = useShop();
  const googleSync = useGoogleContactsSync(shop?.id, shop?.shopName);

  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [villageTown, setVillageTown] = useState('');
  const [address, setAddress] = useState('');
  const [animalCategory, setAnimalCategory] = useState<string>(ANIMAL_CATEGORIES[0]);
  const [animalName, setAnimalName] = useState('');
  const [animalBreed, setAnimalBreed] = useState('');
  const [animalAge, setAnimalAge] = useState('');
  const [animalSex, setAnimalSex] = useState('');
  const [animalAltered, setAnimalAltered] = useState<AlteredStatus>('');
  const [animalNotes, setAnimalNotes] = useState('');
  const [farmerId, setFarmerId] = useState('');
  const [syncToGoogleOnSave, setSyncToGoogleOnSave] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrMsg('');
    if (editingCustomer) {
      setName(editingCustomer.name);
      setMobile(editingCustomer.mobile);
      setEmail(editingCustomer.email || '');
      setVillageTown(editingCustomer.villageTown);
      setAddress(editingCustomer.address || '');
      setAnimalCategory(editingCustomer.animalCategory);
      const parsed = parseAnimalDetails(editingCustomer.animalDetails);
      setAnimalName(parsed.name);
      setAnimalBreed(parsed.breed);
      setAnimalAge(parsed.age);
      setAnimalSex(parsed.sex);
      setAnimalAltered(parsed.altered);
      setAnimalNotes(parsed.notes);
      setFarmerId(editingCustomer.farmerId || '');
      setSyncToGoogleOnSave(false);
    } else {
      setName(initialName);
      setMobile(initialMobile);
      setEmail('');
      setVillageTown('');
      setAddress('');
      setAnimalCategory(ANIMAL_CATEGORIES[0]);
      setAnimalName('');
      setAnimalBreed('');
      setAnimalAge('');
      setAnimalSex('');
      setAnimalAltered('');
      setAnimalNotes('');
      setFarmerId('');
      setSyncToGoogleOnSave(googleSync.autoSyncEnabled);
    }
  }, [open, editingCustomer, initialName, initialMobile, googleSync.autoSyncEnabled]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shop || !operator) return;
    setErrMsg('');

    const digits = mobile.replace(/\D/g, '');
    if (digits.length < 10) {
      setErrMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    const serializedAnimalDetails = formatAnimalDetails({
      name: animalName,
      breed: animalBreed,
      age: animalAge,
      sex: animalSex,
      altered: animalAltered,
      notes: animalNotes,
    });

    setBusy(true);
    try {
      const savedId = await saveCustomer(shop, operator, {
        id: editingCustomer?.id,
        name,
        mobile: digits,
        email: email.trim(),
        villageTown,
        address,
        animalCategory,
        animalDetails: serializedAnimalDetails,
        farmerId,
      });

      let syncNote = '';
      if (!editingCustomer && syncToGoogleOnSave) {
        const queued = enqueueCustomerForGoogleContactsSync(
          shop.id,
          {
            id: savedId,
            name: name.trim(),
            mobile: digits,
            villageTown: villageTown.trim(),
            address: address.trim(),
            animalCategory,
            animalDetails: serializedAnimalDetails,
            farmerId: farmerId.trim(),
          },
          { shopName: shop.shopName, force: true }
        );
        if (queued) {
          syncNote = googleSync.isConnected
            ? ' Syncing to Google Contacts in background.'
            : ' Queued for Google Contacts sync once connected.';
        }
      }

      const savedCustomer: Customer = editingCustomer
        ? {
            ...editingCustomer,
            name: name.trim(),
            mobile: digits,
            email: email.trim() || undefined,
            villageTown: villageTown.trim(),
            address: address.trim() || undefined,
            animalCategory,
            animalDetails: serializedAnimalDetails || undefined,
            farmerId: farmerId.trim() || undefined,
          }
        : {
            id: savedId,
            shopId: shop.id,
            ownerId: shop.ownerId,
            memberUids: shop.memberUids,
            name: name.trim(),
            mobile: digits,
            email: email.trim() || undefined,
            villageTown: villageTown.trim(),
            address: address.trim() || undefined,
            animalCategory,
            animalDetails: serializedAnimalDetails || undefined,
            farmerId: farmerId.trim() || undefined,
            outstandingBalance: 0,
            totalPurchases: 0,
            invoiceCount: 0,
            status: 'active',
          };

      const message = editingCustomer
        ? `Updated ${name.trim()}.`
        : `Added customer ${name.trim()}.${syncNote}`;
      onSaved(savedCustomer, message);
      onClose();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={editingCustomer ? 'Edit Customer Details' : 'Add New Customer'}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 space-y-4 my-auto shadow-xl"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="font-display text-lg font-bold text-slate-900">
            {editingCustomer ? 'Edit Customer Details' : 'Add New Customer'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errMsg && (
          <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {errMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Customer Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mobile Number *
            </label>
            <input
              type="tel"
              required
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="9848012345"
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Village / Town *
            </label>
            <input
              type="text"
              required
              value={villageTown}
              onChange={(e) => setVillageTown(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email Address (Optional — for automated vaccination reminders)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@example.com"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Animal Category *
            </label>
            <select
              value={animalCategory}
              onChange={(e) => setAnimalCategory(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
            >
              {ANIMAL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Customer ID (Optional)
            </label>
            <input
              type="text"
              value={farmerId}
              onChange={(e) => setFarmerId(e.target.value)}
              placeholder="AP-FRM-1024"
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
            />
          </div>
          <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'te' ? 'జంతువు పేరు' : 'Name of Animal'}
              </label>
              <input
                type="text"
                value={animalName}
                onChange={(e) => setAnimalName(e.target.value)}
                placeholder="e.g., Bruno, Lakshmi, Cow #1"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'te' ? 'జాతి (Breed)' : 'Breed'}
              </label>
              <input
                type="text"
                value={animalBreed}
                onChange={(e) => setAnimalBreed(e.target.value)}
                placeholder="e.g., Murrah Buffalo, HF Cow, Labrador"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'te' ? 'వయస్సు (Age)' : 'Age'}
              </label>
              <input
                type="text"
                value={animalAge}
                onChange={(e) => setAnimalAge(e.target.value)}
                placeholder="e.g., 4 yrs / 6 mos"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'te' ? 'లింగం (Sex)' : 'Sex'}
              </label>
              <select
                value={animalSex}
                onChange={(e) => {
                  const nextSex = e.target.value;
                  setAnimalSex(nextSex);
                  setAnimalAltered(nextSex === 'Male' || nextSex === 'Female' ? 'No' : '');
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
              >
                <option value="">{lang === 'te' ? 'ఎంచుకోండి' : 'Select Sex'}</option>
                {ANIMAL_SEX_OPTIONS.filter(Boolean).map((sx) => (
                  <option key={sx} value={sx}>
                    {sx}
                  </option>
                ))}
              </select>
            </div>
            {getAlteredLabel(animalSex) && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {getAlteredLabel(animalSex)}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Yes', 'No'] as const).map((choice) => {
                    const active = (animalAltered || 'No') === choice;
                    return (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => setAnimalAltered(choice)}
                        className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? choice === 'Yes'
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'bg-slate-800 text-white border-slate-800'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'te'
                ? 'అదనపు వివరాలు (సంఖ్య / గమనికలు)'
                : 'Additional Animal Notes (Count / Herd Details — Optional)'}
            </label>
            <input
              type="text"
              value={animalNotes}
              onChange={(e) => setAnimalNotes(e.target.value)}
              placeholder="e.g., 10 Buffaloes, 3 HF Cows"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
            />
          </div>
          {!editingCustomer && (
            <div className="sm:col-span-2 pt-1">
              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToGoogleOnSave}
                  onChange={(e) => setSyncToGoogleOnSave(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
                />
                <span className="text-xs text-slate-700 leading-snug">
                  <span className="font-semibold text-slate-900 block">
                    {lang === 'te'
                      ? 'Google Contacts లోకి ఆటోమేటిక్‌గా సేవ్ చేయండి'
                      : 'Also save to Google Contacts in the background'}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {googleSync.isConnected
                      ? 'Adds name, mobile, village, and animal category to your connected Google Contacts (skips existing numbers).'
                      : 'Queues this new customer and syncs automatically as soon as Google Contacts is connected.'}
                  </span>
                </span>
              </label>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors disabled:opacity-60"
          >
            {busy ? 'Saving...' : 'Save Customer'}
          </button>
        </div>
      </form>
    </div>
  );
}
