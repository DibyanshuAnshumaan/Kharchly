import { useEffect, useState } from 'react';
import { ANDROID, APPLE, installed, MAC_SAFARI } from '../lib/device.ts';

interface Offer extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
const offer = (): Offer | null => (window as { kharchlyInstall?: Offer | null }).kharchlyInstall ?? null;
/** 'button' when the browser can install it straight away, 'steps' when the person does it from the browser's menu. */
export type Install = 'button' | 'steps' | null;
const now = (): Install => (installed() ? null : offer() ? 'button' : APPLE || ANDROID || MAC_SAFARI ? 'steps' : null);

export function useInstall(): { how: Install; ask: () => Promise<boolean> } {
  const [how, setHow] = useState(now);
  useEffect(() => { const on = () => setHow(now()); addEventListener('kharchly-install', on); return () => removeEventListener('kharchly-install', on); }, []);
  /** The browser's own question. An offer can be used only once. */
  const ask = async () => {
    const o = offer(); if (!o) return false;
    (window as { kharchlyInstall?: Offer | null }).kharchlyInstall = null;
    await o.prompt();
    const yes = (await o.userChoice).outcome === 'accepted';
    dispatchEvent(new Event('kharchly-install'));
    return yes;
  };
  return { how, ask };
}
