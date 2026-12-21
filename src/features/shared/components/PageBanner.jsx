export const CLIMAMEDIX_BANNER_GRADIENT =
  'linear-gradient(90deg, #15b47a 0%, #12a978 5%, #0c8774 23%, #066d71 41%, #025a6e 60%, #004f6d 79%, #004c6d 100%)';

export function PageBanner({ eyebrow, title, subtitle, maxWidth = '1000px', children }) {
  return (
    <div
      style={{
        background: CLIMAMEDIX_BANNER_GRADIENT,
        padding: '150px 20px 56px 20px',
        textAlign: 'center',
        boxShadow: '0 4px 20px rgba(11, 40, 73, 0.1)',
      }}
    >
      <div style={{ maxWidth, margin: '0 auto' }}>
        {eyebrow && (
          <p
            style={{
              margin: '0 0 8px',
              fontSize: '13px',
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: '#e8f6f0',
            }}
          >
            {eyebrow}
          </p>
        )}
        {title && (
          <h1
            style={{
              margin: subtitle ? '0 0 14px' : 0,
              fontSize: 'clamp(28px, 4vw, 40px)',
              fontWeight: 800,
              color: '#ffffff',
              textShadow: '0 2px 4px rgba(0,0,0,0.15)',
            }}
          >
            {title}
          </h1>
        )}
        {subtitle && (
          <p
            style={{
              margin: '0 auto',
              maxWidth: '720px',
              fontSize: 'clamp(14px, 1.8vw, 16px)',
              lineHeight: 1.7,
              color: 'rgba(255, 255, 255, 0.92)',
            }}
          >
            {subtitle}
          </p>
        )}
        {children && (
          <div
            style={{
              marginTop: '18px',
              display: 'flex',
              gap: '10px',
              justifyContent: 'center',
              flexWrap: 'wrap',
            }}
          >
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
