import React, { useEffect, useState } from 'react';
import { cn } from '../../lib/cn';

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/_-#:.[]';

interface ScrambleStatusProps {
  text: string;
  speedMs?: number;
  active?: boolean;
  className?: string;
}

/**
 * GSAP-style monospace scrambling technical text reveal for AI extraction/generation logs.
 */
export const ScrambleStatus: React.FC<ScrambleStatusProps> = ({
  text,
  speedMs = 26,
  active = true,
  className,
}) => {
  const [rendered, setRendered] = useState(text);

  useEffect(() => {
    if (!active) {
      setRendered(text);
      return;
    }

    let step = 0;
    const total = text.length;
    const timer = window.setInterval(() => {
      step += 1;
      const revealed = Math.floor(step * 1.35);
      let out = '';
      for (let i = 0; i < total; i++) {
        const ch = text[i];
        if (ch === ' ' || i < revealed) {
          out += ch;
        } else {
          out += GLYPHS[(i * 7 + step * 3) % GLYPHS.length];
        }
      }
      setRendered(out);
      if (revealed >= total) {
        setRendered(text);
        window.clearInterval(timer);
      }
    }, speedMs);

    return () => window.clearInterval(timer);
  }, [text, speedMs, active]);

  return (
    <span className={cn('font-mono-num tracking-wide', className)}>
      {rendered}
    </span>
  );
};
