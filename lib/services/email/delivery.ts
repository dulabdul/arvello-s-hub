import { Prisma } from "@prisma/client";
import { Resend } from "resend";
import { prisma } from "@/lib/db/prisma";

const LEASE_MS = 5 * 60 * 1000;
const RETRY_DELAYS_MS = [1 * 60 * 1000, 5 * 60 * 1000, 30 * 60 * 1000];
const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

export type EmailMessage = {
  id: string;
  idempotencyKey: string;
  kind: string;
  sourceId: string;
  payload: Prisma.JsonValue;
};

export type EmailSendResult =
  | { outcome: "sent"; providerId: string }
  | { outcome: "retry"; code: string; retryAfterSeconds?: number }
  | { outcome: "permanent_failure"; code: string }
  | { outcome: "uncertain"; code: string };

export interface EmailProvider {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

export type DeliverPendingResult = {
  sent: number;
  failed: number;
  uncertain: number;
};

export type DeliverPendingOptions = {
  batchSize?: number;
  /** Send only this message and leave the rest of the queue alone. */
  key?: string;
  provider?: EmailProvider;
  paused?: boolean;
  onSent?: (message: EmailMessage, providerId: string) => Promise<void>;
  shouldSend?: (message: EmailMessage) => Promise<boolean>;
};

function sanitizeErrorCode(code: string): string {
  const cleaned = code.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 64);
  return cleaned || "UNKNOWN_ERROR";
}

function createResendProvider(): EmailProvider {
  return {
    async send(message) {
      const apiKey = process.env.RESEND_API_KEY?.trim();
      const from = process.env.RESEND_FROM_EMAIL?.trim();
      if (!apiKey || !from) {
        return { outcome: "permanent_failure", code: "EMAIL_CONFIG_MISSING" };
      }

      const payload = (message.payload ?? {}) as {
        to?: string | string[];
        subject?: string;
        html?: string;
        attachments?: Array<{ filename: string; content: string }>;
      };

      if (!payload.to || !payload.subject || !payload.html) {
        return { outcome: "permanent_failure", code: "INVALID_PAYLOAD" };
      }

      const resend = new Resend(apiKey);
      try {
        const res = await resend.emails.send(
          {
            from,
            to: payload.to,
            subject: payload.subject,
            html: payload.html,
            attachments: payload.attachments?.map((a) => ({
              filename: a.filename,
              content: Buffer.from(a.content, "base64"),
            })),
          },
          { idempotencyKey: message.idempotencyKey },
        );

        if (res.error) {
          const statusCode = (res.error as { statusCode?: number }).statusCode;
          if (statusCode === 429) {
            return { outcome: "retry", code: "HTTP_429" };
          }
          if (statusCode && statusCode >= 500) {
            return { outcome: "retry", code: `HTTP_${statusCode}` };
          }
          if (statusCode && statusCode >= 400 && statusCode < 500) {
            return { outcome: "permanent_failure", code: `HTTP_${statusCode}` };
          }
          return { outcome: "uncertain", code: sanitizeErrorCode(res.error.name || "PROVIDER_ERROR") };
        }

        return { outcome: "sent", providerId: res.data?.id ?? "unknown" };
      } catch (err) {
        const name = err instanceof Error ? err.name : "NETWORK_ERROR";
        return { outcome: "uncertain", code: sanitizeErrorCode(name) };
      }
    },
  };
}

export async function enqueue(
  key: string,
  sourceId: string,
  options?: { kind?: string; payload?: Prisma.InputJsonValue; nextAttemptAt?: Date },
): Promise<void> {
  await prisma.emailDelivery.createMany({
    data: [
      {
        key,
        kind: options?.kind ?? "GENERIC",
        sourceId,
        payload: options?.payload ?? {},
        status: "PENDING",
        nextAttemptAt: options?.nextAttemptAt ?? new Date(0),
      },
    ],
    skipDuplicates: true,
  });
}

async function isWorkerPaused(explicit?: boolean): Promise<boolean> {
  if (explicit !== undefined) return explicit;
  if (process.env.EMAIL_WORKER_PAUSED === "true") return true;
  const setting = await prisma.setting.findUnique({
    where: { key: "EMAIL_WORKER_PAUSED" },
    select: { value: true },
  });
  return setting?.value === "true";
}

type ClaimedRow = {
  id: string;
  key: string;
  kind: string;
  sourceId: string;
  payload: Prisma.JsonValue;
  attempts: number;
};

export async function deliverPending(
  now = new Date(),
  options?: DeliverPendingOptions,
): Promise<DeliverPendingResult> {
  if (await isWorkerPaused(options?.paused)) {
    return { sent: 0, failed: 0, uncertain: 0 };
  }

  const batchSize = Math.max(1, Math.min(options?.batchSize ?? 20, 100));
  const provider = options?.provider ?? createResendProvider();
  const leaseUntil = new Date(now.getTime() + LEASE_MS);

  // 1. Mark expired leases as UNCERTAIN so crashed workers never trigger automatic duplicate sends.
  const expired = await prisma.emailDelivery.updateMany({
    where: {
      status: "CLAIMED",
      leaseUntil: { lte: now },
    },
    data: {
      status: "UNCERTAIN",
      errorCode: "LEASE_EXPIRED",
      leaseUntil: null,
      updatedAt: now,
    },
  });

  const result: DeliverPendingResult = {
    sent: 0,
    failed: 0,
    uncertain: expired.count,
  };

  // 2. Atomically claim ready messages in a short transaction.
  const claimed = await prisma.$transaction(async (tx) => {
    return tx.$queryRaw<ClaimedRow[]>`
      UPDATE "EmailDelivery"
      SET status = 'CLAIMED',
          attempts = attempts + 1,
          "leaseUntil" = (${leaseUntil} AT TIME ZONE 'UTC'),
          "updatedAt" = (${now} AT TIME ZONE 'UTC')
      WHERE id IN (
        SELECT id FROM "EmailDelivery"
        WHERE status = 'PENDING' AND "nextAttemptAt" <= (${now} AT TIME ZONE 'UTC')
          AND (${options?.key ?? null}::text IS NULL OR key = ${options?.key ?? null})
        ORDER BY "nextAttemptAt" ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, key, kind, "sourceId", payload, attempts
    `;
  });

  // 3. Deliver each claimed message outside any database transaction.
  for (const row of claimed) {
    const message: EmailMessage = {
      id: row.id,
      idempotencyKey: row.key,
      kind: row.kind,
      sourceId: row.sourceId,
      payload: row.payload,
    };

    if (options?.shouldSend) {
      const proceed = await options.shouldSend(message);
      if (!proceed) {
        await prisma.emailDelivery.update({
          where: { id: row.id },
          data: {
            status: "CANCELLED",
            leaseUntil: null,
            errorCode: "SUPERSEDED",
          },
        });
        continue;
      }
    }

    let sendResult: EmailSendResult;
    try {
      sendResult = await provider.send(message);
    } catch (err) {
      const code = err instanceof Error ? err.name : "PROVIDER_EXCEPTION";
      sendResult = { outcome: "uncertain", code: sanitizeErrorCode(code) };
    }

    if (sendResult.outcome === "sent") {
      await prisma.emailDelivery.update({
        where: { id: row.id },
        data: {
          status: "SENT",
          providerId: sendResult.providerId,
          leaseUntil: null,
          errorCode: null,
        },
      });
      if (options?.onSent) {
        await options.onSent(message, sendResult.providerId);
      }
      result.sent++;
    } else if (sendResult.outcome === "retry") {
      if (row.attempts >= MAX_ATTEMPTS) {
        await prisma.emailDelivery.update({
          where: { id: row.id },
          data: {
            status: "FAILED",
            leaseUntil: null,
            errorCode: sanitizeErrorCode(sendResult.code),
          },
        });
        result.failed++;
      } else {
        const scheduleMs = RETRY_DELAYS_MS[row.attempts - 1] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
        const retryAfterMs = (sendResult.retryAfterSeconds ?? 0) * 1000;
        const delayMs = Math.max(scheduleMs, retryAfterMs);
        await prisma.emailDelivery.update({
          where: { id: row.id },
          data: {
            status: "PENDING",
            nextAttemptAt: new Date(now.getTime() + delayMs),
            leaseUntil: null,
            errorCode: sanitizeErrorCode(sendResult.code),
          },
        });
      }
    } else if (sendResult.outcome === "permanent_failure") {
      await prisma.emailDelivery.update({
        where: { id: row.id },
        data: {
          status: "FAILED",
          leaseUntil: null,
          errorCode: sanitizeErrorCode(sendResult.code),
        },
      });
      result.failed++;
    } else {
      await prisma.emailDelivery.update({
        where: { id: row.id },
        data: {
          status: "UNCERTAIN",
          leaseUntil: null,
          errorCode: sanitizeErrorCode(sendResult.code),
        },
      });
      result.uncertain++;
    }
  }

  return result;
}
