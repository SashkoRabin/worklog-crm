import type { ReactNode } from "react";

type StoreStat = { name: string; count: number };

function Sparkline({ values }: { values: number[] }) {
  const width = 112;
  const height = 36;
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => ({
    x: values.length <= 1 ? width / 2 : (index / (values.length - 1)) * width,
    y: height - 5 - (value / max) * (height - 10),
  }));
  const line = points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = points[index - 1];
    const middleX = (previous.x + point.x) / 2;
    const middleY = (previous.y + point.y) / 2;
    return `${path} Q ${previous.x} ${previous.y} ${middleX} ${middleY}`;
  }, "") + (points.length ? ` T ${points[points.length - 1].x} ${points[points.length - 1].y}` : "");
  const area = points.length ? `${line} L ${width} ${height} L 0 ${height} Z` : "";

  return (
    <svg className="metric-sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={area} fill="currentColor" opacity=".09" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      {points.length > 0 && <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="2.2" fill="currentColor" />}
    </svg>
  );
}

export function MetricCard({
  icon,
  label,
  value,
  caption,
  potential,
  trend,
  storeStats,
  countLabel,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  caption: string;
  potential?: { label: string; value: string };
  trend?: number[];
  storeStats?: StoreStat[];
  countLabel?: string;
}) {
  const isStoreSummary = storeStats !== undefined;

  return (
    <article className={`metric card ${isStoreSummary ? "has-store-stats" : ""}`}>
      <div className="metric-heading">
        <span className="metric-icon" aria-hidden="true">{icon}</span>
        <p>{label}</p>
      </div>
      {isStoreSummary ? (
        <div className="metric-store-list">
          {storeStats.slice(0, 3).map((store, index) => (
            <div className={`metric-store-row ${index === 0 ? "primary-store" : ""}`} key={store.name}>
              <span className="metric-store-rank">{index + 1}</span>
              <span className="metric-store-name" title={store.name}>{store.name}</span>
              <strong>{store.count} <small>{countLabel}</small></strong>
            </div>
          ))}
          {storeStats.length === 0 && <p className="metric-store-empty">{caption}</p>}
        </div>
      ) : (
        <>
          <h2>{value}</h2>
          {potential && <p className="metric-potential"><span>{potential.label}</span> {potential.value}</p>}
          <small>{caption}</small>
          {trend && trend.length > 0 && <Sparkline values={trend} />}
        </>
      )}
    </article>
  );
}
