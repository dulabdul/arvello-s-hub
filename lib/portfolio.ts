import { z } from "zod";

export function isPublicUrl(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

const link = z.string().trim().max(2048).refine(value => !value || isPublicUrl(value),
  "Gunakan URL http atau https tanpa kredensial.");

export const profileSchema = z.object({
  displayName: z.string().trim().max(120),
  bio: z.string().trim().max(2000),
  email: z.union([z.string().trim().email("Periksa alamat email publik."), z.literal("")]),
  website: link,
}).strict().refine(profile => profile.displayName || !Object.values(profile).some(Boolean),
  "Isi nama tampilan atau kosongkan semua kolom untuk menghapus profil.");

export type Profile = z.infer<typeof profileSchema>;

export const publicationSchema = z.object({
  isPublished: z.boolean(),
  publicSummary: z.string().trim().max(1000),
  stack: z.array(z.string().trim().min(1).max(80)).max(40),
  caseStudy: z.string().trim().max(10000),
  demoUrl: link,
  repoUrl: link,
}).strict();

export type PublicProject = {
  name: string;
  publicSummary: string | null;
  stack: string[];
  caseStudy: string | null;
  demoUrl: string | null;
  repoUrl: string | null;
};
