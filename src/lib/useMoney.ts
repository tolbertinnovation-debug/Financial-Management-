import { useCallback } from 'react';
import { useStore } from '../store';
import { formatMoney } from './money';

export function useMoney() {
  const { state } = useStore();
  const c = state.settings.currency;
  const fmt = useCallback((cents: number, opts?: { compact?: boolean; sign?: boolean }) => formatMoney(cents, c, opts), [c]);
  return fmt;
}
