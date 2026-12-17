import type { ComponentChildren } from 'preact';
import { goBack } from '../lib/router';
import { Icon } from './Icon';

interface Props {
  title: string;
  /** المسار الأم للرجوع؛ يظهر زر الرجوع عند وجوده */
  back?: string;
  /** بديل للرجوع الافتراضي (مثل سؤال «تجاهل التعديلات؟») */
  onBack?: () => void;
  actions?: ComponentChildren;
  class?: string;
  children?: ComponentChildren;
}

export function Header({ title, back, onBack, actions, class: cls, children }: Props) {
  return (
    <header class={'hdr' + (cls ? ' ' + cls : '')}>
      <div class="hdr-row">
        {back !== undefined && (
          <button class="icon-btn" aria-label="رجوع" onClick={() => (onBack ? onBack() : goBack(back))}>
            <Icon name="back" />
          </button>
        )}
        <h1>{title}</h1>
        {actions && <div class="hdr-actions">{actions}</div>}
      </div>
      {children}
    </header>
  );
}
