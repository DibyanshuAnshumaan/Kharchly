import { useEffect, useRef, useState } from 'react';
import { IoCameraOutline, IoShareOutline, IoTrashOutline } from 'react-icons/io5';
import { ANDROID, DEVICE } from '../lib/device.ts';
import { latest } from '../lib/index.ts';
import { PictureError, takePicture } from '../lib/picture.ts';
import { eraseReceipts, MOST, pictureOf, removeReceipts, strays, totalOf, useReceipts, type Fresh, type Picture } from '../lib/receipts.ts';
import { hand, useData } from '../lib/store.ts';
import { shortDate } from '../lib/dates.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { AddMore, Group, Row } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { askChoice, askConfirm, RoundButton, Sheet, useCloseSheet } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';
import { act, useBack } from '../ui/nav.ts';

/** The address of a picture while it's on the screen. Empty until it's there, `gone` when it can't be read. */
function useAddress(p: Picture, small: boolean): { url: string; gone: boolean } {
  const [at, setAt] = useState({ url: '', gone: false });
  useEffect(() => {
    let url = '', left = false;
    pictureOf(p, small).then((b) => { if (left) return; if (b) url = URL.createObjectURL(b); setAt({ url, gone: !b }); }, () => { if (!left) setAt({ url: '', gone: true }); });
    return () => { left = true; if (url) URL.revokeObjectURL(url); };
  }, [p.id, small]);
  return at;
}
const Thumb = ({ picture, className }: { picture: Picture; className: string }) => { const { url } = useAddress(picture, true); return <span className={`block shrink-0 overflow-hidden border border-line bg-fill ${className}`}>{url && <img src={url} alt="" decoding="async" className="size-full object-cover object-top" />}</span>; };

/** Adds a receipt or a payment screenshot. An iPhone asks by itself whether to take a photo or choose one. Android doesn't, so there Kharchly asks. */
export function PictureButton({ count, busy, onBusy, onAdd }: { count: number; busy: boolean; onBusy: (b: boolean) => void; onAdd: (p: Fresh[]) => void }) {
  const choose = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  const start = async () => {
    if (count >= MOST) { void askConfirm({ title: `${MOST} pictures is the most`, message: 'Remove one from this expense first.', confirm: 'OK', only: true }); return; }
    if (!ANDROID) { choose.current?.click(); return; }
    const from = await askChoice({ title: 'Add a receipt', message: `It stays on this ${DEVICE}, and is never part of a backup.`, choices: [{ value: 'choose', label: 'Choose a Photo or Screenshot', look: 'main' }, { value: 'camera', label: 'Take a Photo' }, { value: 'back', label: 'Cancel' }] });
    if (from === 'choose') choose.current?.click(); else if (from === 'camera') camera.current?.click();
  };
  const take = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])].slice(0, MOST - count); input.value = '';
    if (!files.length) return;
    onBusy(true);
    const done: Fresh[] = []; let problem = '';
    for (const f of files) try { done.push(await takePicture(f)); } catch (e) { if (!(e instanceof PictureError)) console.error(e); problem = e instanceof PictureError ? e.message : "Kharchly can't open that file. Choose a photo or a screenshot."; } // one after another: a small phone has room for one at a time
    onBusy(false);
    if (done.length) onAdd(done);
    if (problem) void askConfirm({ title: done.length ? "Couldn't add one of them" : "Couldn't add that", message: problem, confirm: 'OK', only: true });
  };
  return (
    <>
      <RoundButton label="Add a receipt" disabled={busy} onClick={() => void start()}><IoCameraOutline aria-hidden /></RoundButton>
      <input ref={choose} type="file" accept="image/*" multiple hidden aria-label="Receipt picture" onChange={(e: any) => void take(e.target)} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Receipt photo" onChange={(e: any) => void take(e.target)} />
    </>
  );
}
/** An expense's pictures, in the form. The smallest screens have no room for them and show a button with their number instead. */
export function Pictures({ list, busy, onOpen }: { list: Picture[]; busy: boolean; onOpen: (id: string) => void }) {
  return (
    <div role="group" aria-label="Receipts" className="no-bar -mx-4 h-[54px] shrink-0 overflow-x-auto px-4 tiny:hidden">
      <div className="mx-auto flex h-full w-max items-center gap-2">
        {list.map((p, i) => <button key={p.id} type="button" onClick={() => onOpen(p.id)} aria-label={`Receipt ${i + 1}`} className="active:opacity-60"><Thumb picture={p} className="size-[50px] rounded-[14px]" /></button>)}
        {busy && <span role="status" className="px-3 text-sub text-second">Adding the picture…</span>}
      </div>
    </div>
  );
}

// ---------- as big as the screen ----------
export function PictureSheet({ list, first, onRemove, onClose }: { list: Picture[]; first: string; onRemove?: (p: Picture) => void; onClose: () => void }) {
  const [at, setAt] = useState(() => Math.max(0, list.findIndex((p) => p.id === first)));
  const now = list[Math.min(at, list.length - 1)];
  const share = async () => { const b = now && await pictureOf(now, false); if (b) await hand(new File([b], 'Receipt.jpg', { type: b.type })); else toast("That picture isn't there any more."); };
  return (
    <Sheet tall title={list.length > 1 ? `${Math.min(at, list.length - 1) + 1} of ${list.length}` : 'Receipt'} onClose={onClose}
      trailing={<div className="flex gap-2"><RoundButton label="Share" onClick={() => void share()}><IoShareOutline aria-hidden /></RoundButton>{onRemove && now && <RemoveButton last={list.length === 1} onClick={() => onRemove(now)} />}</div>}>
      <Pages list={list} first={at} onPage={setAt} />
    </Sheet>
  );
}
const RemoveButton = ({ last, onClick }: { last: boolean; onClick: () => void }) => { const close = useCloseSheet(); return <RoundButton danger label="Remove" onClick={() => { onClick(); if (last) close(); }}><IoTrashOutline aria-hidden /></RoundButton>; };
/** Swipe for the next one. Tap twice, or pinch, to look closer. */
function Pages({ list, first, onPage }: { list: Picture[]; first: number; onPage: (i: number) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const [close, setClose] = useState(false);
  useEffect(() => { const r = row.current; if (r) r.scrollLeft = first * r.clientWidth; }, []);
  return (
    <div ref={row} data-pictures="" onScroll={(e: any) => { const r = e.currentTarget; const i = Math.round(r.scrollLeft / Math.max(1, r.clientWidth)); if (!close) onPage(i); }}
      className={`no-bar flex min-h-0 flex-1 snap-x snap-mandatory ${close ? 'overflow-hidden' : 'overflow-x-auto'} overscroll-contain`}>
      {list.map((p) => <BigPicture key={p.id} picture={p} onClose={setClose} />)}
    </div>
  );
}
function BigPicture({ picture, onClose }: { picture: Picture; onClose: (near: boolean) => void }) {
  const { url, gone } = useAddress(picture, false);
  const [near, setNear] = useState<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null), last = useRef({ t: 0, x: 0, y: 0 });
  useEffect(() => { const b = box.current; if (b && near) { b.scrollLeft = near.x * b.scrollWidth - b.clientWidth / 2; b.scrollTop = near.y * b.scrollHeight - b.clientHeight / 2; } }, [near]);
  const look = (e: any) => {
    const was = last.current; last.current = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    if (e.timeStamp - was.t > 350 || Math.hypot(e.clientX - was.x, e.clientY - was.y) > 40) return;
    last.current.t = 0;
    const r = e.target.closest('img')?.getBoundingClientRect() ?? box.current!.getBoundingClientRect();
    const next = near ? null : { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    setNear(next); onClose(next !== null);
  };
  return (
    <div ref={box} onClick={look} style={{ touchAction: 'pan-x pan-y pinch-zoom' }} className={`h-full w-full shrink-0 snap-center overscroll-contain ${near ? 'overflow-auto' : 'overflow-hidden'}`}>
      {url && <img src={url} alt="Receipt" decoding="async" className={near ? 'max-w-none' : 'size-full object-contain px-2 pb-[max(12px,env(safe-area-inset-bottom))]'} style={near ? { width: '270%' } : undefined} />}
      {gone && <p className="px-8 py-20 text-center text-second">This picture isn't on this {DEVICE} any more.</p>}
    </div>
  );
}

// ---------- all of them ----------
const mb = (bytes: number) => (bytes < 100_000 ? 'under 0.1 MB' : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`);
const STEP = 40;
export function ReceiptsPage() {
  const data = useData(), all = useReceipts(), { find } = useCategories();
  const [shown, setShown] = useState(STEP);
  const { count, size } = totalOf(all), lost = strays(all, data.entries);
  const list = count ? latest(data.entries.filter((e) => all.has(e.id))) : [];
  return (
    <Page title="Receipts" back={useBack()}>
      <Group footer={`Receipts stay on this ${DEVICE}. They aren't part of Cloud Backup or exported files, so they don't move to a new device. Share any you need to keep elsewhere.`}>
        <Row title="Pictures" value={<span className="text-second">{count ? `${count}, ${mb(size)}` : 'None'}</span>} />
      </Group>
      {lost.length > 0 && <Group footer="They belong to expenses that aren't in Kharchly any more, for example after importing an older backup."><Row danger title={`Delete ${lost.length} Without an Expense`} onClick={async () => { if (await askConfirm({ title: 'Delete these pictures?', message: "This can't be undone.", confirm: 'Delete', danger: true })) void removeReceipts(lost); }} /></Group>}
      {!list.length && <p className="px-4 text-second">Tap the camera in Quick Add, or in any expense, to add a receipt or a payment screenshot.</p>}
      {list.length > 0 && (
        <Group title="Expenses with receipts">
          {list.slice(0, shown).map((e) => { const has = all.get(e.id)!, c = find(e.categoryId); return <Row key={e.id} icon={<Thumb picture={has[0]!} className="size-[38px] rounded-[10px]" />} title={e.note || c.name} subtitle={`${shortDate(e.date, e.date)}${has.length > 1 ? `, ${has.length} pictures` : ''}`} value={<span className="tabular-nums">{formatINR(e.amount)}</span>} onClick={() => act.edit(e)} />; })}
        </Group>
      )}
      {list.length > shown && <AddMore onClick={() => setShown(shown + STEP)} />}
      {count > 0 && <Group><Row danger title="Delete All Receipts" onClick={async () => { if (await askConfirm({ title: 'Delete all receipts?', message: 'This deletes every picture from Kharchly. The expenses stay, and so does anything in your photos.', confirm: 'Delete', danger: true })) { await eraseReceipts(); toast('Receipts deleted'); } }} /></Group>}
    </Page>
  );
}
