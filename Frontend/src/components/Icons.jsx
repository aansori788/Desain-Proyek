// Ikon garis sederhana (inline SVG).
const s = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }
const Svg = (p) => <svg width={p.size || 18} height={p.size || 18} viewBox="0 0 24 24" {...s}>{p.children}</svg>

export const Activity = (p) => <Svg size={p.size}><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></Svg>
export const Home = (p) => <Svg size={p.size}><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></Svg>
export const Settings = (p) => <Svg size={p.size}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></Svg>
export const LogOut = (p) => <Svg size={p.size}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></Svg>
export const Zap = (p) => <Svg size={p.size}><path d="M13 2L3 14h9l-1 8 10-12h-9z" /></Svg>
export const Shield = (p) => <Svg size={p.size}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></Svg>
export const Clock = (p) => <Svg size={p.size || 15}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>
export const Menu = (p) => <Svg size={p.size}><path d="M3 12h18M3 6h18M3 18h18" /></Svg>
export const ChevronLeft = (p) => <Svg size={p.size || 16}><path d="M15 18l-6-6 6-6" /></Svg>
