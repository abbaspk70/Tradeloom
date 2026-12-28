import { useEffect, useRef } from 'react';

// Open overlays, innermost last: Escape closes only the top one (a confirm opened from a
// modal closes, the modal stays)
const openOverlays: symbol[] = [];

/** Escape calls `onClose` while `active`, for the topmost overlay only */
export function useEscapeKey(active: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!active) return;
    const id = Symbol('overlay');
    openOverlays.push(id);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || openOverlays[openOverlays.length - 1] !== id) return;
      event.preventDefault();
      close.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      openOverlays.splice(openOverlays.indexOf(id), 1);
    };
  }, [active]);
}
