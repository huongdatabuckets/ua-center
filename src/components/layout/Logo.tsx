// UA Center mark: our own simple drawing (three rising bars in a ring), not Cost Center's logo.
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="none" stroke="#1677ff" strokeWidth="3" />
      <rect x="9" y="17" width="3.5" height="6" rx="1" fill="#69b1ff" />
      <rect x="14.25" y="13" width="3.5" height="10" rx="1" fill="#4096ff" />
      <rect x="19.5" y="9" width="3.5" height="14" rx="1" fill="#1677ff" />
    </svg>
  );
}
