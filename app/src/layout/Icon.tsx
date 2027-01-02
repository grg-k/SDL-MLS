// Outline icons, drawn here so that the site needs no icon package.
const PATHS = {
  star: 'M12 3.500l2.600 5.300 5.900.900-4.300 4.100 1 5.800L12 16.900l-5.200 2.700 1-5.800-4.300-4.100 5.900-.900z',
  clipboard: 'M9 4h6v3H9zM9 5.500H5.500V21h13V5.500H15M9 14l2 2 4-4.500',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  megaphone: 'M4 10v4h3l9 5V5l-9 5zM19 9.500a4 4 0 010 5M8 14l1.500 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6L6 18',
  bell: 'M6 16v-5a6 6 0 1112 0v5l2 2H4l2-2zM10 21h4',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.600-6 8-6s8 2 8 6',
  home: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',
  flag: 'M5 21V4h13l-2.500 4L18 12H5',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  users: 'M9 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM2.500 20c0-3.500 3-5.500 6.500-5.500s6.500 2 6.500 5.500M16 4.500a3.500 3.500 0 010 6.500M18 14.800c2.200.700 3.500 2.500 3.500 5.200',
  box: 'M3 7.500L12 3l9 4.500v9L12 21l-9-4.500zM3 7.500L12 12l9-4.500M12 12v9',
  settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M14 7a2 2 0 104 0 2 2 0 00-4 0zM8 17a2 2 0 104 0 2 2 0 00-4 0z',
  alert: 'M12 4l9 16H3zM12 10v4M12 17.200v.100',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  plus: 'M12 5v14M5 12h14',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  place: 'M12 21s-6.500-5.800-6.500-11a6.500 6.500 0 0113 0c0 5.200-6.500 11-6.500 11zM12 12.200a2.200 2.200 0 100-4.400 2.200 2.200 0 000 4.400z',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.500 2',
  external: 'M14 4h6v6M20 4l-9 9M19 14v6H4V5h6',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4',
  grip: 'M5 9h14M5 15h14',
  trash: 'M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  wallet: 'M4 7h15v13H4zM4 7l11-3v3M19 11h-5v5h5',
  book: 'M12 6c-2-1.500-5-2-8-1.500v14c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500v-14c-3-.500-6 0-8 1.500zM12 6v14',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  )
}
