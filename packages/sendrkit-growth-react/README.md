# `@sendrkit/growth-react`

Zero-iframe MIT headless React hooks and CSS-variable data visualizations for SendrKit Local Growth. Automatically inherits your host application's theme tokens without importing any CSS framework.

## Installation

```bash
npm install @sendrkit/growth-react @sendrkit/growth
```

Peer dependency: `react >= 18.0.0`.

## Quickstart

```tsx
import {
  GeoGridHeatmap,
  GrowthSparkline,
  WorkDoneHeatmap,
  AeoCitationMatrix,
  useSendrKitAskAi,
  useLocalGrowthBootstrap,
} from '@sendrkit/growth-react';

export function LocalGrowthWidgets({ scan, heatmap, aeo }) {
  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <GeoGridHeatmap scan={scan} />
      <AeoCitationMatrix overallScore={aeo.overallScore} engines={aeo.engines} />
      <WorkDoneHeatmap
        days={heatmap.days}
        totalActions30d={heatmap.totalActions30d}
        activeDays30d={heatmap.activeDays30d}
      />
    </div>
  );
}
```

## CSS Variable Theming

All visualizations bind to standard CSS custom properties with safe defaults:

| CSS Variable | Purpose | Default |
| --- | --- | --- |
| `--primary` | Top-3 pins, active bars, sparkline stroke | `#15803d` |
| `--primary-foreground` | Text over `--primary` surfaces | `#ffffff` |
| `--card` | Container background | `#ffffff` |
| `--foreground` | Primary heading and tabular values | `#0f172a` |
| `--muted-foreground` | Secondary subtitles and metadata | `#64748b` |
| `--border` | Card and cell hairline borders | `#e2e8f0` |
| `--radius` | Outer card corner radius | `12px` |

## Hooks

- `useGrowthResource` — generic async loader with loading/error/refresh state
- `useLocalGrowthBootstrap`, `useAeoVisibility`, `useGeoGridScan`, `usePlaybooksAndApprovals`, `useWorkDoneHeatmap`, `useLoyaltyOverview`, `usePresaleScan`
- `useSendrKitAskAi` — stateful Ask AI chat turns with human-in-the-loop action confirmation (`useSeedlyAskAi` retained as deprecated alias)

## License

MIT
