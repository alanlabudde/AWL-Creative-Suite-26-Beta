import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';

interface Props {
  targetRef: RefObject<HTMLElement | null>;
  targetId: string;
}

interface ScrollMetrics {
  clientHeight: number;
  scrollHeight: number;
  scrollTop: number;
}

export default function ClassicScrollbar({ targetRef, targetId }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startY: number; startTop: number } | null>(null);
  const [metrics, setMetrics] = useState<ScrollMetrics>({ clientHeight: 0, scrollHeight: 0, scrollTop: 0 });

  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    const update = () => {
      const next = { clientHeight: target.clientHeight, scrollHeight: target.scrollHeight, scrollTop: target.scrollTop };
      setMetrics(current => current.clientHeight === next.clientHeight
        && current.scrollHeight === next.scrollHeight && current.scrollTop === next.scrollTop ? current : next);
    };
    target.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    resizeObserver?.observe(target);
    Array.from(target.children).forEach(child => resizeObserver?.observe(child));
    const mutationObserver = typeof MutationObserver !== 'undefined' ? new MutationObserver(update) : null;
    mutationObserver?.observe(target, { childList: true, subtree: true, characterData: true });
    update();
    return () => {
      target.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [targetRef]);

  const maxScroll = Math.max(0, metrics.scrollHeight - metrics.clientHeight);
  const trackHeight = trackRef.current?.clientHeight ?? 0;
  const thumbHeight = trackHeight > 0 && metrics.scrollHeight > 0
    ? Math.min(trackHeight, Math.max(40, trackHeight * metrics.clientHeight / metrics.scrollHeight))
    : 40;
  const thumbTravel = Math.max(0, trackHeight - thumbHeight);
  const thumbTop = maxScroll > 0 ? thumbTravel * metrics.scrollTop / maxScroll : 0;

  const page = (direction: -1 | 1) => {
    const target = targetRef.current;
    if (target) target.scrollTop += direction * Math.max(80, target.clientHeight * 0.8);
  };
  const handleTrackDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('[data-classic-thumb]')) return;
    const target = targetRef.current;
    const track = trackRef.current;
    if (!target || !track || thumbTravel <= 0) return;
    const rect = track.getBoundingClientRect();
    const desiredTop = Math.max(0, Math.min(thumbTravel, event.clientY - rect.top - thumbHeight / 2));
    target.scrollTop = desiredTop / thumbTravel * maxScroll;
  };
  const handleThumbDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startY: event.clientY, startTop: targetRef.current?.scrollTop ?? 0 };
  };
  const handleThumbMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const target = targetRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !target || thumbTravel <= 0) return;
    target.scrollTop = drag.startTop + (event.clientY - drag.startY) * maxScroll / thumbTravel;
  };
  const handleThumbUp = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = targetRef.current;
    if (!target) return;
    switch (event.key) {
      case 'ArrowUp': event.preventDefault(); page(-1); break;
      case 'ArrowDown': event.preventDefault(); page(1); break;
      case 'PageUp': event.preventDefault(); target.scrollTop -= target.clientHeight; break;
      case 'PageDown': event.preventDefault(); target.scrollTop += target.clientHeight; break;
      case 'Home': event.preventDefault(); target.scrollTop = 0; break;
      case 'End': event.preventDefault(); target.scrollTop = maxScroll; break;
    }
  };

  return (
    <div className="classic-scrollbar" aria-label="Panel scrolling controls">
      <button type="button" className="classic-scroll-arrow" aria-label="Scroll panel up"
        data-testid="button-scroll-panel-up" disabled={maxScroll <= 0 || metrics.scrollTop <= 0}
        onClick={() => page(-1)}>▲</button>
      <div ref={trackRef} className="classic-scroll-track" data-testid="classic-scroll-track" onPointerDown={handleTrackDown}>
        <div className="classic-scroll-thumb" data-classic-thumb data-testid="classic-scroll-thumb"
          role="scrollbar" aria-label="Scroll panel" aria-orientation="vertical" aria-controls={targetId}
          aria-valuemin={0} aria-valuemax={Math.round(maxScroll)} aria-valuenow={Math.round(metrics.scrollTop)}
          tabIndex={0} onKeyDown={handleKeyDown} onPointerDown={handleThumbDown}
          onPointerMove={handleThumbMove} onPointerUp={handleThumbUp} onPointerCancel={handleThumbUp}
          style={{ height: thumbHeight, transform: `translateY(${thumbTop}px)` }} />
      </div>
      <button type="button" className="classic-scroll-arrow" aria-label="Scroll panel down"
        data-testid="button-scroll-panel-down" disabled={maxScroll <= 0 || metrics.scrollTop >= maxScroll}
        onClick={() => page(1)}>▼</button>
    </div>
  );
}
