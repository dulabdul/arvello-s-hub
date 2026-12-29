"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { errorText, sendJson } from "@/lib/client/api";
import { formatDate, wibDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/services/invoice/calculator";

interface TimeEntry {
  id: string;
  date: Date;
  minutes: number;
  note: string | null;
  invoice: { number: string } | null;
}

const hours = (minutes: number) => `${(minutes / 60).toLocaleString("id-ID", { maximumFractionDigits: 2 })} jam`;

export function ProjectHours({
  projectId,
  currency,
  hourlyRate,
  entries,
}: {
  projectId: string;
  currency: string;
  hourlyRate: number | null;
  entries: TimeEntry[];
}) {
  const router = useRouter();
  const [date, setDate] = useState(() => wibDate());
  const [duration, setDuration] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const unbilled = entries.filter((entry) => !entry.invoice).reduce((sum, entry) => sum + entry.minutes, 0);

  const run = async (id: string, action: () => Promise<unknown>, fallback: string) => {
    setBusy(id);
    try {
      await action();
      router.refresh();
    } catch (error) {
      toast.error(errorText(error, fallback));
    } finally {
      setBusy(null);
    }
  };

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    void run(
      "new",
      async () => {
        await sendJson(`/api/projects/${projectId}/time`, "POST", { date, minutes: Math.round(Number(duration) * 60), note });
        setDuration("");
        setNote("");
      },
      "Jam kerja belum tersimpan. Periksa koneksi, lalu coba lagi.",
    );
  };

  const bill = () =>
    run(
      "bill",
      async () => {
        const invoice = await sendJson<{ id: string; number: string }>(`/api/projects/${projectId}/billing`, "POST", { source: "hours" });
        toast.success(`Draf ${invoice.number} dibuat dari ${hours(unbilled)}.`, {
          action: { label: "Periksa", onClick: () => router.push(`/invoices?invoiceId=${invoice.id}`) },
        });
      },
      "Draf invoice belum dibuat. Coba lagi.",
    );

  return (
    <section aria-labelledby="jam" className="@container">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="jam" className="font-serif text-xl font-bold text-brand-text">Jam kerja</h2>
          <p className="text-sm text-brand-muted">
            {hourlyRate
              ? `${hours(unbilled)} belum ditagih, senilai ${formatCurrency((unbilled / 60) * hourlyRate, currency)}.`
              : `${hours(unbilled)} belum ditagih. Isi tarif per jam lewat Ubah proyek supaya bisa ditagih.`}
          </p>
        </div>
        {unbilled > 0 && hourlyRate && (
          <Button size="sm" variant="outline" loading={busy === "bill"} onClick={bill}>
            Tagih jam kerja
          </Button>
        )}
      </div>
      <form onSubmit={add} className="grid items-end gap-3 @xl:grid-cols-2 @3xl:grid-cols-[10rem_7rem_minmax(0,1fr)_auto]">
        <Input label="Tanggal" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        <Input
          label="Lama (jam)"
          type="number"
          inputMode="decimal"
          min={0.25}
          max={24}
          step={0.25}
          required
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
        />
        <Input label="Mengerjakan apa (opsional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button type="submit" variant="outline" loading={busy === "new"}>
          Catat jam
        </Button>
      </form>
      <ul className="mt-4 divide-y divide-brand-border border-y border-brand-border">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-center gap-3 py-1.5 text-sm">
            <div className="min-w-0 flex-1 py-1.5">
              <p className="break-words text-brand-text">{entry.note || "Tanpa keterangan"}</p>
              <p className="text-brand-muted">
                {formatDate(entry.date)}
                {entry.invoice && `, ditagih di ${entry.invoice.number}`}
              </p>
            </div>
            <span className="shrink-0 font-semibold tabular-nums text-brand-text">{hours(entry.minutes)}</span>
            {!entry.invoice && (
              <IconButton
                label={`Hapus catatan ${hours(entry.minutes)} tanggal ${formatDate(entry.date)}`}
                tone="danger"
                disabled={busy !== null}
                onClick={() =>
                  run(entry.id, () => sendJson(`/api/projects/${projectId}/time?entryId=${entry.id}`, "DELETE"), "Catatan gagal dihapus. Coba lagi.")
                }
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            )}
          </li>
        ))}
        {entries.length === 0 && <li className="py-4 text-sm text-brand-muted">Belum ada jam kerja yang dicatat.</li>}
      </ul>
    </section>
  );
}
