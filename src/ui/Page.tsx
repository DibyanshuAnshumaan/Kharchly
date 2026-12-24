import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IoChevronBack } from 'react-icons/io5';

/** Large title that collapses into a translucent bar as the page scrolls. */
export function Page({ title, back, trailing, children }: { title: string; back?: { label: string; go: () => void }; trailing?: ReactNode; children: ReactNode }) {
  const mark = useRef<HTMLDivElement>(null);
  const [small, setSmall] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSmall(!!e && !e.isIntersecting && e.boundingClientRect.top < 60), { rootMargin: '-48px 0px 0px 0px' });
    if (mark.current) io.observe(mark.current);
    return () => io.disconnect();
  }, []);
  return (
    <div className="mx-auto max-w-[560px]">
      <header className="sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div aria-hidden className={`absolute inset-0 border-b border-line navglass transition-opacity duration-200 ${small ? 'opacity-100' : 'opacity-0'}`} />
        <div className="relative grid min-h-12 grid-cols-[1fr_auto_1fr] items-center px-1.5">
          <div className="justify-self-start">
            {back && <button type="button" onClick={back.go} className="flex min-h-11 items-center gap-0.5 pr-3 pl-1 font-medium text-tint active:opacity-40"><IoChevronBack className="text-[24px]" aria-hidden />{back.label}</button>}
          </div>
          <span aria-hidden className={`truncate px-2 font-semibold transition-opacity duration-200 ${small ? 'opacity-100' : 'opacity-0'}`}>{title}</span>
          <div className="justify-self-end">{trailing}</div>
        </div>
      </header>
      <div className={`px-4 pb-tabbar ${back ? 'animate-push' : ''}`}>
        <h1 className="px-1 pb-3 text-large font-bold">{title}</h1>
        <div ref={mark} className="h-px -translate-y-4" />
        {children}
      </div>
    </div>
  );
}
