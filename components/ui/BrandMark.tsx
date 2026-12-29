import { MARK_HEIGHT, MARK_PATH, MARK_WIDTH } from "@/lib/brandMark";

export function BrandMark({ width = 44, className = "text-brand-primary" }: { width?: number; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${MARK_WIDTH} ${MARK_HEIGHT}`}
      width={width}
      height={Math.round((width * MARK_HEIGHT) / MARK_WIDTH)}
      aria-hidden="true"
      className={`shrink-0 fill-current ${className}`}
    >
      <path d={MARK_PATH} />
    </svg>
  );
}
