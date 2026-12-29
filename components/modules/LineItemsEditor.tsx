"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { CurrencyInput, Input } from "@/components/ui/Input";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { newLineItem, type LineItem } from "./lineItem";

export function LineItemsEditor({
  items,
  currency,
  onChange,
}: {
  items: LineItem[];
  currency: string;
  onChange: (items: LineItem[]) => void;
}) {
  const update = (id: string, patch: Partial<LineItem>) =>
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  return (
    <div className="@container">
      <ul className="space-y-3">
        {items.map((item, index) => (
          <li
            key={item.id}
            className="grid grid-cols-[5rem_minmax(0,1fr)] items-end gap-3 rounded-lg border border-brand-border p-3 @2xl:grid-cols-[minmax(0,1fr)_5.5rem_11rem_8.5rem_2.75rem] @2xl:border-0 @2xl:p-0"
          >
            <div className="col-span-2 @2xl:col-span-1">
              <Input
                label="Pekerjaan"
                required
                value={item.description}
                onChange={(e) => update(item.id, { description: e.target.value })}
              />
            </div>
            <Input
              label="Jumlah"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              required
              value={item.quantity || ""}
              onChange={(e) => update(item.id, { quantity: Number(e.target.value) })}
            />
            <CurrencyInput
              key={currency}
              label="Harga"
              prefix={currency === "USD" ? "$" : "Rp"}
              allowDecimal={currency === "USD"}
              value={item.rate}
              onChange={(rate) => update(item.id, { rate })}
            />
            <p className="self-center text-sm font-semibold tabular-nums text-brand-text @2xl:pb-3 @2xl:self-end @2xl:text-right">
              <span className="sr-only">Total baris {index + 1}: </span>
              {formatCurrency(item.quantity * item.rate, currency)}
            </p>
            <IconButton
              label={`Hapus baris ${index + 1}`}
              tone="danger"
              className="justify-self-end md:h-11 md:w-11"
              disabled={items.length === 1}
              onClick={() => onChange(items.filter((other) => other.id !== item.id))}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="mt-3"
        icon={<Plus className="h-4 w-4" />}
        onClick={() => onChange([...items, newLineItem()])}
      >
        Tambah baris
      </Button>
    </div>
  );
}
