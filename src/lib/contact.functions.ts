import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sendContactEmail } from "./contact-email";

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(200),
  message: z.string().trim().min(5).max(4000),
  locale: z.enum(["ar", "en"]),
  website: z.string().max(200).optional().default(""),
});

export const submitContactMessage = createServerFn({ method: "POST" })
  .inputValidator(schema)
  .handler(async ({ data }) => {
    if (data.website) return { ok: true as const }; // honeypot
    return sendContactEmail(data);
  });
