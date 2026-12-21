import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Minus,
} from 'lucide-react';
import {
  SHPB_STABILITY_META,
  ShpbDirection,
  ShpbStabilityPattern,
} from '../../types/shpb';

export const ShpbDirectionPill: React.FC<{
  direction: ShpbDirection;
  compact?: boolean;
}> = ({ direction, compact = false }) => {
  const sizeCls = compact ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-[13px]';

  if (direction === 'NAIK') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100/90 font-bold text-rose-900 whitespace-nowrap ${sizeCls}`}
      >
        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.5} />
        Naik
      </span>
    );
  }
  if (direction === 'TURUN') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100/90 font-bold text-emerald-900 whitespace-nowrap ${sizeCls}`}
      >
        <ArrowDownRight className="h-3.5 w-3.5" strokeWidth={2.5} />
        Turun
      </span>
    );
  }
  if (direction === 'STABIL') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-100/90 font-bold text-sky-950 whitespace-nowrap ${sizeCls}`}
      >
        <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
        Stabil
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border border-slate-300 bg-slate-100 font-semibold text-slate-600 whitespace-nowrap ${sizeCls}`}
    >
      —
    </span>
  );
};

export const ShpbAdjustedBadge: React.FC = () => (
  <span className="inline-flex items-center rounded-full border border-violet-300 bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-900 whitespace-nowrap">
    Adjusted
  </span>
);

export const ShpbExcludedBadge: React.FC = () => (
  <span className="inline-flex items-center rounded-full border border-slate-400 bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-800 line-through whitespace-nowrap">
    Excluded
  </span>
);

export const ShpbZeroBadge: React.FC = () => (
  <span className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap">
    Harga 0 / Kosong
  </span>
);

export const ShpbExtremeBadge: React.FC<{ kind: 'NAIK' | 'TURUN' | null }> = ({
  kind,
}) => (
  <span
    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
      kind === 'NAIK'
        ? 'border border-rose-400 bg-rose-100 text-rose-900'
        : 'border border-emerald-400 bg-emerald-100 text-emerald-900'
    }`}
  >
    <AlertTriangle className="h-3 w-3" />
    {kind === 'NAIK' ? 'Ekstrem Naik' : 'Ekstrem Turun'}
  </span>
);

export const ShpbStabilityBadge: React.FC<{
  pattern: ShpbStabilityPattern;
  isAllStabil?: boolean;
}> = ({ pattern, isAllStabil }) => {
  const meta = SHPB_STABILITY_META[pattern];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${meta.className}`}
    >
      {isAllStabil ? '100% Stabil' : meta.shortLabel}
    </span>
  );
};
