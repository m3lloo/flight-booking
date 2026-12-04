import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { ApiError } from "../../api/client";

export type Loaded<T> = {
  data: T | null;
  error: string | null;
  setData: Dispatch<SetStateAction<T | null>>;
  reload: () => void;
};

/** Loads once on mount (and on reload()). `load` may change identity between renders. */
export function useLoad<T>(load: () => Promise<T>, enabled = true): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setError(null);
    load()
      .then((d) => live && setData(d))
      .catch((e: unknown) => live && setError(e instanceof ApiError ? e.message : "Could not load this. Check your connection."));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, enabled]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { data, error, setData, reload };
}
