/** Line icons, drawn for this game on a 24 by 24 grid. */
const P: Record<string, string> = {
  track: '<path d="M8 3 5 21M16 3l3 18M7.4 7h9.2M6.7 11.5h10.6M6 16h12"/>',
  line: '<circle cx="5.5" cy="17.5" r="2.5"/><circle cx="18.5" cy="6.5" r="2.5"/><path d="M8 17.5h5.5a3 3 0 0 0 3-3V9"/>',
  jobs: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3h6v1.5M8.5 10.5l1.6 1.6 2.6-3M8.5 16.5h7"/>',
  look: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  book: '<path d="M12 6.5C10 4.8 7 4.3 3.5 4.5v14c3.5-.2 6.5.3 8.5 2 2-1.7 5-2.2 8.5-2v-14C17 4.3 14 4.8 12 6.5Zm0 0v14"/>',
  pause: '<path d="M8.5 5v14M15.5 5v14" stroke-width="3.2"/>', play: '<path d="M8 5.2 18.5 12 8 18.8Z" fill="currentColor"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', back: '<path d="M14.5 5 8 12l6.5 7"/>', next: '<path d="M9.5 5 16 12l-6.5 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', check: '<path d="M4.5 12.5 10 18 19.5 7"/>',
  undo: '<path d="M8.5 4.5 4 9l4.5 4.5M4.5 9H14a5.5 5.5 0 0 1 0 11H9"/>', trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.3l3.5 2"/>',
  hill: '<path d="M2.5 19 9.5 7l4 6.5 2-3 6 8.5Z"/>', ruler: '<path d="M3 12h18M3 8v8M21 8v8M8 10v4M12 10v4M16 10v4"/>', bridge: '<path d="M2.5 9h19M4 9v9M20 9v9M4 16c1.5-5 14.5-5 16 0"/>', bolt: '<path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12Z"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15ZM10 21h4M12 5V3"/>', eye: '<circle cx="12" cy="12" r="3"/>', swap: '<path d="M4 8.5h14l-3.5-3.5M20 15.5H6l3.5 3.5"/>', paint: '<path d="M5 4.5h11v5H5ZM16 7h3v5h-7v3M10.5 15h3v6h-3Z"/>', round: '<path d="M19.5 12a7.5 7.5 0 1 1-2.5-5.6M17.5 3v4h-4"/>',
  target: '<circle cx="12" cy="12" r="7.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>', down: '<path d="M12 4v12M6.5 11 12 16.5 17.5 11M5 20.5h14"/>', up: '<path d="M12 16.5V4.5M6.5 10 12 4.5 17.5 10M5 20.5h14"/>', lock: '<rect x="5.5" y="11" width="13" height="9.5" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>', stone: '<path d="M3 7h18M3 7v12h4c0-7 10-7 10 0h4V7M7 11h0M12 10h0"/>',
};
export function icon(id: string, cls = ''): SVGSVGElement { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', `ic ${cls}`); s.setAttribute('aria-hidden', 'true'); s.innerHTML = P[id] ?? ''; return s; }
