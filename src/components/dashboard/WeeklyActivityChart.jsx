import React from 'react';
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { TrendingUp } from 'lucide-react';

const ChartTooltip = React.memo(({ active, payload }) => {
  if (active && payload && payload.length) {
    return (
      <div style={{ 
        background: 'rgba(15, 23, 42, 0.85)', 
        backdropFilter: 'blur(12px)', 
        border: '1px solid rgba(255,255,255,0.1)', 
        padding: '0.6rem 1.25rem', 
        borderRadius: 'var(--radius-md)', 
        boxShadow: '0 8px 32px rgba(0,0,0,0.2)' 
      }}>
        <p style={{ margin: 0, fontWeight: 800, fontSize: '0.9rem', color: '#818cf8' }}>
          {`${payload[0].value} révisions`}
        </p>
      </div>
    );
  }
  return null;
});
ChartTooltip.displayName = 'ChartTooltip';

const WeeklyActivityChart = React.memo(({ data = [] }) => {
  const weekTotal = data.reduce((sum, d) => sum + Number(d?.count || 0), 0);
  return (
    <div className="glass-panel" style={{ padding: '1.25rem 1.35rem', borderRadius: '20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem', gap: '0.5rem' }}>
        <h3 style={{ fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.95rem', color: 'var(--text-main)' }}>
          <TrendingUp size={16} color="var(--emerald)" /> Votre Semaine
        </h3>
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 750,
            padding: '0.18rem 0.55rem',
            borderRadius: '99px',
            background: 'var(--bg-glass)',
            border: '1px solid var(--border)',
            color: weekTotal > 0 ? 'var(--emerald)' : 'var(--text-muted)',
          }}
        >
          {weekTotal} révision{weekTotal !== 1 ? 's' : ''}
        </span>
      </div>
      <div style={{ height: 118 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barSize={20}>
            <defs>
              <linearGradient id="colorEmerald" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--emerald)" stopOpacity={1}/>
                <stop offset="95%" stopColor="var(--emerald)" stopOpacity={0.65}/>
              </linearGradient>
              <linearGradient id="colorViolet" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--violet)" stopOpacity={1}/>
                <stop offset="95%" stopColor="var(--violet)" stopOpacity={0.65}/>
              </linearGradient>
            </defs>
            <XAxis dataKey="name" stroke="var(--text-subtle)" fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(139, 146, 246, 0.06)' }} />
            <Bar dataKey="count" minPointSize={4} radius={[6, 6, 0, 0]}>
              {data.map((entry, i) => {
                const fill = entry.count >= 20 ? 'url(#colorEmerald)' : entry.count > 0 ? 'url(#colorViolet)' : 'var(--border)';
                return <Cell key={i} fill={fill} />;
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});

WeeklyActivityChart.displayName = 'WeeklyActivityChart';

export default WeeklyActivityChart;
