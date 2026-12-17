import { switchTab } from '../lib/router';
import { quickAddBox } from '../ui';
import { Icon, type IconName } from './Icon';

export type Tab = 'today' | 'tasks' | 'events' | 'staff' | 'more';

const TABS: [Tab, string, IconName][] = [
  ['today', 'اليوم', 'today'],
  ['tasks', 'المهام', 'tasks'],
  ['events', 'المواعيد', 'calendar'],
  ['staff', 'الموظفون', 'users'],
  ['more', 'المزيد', 'grid'],
];

export function BottomNav({ active }: { active: Tab }) {
  return (
    <nav class="bnav" aria-label="الأقسام">
      {TABS.map(([path, label, icon]) => (
        <a
          key={path}
          href={'#/' + path}
          class={active === path ? 'on' : ''}
          aria-current={active === path ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            switchTab(path);
          }}
        >
          <span class="ico-wrap">
            <Icon name={icon} />
          </span>
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

export function Fab() {
  return (
    <button class="fab" aria-label="إضافة سريعة" onClick={() => quickAddBox.set(true)}>
      <Icon name="plus" />
    </button>
  );
}
