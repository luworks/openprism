import { useEffect, useState } from 'react';

type QueryState<T> = { key: string; data?: T; error?: true };

export function useDemoQuery<T>(load: (signal: AbortSignal) => Promise<T>, key = '') {
  const [result, setResult] = useState<QueryState<T>>({ key });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ key, data }); },
      () => { if (!controller.signal.aborted) setResult({ key, error: true }); },
    );
    return () => controller.abort();
  }, [load, key, attempt]);

  return {
    ...(result.key === key ? result : { key }),
    retry: () => {
      setResult({ key });
      setAttempt((value) => value + 1);
    },
  };
}
