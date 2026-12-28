import type { ReactNode } from 'react';

export type OsIconName = 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'browser';

const OS_GLYPHS: Record<OsIconName, ReactNode> = {
  windows: (
    <path
      fill="currentColor"
      d="M3 3h8.4v8.4H3zm9.6 0H21v8.4h-8.4zM3 12.6h8.4V21H3zm9.6 0H21V21h-8.4z"
    />
  ),
  macos: (
    <path
      fill="currentColor"
      d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"
    />
  ),
  linux: (
    <>
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2c2.1 0 3.5 1.7 3.5 4.2 0 1 .2 1.8.8 2.8l2.5 4.6c.6 1 .2 2-.8 1.8l-1-.3c.4 1.3.4 2.6-.1 3.7-.7 1.5-2.5 2.4-4.9 2.4s-4.2-.9-4.9-2.4c-.5-1.1-.5-2.4-.1-3.7l-1 .3c-1 .2-1.4-.8-.8-1.8L7.7 9c.6-1 .8-1.8.8-2.8C8.5 3.7 9.9 2 12 2zm0 8.2c-2.1 0-3.7 2.1-3.7 5.2 0 2.7 1.5 4.3 3.7 4.3s3.7-1.6 3.7-4.3c0-3.1-1.6-5.2-3.7-5.2zm0-3.4-1.5.9 1.5 1.1 1.5-1.1-1.5-.9zm-1.4-2.2a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5zm2.8 0a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5z"
      />
      <path
        fill="currentColor"
        d="M6.4 21.1c.2-.9 1.5-1.4 3-.9.9.3 1.5.9 1.5 1.4 0 .4-.4.6-1.1.6H7.4c-.7 0-1.1-.5-1-1.1zm11.2 0c.1.6-.3 1.1-1 1.1h-2.4c-.7 0-1.1-.2-1.1-.6 0-.5.6-1.1 1.5-1.4 1.5-.5 2.8 0 3 .9z"
      />
    </>
  ),
  android: (
    <>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        d="M7.8 9.9 5.3 5.7M16.2 9.9l2.5-4.2"
      />
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M3 18.2a9 9 0 0 1 18 0H3zm5.1-4.3a1.15 1.15 0 1 0 2.3 0 1.15 1.15 0 1 0-2.3 0zm5.5 0a1.15 1.15 0 1 0 2.3 0 1.15 1.15 0 1 0-2.3 0z"
      />
    </>
  ),
  ios: (
    <>
      <rect x="5.5" y="2" width="13" height="20" rx="2.6" fill="none" stroke="currentColor" strokeWidth="1.9" />
      <rect x="9.3" y="4.3" width="5.4" height="1.5" rx="0.75" fill="currentColor" />
      <rect x="8.8" y="18.7" width="6.4" height="1.2" rx="0.6" fill="currentColor" />
    </>
  ),
  browser: (
    <>
      <rect x="2.5" y="3.5" width="19" height="17" rx="2.2" fill="none" stroke="currentColor" strokeWidth="1.9" />
      <path d="M2.5 8.5h19" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="5.6" cy="6" r="0.8" fill="currentColor" />
      <circle cx="8.2" cy="6" r="0.8" fill="currentColor" />
      <circle cx="10.8" cy="6" r="0.8" fill="currentColor" />
      <path d="M6.5 12.6h11M6.5 16.2h7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
    </>
  ),
};

export const isOsIcon = (name: string): name is OsIconName => name in OS_GLYPHS;

export const OsIcon = ({ name, size = 24, className = '' }: { name: OsIconName; size?: number; className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    className={`ic ic-os ic-os-${name} ${className}`.trim()}
    aria-hidden="true"
    focusable="false"
  >
    {OS_GLYPHS[name]}
  </svg>
);
