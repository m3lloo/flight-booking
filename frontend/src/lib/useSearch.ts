import { useEffect, useState } from "react";
import { ApiError } from "../api/client";

export type SearchState<T> =
  | { status: "loading" }
  | { status: "error"; error: ApiError }
  | { status: "done"; data: T };

/** Runs `load` whenever `key` changes, cancelling the previous request. */
export function useSearch<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>): SearchState<T> & { retry: () => void } {
  const [state, setState] = useState<SearchState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === null) return;
    const ctl = new AbortController();
    setState({ status: "loading" });
    load(ctl.signal)
      .then((data) => setState({ status: "done", data }))
      .catch((err: unknown) => {
        if (ctl.signal.aborted) return;
        setState({ status: "error", error: err instanceof ApiError ? err : new ApiError("Something went wrong", 0, "error") });
      });
    return () => ctl.abort();
    // `load` is recreated each render; `key` identifies the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
