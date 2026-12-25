import { useRef, useState } from 'react';
import { exportBackup, getState } from '../lib/store.ts';
import { BigButton, Empty, Group, Row } from '../ui/List.tsx';
import { AlertHost } from '../ui/Sheet.tsx';
import { ToastHost } from '../ui/Toast.tsx';
import { LockScreen } from './Lock.tsx';
import { importFile } from './Settings.tsx';

const again = () => { location.hash = '#/home'; location.reload(); };
/** Takes over when a screen can't be drawn, so nobody is left with an empty page and no way to their data. */
export function Crash() {
  const { lock } = getState().data.settings;
  const [open, setOpen] = useState(!lock);
  const file = useRef<HTMLInputElement>(null);
  if (lock && !open) return <><LockScreen lock={lock} onOpen={() => setOpen(true)} /><AlertHost /></>;
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col justify-center px-4">
      <Empty icon="shield" title="Something went wrong"><p>This screen couldn't be shown. Nothing has been deleted.</p></Empty>
      <Group footer="If trying again doesn't help, save a backup file first. Then import an older one.">
        <Row tint title="Save a Backup File" onClick={() => void exportBackup()} />
        <Row tint title="Import Backup" onClick={() => file.current?.click()} />
      </Group>
      <BigButton onClick={again}>Try Again</BigButton>
      <input ref={file} type="file" accept=".json,application/json" aria-label="Backup file" hidden onChange={(e: any) => void importFile(e.target).then((done) => { if (done) again(); })} />
      <ToastHost /><AlertHost />
    </main>
  );
}
