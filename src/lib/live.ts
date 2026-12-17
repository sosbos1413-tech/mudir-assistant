// بيانات حيّة: تُعاد قراءتها كلما تغيّر المخزن المعني.

import { useEffect, useState } from 'preact/hooks';
import { all, getSettings, onChange } from './db';
import type { Settings, StoreMap, StoreName } from './types';

export function useLive<T>(loader: () => Promise<T>, stores: StoreName[], deps: unknown[] = []): T | undefined {
  const [val, setVal] = useState<T | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const run = () =>
      loader().then(
        (v) => alive && setVal(v),
        (e) => console.error(e),
      );
    run();
    const off = onChange((changed) => {
      if (stores.some((s) => changed.has(s))) run();
    });
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return val;
}

export function useAll<S extends StoreName>(store: S): StoreMap[S][] | undefined {
  return useLive(() => all(store), [store], [store]);
}

export function useSettings(): Settings | undefined {
  return useLive(getSettings, ['settings']);
}
