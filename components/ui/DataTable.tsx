import React from "react";

type NarrowSlot = "title" | "aside" | "line" | "actions" | "hidden";

export interface Column<T> {
  header: string;
  /** CSS grid track used in the wide layout, for example "minmax(0,1fr)" or "auto". */
  track: string;
  /** Where the cell sits when the table has no room for columns. */
  narrow: NarrowSlot;
  align?: "right";
  cell: (row: T) => React.ReactNode;
}

const NARROW: Record<NarrowSlot, string> = {
  title: "col-start-1 row-start-1",
  aside: "col-start-2 row-start-1 justify-self-end text-right",
  line: "col-span-2",
  actions: "col-span-2 mt-2",
  hidden: "hidden",
};

/**
 * One markup for every width. The table measures its own container, not the viewport, so it
 * reflows into stacked rows whenever the sidebar or a panel takes space and never scrolls sideways.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
}: {
  label: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
}) {
  return (
    <div className="@container min-w-0">
      <div
        role="table"
        aria-label={label}
        style={{ "--tracks": columns.map((column) => column.track).join(" ") } as React.CSSProperties}
        className="rounded-xl border border-brand-border bg-brand-surface text-sm @4xl:grid @4xl:grid-cols-(--tracks) @4xl:gap-x-5"
      >
        <div
          role="row"
          className="sr-only @4xl:not-sr-only @4xl:col-span-full @4xl:grid! @4xl:grid-cols-subgrid @4xl:border-b @4xl:border-brand-border @4xl:px-4! @4xl:py-3!"
        >
          {columns.map((column) => (
            <div
              key={column.header}
              role="columnheader"
              className={`font-medium text-brand-muted ${column.align === "right" ? "text-right" : ""}`}
            >
              {column.narrow === "actions" ? <span className="sr-only">{column.header}</span> : column.header}
            </div>
          ))}
        </div>
        {rows.map((row) => (
          <div
            key={rowKey(row)}
            role="row"
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 border-b border-brand-border p-4 last:border-b-0 @4xl:col-span-full @4xl:grid-cols-subgrid @4xl:items-center @4xl:gap-x-5 @4xl:py-3"
          >
            {columns.map((column) => (
              <div
                key={column.header}
                role="cell"
                className={`min-w-0 break-words ${NARROW[column.narrow]} @4xl:col-span-1 @4xl:col-start-auto @4xl:row-start-auto @4xl:mt-0 @4xl:block @4xl:justify-self-stretch ${
                  column.align === "right" ? "@4xl:text-right" : "@4xl:text-left"
                }`}
              >
                {column.narrow === "line" && (
                  <span aria-hidden="true" className="mr-1.5 text-brand-muted @4xl:hidden">
                    {column.header}
                  </span>
                )}
                {column.cell(row)}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function RowActions({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 @4xl:justify-end">{children}</div>;
}
