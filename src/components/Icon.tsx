// أيقونات خطية مضمّنة (لا خطوط أيقونات ولا تحميل خارجي).

const C = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const PATHS = {
  today: `${C(12, 12, 4)}M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4`,
  tasks: 'M10 6h10M10 12h10M10 18h10M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5',
  calendar: 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 10h16M8.5 3v4M15.5 3v4',
  users: `M15.5 20v-1a4 4 0 0 0-4-4h-5a4 4 0 0 0-4 4v1${C(9, 7.5, 3.5)}M21.5 20v-1a4 4 0 0 0-3-3.9M15.5 4.1a3.5 3.5 0 0 1 0 6.8`,
  grid: 'M4 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM14 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM4 15a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM14 15a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z',
  plus: 'M12 5v14M5 12h14',
  back: 'M4.5 12h15M13.5 6l6 6-6 6',
  chevron: 'M14.5 6l-6 6 6 6',
  sliders: `M4 7h8M16 7h4M4 17h4M12 17h8${C(14, 7, 2)}${C(10, 17, 2)}`,
  lock: 'M6.5 11h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-7A1.5 1.5 0 0 1 6.5 11zM8 11V8a4 4 0 0 1 8 0v3',
  fingerprint:
    'M12 12v3.5M8.6 10a3.6 3.6 0 0 1 7 1.2v2.3a9 9 0 0 1-.9 4M6 8.3A6.5 6.5 0 0 1 18.5 11v1.5M8.5 13.5v1a7.5 7.5 0 0 0 1.6 4.6M5.5 12v1.5M19 15.5a12 12 0 0 1-.7 3.2M8 4.8a9 9 0 0 1 9.6 1',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  phone:
    'M5 4h3.5l2 5-2.5 1.6a11 11 0 0 0 5.4 5.4L15 13.5l5 2V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  note: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 9h7M8.5 12.5h4',
  send: 'M4 12l16-8-6 16-3-7zM11 13l9-9',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  archive: 'M3.5 5h17v4h-17zM5 9v10h14V9M10 13h4',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  info: `${C(12, 12, 9)}M12 11v5.5M12 7.8v.4`,
  bell: 'M6 16v-5a6 6 0 1 1 12 0v5l2 2H4zM10 20.5a2 2 0 0 0 4 0',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  upload: 'M12 20V9M7 14l5-5 5 5M5 4h14',
  share: 'M12 15V4M8 8l4-4 4 4M6 12v7a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-7',
  building:
    'M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3',
  file: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  chart: 'M5 20V11M11 20V5M17 20v-6M3 20.5h18',
  report: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  contacts: `M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z${C(12, 9.5, 2.5)}M8.5 16.5a3.5 3.5 0 0 1 7 0M4 7h2M4 12h2M4 17h2`,
  clock: `${C(12, 12, 9)}M12 7v5l3 2`,
  database:
    'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  alert: 'M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.2v.3',
  palette: `${C(12, 12, 9)}M12 3a9 9 0 0 0 0 18z`,
  whatsapp:
    'M4 20l1.3-4A8 8 0 1 1 8 18.7zM9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z',
} as const;

/** أيقونات اتجاهية تُعكس في واجهة من اليمين لليسار. */
const MIRRORED = new Set<IconName>(['tasks', 'send', 'note', 'report', 'file']);

export type IconName = keyof typeof PATHS;

export function Icon({ name, class: cls }: { name: IconName; class?: string }) {
  return (
    <svg class={`ico${MIRRORED.has(name) ? ' mirror' : ''}${cls ? ' ' + cls : ''}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
