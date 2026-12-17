// النافذة السفلية، وحوار التأكيد، والرسالة القصيرة، وشريط التحديث.

import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { useBox } from '../lib/box';
import { confirmBox, toastBox, updateBox } from '../ui';
import { Icon } from './Icon';

let openSheets = 0;

function useModal(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    openSheets++;
    document.body.style.overflow = 'hidden';
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (--openSheets === 0) document.body.style.overflow = '';
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

interface SheetProps {
  title: string;
  onClose: () => void;
  onBack?: () => void;
  footer?: ComponentChildren;
  children: ComponentChildren;
}

export function Sheet({ title, onClose, onBack, footer, children }: SheetProps) {
  const ref = useModal(onClose);
  return (
    <div class="sheet-wrap" role="dialog" aria-modal="true" aria-label={title}>
      <div class="backdrop" onClick={onClose} />
      <div class="sheet" ref={ref} tabIndex={-1}>
        <div class="sheet-handle" />
        <div class="sheet-head">
          {onBack && (
            <button class="icon-btn" aria-label="رجوع" onClick={onBack}>
              <Icon name="back" />
            </button>
          )}
          <h2>{title}</h2>
          <button class="icon-btn" aria-label="إغلاق" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div class="sheet-body">{children}</div>
        {footer && <div class="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmHost() {
  const req = useBox(confirmBox);
  if (!req) return null;
  const done = (v: boolean) => {
    confirmBox.set(null);
    req.resolve(v);
  };
  return <ConfirmDialog req={req} done={done} />;
}

function ConfirmDialog({ req, done }: { req: NonNullable<typeof confirmBox.value>; done: (v: boolean) => void }) {
  const ref = useModal(() => done(false));
  return (
    <div class="dialog-wrap" role="alertdialog" aria-modal="true" aria-label={req.title}>
      <div class="backdrop" onClick={() => done(false)} />
      <div class="dialog" ref={ref} tabIndex={-1}>
        <h2>{req.title}</h2>
        {req.message && <p>{req.message}</p>}
        <div class="btn-row">
          <button class={'btn' + (req.danger ? ' danger' : '')} onClick={() => done(true)}>
            {req.confirmText ?? 'تأكيد'}
          </button>
          <button class="btn secondary" onClick={() => done(false)}>
            {req.cancelText ?? 'إلغاء'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Toast() {
  const t = useBox(toastBox);
  if (!t) return null;
  return (
    <div
      class={'toast' + (t.tone === 'error' ? ' error' : '') + (t.action ? ' has-action' : '')}
      role="status"
      aria-live="polite"
      key={t.id}
    >
      <span>{t.text}</span>
      {t.action && (
        <button
          type="button"
          class="toast-action"
          onClick={() => {
            toastBox.set(null);
            t.action!.run();
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}

export function UpdateBar() {
  const update = useBox(updateBox);
  if (!update) return null;
  return (
    <div class="update-bar" role="status">
      <Icon name="download" />
      <span>يتوفر تحديث جديد للتطبيق</span>
      <button class="btn" onClick={update}>
        تحديث
      </button>
      <button class="icon-btn" aria-label="لاحقًا" onClick={() => updateBox.set(null)}>
        <Icon name="x" />
      </button>
    </div>
  );
}
