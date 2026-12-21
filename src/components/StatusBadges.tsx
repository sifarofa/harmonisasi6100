import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Minus,
} from 'lucide-react';
import {
  HarmonizationStatus,
  PriceDirection,
  StabilityPattern,
} from '../types/price';
import {
  HARMONIZATION_STATUS_META,
  STABILITY_PATTERN_META,
} from '../utils/analytics';

interface DirectionPillProps {
  direction: PriceDirection | null;
  covered?: boolean;
  compact?: boolean;
  title?: string;
}

export const DirectionPill: React.FC<DirectionPillProps> = ({
  direction,
  covered = true,
  compact = false,
  title,
}) => {
  if (!covered) {
    return (
      <span
        title={title || 'Wilayah tidak dicakup pada level survei ini'}
        className="inline-flex min-w-[66px] items-center justify-center rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 border border-dashed border-slate-300 whitespace-nowrap"
      >
        N/A
      </span>
    );
  }

  if (!direction) {
    return (
      <span
        title={title || 'Tidak ada data'}
        className="inline-flex min-w-[66px] items-center justify-center rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500 border border-dashed border-slate-300 whitespace-nowrap"
      >
        -
      </span>
    );
  }

  if (direction === 'NAIK') {
    return (
      <span
        title={title}
        className={`inline-flex min-w-[76px] items-center justify-center gap-1 rounded-md bg-rose-100/90 text-rose-900 border border-rose-300 font-bold whitespace-nowrap ${
          compact ? 'px-2 py-1 text-xs' : 'px-3 py-1 text-[13px]'
        }`}
      >
        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.5} />
        NAIK
      </span>
    );
  }

  if (direction === 'TURUN') {
    return (
      <span
        title={title}
        className={`inline-flex min-w-[76px] items-center justify-center gap-1 rounded-md bg-emerald-100/90 text-emerald-900 border border-emerald-300 font-bold whitespace-nowrap ${
          compact ? 'px-2 py-1 text-xs' : 'px-3 py-1 text-[13px]'
        }`}
      >
        <ArrowDownRight className="h-3.5 w-3.5" strokeWidth={2.5} />
        TURUN
      </span>
    );
  }

  return (
    <span
      title={title}
      className={`inline-flex min-w-[76px] items-center justify-center gap-1 rounded-md bg-sky-100/90 text-sky-950 border border-sky-300 font-bold whitespace-nowrap ${
        compact ? 'px-2 py-1 text-xs' : 'px-3 py-1 text-[13px]'
      }`}
    >
      <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
      STABIL
    </span>
  );
};

interface HarmonizationBadgeProps {
  status: HarmonizationStatus;
  uniformDirection?: PriceDirection | null;
  compact?: boolean;
}

const DIRECTION_LABEL_ID: Record<PriceDirection, string> = {
  NAIK: 'Naik',
  TURUN: 'Turun',
  STABIL: 'Stabil',
};

export const HarmonizationBadge: React.FC<HarmonizationBadgeProps> = ({
  status,
  uniformDirection = null,
  compact = false,
}) => {
  const meta = HARMONIZATION_STATUS_META[status];
  const sizeCls = compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-[13px]';
  const iconCls = 'h-3.5 w-3.5 shrink-0';

  if (status === 'KOSONG') {
    return (
      <span className="inline-flex items-center justify-center rounded-full bg-slate-100 border border-slate-300 px-3 py-1 text-xs font-medium text-slate-600 whitespace-nowrap">
        —
      </span>
    );
  }

  const label =
    status === 'SELARAS' && uniformDirection
      ? `Selaras (${DIRECTION_LABEL_ID[uniformDirection]})`
      : meta.label;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-bold whitespace-nowrap ${sizeCls} ${meta.className}`}
    >
      {status === 'SELARAS' ? (
        <CheckCircle2 className={iconCls} />
      ) : (
        <AlertTriangle className={iconCls} />
      )}
      {label}
    </span>
  );
};

interface StabilityBadgeProps {
  pattern: StabilityPattern;
  isAllStabil?: boolean;
}

export const StabilityBadge: React.FC<StabilityBadgeProps> = ({
  pattern,
  isAllStabil = false,
}) => {
  const meta = STABILITY_PATTERN_META[pattern];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${meta.className}`}
    >
      {isAllStabil ? '100% Stabil' : meta.shortLabel}
    </span>
  );
};

interface HeatmapCellProps {
  direction: PriceDirection | null;
  tooltip: string;
  onClick?: () => void;
}

export const HeatmapCell: React.FC<HeatmapCellProps> = ({
  direction,
  tooltip,
  onClick,
}) => {
  let cls = 'bg-slate-100 text-slate-500 border-slate-300';
  let symbol = '·';

  if (direction === 'NAIK') {
    cls = 'bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200';
    symbol = '↑';
  } else if (direction === 'TURUN') {
    cls = 'bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200';
    symbol = '↓';
  } else if (direction === 'STABIL') {
    cls = 'bg-sky-100 text-sky-950 border-sky-300 hover:bg-sky-200';
    symbol = '→';
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={tooltip}
      aria-label={tooltip}
      className={`mx-auto flex h-8 w-10 items-center justify-center rounded-full border text-sm font-bold transition-colors cursor-pointer tabular-nums ${cls}`}
    >
      {symbol}
    </button>
  );
};
