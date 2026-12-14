import { useReducedMotion } from 'framer-motion';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  LabelList,
} from 'recharts';

function CustomTick({ x, y, payload, data, minPct }) {
  const item = data.find((d) => d.code === payload.value);
  const pct = item ? item.pctValue : 0;
  const isSafe = pct >= minPct;

  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={14} textAnchor="middle" fill="#14201A" fontSize={12} fontWeight={600}>
        {payload.value}
      </text>
      <text
        x={0}
        y={30}
        textAnchor="middle"
        fill={isSafe ? '#166534' : '#991B1B'}
        fontSize={10.5}
        fontWeight={700}
      >
        {isSafe ? '✓ Safe' : '⚠ Shortage'}
      </text>
    </g>
  );
}

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div
      style={{
        background: 'rgba(255,255,255,0.96)',
        border: '1px solid rgba(20,32,26,0.12)',
        borderRadius: 14,
        padding: '10px 14px',
        boxShadow: '0 8px 24px rgba(20,32,26,0.1)',
        fontSize: 12.5,
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 4 }}>{item.name} ({item.code})</div>
      <div>Attended: <strong>{item.attended}</strong> / <strong>{item.total}</strong> classes</div>
      <div>Percentage: <strong>{item.pctValue}%</strong></div>
    </div>
  );
}

export default function AttendanceChart({ data = [], minPct = 75, onBarClick }) {
  const prefersReduced = useReducedMotion();

  const normalized = data.map((d) => ({
    ...d,
    pctValue: d.pct !== undefined ? d.pct : d.avgPct,
  }));

  return (
    <div style={{ width: '100%', height: 300 }}>
      <ResponsiveContainer>
        <BarChart data={normalized} margin={{ top: 24, right: 20, left: 0, bottom: 26 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(20,32,26,0.08)" vertical={false} />
          <XAxis
            dataKey="code"
            stroke="#5C6F63"
            interval={0}
            height={44}
            tick={(props) => <CustomTick {...props} data={normalized} minPct={minPct} />}
          />
          <YAxis domain={[0, 100]} stroke="#5C6F63" fontSize={12} unit="%" width={42} />
          <Tooltip content={<CustomTooltip />} />
          <ReferenceLine
            y={minPct}
            stroke="#14201A"
            strokeDasharray="5 5"
            label={{
              value: `Minimum ${minPct}%`,
              position: 'insideTopRight',
              fill: '#14201A',
              fontSize: 11,
              fontWeight: 700,
            }}
          />
          <Bar
            dataKey="pctValue"
            radius={[8, 8, 0, 0]}
            maxBarSize={54}
            isAnimationActive={!prefersReduced}
            onClick={(entry) => onBarClick && onBarClick(entry)}
            style={{ cursor: onBarClick ? 'pointer' : 'default' }}
          >
            {normalized.map((entry) => (
              <Cell
                key={entry.subjectId}
                fill={entry.pctValue >= minPct ? '#229954' : '#DC3545'}
              />
            ))}
            <LabelList dataKey="pctValue" position="top" formatter={(v) => `${v}%`} fontSize={12} fontWeight={700} fill="#14201A" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
