const icons = {
  house: { size: 19, paths: <><path d="M3.3 9 12 2.6 20.7 9v10.2a1.8 1.8 0 0 1-1.8 1.8H15v-7H9v7H5.1a1.8 1.8 0 0 1-1.8-1.8Z"/></> },
  user: { size: 20, paths: <><circle cx="9" cy="8" r="4"/><path d="M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1m1-15a3.5 3.5 0 0 1 0 7m1 3a5 5 0 0 1 4 5"/></> },
  film: { size: 19, paths: <><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m10 9 5 3-5 3Z"/></> },
  coin: { size: 20, paths: <><circle cx="8.6" cy="8.6" r="6.5"/><path d="M8 6h1v5m8.6-2A6.5 6.5 0 1 1 9 17.6m8-4-2 2 2 2"/></> },
  chev: { size: 16, paths: <><path d="m6 9 6 6 6-6"/></> },
  clock: { size: 20, paths: <><circle cx="12" cy="12" r="9.1"/><path d="M12 7.2V12l3.2 2"/></> },
  pencil: { size: 18, paths: <path d="m3 21 4.6-1.1L20.5 7a2.5 2.5 0 0 0-3.5-3.5L4.1 16.4 3 21Zm11.8-15.3 3.5 3.5M4.1 16.4l3.5 3.5"/> },
  history: { size: 17, paths: <path d="M3 4v5h5M3.6 9a9 9 0 1 1-.2 5.5M12 7.5V12l3 2"/> },
  refresh: { size: 17, paths: <path d="M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6M4 14a8 8 0 0 0 14 3l3-3m0 6v-6h-6"/> },
  timer: { size: 19, paths: <><path d="M9.5 2h5M19 7l1.5-1.5M12 14l3-4"/><circle cx="12" cy="13.5" r="8.5"/></> },
  check: { size: 17, paths: <><path d="m5 12 4 4L19 6" strokeWidth="2.6"/></> },
  wand: { size: 23, paths: <><path d="m3 18 12-12 3 3L6 21H3Zm9-9 3 3M6 2v6M3 5h6m10 8v8m-4-4h8M20 1v4m-2-2h4"/></> },
  plus: { size: 17, paths: <><path d="M12 4v16M4 12h16"/></> },
  brush: { size: 19, paths: <><path d="M11 16 21 4a1.6 1.6 0 0 0-2-2L7.5 12.5Zm-4-3a4 4 0 0 0-3 4q0 2-2 3 9 2 9-4M14 7l3 3"/></> },
  ratio: { size: 19, paths: <><rect x="2" y="5" width="20" height="14" rx="2.6"/><path d="M6 12v-3h4m4 6h4v-3"/></> },
  back: { size: 20, paths: <><path d="m10 5-7 7 7 7M3 12h18"/></> },
  make: { size: 23, paths: <><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m10 9 5 3-5 3Z" strokeLinejoin="round" fill="currentColor"/></> },
}

export function Icon({name}: {name: keyof typeof icons}) {
  const {size,paths} = icons[name]
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.82" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>
}

export function PaperPlane() {
  return (<svg viewBox="0 0 440 178" xmlns="http://www.w3.org/2000/svg" fill="none" className="an-plane" aria-hidden="true">
<defs>
  <radialGradient id="halo"><stop stopColor="var(--a7s-seal)" stopOpacity=".29"/><stop offset="1" stopColor="var(--a7s-seal)" stopOpacity="0"/></radialGradient>
  <path id="spark" d="M0 -8Q1.2 -1.5 6.5 0Q1.2 1.2 0 8Q-1 1 -6.5 0Q-1 -1.4 0 -8Z" fill="currentColor"/>
  <path id="star" d="M0 -7Q1 -10 3 -7L6 -2L12 -1Q15 -1 13 2L9 6L10 12Q10 15 7 13L1 10L-4 13Q-7 15 -7 12L-6 6L-10 2Q-13 -1 -10 -1L-4 -2Z"/>
</defs>
<g strokeLinecap="round" strokeLinejoin="round">
<ellipse cx="283" cy="76" rx="128" ry="92" fill="url(#halo)" opacity=".48"/>
<g opacity=".42" stroke="var(--a7s-ink-muted)" strokeWidth="1.25">
  <path d="M58 127h27c-1-5 4-10 10-9 4-18 31-16 33 0 7-3 13 2 13 7h16m-62 8h26m-89-6h13"/>
  <path d="M340 110h13c1-5 6-8 11-7 0-16 24-19 28-3 10-1 12 7 12 9h17m-78 8h31"/>
</g>
<path stroke="var(--a7s-seal)" opacity=".52" d="M9 157C52 171 122 146 108 99C100 70 60 79 82 104C107 130 162 107 198 86" strokeWidth="1.6" strokeDasharray="4 6"/>
<g stroke="var(--a7s-seal)" strokeWidth="1.5" opacity=".86">
 <path d="M285 112q22 0 43-13M272 125q20 0 38-8m-31 15 11-1"/>
</g>
<g transform="translate(223 119) rotate(-14)">
  <path d="M-94 -14L102 -13L-16 24L-44 3Z" fill="var(--a7s-seal-soft)" stroke="var(--a7s-seal)" strokeWidth="2"/>
  <path d="M-44 3L102 -13L-25 3L-36 34Z" fill="var(--a7s-seal)" stroke="var(--a7s-seal)" strokeWidth="2"/>
  <path d="M-36 34L-24 4L-8 16Z" fill="var(--a7s-on-ink)" stroke="var(--a7s-seal)" strokeWidth="1.6"/>
  <path d="M-24 4L102 -13L-5 24Z" fill="var(--a7s-seal)" stroke="var(--a7s-seal)" strokeWidth="2"/>
  <path d="M-63 -9L-45 -3L1 -7" stroke="var(--a7s-seal)" strokeWidth="1.3" opacity=".56"/>
</g>
<g stroke="var(--a7s-ink)" strokeWidth="4.4">
  <path d="M233 65Q228 77 232 86L246 102L228 106M232 86Q218 96 205 108L194 109"/>
  <path d="M232 68Q216 74 201 63M231 68Q252 71 268 53"/>
  <path d="M229 106l-3-3M195 109l-3-3" strokeWidth="5.5"/>
  <circle cx="268" cy="53" r="3" fill="var(--a7s-ink)"/><circle cx="201" cy="63" r="3" fill="var(--a7s-ink)"/>
</g>
<path d="M233 61C213 66 204 45 182 49Q169 52 154 45l8 9-11 3q18 6 34 3c17-4 25 13 47 7Z" fill="var(--a7s-seal)"/>
<path d="M218 63q-15 4-35 4l10 4-7 4q17-1 36-9" fill="var(--a7s-seal)" opacity=".74"/>
<g transform="translate(239 42) rotate(-14)">
<circle r="22" fill="var(--a7s-ink)" stroke="var(--a7s-paper)" strokeWidth="2.6"/>
<g stroke="var(--a7s-paper)" strokeWidth="3.5"><path d="M1-4v4m11-5v4"/><path d="M3 7q4 4 9-1" strokeWidth="2.1"/></g>
</g>
<path d="M227 62q5 3 12 2" stroke="var(--a7s-seal)" strokeWidth="6"/>
<circle cx="302" cy="36" r="54" fill="url(#halo)"/>
<use href="#star" transform="translate(299 32) rotate(12) scale(1.34)" fill="var(--a7s-seal)"/>
<path d="M318 47q36 27 60 16c12-6 4-22-5-15-10 13 14 35 53 18" stroke="var(--a7s-seal)" strokeWidth="1.5" opacity=".65" strokeDasharray="4 6"/>
<g color="var(--a7s-seal)">
<use href="#spark" transform="translate(125 50) scale(.81)"/><use href="#spark" transform="translate(335 80) scale(.74)"/>
<use href="#spark" transform="translate(181 24) scale(.54)"/><use href="#spark" transform="translate(80 58) scale(.52)" opacity=".52"/>
<use href="#spark" transform="translate(367 29) scale(.6)"/><use href="#spark" transform="translate(154 148) scale(.62)"/>
<use href="#spark" transform="translate(349 141) scale(.82)" opacity=".52"/>
</g>
<path d="M276 29l-6-2m7 11-7 1m43-19 4-6m4 13 6-3" stroke="var(--a7s-seal)" strokeWidth="2"/>
<g fill="var(--a7s-ink-muted)"><circle cx="144" cy="79" r="1.7"/><circle cx="45" cy="103" r="1.2"/><circle cx="209" cy="33" r="1.5"/><circle cx="383" cy="132" r="1.4"/><circle cx="330" cy="57" r="1.7"/><circle cx="128" cy="139" r="1.4"/><circle cx="291" cy="78" r="1.3"/><circle cx="187" cy="153" r="1.6"/><circle cx="343" cy="22" r="1.2"/><circle cx="280" cy="15" r="1.1"/></g>
</g></svg>)
}
