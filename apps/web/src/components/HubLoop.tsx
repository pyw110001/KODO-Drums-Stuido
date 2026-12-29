import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { DEFAULT_WIDTH, DEFAULT_HEIGHT, DrumVideoComposition, StageSurface } from '@kodo/remotion-engine';
import { getScenePreviewRange, type ProjectRecord, type ThemePackageJSON } from '@kodo/shared/catalog';

const FPS = 24;

export default function HubLoop({ project, theme, playing, onError }: {
  project: ProjectRecord;
  theme: ThemePackageJSON;
  playing: boolean;
  onError: () => void;
}) {
  const player = useRef<PlayerRef>(null);
  const [ready, setReady] = useState(theme.scene3d?.enabled === false);
  const range = getScenePreviewRange(project.score, theme.scene3d?.edition);
  const frames = Math.max(1, Math.floor(Math.min(range.durationSec, 8) * FPS));
  const inputProps = useMemo(() => {
    // Muting a player still downloads and decodes its audio. Do not mount a
    // media element at all in the library. The real score remains untouched.
    const { score } = project;
    const audio = { ...score.audio, originalAudioUrl: undefined, originalAudioPath: undefined,
      mix: { originalGain: 0, synthDrumGain: 0, clickGain: 0 } };
    return { score: { ...score, audio }, theme, showSceneName: !!project.originalThemeId,
      qualityMode: 'preview' as const, clipStartSec: range.startSec };
  }, [project.score, project.originalThemeId, theme, range.startSec]);
  const onLoad = useCallback((warning?: string) => {
    if (warning) onError();
    else setReady(true);
  }, [onError]);
  const surface = useMemo(() => ({ resolution: .5, onLoad }), [onLoad]);
  useEffect(() => {
    const ref = player.current;
    if (!ref) return;
    ref.addEventListener('error', onError);
    if (playing && ready) ref.play();
    else ref.pause();
    return () => ref.removeEventListener('error', onError);
  }, [ready, playing, onError]);

  return (
    <div className="hub-motion" aria-hidden="true" inert data-ready={ready} data-playing={ready && playing}>
      <StageSurface.Provider value={surface}>
        <Player
          ref={player}
          component={DrumVideoComposition}
          inputProps={inputProps}
          compositionWidth={DEFAULT_WIDTH}
          compositionHeight={DEFAULT_HEIGHT}
          fps={FPS}
          durationInFrames={frames}
          style={{ width: 'min(100cqw, 177.777cqh)', aspectRatio: '16 / 9' }}
          loop
          initiallyMuted
          numberOfSharedAudioTags={0}
          spaceKeyToPlayOrPause={false}
          clickToPlay={false}
          doubleClickToFullscreen={false}
          controls={false}
        />
      </StageSurface.Provider>
    </div>
  );
}
