import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IoCheckmark, IoCloudOfflineOutline, IoCloudUploadOutline, IoCopyOutline, IoKeyOutline, IoLockClosedOutline } from 'react-icons/io5';
import { applyBackup, backUpNow, deleteCloud, fetchBackup, listFor, startCloud, stopCloud, useCloudNow } from '../lib/autobackup.ts';
import { CloudError, isLate, newCode, readCode, showCode, type Stored, type Trouble } from '../lib/cloud.ts';
import { clockTime, dayLabel, timeText, todayISO } from '../lib/dates.ts';
import { APPLE, DEVICE } from '../lib/device.ts';
import { patchSettings, useStore } from '../lib/store.ts';
import { EVERY, type Every } from '../lib/types.ts';
import { BigButton, Group, Row, Segmented, Well } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { askConfirm, Sheet, SheetBody, TextButton, useCloseSheet } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';
import { useBack, useUI } from '../ui/nav.ts';
import { LockScreen } from './Lock.tsx';

const WHY: Record<Trouble, string> = {
  offline: "The backup server can't be reached. Check your internet connection.",
  busy: 'The backup server is busy. Wait a few minutes, then try again.',
  full: 'The backup server has no space for new people right now. Export a backup file instead.',
  big: 'You have more data than Cloud Backup can hold. Export a backup file instead.',
  missing: "The backup server doesn't recognise this recovery code.",
  server: 'The backup server had a problem. Try again later.',
};
const whyText = (e: unknown) => WHY[e instanceof CloudError ? e.why : 'server'];
const problem = (title: string, message: string) => void askConfirm({ title, message, confirm: 'OK', only: true });

/** "Today, 14:05" */
export function momentLabel(at: number, today: string): string { const d = new Date(at); return `${dayLabel(todayISO(d), today)}, ${timeText(clockTime(d))}`; }
const FREQUENCY = EVERY.map(({ id, label }) => ({ id: String(id), label, ...(id === 14 ? { short: '14 days' } : {}) }));
const Dot = ({ children }: { children: ReactNode }) => <Well>{children}</Well>;

export function CloudPage() {
  const { today, data } = useStore();
  const { push } = useUI();
  const back = useBack();
  const { cloud, lock } = data.settings;
  const { busy, trouble } = useCloudNow();
  const [every, setEvery] = useState<Every>(7);
  const [sheet, setSheet] = useState<'new' | 'code' | 'restore' | null>(null);
  const [asking, setAsking] = useState(false);
  const close = () => setSheet(null);

  const start = async (code: string) => {
    const t = await startCloud(code, every);
    if (t) problem('Cloud Backup is on', `The first backup didn't work, so Kharchly will try again. ${WHY[t]}`); else toast('Cloud Backup is on and up to date');
  };
  const now = async () => {
    const t = await backUpNow();
    if (t === 'same') toast('Already backed up. Nothing has changed since.'); else if (t) problem("Couldn't back up", WHY[t]); else toast('Backed up');
  };
  const off = async () => {
    if (!(await askConfirm({ title: 'Turn off Cloud Backup?', confirm: 'Turn Off', message: `The backups you already have stay online. Save your recovery code first, because this ${DEVICE} will forget it.` }))) return;
    if (await stopCloud()) toast('Cloud Backup is off');
  };
  const erase = async () => {
    if (!(await askConfirm({ title: 'Delete your cloud backups?', confirm: 'Delete', danger: true, message: `This deletes every online copy and turns Cloud Backup off. What you have on this ${DEVICE} stays.` }))) return;
    const t = await deleteCloud();
    if (t) problem("Couldn't delete them", `Nothing was deleted. ${WHY[t]}`); else toast('Cloud backups deleted');
  };

  return (
    <Page title="Cloud Backup" back={back}>
      {!cloud ? (
        <>
          <Group>
            <Row icon={<Dot><IoCloudUploadOutline /></Dot>} title="Backs up by itself" subtitle="Lose or change your phone, and you can get everything back. It works between iPhone and Android." />
            <Row icon={<Dot><IoLockClosedOutline /></Dot>} title="Only you can read it" subtitle={`Your data is encrypted on this ${DEVICE} before it's sent. Nobody else can open it, not even the maker of Kharchly.`} />
            <Row icon={<Dot><IoKeyOutline /></Dot>} title="A code, not an account" subtitle="You get a recovery code to keep. If you lose it, nobody can open your backups for you." />
          </Group>
          <Group title="How often" footer="Kharchly backs up when you open it, because web apps can't work in the background."><div className="p-2"><Segmented label="How often" value={String(every)} options={FREQUENCY} onChange={(v) => setEvery(Number(v) as Every)} /></div></Group>
          <div className="mb-3"><BigButton onClick={() => setSheet('new')}>Turn On Cloud Backup</BigButton></div>
          <div className="mb-5 flex justify-center"><TextButton onClick={() => setSheet('restore')}>I Have a Recovery Code</TextButton></div>
        </>
      ) : (
        <>
          <Group footer={trouble && !busy ? `The last try didn't work. ${WHY[trouble]} Kharchly keeps trying when you open it.` : undefined}>
            <Row title="Last backup" value={<span className={trouble && !busy ? 'text-warn' : 'text-second'}>{cloud.last === null ? 'Not yet' : momentLabel(cloud.last, today)}</span>} />
            {busy ? <Row muted title="Backing up…" /> : <Row tint title="Back Up Now" onClick={() => void now()} />}
          </Group>
          <Group title="How often" footer="Kharchly backs up when you open it, if it's time and something has changed. The last five backups are kept."><div className="p-2"><Segmented label="How often" value={String(cloud.every)} options={FREQUENCY} onChange={(v) => void patchSettings({ cloud: { ...cloud, every: Number(v) as Every } })} /></div></Group>
          <Group footer="Your recovery code brings your data back on another device.">
            <Row title="Show Recovery Code" onClick={() => (lock ? setAsking(true) : setSheet('code'))} chevron />
            <Row title="Restore an Earlier Backup" onClick={() => setSheet('restore')} chevron />
          </Group>
          {!busy && <Group><Row tint title="Turn Off Cloud Backup" onClick={() => void off()} /><Row danger title="Delete My Cloud Backups" onClick={() => void erase()} /></Group>}
        </>
      )}
      <div className="flex justify-center"><TextButton onClick={() => push('privacy')}>How your data is handled</TextButton></div>
      {sheet === 'new' && <CodeSheet onClose={close} onSaved={(code) => void start(code)} />}
      {sheet === 'code' && cloud && <CodeSheet code={cloud.code} onClose={close} />}
      {sheet === 'restore' && <RestoreSheet {...(cloud ? { own: cloud.code } : {})} onClose={close} />}
      {asking && lock && <LockScreen lock={lock} onOpen={() => { setAsking(false); setSheet('code'); }} onCancel={() => setAsking(false)} />}
    </Page>
  );
}

// ---------- the recovery code ----------
/** Shows a code to keep. Without one it makes a new code, and nothing is turned on until the person says they've saved it. */
function CodeSheet({ code: given, onClose, onSaved }: { code?: string; onClose: () => void; onSaved?: (code: string) => void }) {
  return <Sheet title={onSaved ? 'Save Your Recovery Code' : 'Recovery Code'} onClose={onClose}><CodeBody given={given} onSaved={onSaved} /></Sheet>;
}
function CodeBody({ given, onSaved }: { given: string | undefined; onSaved: ((code: string) => void) | undefined }) {
  const close = useCloseSheet();
  const [code, setCode] = useState(given ?? '');
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => { if (!given) void newCode().then(setCode); }, []);
  const copy = async () => { try { await navigator.clipboard.writeText(showCode(code)); setCopied(true); } catch { setCopied(false); } };
  return (
    <SheetBody>
      <p className="mb-4 px-2 text-center text-second">This is the only way to open your backups on another device. Nobody can recover it for you.</p>
      <div className="card mb-3 rounded-[26px] px-4 pt-5 pb-3 text-center">
        <p className="mx-auto min-h-[60px] max-w-[290px] font-mono text-[21px] leading-[30px] font-semibold tracking-wide select-all" aria-label={`Recovery code ${[...code].join(' ')}`}>{showCode(code)}</p>
        <div className="mt-1 flex justify-center" aria-live="polite"><TextButton onClick={() => void copy()}>{copied ? <><IoCheckmark className="mr-1.5" aria-hidden />Copied</> : <><IoCopyOutline className="mr-1.5" aria-hidden />Copy Code</>}</TextButton></div>
        {copied === false && <p className="pb-2 text-sub text-danger">Couldn't copy it. Press and hold the code instead.</p>}
      </div>
      <p className="mb-5 px-2 text-sub text-second">{APPLE ? `A good place is the Passwords app on your ${DEVICE}. Tap +, enter Kharchly as the website or label, and paste the code as the password.` : 'A good place is a password manager, or paper you keep somewhere safe.'}</p>
      {onSaved && <div className="mb-3.5"><BigButton disabled={!code} onClick={() => { onSaved(code); close(); }}>I've Saved It</BigButton></div>}
    </SheetBody>
  );
}

// ---------- getting a backup back ----------
const sizeLabel = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
/** With `own` it lists this phone's backups. Without, it asks for a code first. */
export const RestoreSheet = ({ own, onClose }: { own?: string; onClose: () => void }) => (
  <Sheet tall title={own ? 'Restore a Backup' : 'Use a Recovery Code'} onClose={onClose}><RestoreBody own={own} /></Sheet>
);
function RestoreBody({ own }: { own: string | undefined }) {
  const { today, data } = useStore();
  const close = useCloseSheet();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<{ code: string; list: Stored[] } | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const look = async (text: string) => {
    if (busy) return;
    setError('');
    const code = await readCode(text);
    if (!code) { setError("That code isn't right. It has 28 letters and numbers, so look for one that's missing or mixed up."); return; }
    field.current?.blur();
    setBusy(true);
    try {
      const list = await listFor(code);
      if (!list.length) throw new CloudError('missing');
      setFound({ code, list });
    } catch (e) {
      setError(e instanceof CloudError && e.why === 'missing' ? 'There are no backups for this code. They may have been deleted, or not used for two years.' : whyText(e));
    }
    setBusy(false);
  };
  useEffect(() => { if (own) void look(own); }, []);
  const pick = async (b: Stored) => {
    if (busy || !found) return;
    const n = data.entries.length;
    const something = n + data.accounts.length + data.goals.length + data.recurring.length + data.flows.length > 0;
    if (something && !(await askConfirm({ title: 'Replace everything?', confirm: 'Replace', danger: true, message: `The backup from ${momentLabel(b.at, today)} replaces ${n ? `the ${n} ${n === 1 ? 'expense' : 'expenses'} now on this ${DEVICE}, along with your` : 'your'} accounts, goals and settings.` }))) return;
    setBusy(true); setError('');
    try {
      const parsed = await fetchBackup(found.code, b.at);
      if (!parsed.ok) { setError(parsed.error); setBusy(false); return; }
      close();
      toast((await applyBackup(parsed, own ? null : { code: found.code, newest: found.list[0]!.at })) ? (own ? 'Backup restored' : 'Welcome back. Cloud Backup is on here too.') : "Couldn't restore the backup. Nothing was changed.");
    } catch (e) { setError(whyText(e)); setBusy(false); }
  };
  return (
    <SheetBody>
      {!own && !found && (
        <>
          <label className="card block rounded-[26px] px-4 py-3">
            <span className="block text-sub font-semibold text-second">Recovery code</span>
            <textarea ref={field} rows={2} value={typed} autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="search" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
              onChange={(e: any) => { setTyped(e.target.value); setError(''); }} onKeyDown={(e: any) => { if (e.key === 'Enter') { e.preventDefault(); void look(typed); } }}
              className="mt-1 block w-full max-w-[290px] resize-none bg-transparent font-mono text-[19px] leading-[28px] uppercase outline-none" />
          </label>
          {error && <p role="alert" className="px-4 pt-3 text-sub text-danger">{error}</p>}
          <div className="mt-4"><BigButton disabled={!typed.trim() || busy} onClick={() => void look(typed)}>{busy ? 'Looking…' : 'Find My Backups'}</BigButton></div>
          <p className="px-4 pt-4 text-foot text-second">It's the code you saved when you turned on Cloud Backup. Afterwards, use Kharchly on one device only. Two with the same code would push out each other's backups.</p>
        </>
      )}
      {own && !found && (error ? <p role="alert" className="px-4 py-6 text-center text-danger">{error}</p> : <p className="px-4 py-6 text-center text-second">Looking for your backups…</p>)}
      {found && (
        <Group title={busy ? 'Restoring…' : 'Choose a backup'} footer={error ? <span role="alert" className="text-danger">{error}</span> : undefined}>
          {found.list.map((b, i) => <Row key={b.at} title={momentLabel(b.at, today)} subtitle={i === 0 ? 'Newest' : undefined} value={<span className="text-sub text-second">{sizeLabel(b.size)}</span>} onClick={() => void pick(b)} chevron muted={busy} />)}
        </Group>
      )}
    </SheetBody>
  );
}

/** Shown on Home once backups have been failing for a few days. */
export function CloudNotice() {
  const { today, data } = useStore();
  const { push } = useUI();
  const { trouble, busy } = useCloudNow();
  const { cloud } = data.settings;
  if (!cloud || !trouble || busy || !isLate(cloud, today)) return null;
  return <Group><Row icon={<Dot><IoCloudOfflineOutline /></Dot>} title="Cloud Backup isn't working" subtitle={cloud.last === null ? "Kharchly hasn't been able to back up yet." : `The last backup was ${momentLabel(cloud.last, today).replace(/^(Today|Yesterday)/, (d) => d.toLowerCase())}.`} onClick={() => push('cloud')} chevron /></Group>;
}
