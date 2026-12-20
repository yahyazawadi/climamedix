export function GlassCard({ children, className = '', class: cls = '', ...props }) {
  return (
    <div className={['figma-glass-card', className, cls].filter(Boolean).join(' ')} {...props}>
      {children}
    </div>
  );
}
