"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/Button";
import { CurrencyInput, Input } from "@/components/ui/Input";
import { Progress } from "@/components/ui/Progress";
import { errorText, sendJson } from "@/lib/client/api";
import { daysUntil, formatDate, relativeDay } from "@/lib/dates";
import { formatCurrency } from "@/lib/services/invoice/calculator";

interface ProjectTask {
  id: string;
  title: string;
  done: boolean;
  dueDate: Date | null;
  amount: number | null;
  invoice: { id: string; number: string } | null;
}

export function ProjectTasks({ projectId, currency, tasks }: { projectId: string; currency: string; tasks: ProjectTask[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [amount, setAmount] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const url = `/api/projects/${projectId}/tasks`;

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
        await sendJson(url, "POST", { title, dueDate: dueDate || null, amount: amount || null, milestone: amount > 0 });
        setTitle("");
        setDueDate("");
        setAmount(0);
      },
      "Tugas belum tersimpan. Periksa koneksi, lalu coba lagi.",
    );
  };

  const bill = (task: ProjectTask) =>
    run(
      task.id,
      async () => {
        const invoice = await sendJson<{ id: string; number: string }>(`/api/projects/${projectId}/billing`, "POST", {
          source: "milestone",
          taskId: task.id,
        });
        toast.success(`Draf ${invoice.number} dibuat.`, {
          action: { label: "Periksa", onClick: () => router.push(`/invoices?invoiceId=${invoice.id}`) },
        });
      },
      "Draf invoice belum dibuat. Coba lagi.",
    );

  return (
    <section aria-labelledby="tugas" className="@container">
      <h2 id="tugas" className="font-serif text-xl font-bold text-brand-text">Tugas dan termin</h2>
      <p className="mb-3 text-sm text-brand-muted">Isi nilai termin kalau tugas itu ditagih. Setelah selesai, tombol tagih muncul.</p>
      {tasks.length > 0 && <Progress done={tasks.filter((task) => task.done).length} total={tasks.length} label="Kemajuan proyek" />}
      <ul className="mt-3 divide-y divide-brand-border border-y border-brand-border">
        {tasks.map((task) => (
          <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
            <label className="flex min-h-11 min-w-0 flex-1 basis-60 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-brand-primary"
                checked={task.done}
                disabled={busy !== null}
                onChange={() =>
                  run(task.id, () => sendJson(url, "PATCH", { taskId: task.id, done: !task.done }), "Tugas belum berubah. Coba lagi.")
                }
              />
              <span className="min-w-0">
                <span className={`block break-words ${task.done ? "text-brand-muted line-through" : "text-brand-text"}`}>{task.title}</span>
                {(task.dueDate || task.amount) && (
                  <span className="block text-sm tabular-nums text-brand-muted">
                    {task.amount ? formatCurrency(task.amount, currency) : null}
                    {task.amount && task.dueDate ? ", " : null}
                    {task.dueDate && (
                      <span className={!task.done && daysUntil(task.dueDate) < 0 ? "text-brand-danger" : ""}>
                        {formatDate(task.dueDate)}
                        {!task.done && ` (${relativeDay(task.dueDate)})`}
                      </span>
                    )}
                  </span>
                )}
              </span>
            </label>
            {task.invoice ? (
              <Link
                href={`/invoices?invoiceId=${task.invoice.id}`}
                className="inline-flex min-h-11 items-center text-sm text-brand-primary underline underline-offset-4 md:min-h-9"
              >
                {task.invoice.number}
              </Link>
            ) : (
              task.done &&
              task.amount && (
                <Button size="sm" variant="outline" loading={busy === task.id} onClick={() => bill(task)}>
                  Tagih termin
                </Button>
              )
            )}
            <IconButton
              label={`Hapus tugas ${task.title}`}
              tone="danger"
              disabled={busy !== null}
              onClick={() =>
                run(task.id, () => sendJson(`${url}?taskId=${encodeURIComponent(task.id)}`, "DELETE"), "Tugas gagal dihapus. Coba lagi.")
              }
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </li>
        ))}
        {tasks.length === 0 && <li className="py-4 text-sm text-brand-muted">Belum ada tugas. Tambahkan langkah pertama di bawah.</li>}
      </ul>
      <form onSubmit={add} className="mt-4 grid items-end gap-3 @xl:grid-cols-2 @3xl:grid-cols-[minmax(0,1fr)_10rem_11rem_auto]">
        <div className="@xl:col-span-2 @3xl:col-span-1">
          <Input label="Tugas baru" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <Input label="Tenggat (opsional)" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        <CurrencyInput
          label="Nilai termin (opsional)"
          prefix={currency === "USD" ? "$" : "Rp"}
          allowDecimal={currency === "USD"}
          value={amount}
          onChange={setAmount}
        />
        <Button type="submit" variant="outline" loading={busy === "new"} className="@xl:col-span-2 @3xl:col-span-1">
          Tambah tugas
        </Button>
      </form>
    </section>
  );
}
