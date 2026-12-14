/** Draws the up-right arrow as SVG; the `↗` character renders as an emoji on iOS. */
export function ArrowUpRightIcon() {
  return (
    <svg
      className="arrow-up-right-icon"
      width="1em"
      height="1em"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 11 11 5M6 5h5v5" />
    </svg>
  );
}
