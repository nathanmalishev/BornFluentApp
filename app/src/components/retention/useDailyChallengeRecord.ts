import { useCallback, useEffect, useState } from 'react';
import { localDateKey } from '../../lib/activity';
import {
  getDailyRecord,
  loadDailyProgress,
  type DailyChallengeRecord,
  type DailyChallengeStore,
} from '../../lib/dailyChallenge';
import type { LanguageCode } from '../../lib/languages';

export interface DailyChallengeStatus {
  dateKey: string;
  record: DailyChallengeRecord | null;
  completed: boolean;
  loading: boolean;
  reload: () => void;
}

/**
 * Loads today's local daily-challenge completion record for the signed-in
 * user. Purely local (IndexedDB kv); no network calls.
 */
export function useDailyChallengeRecord(
  userId: number | null | undefined,
  dateKey?: string,
  language: LanguageCode = 'zh',
): DailyChallengeStatus {
  const todayKey = dateKey ?? localDateKey();
  const [store, setStore] = useState<DailyChallengeStore | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void loadDailyProgress(language)
      .then((next) => {
        if (!cancelled) setStore(next);
      })
      .catch(() => {
        if (!cancelled) setStore({ version: 1, records: {} });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, todayKey, version, language]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);

  const record = store ? getDailyRecord(store, userId ?? 0, todayKey, language) : null;
  return {
    dateKey: todayKey,
    record,
    completed: record?.completed === true,
    loading: store === null,
    reload,
  };
}
