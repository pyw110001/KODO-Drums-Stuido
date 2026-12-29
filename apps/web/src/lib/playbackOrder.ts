export type PlaybackMode = 'single' | 'sequence' | 'shuffle';

/** Shuffle choices are made by the transport only, never by a rendered frame.
 * The previous button retraces actual choices. One pass visits each id once. */
export function createPlaybackOrder(ids: string[], random = Math.random) {
  const history: string[] = [];
  const future: string[] = [];
  let bag: string[] = [];
  let firstPass = true;
  const reset = () => {
    history.length = future.length = bag.length = 0;
    firstPass = true;
  };
  const step = (id: string, direction: 1 | -1, mode: PlaybackMode) => {
    if (ids.length < 2) return id;
    const neighbor = ids[(ids.indexOf(id) + direction + ids.length) % ids.length];
    if (mode !== 'shuffle') return neighbor;
    if (direction === -1) {
      future.push(id);
      return history.pop() ?? neighbor;
    }
    history.push(id);
    if (history.length > 100) history.shift();
    if (future.length) return future.pop()!;
    if (!bag.length) {
      // The starting song has already played in the first pass only.
      bag = firstPass ? ids.filter(other => other !== id) : [...ids];
      firstPass = false;
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      const last = bag.length - 1;
      if (bag[last] === id) [bag[0], bag[last]] = [bag[last], bag[0]];
    }
    return bag.pop()!;
  };
  return { reset, step };
}
