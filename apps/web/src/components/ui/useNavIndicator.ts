import { useLayoutEffect, type RefObject } from 'react';

// A responsive navigation bar can be hidden on first paint or change size when
// the locale switches. Observe the rendered button, not just the selected ID.
export function useNavIndicator(
  indicator: RefObject<HTMLDivElement | null>,
  buttons: RefObject<Record<string, HTMLButtonElement | null>>,
  active: string,
  direction: 'horizontal' | 'vertical',
) {
  useLayoutEffect(() => {
    const marker = indicator.current;
    const button = buttons.current[active];
    if (!button || !marker) return;

    const observer = new ResizeObserver(() => {
      if (!button.offsetWidth) return;
      const horizontal = direction === 'horizontal';
      const offset = horizontal ? button.offsetLeft : button.offsetTop + 8;
      const size = horizontal ? button.offsetWidth : button.offsetHeight - 16;
      marker.style.transform = `translate${horizontal ? 'X' : 'Y'}(${offset}px)`;
      marker.style[horizontal ? 'width' : 'height'] = size + 'px';
      marker.style.opacity = '1';
    });
    observer.observe(button);
    if (button.parentElement) observer.observe(button.parentElement);
    return () => observer.disconnect();
  }, [active, buttons, direction, indicator]);
}
