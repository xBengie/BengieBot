import React, { useState, useRef } from 'react'
import { Crop, Check, X } from 'lucide-react'
import { useApp, Btn } from './ui.jsx'

// Store the crop as a normalized centre offset and zoom. The server applies the same
// geometry to the full upload, independent of screen size and pixel density.
export default function CropButton({ value, label, banner, onChange }) {
  const { request } = useApp()
  const [open, show] = useState(false)
  const [size, measure] = useState(null)
  const [zoom, scale] = useState(1)
  const [x, xSet] = useState(0.5),
    [y, ySet] = useState(0.5)
  const drag = useRef(null)
  const ratio = banner ? 2.5 : 1
  const w = Math.max(1, (size || ratio) / ratio) * zoom
  const h = Math.max(1, ratio / (size || ratio)) * zoom
  const clamp = (v) => Math.min(1, Math.max(0, v))
  function start() {
    xSet(0.5)
    ySet(0.5)
    scale(1)
    measure(null)
    show(true)
  }
  function down(e) {
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    drag.current = {
      x,
      y,
      px: e.clientX,
      py: e.clientY,
      width: el.clientWidth * (w - 1),
      height: el.clientHeight * (h - 1),
    }
  }
  function move(e) {
    const d = drag.current
    if (!d) return
    if (d.width > 0) xSet(clamp(d.x - (e.clientX - d.px) / d.width))
    if (d.height > 0) ySet(clamp(d.y - (e.clientY - d.py) / d.height))
  }
  async function crop() {
    const url = await request('crop', { url: value, banner, zoom, x, y })
    if (url) {
      onChange(url)
      show(false)
    }
  }
  return (
    <>
      <button type="button" className="textlink" onClick={start}>
        <Crop size={15} />
        Uitsnede aanpassen
      </button>
      {open && (
        <div className="modalbg" onKeyDown={(e) => e.key === 'Escape' && show(false)}>
          <div className="modal card" role="dialog" aria-modal="true" aria-label="Uitsnede aanpassen">
            <div className="row split">
              <h2>{label} uitsnijden</h2>
              <button className="iconbtn" aria-label="Sluiten" onClick={() => show(false)}>
                <X size={18} />
              </button>
            </div>
            <div
              className={'cropwindow ' + (banner ? '' : 'round')}
              style={{ aspectRatio: ratio }}
              onPointerDown={down}
              onPointerMove={move}
              onLostPointerCapture={() => (drag.current = null)}
            >
              <img
                src={value}
                alt={label}
                draggable={false}
                onLoad={(e) => measure(e.target.naturalWidth / e.target.naturalHeight)}
                style={{
                  width: w * 100 + '%',
                  height: h * 100 + '%',
                  left: -(w - 1) * x * 100 + '%',
                  top: -(h - 1) * y * 100 + '%',
                }}
              />
            </div>
            <p>Sleep de afbeelding om de uitsnede te verschuiven.</p>
            <label className="zoom">
              Zoom
              <input
                aria-label="Zoom"
                autoFocus
                min="1"
                max="4"
                step="0.01"
                value={zoom}
                type="range"
                onChange={(e) => scale(+e.target.value)}
              />
              <small>{Math.round(zoom * 100)}%</small>
            </label>
            <div className="row">
              <Btn onClick={() => show(false)}>Annuleren</Btn>
              <Btn primary icon={Check} disabled={!size} onClick={crop}>
                Toepassen
              </Btn>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
