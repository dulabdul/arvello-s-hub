import { formatDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/services/invoice/calculator";

/** Indonesian numbers are often stored with a leading 0; wa.me needs the country code and digits only. */
export function whatsappNumber(phone?: string | null): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 9) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return digits.startsWith("8") ? `62${digits}` : digits;
}

/** Without a number, WhatsApp opens its own contact picker with the message filled in. */
export function whatsappUrl(phone: string | null | undefined, message: string): string {
  return `https://wa.me/${whatsappNumber(phone) ?? ""}?text=${encodeURIComponent(message)}`;
}

export function proposalMessage(input: { clientName: string; title: string; url: string; expiresAt?: string | null }) {
  const expiry = input.expiresAt ? ` Tautannya berlaku sampai ${formatDate(input.expiresAt, "long")}.` : "";
  return `Halo ${input.clientName}, ini proposal "${input.title}" dari Arvello Creative:\n${input.url}\n\nProposal bisa langsung disetujui dari halaman itu.${expiry}`;
}

export function invoiceReminderMessage(input: {
  clientName: string;
  number: string;
  projectName: string;
  remaining: number;
  currency: string;
  dueDate: string;
  overdue: boolean;
}) {
  const due = input.overdue
    ? `sudah lewat jatuh tempo sejak ${formatDate(input.dueDate, "long")}`
    : `jatuh tempo ${formatDate(input.dueDate, "long")}`;
  return `Halo ${input.clientName}, saya mengingatkan invoice ${input.number} untuk ${input.projectName}. Sisa tagihannya ${formatCurrency(input.remaining, input.currency)}, ${due}.\n\nKalau sudah ditransfer, mohon kirim buktinya di sini. Terima kasih.`;
}
