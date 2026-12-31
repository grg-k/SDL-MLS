/** A person's picture in a circle, or their initials when they have none. */
export function Avatar({ src, name, className = 'size-10 text-sm' }: { src: string; name: string; className?: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('')
  return src ? (
    <img src={src} alt="" className={`shrink-0 rounded-full object-cover ${className}`} />
  ) : (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-primary font-display font-bold text-on-primary ring-2 ring-white/70 ${className}`} aria-hidden="true">
      {initials}
    </span>
  )
}
