type Write = () => Promise<void>;

/** Keep one write in flight. Only adjacent, not-yet-started saves to the
 * same theme can replace each other. A render or explicit save is a barrier. */
export function createWriteQueue() {
  let tail = Promise.resolve();
  let pending: { key: string; run: Write; done: Promise<void> } | undefined;

  return (run: Write, key?: string): Promise<void> => {
    if (key && pending?.key === key) {
      pending.run = run;
      return pending.done;
    }
    const entry = { key: key ?? '', run, done: tail };
    entry.done = tail.then(() => {
      if (pending === entry) pending = undefined;
      return entry.run();
    });
    pending = key ? entry : undefined;
    // Allow later writes and retries to proceed even if this request fails.
    tail = entry.done.catch(() => {});
    return entry.done;
  };
}
