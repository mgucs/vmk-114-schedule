import {memo,useLayoutEffect,useRef,useState,type ReactNode,type RefObject} from 'react';

// A row of pages in the browser's own horizontal scroller with snap points: the days of the year, or its weeks.
// Every page has a fixed place for good — page i always starts at i × width — so the scroller is never rebuilt or
// moved back under the finger (the three-page pager did that after each swipe and, with a fling still running on a
// phone, could end up showing another day than the header). Only the pages near the current one have content; the
// rest are empty boxes of the same width. A swipe is a native scroll: the phone moves the pages on its compositor and
// no script runs until the scroller settles on a page, which is then reported once. While it moves, `onPeek` hears
// which page is more than half in view (once per change), so the day strip can follow the finger right away.
// Pages near the one passing under the finger get their content too, so a quick run of swipes does not reach empty
// pages; an empty page shows the outline of cards (globals.css) until it is drawn.
export type PagerHandle = {show:(i:number)=>void};
// A page that did not change is not redrawn: its content comes from a cache (page.tsx), the same object every time.
const Slide = memo(function Slide({active, children}:{active:boolean; children:ReactNode}) {
  return <div className={`slide${active ? ' current' : ''}`} aria-hidden={!active || undefined} inert={!active || undefined}>{children}</div>;
});
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// `keep`: a page drawn ahead all the time (today's), so «Сегодня» jumps to a page that is already there.
export function SnapPager({count, index, render, onSettle, onPeek, handle, className, near = 1, keep, label, alignOnIdle=false}:{count:number; index:number;
  render:(i:number)=>ReactNode; onSettle:(i:number)=>void; onPeek?:(i:number)=>void; handle?:RefObject<PagerHandle|null>;
  className:string; alignOnIdle?:boolean; near?:number; keep?:number; label?:string}) {
  const scroller = useRef<HTMLDivElement>(null);
  const shown = useRef(index);          // the page the scroller rests on or is heading to
  const settle = useRef(onSettle); settle.current = onSettle;
  const peek = useRef(onPeek); peek.current = onPeek;
  const peeked = useRef(index);
  const [passing, setPassing] = useState(index);   // the page under the finger, for drawing its neighbours early
  // Our own glide (a tap, an arrow, «Сегодня»): the pages it passes are not reported as peeks — the parent already
  // shows where it goes, and a peek at the page it leaves made the title and the strip blink back for a moment.
  const gliding = useRef(false);
  const moving = useRef(false);         // a scroll is under way: a finger, a fling, a snap or our glide
  const down = useRef(false);           // a finger is on the pages
  // Pages this pager reported and the parent has not drawn yet. Their echo in `index` is not a move: by then a quick
  // next swipe may already be under the finger, and scrolling back to the echoed page threw the days back.
  const reported = useRef<number[]>([]);
  // The width is read once and kept (ResizeObserver below): reading it in every scroll event forced a layout there.
  const wide = useRef(0);
  // A fractional slide width rounded to clientWidth drifts by tens of pixels
  // by December. Measure one actual slide, only on mount and resize.
  const measure = (el:HTMLElement) => (alignOnIdle && el.firstElementChild?.getBoundingClientRect().width) || el.clientWidth;
  const width = () => wide.current || (wide.current = scroller.current ? measure(scroller.current) : 0) || 1;
  const checkLater=useRef<(() => void)|null>(null);

  // A move of ours (a tap, an arrow, «Сегодня», the strip following the days): a neighbour glides in, a far page is
  // shown at once (gliding past empty boxes would only flash). The fling and the snap after a swipe run for about half
  // a second, and in Chrome a scroll of ours cannot cut them short: they carried the pages back to where the finger
  // had sent them, so a tap was lost or the days jumped there and back. While the pages are frozen (overflow hidden)
  // the fling cannot move them; they thaw when it is surely over, or at once when a finger touches them again.
  const frozen = useRef(0);
  function thaw() {
    const el = scroller.current; clearTimeout(frozen.current); frozen.current = 0; if (!el) return;
    el.style.overflowX = '';
    if (!down.current && !gliding.current) el.scrollLeft = shown.current * width();   // what the fling still nudged
  }
  function move(i:number, glide:boolean) {
    const el = scroller.current; if (!el) return;
    if (moving.current && !gliding.current && !down.current) {
      el.style.overflowX = 'hidden'; clearTimeout(frozen.current); frozen.current = window.setTimeout(thaw, 700);
    }
    shown.current = i; peeked.current = i; gliding.current = true; reported.current = [];
    // A selected day and its heading must land in the same paint. A
    // programmatic WebKit glide leaves the new day's card off-centre
    // after the date has already changed. Finger swipes stay native.
    el.scrollTo({left:i * width(), behavior:alignOnIdle ? 'instant' : glide && !calm() ? 'smooth' : 'auto'});
    if (alignOnIdle || handle) checkLater.current?.();
  }
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current; if (!el) return;
    const echo = reported.current.indexOf(index);
    if (echo >= 0) { reported.current.splice(0, echo + 1); return; }
    if (mounted.current && index === shown.current) return;
    const at = Math.round(el.scrollLeft / width());
    const glide = mounted.current && Math.abs(at - index) === 1;
    mounted.current = true;
    move(index, glide);
  }, [index]);
  // For another pager to move this one at once (the strip following the days), before React draws.
  if (handle) handle.current = {show:i => { if (i !== shown.current) move(i, Math.abs(i - shown.current) === 1); }};

  useLayoutEffect(() => {
    const el = scroller.current; if (!el) return;
    let timer = 0;
    function later(){
      clearTimeout(timer);
      timer=window.setTimeout(()=>done(true),alignOnIdle ? 80 : 120);
    }
    checkLater.current=later;
    function done(idle=false) {
      clearTimeout(timer);
      if (down.current) return;
      const w=width(), x=el!.scrollLeft;
      const nearest=Math.round(x/w);
      // An interrupted WebKit snap can end between days. Finish a tap at
      // its requested date, a swipe on the nearest day. Never fight a live
      // gesture or trust scrollend alone when a previous fling is ending.
      // The week strip follows a live day before React commits it. A late
      // scrollend from the old week must not turn that preview into a
      // week swipe and select the starting weekday seven days away.
      const align=alignOnIdle || (!!handle && gliding.current);
      const i=align
        ? gliding.current ? shown.current : Math.max(0,Math.min(el!.children.length-1,nearest))
        : nearest;
      const off=x-i*w;
      if(Math.abs(off)>3){
        if(!align)return;
        if(!idle){later();return;}
      }
      if(Math.abs(off)>.5)el!.scrollTo({left:i*w,behavior:'instant'});
      gliding.current = false; moving.current = false;
      if (peeked.current !== i) { peeked.current = i; peek.current?.(i); setPassing(i); }
      if (i !== shown.current) { shown.current = i; reported.current.push(i); settle.current(i); }
      else peek.current?.(i);                                  // back where it was: undo what a peek showed
    }
    // Safari has no scrollend: a pause in scroll events ends a scroll. A scroll that lands exactly on a page
    // (the snap's last step) ends at once — but not under a finger that is only passing over it.
    const scroll = () => {
      clearTimeout(timer); moving.current = true;
      const w = width(), x = el.scrollLeft, i = Math.round(x / w);
      if (!gliding.current && i !== peeked.current) { peeked.current = i; peek.current?.(i); setPassing(i); }
      if (!down.current && Math.abs(x - i * w) < .5 && i !== shown.current) { done(); return; }
      later();
    };
    // A finger on the pages takes over from our glide: from here on, what it passes is reported again.
    const touch = () => { gliding.current = false; down.current = true; if (frozen.current) thaw(); };
    // A finger lifted where the pages already rest sends no scroll events: end the scroll here.
    const lift = () => { down.current = false; if (moving.current || alignOnIdle) later(); };
    // A trackpad can take over a smooth scroll without a touchstart.
    const wheel = (event:WheelEvent) => {
      if(event.deltaX || (event.shiftKey && event.deltaY))gliding.current=false;
    };
    const ended = () => done();
    el.addEventListener('wheel', wheel, {passive:true});
    el.addEventListener('touchstart', touch, {passive:true});
    el.addEventListener('touchend', lift, {passive:true});
    el.addEventListener('touchcancel', lift, {passive:true});
    el.addEventListener('scroll', scroll, {passive:true});
    el.addEventListener('scrollend', ended);
    // A new width (rotation, a wider window): stay on the same page. Only the width: the height changes with every
    // day drawn, and putting the pages back then cut a glide short or pulled them from under a finger.
    const resize = new ResizeObserver(() => { const w = measure(el); if (w && w !== wide.current) { wide.current = w; el.scrollLeft = shown.current * w; } });
    resize.observe(el);
    if(alignOnIdle || handle)later();
    return () => { checkLater.current=null; clearTimeout(timer); clearTimeout(frozen.current); el.removeEventListener('wheel', wheel); el.removeEventListener('touchstart', touch); el.removeEventListener('touchend', lift); el.removeEventListener('touchcancel', lift); el.removeEventListener('scroll', scroll); el.removeEventListener('scrollend', ended); resize.disconnect(); };
  }, [alignOnIdle,handle]);

  return <div className={className} ref={scroller} aria-label={label}>
    {Array.from({length:count}, (_, i) => <Slide key={i} active={i === index}>
      {Math.abs(i - index) <= near || Math.abs(i - passing) <= near || (keep !== undefined && Math.abs(i - keep) <= 1) ? render(i) : null}
    </Slide>)}
  </div>;
}
