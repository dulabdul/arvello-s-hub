import { z } from "zod";

const authConfig = z.object({
  email: z.string().email(),
  password: z.string().regex(/\S/),
  secret: z.string().min(32).regex(/\S/),
});

export function readAuthConfig() {
  return authConfig.parse({
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
    secret: process.env.NEXTAUTH_SECRET,
  });
}
