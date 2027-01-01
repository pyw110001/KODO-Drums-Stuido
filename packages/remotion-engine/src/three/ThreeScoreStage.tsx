import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  continueRender,
  cancelRender,
  getRemotionEnvironment,
  delayRender,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  getResolvedScene3D,
  usesLionField,
  studioUrl,
  type AnimeStyleConfig,
  type DrumScoreJSON,
  type ThemePackageJSON,
} from '@kodo/shared';
import { ScoreWorldEngine } from './ScoreWorldEngine.js';
import { HD_VALLEY } from './lion/atlas.js';

/** Player-only lifecycle signals, never serialized into a render job. */
export const StageSurface = React.createContext<{
  resolution?: number;
  onLoad?: (warning?: string) => void;
}>({});

interface ThreeScoreStageProps {
  score: DrumScoreJSON;
  theme: ThemePackageJSON;
  qualityMode: 'preview' | 'production';
  clipStartSec: number;
  renderScale?: 1 | 2;
  animeStyleOverride?: Partial<AnimeStyleConfig>;
}

function resolveModelAssetUrl(raw: string): string {
  if (!raw) return '';
  if (
    raw.startsWith('http://') ||
    raw.startsWith('https://') ||
    raw.startsWith('data:') ||
    raw.startsWith('blob:')
  ) {
    return raw;
  }
  if (raw.startsWith('/api/')) {
    return studioUrl(raw);
  }
  // Inside Remotion CLI/renderer, staticFile serves files from packages/remotion-engine/public/
  // Inside Vite dev server, files in apps/web/public/ are served directly at /models/...
  try {
    const isRemotionBundle =
      typeof window !== 'undefined' &&
      Boolean((window as unknown as { remotion_staticBase?: string }).remotion_staticBase);
    if (isRemotionBundle) {
      return staticFile(raw.replace(/^\/+/, ''));
    }
  } catch {
    // ignore and use raw path
  }
  return studioUrl(raw.startsWith('/') ? raw : `/${raw}`);
}

export const ThreeScoreStage: React.FC<ThreeScoreStageProps> = ({
  score,
  theme,
  qualityMode,
  clipStartSec,
  renderScale = 1,
  animeStyleOverride,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { resolution = 1, onLoad } = React.useContext(StageSurface);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ScoreWorldEngine | null>(null);
  const [message, setMessage] = useState('');
  const latest = useRef({ frame, fps, score, theme, clipStartSec, animeStyleOverride });

  const scene3d = useMemo(() => getResolvedScene3D(theme), [theme]);
  const sceneId = scene3d.sceneId;
  const arenaUrl = usesLionField(scene3d, score) ? HD_VALLEY : scene3d.arenaModelUrl;
  const hihatStyle = scene3d.hihatStyle;
  const lightmapUrl = scene3d.lightmapUrl;
  const noteModelUrl = scene3d.noteStyle === 'basketball' ? scene3d.noteModelUrl : undefined;

  // Treat the renderer and all of its assets as one lifetime. Never draw a pending
  // scene, or let an older request write into the new scene after a seek.
  useLayoutEffect(() => {
    latest.current = { frame, fps, score, theme, clipStartSec, animeStyleOverride };
    engineRef.current?.renderFrame(frame, fps, score, theme, clipStartSec, animeStyleOverride);
  }, [frame, fps, score, theme, clipStartSec, animeStyleOverride]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handle = delayRender('Loading 3D stage ' + arenaUrl, { timeoutInMilliseconds: 60000 });
    let closed = false;
    let pending = true;
    const release = () => {
      if (pending) {
        pending = false;
        continueRender(handle);
      }
    };
    let engine: ScoreWorldEngine;
    try {
      engine = new ScoreWorldEngine(
        canvas, Math.round(width * resolution), Math.round(height * resolution),
        qualityMode === 'preview', renderScale
      );
    } catch (err) {
      release();
      if (getRemotionEnvironment().isRendering) throw err;
      const warning = err instanceof Error ? err.message : String(err);
      setMessage(warning);
      onLoad?.(warning);
      return;
    }
    setMessage('');
    engine
      .ensureAssetsLoaded(
        arenaUrl,
        noteModelUrl,
        resolveModelAssetUrl,
        lightmapUrl,
        sceneId,
        hihatStyle
      )
      .then(() => {
        if (closed) return;
        const p = latest.current;
        engine.renderFrame(p.frame, p.fps, p.score, p.theme, p.clipStartSec, p.animeStyleOverride);
        if (engine.assetWarning && !getRemotionEnvironment().isRendering)
          setMessage(engine.assetWarning);
        engineRef.current = engine;
        onLoad?.(engine.assetWarning || undefined);
      })
      .catch((err: unknown) => {
        if (closed) return;
        const error = err instanceof Error ? err : new Error(String(err));
        if (getRemotionEnvironment().isRendering) cancelRender(error);
        else {
          setMessage('场景加载失败 · ' + error.message);
          onLoad?.(error.message);
        }
      })
      .finally(release);
    return () => {
      closed = true;
      release();
      engineRef.current = null;
      engine.dispose();
    };
  }, [
    width,
    height,
    resolution,
    onLoad,
    qualityMode,
    renderScale,
    arenaUrl,
    noteModelUrl,
    lightmapUrl,
    sceneId,
    hihatStyle,
  ]);

  return (
    <>
      <canvas
        key={JSON.stringify([
          width,
          height,
          qualityMode,
          renderScale,
          arenaUrl,
          noteModelUrl,
          lightmapUrl,
          sceneId,
          hihatStyle,
        ])}
        ref={canvasRef}
        width={width}
        height={height}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          background: theme.palette.bgBase,
        }}
      />
      {message && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            left: '5%',
            bottom: '9%',
            background: '#211924ee',
            padding: 18,
            color: 'white',
            fontSize: 26,
          }}
        >
          {message}
        </div>
      )}
    </>
  );
};
