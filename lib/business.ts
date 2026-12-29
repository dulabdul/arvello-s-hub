import { z } from "zod";

export const bankAccountSchema = z.object({
  bank: z.string().trim().min(1, "Isi nama bank.").max(60),
  number: z.string().trim().min(1, "Isi nomor rekening.").max(40),
  holder: z.string().trim().min(1, "Isi nama pemilik rekening.").max(120),
});

export const businessProfileSchema = z
  .object({
    name: z.string().trim().min(1, "Isi nama usaha.").max(120),
    phone: z.string().trim().max(40),
    email: z.union([z.string().trim().email("Periksa alamat email usaha."), z.literal("")]),
    website: z.string().trim().max(200),
    address: z.string().trim().max(300),
    bankAccounts: z.array(bankAccountSchema).max(5, "Maksimal 5 rekening."),
    invoiceNote: z.string().trim().max(600),
    invoiceDueDays: z.number().int().min(0).max(90),
  })
  .strict();

export type BankAccount = z.infer<typeof bankAccountSchema>;
export type BusinessProfile = z.infer<typeof businessProfileSchema>;

/** Used until the owner saves their own profile in Pengaturan. */
export const DEFAULT_BUSINESS_PROFILE: BusinessProfile = {
  name: "Arvello Creative",
  phone: "+62 896-7529-3838",
  email: "hello@arvellocreative.com",
  website: "arvellocreative.com",
  address: "",
  bankAccounts: [
    { bank: "BCA", number: "8650439890", holder: "Abdul Rahman" },
    { bank: "Bank Jago", number: "107414610604", holder: "Abdul Rahman" },
  ],
  invoiceNote: "Cantumkan nomor invoice pada berita transfer, lalu kirim bukti pembayaran lewat WhatsApp atau email.",
  invoiceDueDays: 7,
};
