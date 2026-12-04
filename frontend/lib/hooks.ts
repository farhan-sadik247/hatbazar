"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, asFailure, withQuery, type ApiFailure } from "./api";

export type Loadable<T> = {
  data: T | null;
  error: ApiFailure | null;
  loading: boolean;
  /** Fetch again (after an action changed something). */
  reload: () => void;
};

/**
 * Reads a GET endpoint when the screen mounts and whenever the path or query changes.
 * Pass `null` as the path to wait (e.g. until a parameter is known).
 */
export function useApi<T>(path: string | null, query?: Record<string, string | number | boolean | null | undefined>): Loadable<T> {
  const url = path ? withQuery(path, query) : null;
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const key = url ? `${tick}:${url}` : null;
  // `key` is the request the last answer belongs to; while it differs, the screen is loading.
  const [state, setState] = useState<{ key: string | null; data: T | null; error: ApiFailure | null }>({ key: null, data: null, error: null });

  useEffect(() => {
    if (!url || !key) return;
    const ctrl = new AbortController();
    api<T>(url, { signal: ctrl.signal })
      .then(({ data }) => setState({ key, data, error: null }))
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        // Keep the last good data on screen next to the error.
        setState((s) => ({ key, data: s.data, error: asFailure(err) }));
      });
    return () => ctrl.abort();
  }, [url, key]);

  const loading = key !== null && state.key !== key;
  return { data: state.data, error: loading ? null : state.error, loading, reload };
}

/**
 * Wraps a mutation (POST / PATCH / DELETE) with a pending flag and the last error.
 * `run` resolves with the result, or with null when it failed (the error is in `error`).
 */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  const run = useCallback(async (...args: A): Promise<R | null> => {
    setPending(true);
    setError(null);
    try {
      return await fnRef.current(...args);
    } catch (err) {
      setError(asFailure(err));
      return null;
    } finally {
      setPending(false);
    }
  }, []);

  return { run, pending, error, setError };
}
