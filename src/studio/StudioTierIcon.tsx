import './StudioTierIcon.css';

// Drawn on the same 24-unit grid, with solid silhouettes at composer size.
// Only public tier names participate. Changing a route keeps its identity.
const icons = new Map(Object.entries({
  轻快: <g data-tier-shape="wing">
    <path fill="var(--wing-shadow)" d="M7.9 12.9 22 2.9 11.1 19.1 8.9 21a.55.55 0 0 1-.91-.42Z"/>
    <path fill="var(--wing-light)" d="m2.3 9.58 18.5-7.19c.6-.23 1.09-.04 1.34.36L8 14.3 2.25 11.57a1.08 1.08 0 0 1 .05-1.99Z"/>
    <path fill="var(--wing-mid)" d="M22.14 2.75c.18.24.22.55.13.94l-4.27 16.83c-.2.79-1.07 1.06-1.68.59l-6.58-5.17Z"/>
    <path fill="var(--wing-edge)" d="M8 14.3 22.14 2.75 9.74 15.94 8 20.64Z"/>
  </g>,
  均衡: <g data-tier-shape="pair">
    <path fill="var(--pair-light)" d="M1.5 11.8a10.5 10.5 0 0 1 18.7-6.36c-3.73-1.05-6.45.52-8.82 4.68-2.3 4.02-4 5.13-6.38 4.94-2.06-.16-3.5-1.37-3.5-3.26Z"/>
    <path fill="var(--pair-mid)" d="M1.5 11.8C2.35 8.28 6.74 6.18 11 6.9c.69.11 1.26.3 1.9.6l-1.52 2.62c-2.3 4.02-4 5.13-6.38 4.94-2.06-.16-3.5-1.37-3.5-3.26Z"/>
    <g transform="rotate(180 12 12)">
      <path fill="var(--pair-mid)" d="M1.5 11.8a10.5 10.5 0 0 1 18.7-6.36c-3.73-1.05-6.45.52-8.82 4.68-2.3 4.02-4 5.13-6.38 4.94-2.06-.16-3.5-1.37-3.5-3.26Z"/>
      <path fill="var(--pair-deep)" d="M1.5 11.8C2.35 8.28 6.74 6.18 11 6.9c.69.11 1.26.3 1.9.6l-1.52 2.62c-2.3 4.02-4 5.13-6.38 4.94-2.06-.16-3.5-1.37-3.5-3.26Z"/>
    </g>
  </g>,
  精细: <g data-tier-shape="gem">
    <path fill="var(--gem-mid)" d="m1.19 8.54 4.23-5.02c.28-.33.7-.52 1.13-.52h10.9c.44 0 .85.19 1.13.52l4.23 5.02c.3.36.3.89.01 1.26l-10 11.38a1.09 1.09 0 0 1-1.64 0L1.18 9.8a.98.98 0 0 1 .01-1.26Z"/>
    <path fill="var(--gem-deep)" d="M12 21.55 16.45 9H23a.98.98 0 0 1-.18.8l-10 11.38a1.07 1.07 0 0 1-.82.37Z"/>
    <path fill="var(--gem-light)" d="M1 9h6.55L5.9 3.14a1.5 1.5 0 0 0-.48.38L1.19 8.54A1 1 0 0 0 1 9Zm6.55 0L12 3l4.45 6Z"/>
    <path fill="var(--gem-edge)" d="M7.55 9 12 21.55 16.45 9Zm8.9 0 1.65-5.86a1.52 1.52 0 0 1 .48.38l4.23 5.02A1 1 0 0 1 23 9Z"/>
  </g>,
}));

export function StudioTierIcon({ tier, size = 18 }: { tier: string; size?: number }) {
  const glyph = icons.get(tier);
  return <svg className="studio-tier-icon" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
    {glyph ?? <g fill="currentColor" data-tier-shape="fold">
      <path d="M2 6a3 3 0 0 1 3-3h10L2 16Z" />
      <path d="M22 18a3 3 0 0 1-3 3H9L22 8Z" opacity=".64" />
      <path d="M2 19 18 3h4L6 21H2Z" opacity=".82" />
    </g>}
  </svg>;
}
