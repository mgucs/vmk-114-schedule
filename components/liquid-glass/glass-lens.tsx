// Adapted from bilalgursen/liquid-glass, GlassLens (MIT, see public/liquid-glass-LICENSE.txt).
// The pager owns pointer capture. Both the list and the tab bar drive this one horizontal lens.
import {useLayoutEffect, useRef, type RefObject} from 'react'
import {drawDom} from './dom-snapshot'
import {clamp, getGlassEngine, lerp, surfaceColorOf, type GlassView, type Rgb} from './engine'

/** One option is designed 80 units tall; the optics are scaled to the slider's 120-unit lens. */
const OPTION_UNITS = 80
const OPTICS = (OPTION_UNITS * 1.35) / 120
/** The lens swells while it travels: width +12 %, height +35 %. */
const TRAVEL_W = 0.12
const TRAVEL_H = 0.35

// Only text tabs are used here. Paint them at the actual DOM baselines into the refraction texture.
function paintOptions(back: CanvasRenderingContext2D, root: HTMLElement, color: string) {
  const box = root.getBoundingClientRect()
  back.fillStyle = getComputedStyle(root).backgroundColor
  back.beginPath()
  back.roundRect(0, 0, box.width, box.height, box.height/2)
  back.fill()
  back.fillStyle = color
  for (const label of root.querySelectorAll('button span')) {
    const st = getComputedStyle(label)
    const range = document.createRange()
    range.selectNodeContents(label)
    const m = range.getBoundingClientRect()
    const text = label.textContent || ''
    back.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`
    back.letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing
    const mt = back.measureText(text)
    back.fillText(text, m.left-box.left, m.top-box.top+(m.height-mt.fontBoundingBoxAscent-mt.fontBoundingBoxDescent)/2+mt.fontBoundingBoxAscent)
  }
}

export type LensControl = (position:number, held:boolean, tap?:boolean) => void

export function GlassLens({value,control}:{value:number;control:RefObject<LensControl|null>}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(()=>{
    const canvas = canvasRef.current
    const root = canvas?.parentElement
    const ctx = canvas?.getContext('2d')
    const engine = getGlassEngine()
    if (!canvas || !root || !ctx || !engine) return
    const selected = () => root.querySelector<HTMLElement>('[aria-selected=true]')!
    const wallpaper = document.querySelector<HTMLElement>('.wallpaper')
    let surface: Rgb = [0,0,0]
    let ink = ''
    let x = Array.from(root.querySelectorAll<HTMLElement>('button')).indexOf(selected())
    let from = x, to = x, swell = 0, startSize = 0, since = 0
    let active = false, held = false, painted = false, pressingTab = false
    const stop = () => {
      active = held = false
      x = to
      swell = 0
      delete root.dataset.glassMoving
      view.dirty = true
    }
    const view: GlassView = {
      canvas,ctx,visible:true,dirty:false,
      step: (_dt,still) => {
        if (!active) return false
        const elapsed = performance.now()-since
        const progress = clamp(elapsed / (held ? 90 : 185))
        if (still || (!held && progress === 1)) {
          stop()
          return false
        }
        // Interpolate taps and landings only. During scrubbing x follows the finger exactly.
        if (!held || pressingTab) x = lerp(from,to,1-(1-progress)**3)
        swell = held ? lerp(startSize,1,1-(1-progress)**3)
          : Math.max(startSize*(1-progress)**2, Math.min(1,Math.abs(to-from)*2)*Math.sin(Math.PI*progress))
        return progress < 1
      },
      lens: () => {
        if (!active) return null
        const box = root.getBoundingClientRect()
        const tab = root.querySelector('button')!.getBoundingClientRect()
        const tall = tab.height
        const padX = Math.ceil(tab.width*TRAVEL_W/2)+10
        const padTop = Math.round(tall*0.3+6)
        const padBottom = Math.round(tall*1.1+8)
        const cx = tab.left-box.left+(x+.5)*tab.width
        const cy = tab.top-box.top+tall/2
        const unit = tall/OPTION_UNITS
        const pc = clamp(swell)
        const bevel = lerp(OPTION_UNITS*0.42,62*OPTICS,pc)
        return {
          left:-padX,top:-padTop,
          width:root.offsetWidth+2*padX,height:root.offsetHeight+padTop+padBottom,
          unit,cx:padX+cx,cy:padTop+cy,
          hx:tab.width/2*(1+TRAVEL_W*pc),hy:tall/2*(1+TRAVEL_H*pc),
          radius:999,bodyX:0,bevel,
          shadow: 0.12 * lerp(0.55, 1, pc),
          shadowSoftness: 34 * OPTICS * lerp(0.6, 1, pc),
          shadowOffset: 22 * OPTICS * lerp(0.5, 1, pc),
          strength: pc,
          tune:{rim:2.1,rimWidth:1.55,inner:0.64,fresnel:1.02,reflection:0.85,bendDepth:0.85},
          color:surface, surface, edgeClear:0,
          refraction:{
            paint: (back) => {
              // The photograph and labels stay still while glass moves. Upload once per gesture.
              if (painted) return false
              painted = true
              back.translate(padX,padTop)
              if (wallpaper) drawDom(back,wallpaper,{
                origin:box,
                onStale:()=>{ painted=false; view.dirty=true; engine.wake() },
              })
              paintOptions(back,root,ink)
            },
            refract: lerp(6, 37, pc) * OPTICS * lerp(0.06, 1, pc),
            magnify: 0.12 * pc,
            dispersion: 0.12 * pc,
            bezel:{depth:0,bend:0,shine:0.55},
            blurCenter:0,blurEdge:0.6,frost:0,
          },
          cursorLight:false,pointerLight:false,
          screenX:box.left+cx,screenY:box.top+cy,
        }
      },
      drawn: () => { if (active) root.dataset.glassMoving = '' },
      lost: stop,
    }
    engine.add(view)
    control.current = (position,down,tap=false) => {
      if (!down && !held && position === to) return
      if (!active) {
        const c = engine.resolveColor(surfaceColorOf(wallpaper || root.parentElement))
        surface = [c[0],c[1],c[2]]
        ink = getComputedStyle(selected()).color
        painted = false
      }
      if (!active || !down || !held) {
        since = performance.now()
        startSize = swell
        from = x
      }
      pressingTab = tap
      if (down && !tap) x = position
      to = position
      active = true
      held = down
      view.dirty = true
      engine.wake()
    }
    const resize = new ResizeObserver(()=>{ painted=false; view.dirty=true; engine.wake() })
    resize.observe(root)
    return () => {
      resize.disconnect()
      engine.remove(view)
      control.current = null
      delete root.dataset.glassMoving
    }
  },[control])
  useLayoutEffect(()=>control.current?.(value,false),[control,value])
  return <canvas aria-hidden="true" ref={canvasRef}/>
}
