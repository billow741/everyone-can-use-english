import React from 'react'
import { Image } from '@tarojs/components'
import './index.scss'

const b64chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='

function svgToBase64(str) {
  let output = ''
  let utf8 = ''
  for (let n = 0; n < str.length; n++) {
    const c = str.charCodeAt(n)
    if (c < 128) {
      utf8 += String.fromCharCode(c)
    } else if (c > 127 && c < 2048) {
      utf8 += String.fromCharCode((c >> 6) | 192)
      utf8 += String.fromCharCode((c & 63) | 128)
    } else {
      utf8 += String.fromCharCode((c >> 12) | 224)
      utf8 += String.fromCharCode(((c >> 6) & 63) | 128)
      utf8 += String.fromCharCode((c & 63) | 128)
    }
  }

  let i = 0
  while (i < utf8.length) {
    const chr1 = utf8.charCodeAt(i++)
    const chr2 = utf8.charCodeAt(i++)
    const chr3 = utf8.charCodeAt(i++)

    const enc1 = chr1 >> 2
    const enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
    let enc3 = ((chr2 & 15) << 2) | (chr3 >> 6)
    let enc4 = chr3 & 63

    if (isNaN(chr2)) {
      enc3 = enc4 = 64
    } else if (isNaN(chr3)) {
      enc4 = 64
    }

    output +=
      b64chars.charAt(enc1) +
      b64chars.charAt(enc2) +
      b64chars.charAt(enc3) +
      b64chars.charAt(enc4)
  }
  return output
}

// 12-icon linear SVG set (v3 §2.3: uniform 1.5px stroke, round linecap & linejoin)
const SVG_PATHS = {
  mic: `<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="8" y1="22" x2="16" y2="22"/>`,
  blocks: `<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>`,
  type: `<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>`,
  'book-open': `<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>`,
  'calendar-check': `<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="m9 16 2 2 4-4"/>`,
  'volume-2': `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>`,
  play: `<polygon points="6 4 20 12 6 20 6 4"/>`,
  pause: `<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>`,
  headphones: `<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>`,
  copy: `<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`,
  'check-circle': `<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>`,
  'chevron-right': `<polyline points="9 18 15 12 9 6"/>`,
  'chevron-left': `<polyline points="15 18 9 12 15 6"/>`,
  x: `<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>`,
  check: `<polyline points="20 6 9 17 4 12"/>`,
  'alert-circle': `<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>`,
  stop: `<rect x="6" y="6" width="12" height="12" rx="2"/>`,
  star: `<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>`
}

const SOLID_FILL_ICONS = new Set(['play', 'pause', 'stop', 'star'])

export default function Icon({
  name = 'mic',
  size = '32rpx',
  color = '#111827',
  strokeWidth = 1.5,
  filled = false,
  className = '',
  style = {}
}) {
  const inner = SVG_PATHS[name] || SVG_PATHS.mic
  const isSolid = filled || SOLID_FILL_ICONS.has(name)
  const fillAttr = isSolid ? color : 'none'
  const strokeAttr = isSolid && SOLID_FILL_ICONS.has(name) ? 'none' : color

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${fillAttr}" stroke="${strokeAttr}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`
  const src = `data:image/svg+xml;base64,${svgToBase64(svg)}`
  const dim = typeof size === 'number' ? `${size}rpx` : size

  return (
    <Image
      className={`sb-svg-icon sb-icon-${name} ${className}`}
      src={src}
      mode="aspectFit"
      style={{
        width: dim,
        height: dim,
        ...style
      }}
    />
  )
}
