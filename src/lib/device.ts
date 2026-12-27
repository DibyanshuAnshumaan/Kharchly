// What the app is running on, so its words and steps match the thing in the person's hand.
const ua = navigator.userAgent;
export type OS = 'iphone' | 'ipad' | 'android' | 'other';
export const osOf = (agent: string, touchMac = false): OS =>
  /iPhone|iPod/.test(agent) ? 'iphone' : /iPad/.test(agent) || touchMac ? 'ipad' : /Android/.test(agent) ? 'android' : 'other';
export const OS_NAME: OS = osOf(ua, navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // an iPad calls itself a Mac
export const APPLE = OS_NAME === 'iphone' || OS_NAME === 'ipad';
export const ANDROID = OS_NAME === 'android';
/** Safari on a Mac installs web apps from its own menu, and never offers to by itself. */
export const MAC_SAFARI = OS_NAME === 'other' && /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrom|Edg|Firefox/.test(ua);
/** "this iPhone", "this phone", "this tablet", "this computer", "this device" */
export const deviceWord = (os: OS, agent: string): string => (os === 'iphone' ? 'iPhone' : os === 'ipad' ? 'iPad' : os === 'android' ? (/Mobile/.test(agent) ? 'phone' : 'tablet') : /Windows|Macintosh|CrOS|X11/.test(agent) ? 'computer' : 'device');
export const DEVICE = deviceWord(OS_NAME, ua);
/** Where a backup file is safe if the phone is lost. */
export const SAFE_PLACE = APPLE ? 'in Files or iCloud Drive' : ANDROID ? 'in Google Drive' : 'on another device';

export type Browser = 'chrome' | 'samsung' | 'firefox' | 'inside';
/** `inside` is a page opened within another app, such as a chat. It can't install anything, and it keeps its own data. */
export const browserOf = (agent: string): Browser =>
  /; wv\)|FBAN|FBAV|Instagram/.test(agent) ? 'inside' : /SamsungBrowser/.test(agent) ? 'samsung' : /Firefox/.test(agent) ? 'firefox' : 'chrome';
export const BROWSER = browserOf(ua);
/** Opened from its icon, and not in a browser tab. */
export const installed = (): boolean => ['standalone', 'fullscreen', 'minimal-ui'].some((m) => matchMedia(`(display-mode: ${m})`).matches) || (navigator as { standalone?: boolean }).standalone === true;
export const CAN_BUZZ = ANDROID && typeof navigator.vibrate === 'function';
