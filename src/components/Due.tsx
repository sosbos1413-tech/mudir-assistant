import { formatTime, relativeDayLabel, splitDateTime } from '../lib/dates';
import { DateText } from './Compound';

/** موعد المهمة: «اليوم ٩:٣٠ ص» أو التاريخ، مع وسم «متأخرة». */
export function Due({ dueAt, allDay, done }: { dueAt?: string | null; allDay?: boolean; done?: boolean }) {
  if (!dueAt) return <span>بلا موعد</span>;
  const { date } = splitDateTime(dueAt);
  const rel = relativeDayLabel(date);
  const overdue = !done && new Date(dueAt).getTime() < Date.now();
  return (
    <>
      {overdue && <span class="pill danger">متأخرة</span>}
      {rel ? <span>{rel}</span> : <DateText iso={date} only="primary" />}
      {!allDay && <span>{formatTime(dueAt)}</span>}
    </>
  );
}
