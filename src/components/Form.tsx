import type { ComponentChildren } from 'preact';
import { Icon, type IconName } from './Icon';

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ComponentChildren;
  error?: string | null;
  children: ComponentChildren;
}) {
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      {children}
      {error ? <span class="field-error">{error}</span> : hint ? <span class="field-hint">{hint}</span> : null}
    </label>
  );
}

/** مجموعة خيارات بلا وسم label (حتى لا يلتقط الوسم النقرات). */
export function Group({ label, hint, children }: { label: string; hint?: ComponentChildren; children: ComponentChildren }) {
  return (
    <div class="field" role="group" aria-label={label}>
      <span class="field-label">{label}</span>
      {children}
      {hint && <span class="field-hint">{hint}</span>}
    </div>
  );
}

export interface Option<T> {
  value: T;
  label: string;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  block,
}: {
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
  label: string;
  block?: boolean;
}) {
  return (
    <div class={'seg' + (block ? ' block' : '')} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          class={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      class="toggle-row"
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span class="toggle-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <span class={'switch' + (checked ? ' on' : '')} />
    </button>
  );
}

interface RowProps {
  icon?: IconName;
  title: ComponentChildren;
  sub?: ComponentChildren;
  end?: ComponentChildren;
  chevron?: boolean;
  onClick?: () => void;
  disabled?: boolean;
}

export function Row({ icon, title, sub, end, chevron, onClick, disabled }: RowProps) {
  const inner = (
    <>
      {icon && (
        <span class="row-ico">
          <Icon name={icon} />
        </span>
      )}
      <span class="row-main">
        <span class="row-title">{title}</span>
        {sub && <span class="row-sub">{sub}</span>}
      </span>
      {(end || chevron) && (
        <span class="row-end">
          {end}
          {chevron && <Icon name="chevron" />}
        </span>
      )}
    </>
  );
  if (onClick && !disabled) {
    return (
      <button type="button" class="row" onClick={onClick}>
        {inner}
      </button>
    );
  }
  return (
    <div class="row" aria-disabled={disabled ? 'true' : undefined}>
      {inner}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ComponentChildren }) {
  return (
    <div class="empty">
      <Icon name={icon} />
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function Note({ icon = 'info', tone, children }: { icon?: IconName; tone?: 'warn' | 'danger'; children: ComponentChildren }) {
  return (
    <div class={'note' + (tone ? ' ' + tone : '')}>
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}

/** شارة الأمثلة. */
export function DemoPill({ demo }: { demo?: boolean }) {
  return demo ? <span class="pill warn">مثال</span> : null;
}
