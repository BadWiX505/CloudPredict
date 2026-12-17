import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const STORAGE_KEY = 'cloudpredict.alertThreshold';
export const DEFAULT_ALERT_THRESHOLD = 80;

interface SettingsContextValue {
  /** Seuil d'alerte (CPU prédit, %) utilisé par Overview et Monitoring. */
  alertThreshold: number;
  setAlertThreshold: (v: number) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function readThreshold(): number {
  try {
    const v = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(v) && v > 0 && v <= 100 ? v : DEFAULT_ALERT_THRESHOLD;
  } catch {
    return DEFAULT_ALERT_THRESHOLD;
  }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [alertThreshold, setThreshold] = useState<number>(readThreshold);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(alertThreshold));
    } catch {
      /* ignoré */
    }
  }, [alertThreshold]);

  const value = useMemo(
    () => ({
      alertThreshold,
      setAlertThreshold: (v: number) => setThreshold(Math.min(100, Math.max(1, Math.round(v)))),
    }),
    [alertThreshold],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings doit être utilisé dans SettingsProvider');
  return ctx;
}
