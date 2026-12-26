import { useEffect, useState } from 'react';
import {
  getGoogleContactsSyncSnapshot,
  GoogleContactsSyncSnapshot,
  initGoogleContactsSyncForShop,
  subscribeGoogleContactsSync,
} from '../services/googleContactsSyncService';

export function useGoogleContactsSync(
  shopId: string | null | undefined,
  shopName?: string
): GoogleContactsSyncSnapshot {
  const [snapshot, setSnapshot] = useState<GoogleContactsSyncSnapshot>(() =>
    getGoogleContactsSyncSnapshot()
  );

  useEffect(() => {
    initGoogleContactsSyncForShop(shopId ?? null, shopName);
  }, [shopId, shopName]);

  useEffect(() => {
    return subscribeGoogleContactsSync(setSnapshot);
  }, []);

  return snapshot;
}
