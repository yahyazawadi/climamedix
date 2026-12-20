export function Button({ 
  children, 
  onClick, 
  className = '', 
  variant = 'gradient', 
  type = 'button',
  disabled = false,
  href,
  target,
  rel,
  as: Component = href ? 'a' : 'button',
  ...props 
}) {
  const getButtonClass = () => {
    switch (variant) {
      case 'gradient':
        return 'figma-gradient-btn';
      case 'outline':
        return 'figma-outline-btn';
      case 'text':
        return 'figma-text-btn';
      case 'more':
        return 'figma-more-btn';
      default:
        return 'figma-gradient-btn';
    }
  };

  const isAnchor = Component === 'a' || Boolean(href);
  const safeHref = (() => {
    if (!href) return undefined;
    const s = String(href).trim();
    if ((s.startsWith('/') && !s.startsWith('//')) || s.startsWith('#')) return s;
    try {
      const u = new URL(s);
      if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') return s;
    } catch {}
    return undefined;
  })();
  const resolvedRel = target === '_blank' && !rel ? 'noopener noreferrer' : rel;

  return (
    <Component
      {...(isAnchor
        ? {
            href: disabled ? undefined : safeHref,
            target,
            rel: resolvedRel,
            'aria-disabled': disabled ? 'true' : undefined,
          }
        : { type, disabled })}
      onClick={(e) => {
        if (disabled) {
          e?.preventDefault?.();
          return;
        }
        onClick?.(e);
      }}
      className={`${getButtonClass()} ${className || ''}`.trim()}
      {...props}
    >
      {children}
    </Component>
  );
}
