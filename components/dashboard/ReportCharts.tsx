type ChartPoint = {
  label: string;
  value: number;
  valueLabel?: string;
};

type BaseChartProps = {
  data: ChartPoint[];
  emptyLabel?: string;
};

function safeMax(data: ChartPoint[]) {
  const max = Math.max(...data.map((point) => point.value), 0);
  return max <= 0 ? 1 : max;
}

export function LineChart({ data, emptyLabel = "No data available." }: BaseChartProps) {
  if (data.length === 0) {
    return <p className="text-sm text-[#6f84a0]">{emptyLabel}</p>;
  }

  const width = 680;
  const height = 250;
  const padding = { top: 16, right: 20, bottom: 44, left: 24 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const maxValue = safeMax(data);

  const points = data.map((point, index) => {
    const x = data.length === 1
      ? padding.left + innerWidth / 2
      : padding.left + (index / (data.length - 1)) * innerWidth;
    const y = padding.top + innerHeight - (point.value / maxValue) * innerHeight;
    return { ...point, x, y };
  });

  const path = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`)
    .join(" ");

  return (
    <div className="space-y-3">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
        <defs>
          <linearGradient id="report-line-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
          </linearGradient>
        </defs>

        <line
          x1={padding.left}
          y1={padding.top + innerHeight}
          x2={padding.left + innerWidth}
          y2={padding.top + innerHeight}
          stroke="#dbe7f7"
          strokeWidth="1"
        />

        <path d={path} fill="none" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" />
        <path
          d={`${path} L${padding.left + innerWidth},${padding.top + innerHeight} L${padding.left},${padding.top + innerHeight} Z`}
          fill="url(#report-line-fill)"
        />

        {points.map((point) => (
          <g key={`line-point-${point.label}`}>
            <circle cx={point.x} cy={point.y} r="4" fill="#1d4ed8" />
            <text
              x={point.x}
              y={Math.max(12, point.y - 10)}
              textAnchor="middle"
              className="fill-[#48627f] text-[10px]"
            >
              {point.valueLabel ?? String(point.value)}
            </text>
          </g>
        ))}

        {points.map((point) => (
          <text
            key={`line-label-${point.label}`}
            x={point.x}
            y={height - 14}
            textAnchor="middle"
            className="fill-[#6b829f] text-[11px]"
          >
            {point.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function BarChart({ data, emptyLabel = "No data available." }: BaseChartProps) {
  if (data.length === 0) {
    return <p className="text-sm text-[#6f84a0]">{emptyLabel}</p>;
  }

  const width = 680;
  const height = 260;
  const padding = { top: 18, right: 20, bottom: 52, left: 24 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const maxValue = safeMax(data);
  const band = innerWidth / data.length;
  const barWidth = Math.min(50, band * 0.58);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full">
      <line
        x1={padding.left}
        y1={padding.top + innerHeight}
        x2={padding.left + innerWidth}
        y2={padding.top + innerHeight}
        stroke="#dbe7f7"
        strokeWidth="1"
      />

      {data.map((point, index) => {
        const ratio = point.value / maxValue;
        const barHeight = Math.max(2, ratio * innerHeight);
        const x = padding.left + index * band + (band - barWidth) / 2;
        const y = padding.top + innerHeight - barHeight;

        return (
          <g key={`bar-${point.label}`}>
            <rect x={x} y={y} width={barWidth} height={barHeight} rx="6" fill="#0ea5e9" />
            <text
              x={x + barWidth / 2}
              y={Math.max(12, y - 8)}
              textAnchor="middle"
              className="fill-[#48627f] text-[10px]"
            >
              {point.valueLabel ?? String(point.value)}
            </text>
            <text
              x={x + barWidth / 2}
              y={height - 14}
              textAnchor="middle"
              className="fill-[#6b829f] text-[11px]"
            >
              {point.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
