import { useId } from "react";

/** The Kortexa mark: a K drawn as a fork of thought, with a node at the end of each branch. */
export function KortexaMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  const id = useId();
  return <svg className={`kortexa-mark ${className}`} width={size} height={size} viewBox="0 0 40 40" role="img" aria-label="Kortexa" focusable="false">
    <defs>
      <linearGradient id={`${id}-bg`} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#b3a6ff" /><stop offset=".55" stopColor="#7a6cff" /><stop offset="1" stopColor="#3fbfff" />
      </linearGradient>
      <linearGradient id={`${id}-gloss`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity=".32" /><stop offset=".5" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
    </defs>
    <rect width="40" height="40" rx="11" fill={`url(#${id}-bg)`} />
    <rect width="40" height="40" rx="11" fill={`url(#${id}-gloss)`} />
    <g fill="none" stroke="#fff" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.5 9.5v21" />
      <path d="M13.5 20.5 25 11.5" />
      <path d="M13.5 19.5 25 28.5" />
    </g>
    <circle cx="27.2" cy="9.8" r="3.1" fill="#fff" />
    <circle cx="27.2" cy="30.2" r="3.1" fill="#fff" />
    <circle cx="13.5" cy="20" r="2" fill="#7a6cff" stroke="#fff" strokeWidth="1.4" />
  </svg>;
}
