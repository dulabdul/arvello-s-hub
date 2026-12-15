import { prisma } from "./prisma";
import { profileSchema } from "@/lib/portfolio";

export const profileKey = "PUBLIC_PROFILE";

export async function getProfile() {
  const setting = await prisma.setting.findUnique({ where: { key: profileKey }, select: { value: true } });
  if (!setting) return null;
  try {
    const result = profileSchema.safeParse(JSON.parse(setting.value));
    return result.success && result.data.displayName ? result.data : null;
  } catch {
    return null;
  }
}

export async function getPortfolio() {
  const [profile, projects] = await Promise.all([
    getProfile(),
    prisma.project.findMany({
      where: { status: "COMPLETED", isPublished: true },
      select: { name: true, publicSummary: true, stack: true, caseStudy: true, demoUrl: true, repoUrl: true },
      orderBy: { updatedAt: "desc" },
    }),
  ]);
  return { profile, projects };
}
