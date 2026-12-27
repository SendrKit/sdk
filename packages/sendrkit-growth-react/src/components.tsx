import React from 'react';
import type { AeoEngineMetric, GeoGridNode, GeoGridScanView, WorkDoneDayCell } from './types.js';

export interface GeoGridHeatmapProps {
  scan: GeoGridScanView;
  onSelectNode?: (node: GeoGridNode) => void;
  className?: string;
}

function getRankTone(rank: number | null): { bg: string; fg: string; label: string } {
  if (rank === null || rank <= 0 || rank > 20) {
    return {
      bg: 'color-mix(in srgb, var(--muted-foreground, #64748b) 16%, var(--card, #ffffff))',
      fg: 'var(--muted-foreground, #64748b)',
      label: '20+',
    };
  }
  if (rank <= 3) {
    return {
      bg: 'var(--primary, #15803d)',
      fg: 'var(--primary-foreground, #ffffff)',
      label: String(rank),
    };
  }
  if (rank <= 10) {
    return {
      bg: 'color-mix(in srgb, #d97706 24%, var(--card, #ffffff))',
      fg: 'var(--foreground, #0f172a)',
      label: String(rank),
    };
  }
  return {
    bg: 'color-mix(in srgb, #dc2626 20%, var(--card, #ffffff))',
    fg: 'var(--foreground, #0f172a)',
    label: String(rank),
  };
}

export function GeoGridHeatmap({ scan, onSelectNode, className }: GeoGridHeatmapProps): React.ReactElement {
  const cols = Math.max(1, Math.round(Math.sqrt(scan.nodes.length || 1)));

  return (
    <div
      className={className}
      style={{
        background: 'var(--card, #ffffff)',
        color: 'var(--foreground, #0f172a)',
        border: '1px solid var(--border, #e2e8f0)',
        borderRadius: 'var(--radius, 12px)',
        padding: '16px',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          marginBottom: '12px',
        }}
      >
        <div>
          <div style={{ fontWeight: 600, fontSize: '14px' }}>{scan.keyword}</div>
          <div style={{ fontSize: '13px', color: 'var(--muted-foreground, #64748b)' }}>
            {scan.gridSize} local map grid
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            gap: '12px',
            fontSize: '13px',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span title="Average Map Ranking Position (ARP)">
            Avg Map Rank:{' '}
            <strong>
              {scan.arp !== null && scan.arp !== undefined ? `#${scan.arp.toFixed(1)}` : '—'}
            </strong>
          </span>
          <span title="Share of Local Voice in Top 3 Map Results (SoLV)">
            Top-3 Reach:{' '}
            <strong>
              {scan.solvPct !== null && scan.solvPct !== undefined
                ? `${scan.solvPct.toFixed(0)}%`
                : '—'}
            </strong>
          </span>
        </div>
      </div>

      <div
        role="grid"
        aria-label={`Geo-Grid rank map for ${scan.keyword}`}
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gap: '8px',
          maxWidth: '360px',
        }}
      >
        {scan.nodes.map((node, idx) => {
          const tone = getRankTone(node.rank);
          return (
            <button
              key={`${node.row}-${node.col}-${idx}`}
              type="button"
              onClick={() => onSelectNode?.(node)}
              title={`Row ${node.row + 1}, Col ${node.col + 1}: Rank ${tone.label}${node.competitorTop ? ` (Top: ${node.competitorTop})` : ''}`}
              style={{
                aspectRatio: '1 / 1',
                minWidth: '36px',
                minHeight: '36px',
                borderRadius: '9999px',
                border: '1px solid var(--border, #e2e8f0)',
                background: tone.bg,
                color: tone.fg,
                fontWeight: 700,
                fontSize: '13px',
                fontVariantNumeric: 'tabular-nums',
                cursor: onSelectNode ? 'pointer' : 'default',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {tone.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface GrowthSparklineProps {
  values: number[];
  width?: number;
  height?: number;
  label?: string;
  className?: string;
}

export function GrowthSparkline({
  values,
  width = 160,
  height = 40,
  label = 'Growth trend',
  className,
}: GrowthSparklineProps): React.ReactElement {
  const safeValues = values.length >= 2 ? values : [0, values[0] ?? 0];
  const min = Math.min(...safeValues);
  const max = Math.max(...safeValues);
  const span = max - min || 1;
  const pad = 4;

  const points = safeValues
    .map((v, i) => {
      const x = pad + (i / (safeValues.length - 1)) * (width - pad * 2);
      const y = height - pad - ((v - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      style={{ display: 'block', overflow: 'visible' }}
    >
      <polyline
        fill="none"
        stroke="var(--primary, #15803d)"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export interface WorkDoneHeatmapProps {
  days: WorkDoneDayCell[];
  totalActions30d: number;
  activeDays30d: number;
  onSelectDay?: (day: WorkDoneDayCell) => void;
  className?: string;
}

const INTENSITY_OPACITY: Record<0 | 1 | 2 | 3 | 4, number> = {
  0: 0.08,
  1: 0.28,
  2: 0.52,
  3: 0.76,
  4: 1.0,
};

export function WorkDoneHeatmap({
  days,
  totalActions30d,
  activeDays30d,
  onSelectDay,
  className,
}: WorkDoneHeatmapProps): React.ReactElement {
  return (
    <div
      className={className}
      style={{
        background: 'var(--card, #ffffff)',
        color: 'var(--foreground, #0f172a)',
        border: '1px solid var(--border, #e2e8f0)',
        borderRadius: 'var(--radius, 12px)',
        padding: '16px',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '12px',
        }}
      >
        <div style={{ fontWeight: 600, fontSize: '14px' }}>Work Done For You (Last 30 Days)</div>
        <div
          style={{
            fontSize: '13px',
            color: 'var(--muted-foreground, #64748b)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <strong>{totalActions30d}</strong> completed actions · <strong>{activeDays30d}</strong>{' '}
          active days
        </div>
      </div>

      <div
        role="grid"
        aria-label="30-day work done activity heatmap"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(10, minmax(0, 1fr))',
          gap: '8px',
        }}
      >
        {days.map((day) => (
          <button
            key={day.date}
            type="button"
            onClick={() => onSelectDay?.(day)}
            title={`${day.date}: ${day.totalActions} actions`}
            style={{
              minHeight: '36px',
              borderRadius: '8px',
              border: '1px solid var(--border, #e2e8f0)',
              background:
                day.intensity === 0
                  ? 'color-mix(in srgb, var(--muted-foreground, #64748b) 10%, var(--card, #ffffff))'
                  : 'var(--primary, #15803d)',
              opacity: day.intensity === 0 ? 1 : INTENSITY_OPACITY[day.intensity],
              color:
                day.intensity >= 2
                  ? 'var(--primary-foreground, #ffffff)'
                  : 'var(--foreground, #0f172a)',
              fontSize: '13px',
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              cursor: onSelectDay ? 'pointer' : 'default',
            }}
          >
            {day.totalActions > 0 ? day.totalActions : ''}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface AeoCitationMatrixProps {
  overallScore: number | null;
  engines: AeoEngineMetric[];
  splitBrainDetected?: boolean;
  stagingLeakDetected?: boolean;
  className?: string;
}

export function AeoCitationMatrix({
  overallScore,
  engines,
  splitBrainDetected,
  stagingLeakDetected,
  className,
}: AeoCitationMatrixProps): React.ReactElement {
  return (
    <div
      className={className}
      style={{
        background: 'var(--card, #ffffff)',
        color: 'var(--foreground, #0f172a)',
        border: '1px solid var(--border, #e2e8f0)',
        borderRadius: 'var(--radius, 12px)',
        padding: '16px',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '12px',
        }}
      >
        <div>
          <div style={{ fontWeight: 600, fontSize: '14px' }}>AI Search Visibility Matrix</div>
          <div style={{ fontSize: '13px', color: 'var(--muted-foreground, #64748b)' }}>
            Multi-engine citations &amp; answer-engine presence
          </div>
        </div>
        <div
          style={{
            fontSize: '20px',
            fontWeight: 700,
            color: 'var(--primary, #15803d)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {overallScore !== null && overallScore !== undefined ? `${overallScore}/100` : 'Pending'}
        </div>
      </div>

      {(splitBrainDetected || stagingLeakDetected) && (
        <div
          style={{
            marginBottom: '12px',
            padding: '8px 12px',
            borderRadius: '8px',
            border: '1px solid #d97706',
            fontSize: '13px',
          }}
        >
          {stagingLeakDetected
            ? 'Staging domain leak detected in AI answers — apply 1-click Staging Shield fix.'
            : 'Conflicting hours or facts detected across AI engines — sync canonical profile.'}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {engines.map((eng) => {
          const pct = Math.max(0, Math.min(100, Number(eng.score ?? 0)));
          return (
            <div key={eng.engine}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '13px',
                  fontVariantNumeric: 'tabular-nums',
                  marginBottom: '4px',
                }}
              >
                <span style={{ fontWeight: 500 }}>{eng.label}</span>
                <span style={{ color: 'var(--muted-foreground, #64748b)' }}>
                  {eng.score !== null && eng.score !== undefined ? `${eng.score}/100` : '—'}
                  {typeof eng.citedCount === 'number' && typeof eng.totalPrompts === 'number'
                    ? ` (${eng.citedCount}/${eng.totalPrompts} cited)`
                    : ''}
                </span>
              </div>
              <div
                style={{
                  height: '8px',
                  width: '100%',
                  borderRadius: '9999px',
                  background:
                    'color-mix(in srgb, var(--muted-foreground, #64748b) 16%, var(--card, #ffffff))',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${pct}%`,
                    borderRadius: '9999px',
                    background: 'var(--primary, #15803d)',
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
