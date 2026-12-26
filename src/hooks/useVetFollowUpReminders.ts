import { useEffect, useState } from 'react';
import {
  getVetFollowUpSnapshot,
  initVetFollowUpRemindersForShop,
  subscribeVetFollowUpReminders,
  VetFollowUpRemindersSnapshot,
} from '../services/vetFollowUpReminderService';

export function useVetFollowUpReminders(
  shopId: string | null | undefined
): VetFollowUpRemindersSnapshot {
  const [snapshot, setSnapshot] = useState<VetFollowUpRemindersSnapshot>(() =>
    getVetFollowUpSnapshot()
  );

  useEffect(() => {
    initVetFollowUpRemindersForShop(shopId ?? null);
  }, [shopId]);

  useEffect(() => {
    return subscribeVetFollowUpReminders(setSnapshot);
  }, []);

  return snapshot;
}
