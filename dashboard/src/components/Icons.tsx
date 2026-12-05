type P = { size?: number; color?: string };

const base = (size = 18, color = 'currentColor') => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: color,
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
});

export const Logo = ({ size = 26, color = 'var(--accent)' }: P) => (
  <svg {...base(size, color)}>
    <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
    <path d="M7 12h3l1.5-3 2 6 1.5-3h2" />
  </svg>
);
export const ArrowLeft = (p: P) => (<svg {...base(p.size, p.color)}><path d="M15 6l-6 6 6 6" /></svg>);
export const ArrowRight = (p: P) => (<svg {...base(p.size, p.color)}><path d="M9 6l6 6-6 6" /></svg>);
export const ArrowUp = (p: P) => (<svg {...base(p.size, p.color)}><path d="M6 15l6-6 6 6" /></svg>);
export const ArrowDown = (p: P) => (<svg {...base(p.size, p.color)}><path d="M6 9l6 6 6-6" /></svg>);
export const Check = (p: P) => (<svg {...base(p.size, p.color)}><path d="M5 12l5 5L20 7" /></svg>);
export const Cross = (p: P) => (<svg {...base(p.size, p.color)}><path d="M6 6l12 12M18 6L6 18" /></svg>);
export const Copy = (p: P) => (<svg {...base(p.size, p.color)}><rect x="3" y="3" width="13" height="13" rx="2" /><rect x="8" y="8" width="13" height="13" rx="2" /></svg>);
export const Sliders = (p: P) => (<svg {...base(p.size, p.color)}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>);
export const Compare = (p: P) => (<svg {...base(p.size, p.color)}><path d="M8 3L4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4" /></svg>);
export const Git = (p: P) => (<svg {...base(p.size, p.color)}><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="12" r="2" /><path d="M6 8v8M8 6h4a4 4 0 0 1 4 4v0" /></svg>);
export const Back = (p: P) => (<svg {...base(p.size, p.color)}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>);
export const Spark = (p: P) => (<svg {...base(p.size, p.color)}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" /></svg>);
