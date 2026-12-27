import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IoChevronBack } from 'react-icons/io5';
import { RoundButton } from './Sheet.tsx';

/** Large title that shrinks to the top. Controls float on glass and the page fades out behind them. */
export function Page({ title, back, trailing, mood, wide, children }: { title: string; /** Uses the width of a tablet. */ wide?: boolean; /** Tints the light behind the top. */ mood?: 'near' | 'over' | undefined; back?: { label: string; go: () => void }; trailing?: ReactNode; children: ReactNode }) {
  const mark = useRef<HTMLDivElement>(null);
  // The first look at where the page stands is not a change, so nothing fades for it.
  const [{ small, fade }, setTop] = useState({ small: false, fade: false });
  useEffect(() => {
    let first = true;
    const io = new IntersectionObserver(([e]) => { setTop({ small: !!e && !e.isIntersecting && e.boundingClientRect.top < 60, fade: !first }); first = false; }, { rootMargin: '-48px 0px 0px 0px' });
    if (mark.current) io.observe(mark.current);
    return () => io.disconnect();
  }, []);
  return (
    <>
    <div aria-hidden className="aura" data-mood={mood} data-wide={wide || undefined} />
    <div className={`relative mx-auto max-w-[560px] ${wide ? 'wide:max-w-[1120px]' : 'wide:max-w-[640px]'}`}>
      <header className="pointer-events-none sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div aria-hidden className={`top-fade absolute inset-x-0 top-0 ${fade ? 'transition-opacity duration-150' : ''} ${small ? 'opacity-100' : 'opacity-0'}`} />
        <div className="relative grid min-h-13 grid-cols-[1fr_auto_1fr] items-center px-3 wide:px-5">
          <div className="pointer-events-auto justify-self-start">
            {back && <RoundButton label={`Back to ${back.label}`} onClick={back.go}><IoChevronBack className="-ml-0.5" aria-hidden /></RoundButton>}
          </div>
          <span aria-hidden className={`truncate px-2 font-semibold ${fade ? 'transition-opacity duration-150' : ''} ${small ? 'opacity-100' : 'opacity-0'}`}>{title}</span>
          <div className="pointer-events-auto justify-self-end">{trailing}</div>
        </div>
      </header>
      <div className={`px-4 pb-tabbar wide:px-6 ${back ? 'animate-push' : ''}`}>
        <h1 className="px-1 pt-0.5 pb-3.5 text-large font-bold tracking-[-0.025em]">{title}</h1>
        <div ref={mark} className="h-px -translate-y-4" />
        {children}
      </div>
    </div>
    </>
  );
}
