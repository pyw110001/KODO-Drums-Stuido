import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ProjectListItem, ProjectRecord, ThemePackageJSON } from '@kodo/shared/catalog';
import { kodoApi } from '../lib/api';

const HubLoop = lazy(() => import('./HubLoop'));

class PosterFallback extends Component<{ children: ReactNode; onError: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function allowMotion() {
  const saveData = (navigator as Navigator & { connection?: { saveData: boolean } }).connection?.saveData;
  return !saveData && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** One delayed, abortable load for the selected song. A quick scroll never starts WebGL. */
export function HubPreview({ project, theme, playing, onLoaded, onError }: {
  project: ProjectListItem;
  theme: ThemePackageJSON;
  playing: boolean;
  onLoaded: (record: ProjectRecord) => void;
  onError: () => void;
}) {
  const [visible, setVisible] = useState(!document.hidden);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const notify = useRef({ onLoaded, onError });
  notify.current = { onLoaded, onError };
  const fail = useCallback(() => {
    setFailed(true);
    notify.current.onError();
  }, []);
  useEffect(() => {
    const sync = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  useEffect(() => {
    if (!playing || !visible || started || failed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      if ('hitCount' in project) {
        kodoApi.getProject(project.id, controller.signal).then(record => {
          if (controller.signal.aborted) return;
          notify.current.onLoaded(record);
          setStarted(true);
        }).catch(() => { if (!controller.signal.aborted) fail(); });
      } else setStarted(true);
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [project, playing, visible, started, failed, fail]);
  if (!started || failed || 'hitCount' in project) return null;
  return (
    <PosterFallback onError={fail}>
      <Suspense fallback={null}>
        <HubLoop project={project} theme={theme} playing={playing && visible} onError={fail} />
      </Suspense>
    </PosterFallback>
  );
}
