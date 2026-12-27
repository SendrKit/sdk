export interface GeoGridNode {
  row: number;
  col: number;
  lat: number;
  lng: number;
  rank: number | null;
  competitorTop?: string | null;
}

export interface GeoGridScanView {
  keyword: string;
  gridSize: string;
  arp: number | null;
  solvPct: number | null;
  scannedAt?: string;
  nodes: GeoGridNode[];
}

export interface AeoEngineMetric {
  engine: string;
  label: string;
  score: number | null;
  citedCount?: number;
  totalPrompts?: number;
  delta?: number | null;
}

export interface WorkDoneDayCell {
  date: string;
  totalActions: number;
  byCategory: Record<string, number>;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export interface GrowthResourceState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export interface AskAiTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  requiresConfirmation?: boolean;
  pendingAction?: {
    actionId: string;
    toolName: string;
    summary: string;
    payload: Record<string, unknown>;
  } | null;
  cards?: Array<{
    id: string;
    title: string;
    detail: string;
    actionLabel?: string;
  }>;
  createdAt: string;
}
