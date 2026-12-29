export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  if (total === 0) return <p className="text-sm text-brand-muted">Belum ada tugas</p>;
  return (
    <div className="flex items-center gap-3">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-brand-text/10"
      >
        <div className="h-full rounded-full bg-brand-primary" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <span className="shrink-0 text-sm tabular-nums text-brand-muted">
        {done} dari {total} tugas
      </span>
    </div>
  );
}
