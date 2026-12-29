import { prisma } from "./prisma";
import { DEFAULT_BUSINESS_PROFILE, businessProfileSchema, type BusinessProfile } from "@/lib/business";

export const businessProfileKey = "BUSINESS_PROFILE";

export async function getBusinessProfile(): Promise<BusinessProfile> {
  const setting = await prisma.setting.findUnique({ where: { key: businessProfileKey }, select: { value: true } });
  if (!setting) return DEFAULT_BUSINESS_PROFILE;
  try {
    return businessProfileSchema.parse(JSON.parse(setting.value));
  } catch {
    return DEFAULT_BUSINESS_PROFILE;
  }
}
