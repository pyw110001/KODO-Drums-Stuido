import React from 'react';
import { createRoot } from 'react-dom/client';
import {
  computeTimedHits, getBeatsPerMeasure, getEnergyAtBeat, getSectionAtMeasure, timeSecToGlobalBeat,
  type DrumScoreJSON, type ThemePackageJSON,
} from '@kodo/shared';
import { AnimeHud } from './AnimeHud';
import { STAGE_WIDTH, STAGE_HEIGHT } from '../utils/staffGeometry';

/** Share the composition's score header with the two standalone WebGL players. */
export function mountPlayerHud(screen: HTMLCanvasElement, score: DrumScoreJSON, theme: ThemePackageJSON) {
  const host = document.createElement('div');
  host.id = 'score-hud';
  Object.assign(host.style, {
    position: 'absolute', top: '0', left: '0', transformOrigin: 'top left',
    width: STAGE_WIDTH + 'px', height: STAGE_HEIGHT + 'px',
    pointerEvents: 'none', userSelect: 'none', lineHeight: 'normal',
  });
  screen.after(host);
  const resize = () => {
    host.style.transform = `scale(${screen.getBoundingClientRect().width / STAGE_WIDTH})`;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(screen);
  resize();

  const root = createRoot(host);
  const timedHits = computeTimedHits(score);
  const beatsPerMeasure = getBeatsPerMeasure(score);
  return {
    update(timeSec: number) {
      host.hidden = Boolean(theme.scene3d?.environmentPreviewMode);
      if (host.hidden) return;
      const currentBeat = timeSecToGlobalBeat(timeSec, score);
      const currentMeasure = Math.max(1, Math.floor(currentBeat / beatsPerMeasure) + 1);
      root.render(
        <AnimeHud
          headerOnly score={score} theme={theme} timeSec={timeSec} timedHits={timedHits}
          currentBeat={currentBeat} currentMeasure={currentMeasure}
          currentSection={getSectionAtMeasure(currentMeasure, score.sections)}
          sectionEnergy={getEnergyAtBeat(currentBeat, score)}
        />
      );
    },
    dispose() {
      observer.disconnect();
      root.unmount();
      host.remove();
    },
  };
}
