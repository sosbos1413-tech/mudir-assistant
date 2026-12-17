// رسائل قصيرة، وحوار تأكيد، والإضافة السريعة، وجلسة القفل.

import { createContext } from 'preact';
import { Box } from './lib/box';
import type { PrimaryCal } from './lib/types';

// ——— رسالة قصيرة ———
export interface ToastMsg {
  id: number;
  text: string;
  tone: 'ok' | 'error';
}
export const toastBox = new Box<ToastMsg | null>(null);
let toastSeq = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string, tone: ToastMsg['tone'] = 'ok') {
  const id = ++toastSeq;
  toastBox.set({ id, text, tone });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (toastBox.value?.id === id) toastBox.set(null);
  }, 3200);
}

// ——— حوار تأكيد ———
export interface ConfirmOpts {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}
export const confirmBox = new Box<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);

export function confirmDialog(o: ConfirmOpts): Promise<boolean> {
  return new Promise((resolve) => confirmBox.set({ ...o, resolve }));
}

// ——— الإضافة السريعة ———
export const quickAddBox = new Box(false);

// ——— تحديث التطبيق ———
export const updateBox = new Box<null | (() => void)>(null);

// ——— الجلسة ———
export type Phase = 'loading' | 'onboarding' | 'locked' | 'unlocked' | 'error';
export const sessionBox = new Box<Phase>('loading');
export const lockNow = () => sessionBox.set('locked');

// ——— التفضيلات المؤثرة في العرض ———
export interface Prefs {
  primaryCal: PrimaryCal;
}
export const PrefsContext = createContext<Prefs>({ primaryCal: 'hijri' });
