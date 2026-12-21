import { useEffect, useRef } from 'react';
import { useStore } from '../store';
import { initSync, scheduleSync } from './engine';

/** Connects the sync engine to the app's data. Renders nothing. */
export function SyncBridge() {
  const { state, dispatch } = useStore();
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    void initSync({ getState: () => latest.current, dispatch });
  }, [dispatch]);

  useEffect(() => scheduleSync(state), [state]);
  return null;
}
