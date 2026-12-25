export function LockIcon({ color }: { color: string }) {
  return (
    <svg aria-hidden="true" width="10" height="12" viewBox="0 0 10 12" fill="none" stroke={color} strokeWidth="1.2">
      <rect x="1" y="5.5" width="8" height="5.5" rx="1" />
      <path d="M3 5.5V3.6a2 2 0 0 1 4 0v1.9" />
    </svg>
  )
}
