// رسائل قصيرة، وحوار تأكيد، والإضافة السريعة، وجلسة القفل.

import { createContext } from 'preact';
import { Box } from './lib/box';
import type { PrimaryCal, Priority } from './lib/types';

// ——— رسالة قصيرة ———
export interface ToastAction {
  label: string;
  run: () => void;
}
export interface ToastMsg {
  id: number;
  text: string;
  tone: 'ok' | 'error';
  action?: ToastAction;
}
export const toastBox = new Box<ToastMsg | null>(null);
let toastSeq = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** رسالة قصيرة، مع زر اختياري مثل «تراجع» (تبقى مدة أطول حتى يُلحق بها). */
export function toast(text: string, tone: ToastMsg['tone'] = 'ok', action?: ToastAction) {
  const id = ++toastSeq;
  toastBox.set({ id, text, tone, action });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => {
      if (toastBox.value?.id === id) toastBox.set(null);
    },
    action ? 6000 : 3200,
  );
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

/** ما كُتب في الإضافة السريعة، يُنقل إلى نموذج المهمة الكامل. */
export interface TaskDraft {
  title: string;
  date: string;
  time: string;
  priority: Priority;
  assignee: string;
}
export const taskDraftBox = new Box<TaskDraft | null>(null);

/** ما كُتب في الإضافة السريعة للموعد، يُنقل إلى نموذجه الكامل. */
export interface EventDraft {
  title: string;
  date: string;
  time: string;
  duration: number;
}
export const eventDraftBox = new Box<EventDraft | null>(null);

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
