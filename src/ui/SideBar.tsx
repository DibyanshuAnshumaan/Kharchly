import { memo } from 'react';
import { IoAdd, IoSettings, IoSettingsOutline } from 'react-icons/io5';
import { ICON } from './TabBar.tsx';
import { TABS, type Tab } from './nav.ts';

const row = 'relative flex min-h-12 w-full items-center gap-3 rounded-full px-4 text-left transition-colors active:opacity-70';
/** The tabs at the side, where there is room: tablets held sideways, and computers. */
export const SideBar = memo(({ tab, inSettings, goTab, add }: { tab: Tab; inSettings: boolean; goTab: (t: Tab, page?: string) => void; add: () => void }) => (
  <aside className="side-bar glass fixed z-30 flex flex-col gap-1 overflow-y-auto rounded-[30px] p-3">
    <p className="flex min-h-12 items-center gap-2.5 px-2.5 pb-1 text-section font-bold tracking-[-0.02em]"><img src="icon-192.png" alt="" className="size-8 rounded-[9px]" />Kharchly</p>
    <button type="button" onClick={() => add()} title="N" aria-label="Add expense" className="glass-tint relative mb-2 flex min-h-12 w-full items-center gap-2.5 rounded-full px-4 font-semibold text-onpri active:opacity-80"><IoAdd className="text-[24px]" aria-hidden />Add Expense</button>
    <nav aria-label="Tabs" className="flex flex-col gap-1">
      {TABS.map(({ id, label }, i) => { const on = id === tab && !inSettings, Icon = ICON[id][on ? 1 : 0]; return (
        <button key={id} type="button" title={String(i + 1)} aria-label={label} aria-current={on ? 'page' : undefined} onClick={() => goTab(id)} className={`${row} ${on ? 'lens font-semibold' : 'text-second hover:bg-fill'}`}><Icon className="text-[22px]" aria-hidden />{label}</button>
      ); })}
    </nav>
    <button type="button" aria-label="Settings" aria-current={inSettings ? 'page' : undefined} onClick={() => goTab('home', 'settings')} className={`${row} mt-auto ${inSettings ? 'lens font-semibold' : 'text-second hover:bg-fill'}`}>{inSettings ? <IoSettings className="text-[22px]" aria-hidden /> : <IoSettingsOutline className="text-[22px]" aria-hidden />}Settings</button>
  </aside>
));
