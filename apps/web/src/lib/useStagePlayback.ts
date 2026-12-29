import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { PlayerRef } from '@remotion/player';
import type { ProjectListItem } from '@kodo/shared/catalog';
import { createPlaybackOrder, type PlaybackMode } from './playbackOrder';

const modeKey = 'kodo.playback.v1';
function readMode(): PlaybackMode {
  try {
    const saved = localStorage.getItem(modeKey);
    if (saved === 'sequence' || saved === 'shuffle') return saved;
  } catch { /* Storage may be disabled. */ }
  return 'single';
}

export function useStagePlayback({
  playerRef, projects, projectId, pendingId, usesWebGL, switchTo, recordPlay,
}: {
  playerRef: RefObject<PlayerRef | null>;
  projects?: ProjectListItem[];
  projectId: string;
  pendingId?: string;
  usesWebGL: boolean;
  switchTo?: (project: ProjectListItem) => void;
  recordPlay: (id: string) => void;
}) {
  const [mode, setMode] = useState(readMode);
  const [loaded, setLoaded] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const resume = useRef<string | undefined>(undefined);
  const lastId = useRef(projectId);
  // Loading a full score replaces its summary object without changing the queue.
  const ids = JSON.stringify(projects?.map(p => p.id) ?? []);
  const order = useMemo(() => createPlaybackOrder(JSON.parse(ids)), [ids]);
  const multiple = !!switchTo && !!projects && projects.length > 1;
  const loop = mode === 'single' || !multiple;
  const ready = !pendingId && (!usesWebGL || loaded === projectId);
  const surface = useMemo(() => ({ onLoad: (warning?: string) => {
    if (warning) resume.current = undefined;
    setLoaded(projectId);
  } }), [projectId]);

  const chooseMode = (next: PlaybackMode) => {
    order.reset();
    setMode(next);
    try { localStorage.setItem(modeKey, next); } catch { /* Session only. */ }
  };
  const choose = useCallback((id: string, auto = false, manual = true) => {
    const next = projects?.find(item => item.id === id);
    const player = playerRef.current;
    if (!next || !player || !switchTo || pendingId || id === projectId) return;
    if (manual) order.reset();
    resume.current = auto || player.isPlaying() || resume.current === projectId ? id : undefined;
    player.pause();
    switchTo(next);
  }, [order, pendingId, playerRef, projectId, projects, switchTo]);
  const step = useCallback((direction: 1 | -1, auto = false) => {
    if (!multiple || pendingId) return;
    choose(order.step(projectId, direction, mode), auto, false);
  }, [multiple, pendingId, choose, order, projectId, mode]);

  // Keep the same Player (and its unlocked media elements, volume, mute and
  // fullscreen state). Only reset its clock once the new score actually arrives.
  useLayoutEffect(() => {
    if (lastId.current === projectId) return;
    lastId.current = projectId;
    setLoaded(undefined);
    playerRef.current?.seekTo(0);
  }, [projectId, playerRef]);
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    function play() {
      resume.current = undefined;
      setPlaying(true);
      recordPlay(projectId);
    }
    function pause() { setPlaying(false); }
    function end() {
      setPlaying(false);
      if (!loop) step(1, true);
    }
    setPlaying(player.isPlaying());
    player.addEventListener('play', play);
    player.addEventListener('pause', pause);
    player.addEventListener('ended', end);
    return () => {
      player.removeEventListener('play', play);
      player.removeEventListener('pause', pause);
      player.removeEventListener('ended', end);
    };
  }, [loop, step, playerRef, projectId, recordPlay]);
  useEffect(() => {
    if (pendingId) return;
    if (resume.current && resume.current !== projectId) {
      // A rejected cold switch keeps the previous track and all its controls.
      order.reset();
      resume.current = undefined;
    }
    if (ready && resume.current === projectId) {
      resume.current = undefined;
      playerRef.current?.play();
    }
  }, [ready, projectId, pendingId, playerRef, order]);

  return { surface, mode, chooseMode, loop, playing, multiple, ready, choose, step };
}

/** UI inactivity never drives animation or playback time. */
export function useTheaterIdle(enabled: boolean) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setIdle(false);
      return;
    }
    let timer = 0;
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 2600);
    };
    wake();
    const events = ['pointermove', 'pointerdown', 'keydown', 'focusin', 'wheel'] as const;
    for (const event of events) window.addEventListener(event, wake, { passive: true, capture: true });
    return () => {
      for (const event of events) window.removeEventListener(event, wake, true);
      window.clearTimeout(timer);
    };
  }, [enabled]);
  return enabled && idle;
}
