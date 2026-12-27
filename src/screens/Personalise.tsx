import { CAN_BUZZ, DEVICE } from '../lib/device.ts';
import { defaultHome, HEROES, HOME_PARTS } from '../lib/home.ts';
import { patchSettings, useStore } from '../lib/store.ts';
import { ACCENTS, type Effects, type Phone, type TextSize, type Theme } from '../lib/types.ts';
import { Group, Row, Segmented, Switch } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { Reorder } from '../ui/Reorder.tsx';
import { TextButton } from '../ui/Sheet.tsx';
import { buzz } from '../ui/buzz.ts';
import { useLightEffects } from '../ui/look.ts';
import { useBack, useUI } from '../ui/nav.ts';

const THEMES: { id: Theme; label: string }[] = [{ id: 'system', label: 'Automatic' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];
const SIZES: { id: TextSize; label: string }[] = [{ id: 'small', label: 'Small' }, { id: 'standard', label: 'Standard' }, { id: 'large', label: 'Large' }, { id: 'larger', label: 'Larger' }];
const EFFECTS: { id: Effects; label: string }[] = [{ id: 'auto', label: 'Automatic' }, { id: 'full', label: 'Full' }, { id: 'light', label: 'Light' }];
const CLOCKS: { id: '24' | '12'; label: string }[] = [{ id: '24', label: '20:30' }, { id: '12', label: '8:30 pm' }];

export function Personalise() {
  const { settings } = useStore().data;
  const { push } = useUI();
  const { phone } = settings;
  const setPhone = (patch: Partial<Phone>) => void patchSettings({ phone: { ...phone, ...patch } });
  const light = useLightEffects();
  const shown = settings.home.filter((r) => r.on).length;
  return (
    <Page wide title="Personalise" back={useBack()}>
      <div className="wide:columns-2 wide:gap-6 wide:*:break-inside-avoid">
      <Group title="Appearance" footer={settings.theme === 'system' ? `Automatic follows your ${DEVICE}.` : undefined}>
        <div className="p-2"><Segmented label="Appearance" value={settings.theme} options={THEMES} onChange={(theme) => void patchSettings({ theme })} /></div>
        <fieldset className="flex min-w-0 items-center justify-between px-3 pt-0.5 pb-2.5">
          <legend className="sr-only">Colour</legend>
          {ACCENTS.map((a) => (
            <label key={a.id} className={`relative flex size-13 items-center justify-center rounded-full has-focus-visible:outline-3 has-focus-visible:outline-tint`}>
              <input type="radio" name="accent" aria-label={a.label} checked={settings.accent === a.id} onChange={() => void patchSettings({ accent: a.id })} className="peer absolute inset-0 opacity-0" />
              <span aria-hidden className="size-11 rounded-full border-2 border-transparent peer-checked:border-label" />
              <span aria-hidden className={`absolute size-8 rounded-full dot-${a.id}`} />
            </label>
          ))}
        </fieldset>
      </Group>
      <Group title="Text size"><div className="p-2"><Segmented label="Text size" value={phone.text} options={SIZES} onChange={(text) => setPhone({ text })} /></div></Group>
      <Group title="Home">
        <Row title="Home screen" value={<span className="text-second">{shown} {shown === 1 ? 'section' : 'sections'}</span>} onClick={() => push('layout')} chevron />
        <Switch label="Open with Quick Add" detail="Start on the number pad every time" checked={settings.openToAdd} onChange={(openToAdd) => void patchSettings({ openToAdd })} />
        <Switch label="Suggest past expenses" detail="Shows them in Quick Add, to add again with one tap" checked={settings.remember} onChange={(remember) => void patchSettings({ remember })} />
        {CAN_BUZZ && <Switch label="Vibrate on number keys" checked={phone.buzz} onChange={(on) => { setPhone({ buzz: on }); if (on) setTimeout(() => buzz(20), 50); }} />}
      </Group>
      <Group title="Clock"><div className="p-2"><Segmented label="Clock" value={settings.clock} options={CLOCKS} onChange={(clock) => void patchSettings({ clock })} /></div></Group>
      <Group title="Effects" footer={phone.effects === 'auto' ? `Glass, soft light and movement. Automatic is using ${light ? 'Light' : 'Full'} on this ${DEVICE}.` : phone.effects === 'light' ? 'Plain surfaces and little movement. Quickest, and easy on the battery.' : 'Glass, soft light and movement. Choose Light if Kharchly feels slow.'}>
        <div className="p-2"><Segmented label="Effects" value={phone.effects} options={EFFECTS} onChange={(effects) => setPhone({ effects })} /></div>
      </Group>
      </div>
    </Page>
  );
}

/** What Home shows, in which order, and the number at its top. */
export function HomeLayout() {
  const { settings } = useStore().data;
  const { home, hero } = settings;
  const about = (id: string) => HOME_PARTS.find((p) => p.id === id)!;
  const same = hero === 'safe' && JSON.stringify(home) === JSON.stringify(defaultHome());
  return (
    <Page title="Home Screen" back={useBack()}>
      <Group title="Number at the top" footer={hero === 'safe' ? 'What you can spend today and stay within your budget.' : hero === 'left' ? "What's left of this month's budget." : 'What you have spent this month.'}>
        <div className="p-2"><Segmented label="Number at the top" value={hero} options={HEROES} onChange={(h) => void patchSettings({ hero: h })} /></div>
      </Group>
      <Group title="Below it" footer="Drag ☰ to change the order. A section with nothing to show stays hidden.">
        <Reorder rows={home} name={(r) => about(r.id).label} onChange={(rows) => void patchSettings({ home: rows })}>
          {(r) => <Switch flush label={about(r.id).label} checked={r.on} onChange={(on) => void patchSettings({ home: home.map((x) => (x.id === r.id ? { ...x, on } : x)) })} />}
        </Reorder>
      </Group>
      {!same && <div className="flex justify-center"><TextButton onClick={() => void patchSettings({ home: defaultHome(), hero: 'safe' })}>Back to Standard</TextButton></div>}
    </Page>
  );
}
