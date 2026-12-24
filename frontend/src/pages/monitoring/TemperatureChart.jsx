// Lightweight SVG line chart showing readings against the allowed storage band.
export default function TemperatureChart({ readings = [], minC = 2, maxC = 8 }) {
  if (readings.length === 0) {
    return <p className="empty">No temperature readings recorded yet.</p>
  }

  const width = 680
  const height = 220
  const pad = { top: 20, right: 20, bottom: 28, left: 46 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom

  const temps = readings.map((r) => r.temperatureC)
  const low = Math.min(minC, ...temps) - 2
  const high = Math.max(maxC, ...temps) + 2
  const span = high - low || 1

  const xOf = (i) => (readings.length === 1 ? pad.left + innerW / 2 : pad.left + (i / (readings.length - 1)) * innerW)
  const yOf = (t) => pad.top + ((high - t) / span) * innerH

  const bandTop = yOf(maxC)
  const bandBottom = yOf(minC)
  const linePath = readings
    .map((r, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(r.temperatureC).toFixed(1)}`)
    .join(' ')

  return (
    <div className="chart-card" role="img" aria-label={`Temperature chart from ${low.toFixed(1)} to ${high.toFixed(1)} °C`}>
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="auto">
        <rect
          x={pad.left}
          y={bandTop}
          width={innerW}
          height={Math.max(2, bandBottom - bandTop)}
          fill="#e0f2e8"
          stroke="#17693f"
          strokeDasharray="4 4"
        />
        <text x={pad.left - 8} y={bandTop + 4} textAnchor="end" fontSize="11" fill="#17693f">
          {maxC}°C
        </text>
        <text x={pad.left - 8} y={bandBottom + 4} textAnchor="end" fontSize="11" fill="#17693f">
          {minC}°C
        </text>
        <path d={linePath} fill="none" stroke="#0f6c8c" strokeWidth="2.5" />
        {readings.map((r, i) => {
          const out = r.temperatureC < minC || r.temperatureC > maxC
          return (
            <circle
              key={r.readingId || `${r.measuredAt}-${i}`}
              cx={xOf(i)}
              cy={yOf(r.temperatureC)}
              r={out ? 5 : 3.5}
              fill={out ? '#a4201a' : '#0f6c8c'}
            >
              <title>{`${r.temperatureC}°C at ${r.measuredAt}`}</title>
            </circle>
          )
        })}
      </svg>
      <p className="small muted">
        Shaded band: allowed range ({minC}°C to {maxC}°C). Red points indicate excursions.
      </p>
    </div>
  )
}
