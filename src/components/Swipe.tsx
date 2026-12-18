// سحب الصف: لليسار للإنجاز، ولليمين للتأجيل. الاتجاه هنا اتجاه الإصبع على الشاشة،
// لا اتجاه الكتابة. التمرير الرأسي يبقى للمتصفح (touch-action: pan-y).

import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { Icon } from './Icon';

interface Props {
  /** سحب لليسار */
  onLeft?: () => void;
  /** سحب لليمين */
  onRight?: () => void;
  leftLabel?: string;
  rightLabel?: string;
  children: ComponentChildren;
}

const START = 10;

export function SwipeRow({ onLeft, onRight, leftLabel = 'إنجاز', rightLabel = 'تأجيل', children }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const fg = useRef<HTMLDivElement>(null);
  const s = useRef({ id: -1, x: 0, y: 0, dx: 0, mode: 'idle' as 'idle' | 'pending' | 'swipe' | 'scroll', swiped: false });

  const setDx = (dx: number, animate = false) => {
    const el = fg.current;
    if (!el) return;
    el.style.transition = animate ? 'transform 0.2s ease-out' : 'none';
    el.style.transform = dx ? `translateX(${dx}px)` : '';
    wrap.current!.dataset.dir = dx < 0 ? 'left' : dx > 0 ? 'right' : '';
  };

  const threshold = () => Math.min(120, (wrap.current?.offsetWidth ?? 300) * 0.3);

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    s.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, mode: 'pending', swiped: false };
  };

  const onPointerMove = (e: PointerEvent) => {
    const st = s.current;
    if (e.pointerId !== st.id || st.mode === 'idle' || st.mode === 'scroll') return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;
    if (st.mode === 'pending') {
      if (Math.abs(dy) > START && Math.abs(dy) > Math.abs(dx)) {
        st.mode = 'scroll';
        return;
      }
      if (Math.abs(dx) < START) return;
      st.mode = 'swipe';
      fg.current?.setPointerCapture(e.pointerId);
    }
    // لا سحب في اتجاه لا عمل له، مع مقاومة بعد الحد
    let d = dx;
    if ((d < 0 && !onLeft) || (d > 0 && !onRight)) d = 0;
    const max = (wrap.current?.offsetWidth ?? 300) * 0.6;
    if (Math.abs(d) > max) d = Math.sign(d) * (max + (Math.abs(d) - max) * 0.2);
    st.dx = d;
    setDx(d);
    e.preventDefault();
  };

  const finish = (e: PointerEvent, cancelled: boolean) => {
    const st = s.current;
    if (e.pointerId !== st.id) return;
    const wasSwipe = st.mode === 'swipe';
    st.mode = 'idle';
    if (!wasSwipe) return;
    st.swiped = true;
    const dx = st.dx;
    if (!cancelled && dx <= -threshold() && onLeft) {
      setDx(-(wrap.current?.offsetWidth ?? 400), true);
      setTimeout(() => {
        onLeft();
        setTimeout(() => setDx(0), 250);
      }, 180);
    } else if (!cancelled && dx >= threshold() && onRight) {
      setDx(0, true);
      onRight();
    } else {
      setDx(0, true);
    }
  };

  // منع النقر الذي يتبع السحب من فتح المهمة
  const onClickCapture = (e: MouseEvent) => {
    if (s.current.swiped) {
      s.current.swiped = false;
      e.stopPropagation();
      e.preventDefault();
    }
  };

  return (
    <div class="swipe" ref={wrap}>
      <div class="swipe-bg swipe-left" aria-hidden="true">
        <Icon name="check" />
        {leftLabel}
      </div>
      <div class="swipe-bg swipe-right" aria-hidden="true">
        <Icon name="clock" />
        {rightLabel}
      </div>
      <div
        class="swipe-fg"
        ref={fg}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finish(e, false)}
        onPointerCancel={(e) => finish(e, true)}
        onClickCapture={onClickCapture}
      >
        {children}
      </div>
    </div>
  );
}
