export default function DashboardSkeleton() {
  return (
    <div className="animate-pulse-subtle" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '1320px', margin: '0 auto' }}>
      {/* ── Hero Hub Skeleton ── */}
      <div className="glass-panel" style={{ padding: '1.65rem', borderRadius: '22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1.25rem' }}>
        <div style={{ flex: '1 1 320px' }}>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <div className="shimmer-bg" style={{ width: 140, height: 24, borderRadius: '99px' }} />
            <div className="shimmer-bg" style={{ width: 120, height: 24, borderRadius: '99px' }} />
          </div>
          <div className="shimmer-bg" style={{ width: '55%', height: 32, borderRadius: '8px', marginBottom: '0.6rem' }} />
          <div className="shimmer-bg" style={{ width: '80%', height: 16, borderRadius: '6px' }} />
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <div className="shimmer-bg" style={{ width: 150, height: 42, borderRadius: '13px' }} />
          <div className="shimmer-bg" style={{ width: 155, height: 42, borderRadius: '13px' }} />
          <div className="shimmer-bg" style={{ width: 140, height: 42, borderRadius: '13px' }} />
        </div>
      </div>

      {/* ── Stats Bento Row Skeleton ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.9rem' }}>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="glass-panel" style={{ padding: '1.1rem 1.2rem', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="shimmer-bg" style={{ width: '52%', height: 12, borderRadius: '4px' }} />
              <div className="shimmer-bg" style={{ width: 32, height: 32, borderRadius: '9px' }} />
            </div>
            <div className="shimmer-bg" style={{ width: '42%', height: 24, borderRadius: '6px' }} />
            <div className="shimmer-bg" style={{ width: '65%', height: 11, borderRadius: '4px' }} />
          </div>
        ))}
      </div>

      {/* ── Main Bento Grid Skeleton ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', gap: '1.25rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="glass-panel" style={{ padding: '1.4rem', borderRadius: '20px' }}>
            <div className="shimmer-bg" style={{ width: 190, height: 18, borderRadius: '6px', marginBottom: '1rem' }} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="shimmer-bg" style={{ height: 84, borderRadius: '14px' }} />
              ))}
            </div>
          </div>
          <div className="glass-panel" style={{ padding: '1.4rem', borderRadius: '20px', height: 220 }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="glass-panel" style={{ padding: '1.4rem', borderRadius: '20px', height: 210 }} />
          <div className="glass-panel" style={{ padding: '1.4rem', borderRadius: '20px', height: 220 }} />
        </div>
      </div>
    </div>
  );
}
