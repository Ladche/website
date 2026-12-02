"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { deleteRecord, filterValidRecords, listRecords, putRecord, type StoreName } from "@site/core";

export function useRecords<T extends { id: string }>(store: StoreName) {
  const [records, setRecords] = useState<T[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [skippedCount, setSkippedCount] = useState(0);
  const latest = useRef<T[]>([]);
  const alive = useRef(true);
  const reloadSeq = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const reload = useCallback(async () => {
    const seq = ++reloadSeq.current;
    try {
      const raw = await listRecords(store);
      const { valid, skipped } = filterValidRecords(store, raw) as unknown as { valid: T[]; skipped: number };
      latest.current = valid;
      if (!alive.current || seq !== reloadSeq.current) return;
      setRecords(valid);
      setSkippedCount(skipped);
      setError("");
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (alive.current && seq === reloadSeq.current) setLoaded(true);
    }
  }, [store]);
  useEffect(() => { void reload(); }, [reload]);

  // Writes are serialised so rapid taps never overwrite each other with stale data.
  const enqueue = useCallback(<R,>(task: () => Promise<R>): Promise<R> => {
    const run = queue.current.then(task, task);
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const save = useCallback((record: T): Promise<boolean> => enqueue(async () => {
    try {
      await putRecord(store, { ...record });
      await reload();
      return true;
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : String(reason)); }
    return false;
  }), [enqueue, reload, store]);

  /** Read-modify-write of one record using the freshest validated stored copy. */
  const update = useCallback((id: string, change: (current: T) => T): Promise<boolean> => enqueue(async () => {
    try {
      const raw = await listRecords(store);
      const { valid } = filterValidRecords(store, raw) as unknown as { valid: T[]; skipped: number };
      const current = valid.find((entry) => entry.id === id);
      if (!current) { await reload(); return false; }
      await putRecord(store, { ...change(current) });
      await reload();
      return true;
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : String(reason)); }
    return false;
  }), [enqueue, reload, store]);

  const remove = useCallback((id: string): Promise<boolean> => enqueue(async () => {
    try {
      await deleteRecord(store, id);
      await reload();
      return true;
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : String(reason)); }
    return false;
  }), [enqueue, reload, store]);
  return { records, loaded, error, skippedCount, save, update, remove, reload };
}
