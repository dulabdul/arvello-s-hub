"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Button, IconButton } from "@/components/ui/Button";
import { Input, Select, CurrencyInput } from "@/components/ui/Input";
import { Settings2 } from "lucide-react";
import { toast } from "sonner";
import { wibDate } from "@/lib/dates";
import { CategoryManagerModal } from "./CategoryManagerModal";

export function TransactionModal({ trigger }: { trigger: (open: () => void) => React.ReactNode }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [type, setType] = useState("EXPENSE");
  const [currency, setCurrency] = useState<"IDR" | "USD">("IDR");
  const [amount, setAmount] = useState<number>(0);
  const [selectedCategory, setCategory] = useState("");
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const category = categories.includes(selectedCategory) ? selectedCategory : (categories[0] ?? "");

  const open = useCallback(() => {
    setDate(wibDate());
    setIsOpen(true);
  }, []);

  useEffect(() => {
    if (!isOpen || categories.length > 0) return;
    const controller = new AbortController();
    fetch("/api/finance/categories", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("categories"))))
      .then((data) => setCategories(data.categories ?? []))
      .catch(() => {
        if (!controller.signal.aborted) toast.error("Daftar kategori gagal dimuat. Tutup lalu buka lagi formulir ini.");
      });
    return () => controller.abort();
  }, [isOpen, categories.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/finance/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          amount,
          currency,
          category,
          date,
          description,
        }),
      });
      if (res.ok) {
        toast.success(
          type === "INCOME"
            ? "Pemasukan tercatat."
            : "Pengeluaran tercatat."
        );
        setIsOpen(false);
        setAmount(0);
        setDescription("");
        router.refresh();
      } else {
        const err = await res.json();
        toast.error(err.error || "Transaksi belum tersimpan. Periksa isian, lalu coba lagi.");
      }
    } catch {
      toast.error("Transaksi belum tersimpan. Periksa koneksi, lalu coba lagi.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {trigger(open)}

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Catat transaksi"
        description="Untuk uang masuk atau keluar di luar pembayaran invoice."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 @md:grid-cols-2">
            <Select
              label="Jenis"
              value={type}
              onChange={(e) => setType(e.target.value)}
              options={[
                { value: "INCOME", label: "Pemasukan" },
                { value: "EXPENSE", label: "Pengeluaran" },
              ]}
            />
            <Select
              label="Mata uang"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as "IDR" | "USD")}
              options={[
                { value: "IDR", label: "Rupiah (IDR)" },
                { value: "USD", label: "Dolar AS (USD)" },
              ]}
            />
          </div>
          <CurrencyInput
            key={currency}
            label="Nominal"
            required
            prefix={currency === "USD" ? "$" : "Rp"}
            allowDecimal={currency === "USD"}
            value={amount}
            onChange={setAmount}
          />

          <div className="flex items-end gap-2">
            <Select
              label="Kategori"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={categories.map((c) => ({ value: c, label: c }))}
            />
            <IconButton
              label="Kelola Kategori"
              onClick={() => setIsCategoryModalOpen(true)}
              className="border border-brand-border md:h-11 md:w-11"
            >
              <Settings2 className="h-5 w-5" aria-hidden="true" />
            </IconButton>
          </div>

          <Input label="Tanggal" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          <Input
            label="Keterangan (opsional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="flex flex-col-reverse gap-2.5 border-t border-brand-border pt-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)} disabled={saving}>
              Batal
            </Button>
            <Button type="submit" loading={saving} loadingText="Menyimpan..." disabled={!amount || !category}>
              {type === "INCOME" ? "Catat pemasukan" : "Catat pengeluaran"}
            </Button>
          </div>
        </form>
      </Modal>

      <CategoryManagerModal
        categories={categories}
        setCategories={setCategories}
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
      />
    </>
  );
}
