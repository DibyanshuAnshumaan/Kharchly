import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IoBackspaceOutline, IoClose, IoFingerPrint, IoScan } from 'react-icons/io5';
import { ANDROID, APPLE, DEVICE } from '../lib/device.ts';
import { addPasskey, hasBiometrics, isPin, makePin, noteTry, PIN_LENGTH, readTries, usePasskey } from '../lib/lock.ts';
import { eraseAll, patchSettings, useStore } from '../lib/store.ts';
import type { Lock, PinHash } from '../lib/types.ts';
import { BigButton, Group, Row, SelectField, Switch } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { askConfirm, RoundButton, Sheet, TextButton, useCloseSheet } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';
import { useBack } from '../ui/nav.ts';

/** iPhones with a home button have Touch ID, the taller ones have Face ID. */
const phone = /iPhone/.test(navigator.userAgent);
const FACE = phone && Math.max(screen.width, screen.height) >= 780;
export const BIO = FACE ? 'Face ID' : phone || /Mac/.test(navigator.userAgent) ? 'Touch ID' : 'Face or fingerprint';
const BioIcon = FACE ? IoScan : IoFingerPrint;

// ---------- number pad for a PIN ----------
function PinDots({ count, wrong }: { count: number; wrong: boolean }) {
  return (
    <div role="img" aria-label={`${count} of ${PIN_LENGTH} digits`} className={`flex h-12 items-center justify-center gap-5 ${wrong ? 'wrong' : ''}`}>
      {Array.from({ length: PIN_LENGTH }, (_, i) => <span key={i} className={`size-3.5 rounded-full border-2 border-label transition-colors duration-100 ${i < count ? 'bg-label' : ''}`} />)}
    </div>
  );
}
/** Calls `done` with the PIN once the last digit is in. It answers whether the PIN was accepted. */
function PinEntry({ done, disabled, extra }: { done: (pin: string) => Promise<boolean>; disabled?: boolean; extra?: any }) {
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const busy = useRef(false);
  const press = async (key: string) => {
    if (busy.current || disabled) return;
    setWrong(false);
    const next = key === 'back' ? pin.slice(0, -1) : (pin + key).slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length < PIN_LENGTH) return;
    busy.current = true;
    const ok = await done(next);
    busy.current = false;
    setPin('');
    if (!ok) setWrong(true);
  };
  const latest = useRef(press); latest.current = press;
  const inside = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || [...document.querySelectorAll('dialog[open]')].at(-1) !== inside.current?.closest('dialog')) return;
      if (/^\d$/.test(e.key)) void latest.current(e.key); else if (e.key === 'Backspace') void latest.current('back');
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
  const key = 'flex h-[68px] touch-manipulation items-center justify-center rounded-full text-[30px] active:bg-fill2';
  const button = (k: string) => <button key={k} type="button" disabled={disabled} onPointerDown={(e: any) => { if (e.button === 0) void press(k); }} onClick={(e: any) => { if (e.detail === 0) void press(k); }} className={`${key} disabled:opacity-40`}>{k}</button>;
  return (
    <div ref={inside}>
      <PinDots count={pin.length} wrong={wrong} />
      <div className="mt-4 grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(button)}
        {extra ?? <span />}
        {button('0')}
        <button type="button" aria-label="Delete digit" onClick={() => void press('back')} className={`${key} text-second`}><IoBackspaceOutline aria-hidden /></button>
      </div>
    </div>
  );
}

// ---------- the lock itself ----------
/** Covers everything until the right face, finger or PIN. With `onCancel` it only guards a page. */
export function LockScreen({ lock, onOpen, onCancel }: { lock: Lock; onOpen: () => void; onCancel?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(Date.now());
  const [tries, setTries] = useState(readTries);
  const [asking, setAsking] = useState(false);
  const wait = Math.max(0, Math.ceil((tries.until - now) / 1000));
  useLayoutEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => { if (d.open) d.close(); }; }, []);
  useEffect(() => { if (!wait) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [wait > 0]);
  const open = () => { noteTry(true); onOpen(); };
  const bio = async () => {
    if (asking || !lock.passkey) return;
    setAsking(true);
    const ok = await usePasskey(lock.passkey);
    setAsking(false);
    if (ok) open();
  };
  useEffect(() => { void bio(); }, []); // some phones allow this only after a tap, so the button stays
  const check = async (pin: string) => {
    if (await isPin(pin, lock.pin!)) { open(); return true; }
    setTries(noteTry(false)); setNow(Date.now());
    return false;
  };
  const erase = async () => {
    if (!(await askConfirm({ title: 'Erase Kharchly?', confirm: 'Erase', danger: true, message: `There's no way to recover a PIN. This deletes every expense, account, goal and setting on this ${DEVICE}. Then you can restore a backup, if you saved a recovery code or an exported file.` }))) return;
    await eraseAll();
    noteTry(true);
    location.replace(location.pathname);
  };
  const left = 5 - tries.wrong;
  const message = wait ? `Try again in ${wait >= 60 ? `${Math.ceil(wait / 60)} min` : `${wait} s`}` : tries.wrong ? `Wrong PIN${left > 0 && left < 3 ? `. ${left} ${left === 1 ? 'try' : 'tries'} left before a wait` : ''}` : lock.pin ? 'Enter your PIN' : `Use ${BIO} to open it`;
  return (
    <dialog ref={ref} aria-label="Kharchly is locked" className="lock" onCancel={(e: any) => { e.preventDefault(); onCancel?.(); }} onClose={(e: any) => { if (e.target === ref.current && ref.current?.isConnected) ref.current.showModal(); }}>
      <div className="mx-auto flex h-full max-w-[380px] flex-col px-6 pt-[calc(env(safe-area-inset-top)+12px)] pb-[calc(env(safe-area-inset-bottom)+16px)]">
        <div className="flex min-h-11 justify-start">{onCancel && <RoundButton label="Cancel" onClick={onCancel}><IoClose aria-hidden /></RoundButton>}</div>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <img src="icon-192.png" alt="" width="68" height="68" className="mb-4 rounded-[17px] shadow-[0_10px_30px_var(--drop)] short:hidden" />
          <h1 className="text-title font-bold">Kharchly is locked</h1>
          <p aria-live="polite" className={`mt-1 text-sub ${tries.wrong ? 'text-danger' : 'text-second'}`}>{message}</p>
        </div>
        {lock.pin
          ? <PinEntry done={check} disabled={wait > 0} extra={lock.passkey ? <button type="button" aria-label={`Unlock with ${BIO}`} onClick={() => void bio()} className="flex h-[68px] items-center justify-center rounded-[24px] text-[30px] text-tint active:bg-fill2"><BioIcon aria-hidden /></button> : undefined} />
          : <BigButton onClick={() => void bio()} disabled={asking}>Unlock with {BIO}</BigButton>}
        <div className="flex min-h-14 items-end justify-center">{!onCancel && <TextButton onClick={() => void erase()}>{lock.pin ? 'Forgot PIN?' : "Can't open it?"}</TextButton>}</div>
      </div>
    </dialog>
  );
}

// ---------- settings ----------
const AFTER = [{ value: '0', label: 'Immediately' }, { value: '60', label: 'After 1 minute' }, { value: '300', label: 'After 5 minutes' }, { value: '900', label: 'After 15 minutes' }];

export function LockPage() {
  const { lock } = useStore().data.settings;
  const back = useBack();
  const [checked, setChecked] = useState(lock === null); // someone holding an open phone can't switch the lock off
  const [canBio, setCanBio] = useState<boolean | null>(null);
  const [setting, setSetting] = useState(false);
  useEffect(() => { void hasBiometrics().then(setCanBio); }, []);
  const save = (patch: Partial<Lock>) => {
    const next: Lock = { pin: null, passkey: null, after: 60, ...lock, ...patch };
    return patchSettings({ lock: next.pin || next.passkey ? next : null });
  };
  const bio = async (on: boolean) => {
    if (!on) { void save({ passkey: null }); return; }
    const id = await addPasskey();
    if (!id) { void askConfirm({ title: `${BIO} isn't on`, message: `Your ${DEVICE} didn't confirm it. ${ANDROID ? 'On Android, this needs a screen lock and a Google account. ' : APPLE ? 'On an iPhone, this needs iCloud Keychain turned on. ' : ''}You can use a PIN instead.`, confirm: 'OK', only: true }); return; }
    // Prove it opens before relying on it, so nobody is locked out by a passkey that doesn't work here.
    // The question also gives the phone the tap it wants before it shows the check.
    if (!(await askConfirm({ title: `Check ${BIO} once`, message: 'This makes sure it can open Kharchly.', confirm: 'Check' }))) return;
    if (!(await usePasskey(id))) { void askConfirm({ title: `${BIO} isn't on`, message: 'The check after setting it up didn\'t work, so it was left off. Try again, or use a PIN.', confirm: 'OK', only: true }); return; }
    if (await save({ passkey: id })) toast(`${BIO} is on`);
  };
  if (lock && !checked) return <Page title="App Lock" back={back}><LockScreen lock={lock} onOpen={() => setChecked(true)} onCancel={back.go} /></Page>;
  return (
    <Page title="App Lock" back={back}>
      <Group footer={lock && !lock.pin ? `Add a PIN too, so you can still get in if ${BIO} stops working.` : canBio === false ? `${BIO} isn't available in this browser. A PIN works everywhere.` : 'Use either one, or both.'}>
        {canBio !== false && <Switch label={BIO} checked={!!lock?.passkey} onChange={(on) => void bio(on)} />}
        <Switch label="PIN" checked={!!lock?.pin} onChange={(on) => { if (on) setSetting(true); else void save({ pin: null }); }} />
        {lock?.pin && <Row tint title="Change PIN" onClick={() => setSetting(true)} />}
      </Group>
      {lock && <Group footer="How long Kharchly can be in the background before it locks. It always locks when it's closed and opened again."><SelectField label="Lock" value={String(lock.after)} options={AFTER} onChange={(v) => void save({ after: Number(v) })} /></Group>}
      <p className="px-4 text-foot text-second">The lock keeps people who pick up your {DEVICE} out of Kharchly. It doesn't encrypt your data. If you forget the PIN, the only way back in is to erase Kharchly and restore a backup, so keep your recovery code or an exported backup outside the app first.</p>
      {setting && <PinSheet onClose={() => setSetting(false)} onSet={async (pin) => { if (await save({ pin })) toast(lock?.pin ? 'PIN changed' : 'PIN is on'); }} />}
    </Page>
  );
}

const PinSheet = ({ onClose, onSet }: { onClose: () => void; onSet: (p: PinHash) => Promise<void> }) => <Sheet title="Set a PIN" onClose={onClose}><NewPin onSet={onSet} /></Sheet>;
function NewPin({ onSet }: { onSet: (p: PinHash) => Promise<void> }) {
  const close = useCloseSheet();
  const [first, setFirst] = useState<string | null>(null);
  const [missed, setMissed] = useState(false);
  const step = async (pin: string) => {
    if (first === null) { setFirst(pin); setMissed(false); return true; }
    if (pin !== first) { setFirst(null); setMissed(true); return false; }
    await onSet(await makePin(pin));
    close();
    return true;
  };
  return (
    <div className="px-4 pt-3 pb-4">
      <p aria-live="polite" className={`text-center ${missed ? 'text-danger' : ''}`}>{missed ? "Those didn't match. Start again." : first === null ? 'Enter 4 digits' : 'Enter the same 4 digits again'}</p>
      <PinEntry done={step} />
    </div>
  );
}
