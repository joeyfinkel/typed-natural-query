export function BrandMark() {
  return (
    <svg className="brand-mark" width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true">
      <rect width="30" height="30" rx="9" fill="var(--logo-surface)" />
      <g transform="translate(3 3) scale(.75)">
        <path
          d="M9 6h3c6 0 3 10 10 10M9 16h13M9 26h3c6 0 3-10 10-10"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <rect x="3" y="3" width="6" height="6" rx="2" fill="currentColor" />
        <rect x="3" y="13" width="6" height="6" rx="2" fill="currentColor" />
        <rect x="3" y="23" width="6" height="6" rx="2" fill="currentColor" />
        <path d="m24 10 6 6-6 6-6-6Z" fill="currentColor" />
      </g>
    </svg>
  );
}
