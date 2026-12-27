import type { ReactNode } from 'react';
import { HAS_CLOUD } from '../lib/autobackup.ts';
import { DEVICE } from '../lib/device.ts';
import { Group } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { useBack } from '../ui/nav.ts';

// The same text is in PRIVACY.md. Change both together.
const Part = ({ title, children }: { title: string; children: ReactNode }) => <Group title={title}><div className="space-y-2.5 px-4 py-3.5 select-text">{children}</div></Group>;

export function Privacy() {
  return (
    <Page title="Your Data" back={useBack()}>
      <Part title={`On your ${DEVICE}`}>
        <p>Everything you enter is kept on this {DEVICE}. Kharchly has no accounts, ads, trackers or analytics.</p>
        <p>Files you export, such as a backup or an Excel sheet, aren't encrypted. Keep them somewhere private.</p>
      </Part>
      <Part title="Receipts and payment screenshots">
        <p>Pictures you add stay on this {DEVICE}. They are never sent anywhere, and are left out of Cloud Backup and exported files.</p>
        <p>Kharchly keeps a smaller copy, without the place and time a photo carries inside. The original in your photos isn't touched. A picture leaves this {DEVICE} only when you share it yourself.</p>
        <p>On Android you can share a screenshot to Kharchly from another app. It goes straight to Kharchly on this {DEVICE}, and is saved only if you save the expense.</p>
      </Part>
      <Part title="Reminders to friends, and trips">
        <p>Remind writes a message for you. It opens in the app you choose, such as WhatsApp, and is sent only when you send it there. From then on, that app's own rules apply.</p>
        <p>Exchange rates are the ones you type. Kharchly doesn't look them up, so nobody learns where you travel.</p>
        <p>The Emergency Fund is a note of what you put aside. Kharchly isn't connected to any bank and can't move money.</p>
      </Part>
      {HAS_CLOUD && (
        <>
          <Part title="Cloud Backup, if you turn it on">
            <p>Your data is encrypted on this {DEVICE}, with a key made from your recovery code. Only the encrypted copy is sent. The code and the key never leave this {DEVICE} unless you copy the code yourself.</p>
            <p>Nobody else can read a backup, including the maker of Kharchly and Cloudflare, the company whose servers store it. That also means nobody can help if you lose the code.</p>
            <p>The code that does all this is public on GitHub, so anyone can check it.</p>
          </Part>
          <Part title="What the server can see">
            <p>A random-looking name for your backups, when each one was made, and its size. It isn't told your name, email or phone number.</p>
            <p>Your internet address reaches Cloudflare, as it does with any website. To stop misuse, the server keeps a scrambled mark of that address for up to two days. The mark isn't linked to your backups.</p>
          </Part>
          <Part title="How long it's kept">
            <p>Your last five backups are kept. Backups that haven't been added to for two years are deleted.</p>
            <p>Delete My Cloud Backups, on the Cloud Backup page, removes them all at once. Encrypted traces can stay in Cloudflare's own safety copies for up to 30 days.</p>
          </Part>
        </>
      )}
      <Part title="Loading the app">
        <p>The app comes from GitHub Pages. GitHub sees your internet address when Kharchly is installed or checks for an update, but never your expenses.</p>
      </Part>
      <Part title="Questions">
        <p>Kharchly is made by Dibyanshu Anshumaan. Ask anything by <a className="font-medium text-tint underline" href="https://github.com/DibyanshuAnshumaan/Kharchly/issues" target="_blank" rel="noreferrer">opening an issue on GitHub</a>. Issues are public, so never post your recovery code or your expenses there.</p>
      </Part>
      <p className="text-center text-foot text-second">Last changed 28 December 2026</p>
    </Page>
  );
}
