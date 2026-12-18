import type { SVGProps } from 'react';

export type IconName =
  | 'book'
  | 'library'
  | 'upload'
  | 'download'
  | 'grid'
  | 'list'
  | 'search'
  | 'star'
  | 'edit'
  | 'trash'
  | 'chevron-left'
  | 'chevron-right'
  | 'menu'
  | 'bookmark'
  | 'bookmark-filled'
  | 'fullscreen'
  | 'focus'
  | 'settings'
  | 'play'
  | 'pause'
  | 'stop'
  | 'volume'
  | 'toc'
  | 'stats'
  | 'folder'
  | 'close'
  | 'check'
  | 'warning'
  | 'copy'
  | 'dictionary'
  | 'translate'
  | 'heart'
  | 'heart-filled'
  | 'more'
  | 'plus'
  | 'minus'
  | 'arrow-up'
  | 'arrow-down'
  | 'speaker'
  | 'clock'
  | 'calendar'
  | 'install'
  | 'sun'
  | 'moon'
  | 'flame';

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 20, ...props }: IconProps) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const
  };

  const content = (() => {
    switch (name) {
      case 'flame': return <path d="M12 22c-4.1 0-7-2.8-7-6.7 0-3.5 2.2-5.7 4.1-7.6.1 2.4 1.1 3.4 2.1 3.7C14 8.6 14.2 5.3 13 2c4.8 3.7 6 8.5 6 13.3 0 3.9-2.9 6.7-7 6.7Zm.2 0c-1.6-1.3-2.6-2.5-2.6-4.3 0-1.7 1-3.1 2.6-4.2 1.6 1.1 2.6 2.5 2.6 4.2 0 1.8-1 3-2.6 4.3Z"/>;
      case 'sun': return <><circle cx={12} cy={12} r={4}/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.5 1.5m11.2 11.2 1.5 1.5m0-14.2-1.5 1.5M6.4 17.6l-1.5 1.5"/></>;
      case 'moon': return <path d="M20.9 13.4A9 9 0 0 1 10.6 3.1a9 9 0 1 0 10.3 10.3Z"/>;
      case 'book':
      case 'library':
        return <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></>;
      case 'upload':
        return <><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/></>;
      case 'download':
        return <><path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/></>;
      case 'grid':
        return <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>;
      case 'list':
        return <><path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></>;
      case 'search':
        return <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>;
      case 'star':
        return <path d="m12 2.8 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2-5.7-3-5.7 3 1.1-6.2-4.5-4.4 6.3-.9Z"/>;
      case 'edit':
        return <><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></>;
      case 'trash':
        return <><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 15H6L5 6"/><path d="M10 11v5M14 11v5"/></>;
      case 'chevron-left':
        return <path d="m15 18-6-6 6-6"/>;
      case 'chevron-right':
        return <path d="m9 18 6-6-6-6"/>;
      case 'menu':
        return <path d="M4 6h16M4 12h16M4 18h16"/>;
      case 'bookmark':
        return <path d="M6 3h12v18l-6-4-6 4Z"/>;
      case 'bookmark-filled':
        return <path d="M6 3h12v18l-6-4-6 4Z" fill="currentColor" stroke="currentColor"/>;
      case 'fullscreen':
        return <><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></>;
      case 'focus':
        return <><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/><circle cx="12" cy="12" r="3"/></>;
      case 'settings':
        return <><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1 14h6M9 8h6M17 16h6"/></>;
      case 'play':
        return <path d="m7 4 13 8-13 8Z"/>;
      case 'pause':
        return <><path d="M8 5v14M16 5v14"/></>;
      case 'stop':
        return <rect x="6" y="6" width="12" height="12" rx="1"/>;
      case 'volume':
      case 'speaker':
        return <><path d="M11 5 6 9H2v6h4l5 4Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></>;
      case 'toc':
        return <><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></>;
      case 'stats':
        return <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>;
      case 'folder':
        return <path d="M3 5h7l2 2h9v12H3Z"/>;
      case 'close':
        return <path d="M18 6 6 18M6 6l12 12"/>;
      case 'check':
        return <path d="m5 12 4 4L19 6"/>;
      case 'warning':
        return <><path d="M12 3 2.5 20h19Z"/><path d="M12 9v4M12 17h.01"/></>;
      case 'copy':
        return <><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></>;
      case 'dictionary':
        return <><path d="M4 4h7a3 3 0 0 1 3 3v13H7a3 3 0 0 0-3 1Z"/><path d="M20 4h-3a3 3 0 0 0-3 3v13h3a3 3 0 0 1 3 1Z"/></>;
      case 'translate':
        return <><path d="M4 5h9M8.5 3v2M6 9c1.2 2.8 3.2 4.8 6 6M11 7c-1.2 3.5-3.5 6.2-7 8"/><path d="m14 21 4-9 4 9M15.5 18h5"/></>;
      case 'heart':
        return <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>;
      case 'heart-filled':
        return <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" fill="currentColor" stroke="currentColor"/>;
      case 'more':
        return <><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/></>;
      case 'plus':
        return <path d="M12 5v14M5 12h14"/>;
      case 'minus':
        return <path d="M5 12h14"/>;
      case 'arrow-up':
        return <path d="m18 15-6-6-6 6"/>;
      case 'arrow-down':
        return <path d="m6 9 6 6 6-6"/>;
      case 'clock':
        return <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>;
      case 'calendar':
        return <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>;
      case 'install':
        return <><path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/></>;
      default:
        return null;
    }
  })();

  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      {...common}
      {...props}
    >
      {content}
    </svg>
  );
}
