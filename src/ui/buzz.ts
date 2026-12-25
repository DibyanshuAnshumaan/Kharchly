import { CAN_BUZZ } from '../lib/device.ts';
import { getState } from '../lib/store.ts';
/** A short buzz under the finger, if the person turned it on. */
export const buzz = (ms = 8): void => { if (CAN_BUZZ && getState().data.settings.phone.buzz) navigator.vibrate(ms); };
