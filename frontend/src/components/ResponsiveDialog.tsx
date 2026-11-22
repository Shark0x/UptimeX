import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Mantém o formulário dentro da área visível, inclusive com teclado virtual. */
export function ResponsiveDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [viewport, setViewport] = useState<{ top: number; height: number }>();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let frame = 0;
    const revealField = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const active = document.activeElement as HTMLElement | null;
        if (active?.matches('input, select, textarea') && ref.current?.contains(active)) {
          active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      });
    };
    const update = () => {
      const v = window.visualViewport;
      if (v) setViewport({ top: v.offsetTop, height: v.height });
      revealField();
    };
    update();
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    ref.current?.focus();
    const container = ref.current;
    container?.addEventListener('focusin', revealField);
    const keydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close.current(); }
      if (e.key !== 'Tab') return;
      const elements = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]') ?? []).filter(el => el.getClientRects().length);
      const first = elements[0], last = elements[elements.length - 1];
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = overflow;
      cancelAnimationFrame(frame);
      container?.removeEventListener('focusin', revealField);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      document.removeEventListener('keydown', keydown);
      previous?.focus();
    };
  }, []);
  return createPortal(
    <div ref={ref} tabIndex={-1} style={viewport ? { top: viewport.top, height: viewport.height } : undefined}
      className="fixed inset-x-0 top-0 z-[90] flex h-dvh items-end justify-center bg-deep-950/80 p-3 backdrop-blur-sm outline-none sm:items-center sm:p-4 safe-pad-x safe-pad-b">
      {children}
    </div>, document.body,
  );
}
