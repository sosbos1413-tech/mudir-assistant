// هيكل البيانات. كل سجل له معرّف وتاريخ إنشاء وتحديث، و demo للأمثلة.

import type { ISODate } from './dates';

export interface BaseRec {
  id: string;
  createdAt: string;
  updatedAt: string;
  demo?: boolean;
}

export interface Office extends BaseRec {
  name: string;
  order: number;
  archived: boolean;
  headTitle?: string;
  phones?: string[];
  notes?: string;
  lastContactAt?: string | null;
}

export interface Staff extends BaseRec {
  name: string;
  title?: string;
  phone?: string;
  active: boolean;
}

export type Priority = 'urgent2' | 'urgent' | 'normal';
export type TaskStatus = 'new' | 'doing' | 'waitingParty' | 'waitingMe' | 'done' | 'cancelled';

export interface TaskStep {
  id: string;
  text: string;
  done: boolean;
}

export interface LogEntry {
  at: string;
  text: string;
  /** تاريخ مرتبط بالسطر (مثل تاريخ التأجيل)، يُعرض بالتقويمين */
  date?: ISODate;
}

export interface SourceRef {
  type: 'event' | 'directive' | 'note' | 'transaction';
  id: string;
}

/** حالة التذكير: أُغلق عند وقت إطلاق معيّن، أو أُجّل إلى وقت. يتجدد تلقائيًا إن تغيّر الموعد. */
export interface ReminderState {
  /** وقت الإطلاق (ISO) الذي أغلقه المدير بـ«تم» */
  remindAck?: string | null;
  /** «ذكّرني لاحقًا»: يخص وقت إطلاق بعينه */
  snooze?: { fireAt: string; until: string } | null;
}

export interface Task extends BaseRec, ReminderState {
  title: string;
  txnNo?: string;
  txnDate?: ISODate | null;
  officeId?: string | null;
  action?: string;
  /** null = المدير نفسه */
  assigneeId: string | null;
  dueAt?: string | null;
  /** موعد بلا وقت محدد: يُحفظ بنهاية اليوم ويُعرض تاريخه فقط */
  allDay?: boolean;
  /** دقائق قبل الموعد، أو null بلا تذكير */
  remindBefore?: number | null;
  priority: Priority;
  status: TaskStatus;
  steps: TaskStep[];
  notes?: string;
  attachmentIds: string[];
  log: LogEntry[];
  source?: SourceRef | null;
  doneAt?: string | null;
}

export interface Decision {
  id: string;
  text: string;
  taskId?: string | null;
}

export interface EventRec extends BaseRec, ReminderState {
  title: string;
  startAt: string;
  durationMin: number;
  place?: string;
  link?: string;
  attendees: string[];
  agenda?: string;
  bring?: string;
  remindBefore?: number | null;
  minutes?: string;
  decisions: Decision[];
}

export type DirectiveStatus = 'open' | 'done' | 'cancelled';

export interface Directive extends BaseRec {
  text: string;
  date: ISODate;
  staffId: string | null;
  status: DirectiveStatus;
  taskId?: string | null;
}

export interface Followup extends BaseRec {
  staffId: string;
  taskId?: string | null;
  at: string;
  result?: string;
  remindAt?: string | null;
}

export interface Transaction extends BaseRec {
  direction: 'in' | 'out';
  no: string;
  date?: ISODate | null;
  officeId?: string | null;
  subject: string;
  taskIds: string[];
}

export interface Note extends BaseRec {
  text: string;
  audioId?: string | null;
  taskId?: string | null;
}

export interface Contact extends BaseRec {
  name: string;
  role?: string;
  phones: string[];
  group?: string;
}

export interface Attachment extends BaseRec {
  blob: Blob;
  mime: string;
  name: string;
  size: number;
  owner: { type: string; id: string };
}

export type Theme = 'system' | 'light' | 'dark';
export type PrimaryCal = 'hijri' | 'greg';

export interface Settings {
  id: 'app';
  createdAt: string;
  updatedAt: string;
  // القفل (لا يدخل في النسخة الاحتياطية)
  pinHash?: string;
  pinSalt?: string;
  pinIterations?: number;
  pinLength?: number;
  bioCredId?: string | null;
  failedAttempts: number;
  lockoutUntil?: string | null;
  // التفضيلات
  autoLockMin: number;
  theme: Theme;
  primaryCal: PrimaryCal;
  reminderDefaults: { taskMin: number; eventMin: number };
  /** إشعار الجوال بلا عنوان المهمة أو الموعد (يظهر على شاشة القفل) */
  notifyPrivate: boolean;
  backupReminder: boolean;
  lastBackupAt?: string | null;
  lastWeeklySummaryAt?: string | null;
  seeded: Record<string, boolean>;
}

export interface StoreMap {
  settings: Settings;
  offices: Office;
  staff: Staff;
  tasks: Task;
  events: EventRec;
  directives: Directive;
  followups: Followup;
  transactions: Transaction;
  notes: Note;
  contacts: Contact;
  attachments: Attachment;
}

export type StoreName = keyof StoreMap;
export type DataStoreName = Exclude<StoreName, 'settings'>;

export const DATA_STORES: DataStoreName[] = [
  'offices',
  'staff',
  'tasks',
  'events',
  'directives',
  'followups',
  'transactions',
  'notes',
  'contacts',
  'attachments',
];

export const SECURITY_SETTING_KEYS = [
  'pinHash',
  'pinSalt',
  'pinIterations',
  'pinLength',
  'bioCredId',
  'failedAttempts',
  'lockoutUntil',
] as const;

export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent2: 'عاجل جدًا',
  urgent: 'عاجل',
  normal: 'عادي',
};

export const STATUS_LABEL: Record<TaskStatus, string> = {
  new: 'جديدة',
  doing: 'قيد التنفيذ',
  waitingParty: 'بانتظار رد جهة',
  waitingMe: 'بانتظار قراري',
  done: 'منجزة',
  cancelled: 'ملغاة',
};
