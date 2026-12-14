export function MenuIcon({ isOpen = false }: { isOpen?: boolean }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={isOpen ? 'M6 6l12 12M18 6 6 18' : 'M4 6h16M4 12h11M4 18h16'} />
    </svg>
  );
}
