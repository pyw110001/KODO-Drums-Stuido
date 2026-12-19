import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  continueRender,
  delayRender,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  getResolvedScene3D,
  type AnimeStyleConfig,
  type DrumScoreJSON,
  type ThemePackageJSON,
} from '@kodo/shared';
import { ScoreWorldEngine } from './ScoreWorldEngine.js';

interface ThreeScoreStageProps {
  score: DrumScoreJSON;
  theme: ThemePackageJSON;
  qualityMode: 'preview' | 'production';
  clipStartSec: number;
  animeStyleOverride?: Partial<AnimeStyleConfig>;
}

function resolveModelAssetUrl(raw: string): string {
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:') || raw.startsWith('blob:')) {
    return raw;
  }
  if (raw.startsWith('/api/')) {
    return raw;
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
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export const ThreeScoreStage: React.FC<ThreeScoreStageProps> = ({
  score,
  theme,
  qualityMode,
  clipStartSec,
  animeStyleOverride,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ScoreWorldEngine | null>(null);
  const [assetsReady, setAssetsReady] = useState(false);

  const scene3d = getResolvedScene3D(theme);
  const sceneId = scene3d.sceneId;
  const arenaUrl = scene3d.arenaModelUrl;
  const lightmapUrl = scene3d.lightmapUrl;
  const noteModelUrl = scene3d.noteStyle === 'basketball' ? scene3d.noteModelUrl : undefined;

  // Create WebGL engine once per canvas/quality lifecycle
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new ScoreWorldEngine(canvas, width, height, qualityMode === 'preview');
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [width, height, qualityMode]);

  // Load Blender .glb arena, baked UV2 lightmap & 3D basketball notehead with Remotion delayRender guarantee
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    let cancelled = false;
    const handle = delayRender(`Loading 3D GLB + Lightmap assets (${arenaUrl || 'default'})`, {
      timeoutInMilliseconds: 30000,
    });

    engine
      .ensureAssetsLoaded(arenaUrl, noteModelUrl, resolveModelAssetUrl, lightmapUrl, sceneId)
      .then(() => {
        if (!cancelled) {
          setAssetsReady(true);
          engine.renderFrame(frame, fps, score, theme, clipStartSec, animeStyleOverride);
        }
      })
      .finally(() => {
        continueRender(handle);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arenaUrl, noteModelUrl, lightmapUrl]);

  // Deterministic synchronous frame render whenever frame, score, theme, or animeStyleOverride changes
  useLayoutEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.renderFrame(frame, fps, score, theme, clipStartSec, animeStyleOverride);
  }, [frame, fps, score, theme, clipStartSec, animeStyleOverride, assetsReady]);

  return (
    <canvas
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
  );
};
