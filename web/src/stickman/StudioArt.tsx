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
