// قوائم الاختيار المشتركة: الموظف والجهة.

import { useAll } from '../lib/live';

export function StaffSelect({
  value,
  onChange,
  withMe,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  withMe?: boolean;
  id?: string;
}) {
  const staff = (useAll('staff') ?? [])
    .filter((s) => s.active || s.id === value)
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return (
    <select id={id} class="select" value={value} onChange={(e) => onChange(e.currentTarget.value)}>
      {withMe ? <option value="me">أنا (المدير)</option> : <option value="">اختر الموظف</option>}
      {staff.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
          {s.active ? '' : ' (غير نشط)'}
        </option>
      ))}
    </select>
  );
}

export function OfficeSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  const offices = (useAll('offices') ?? []).filter((o) => !o.archived || o.id === value).sort((a, b) => a.order - b.order);
  return (
    <select id={id} class="select" value={value} onChange={(e) => onChange(e.currentTarget.value)}>
      <option value="">بلا جهة</option>
      {offices.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
          {o.archived ? ' (مؤرشفة)' : ''}
        </option>
      ))}
    </select>
  );
}
