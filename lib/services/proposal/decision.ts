import { Prisma, ProposalStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export const proposalActionSchema = z.object({
  action: z.enum(["ACCEPT", "REJECT"]),
});

export type ProposalAction = z.infer<typeof proposalActionSchema>["action"];

export class ProposalError extends Error {
  constructor(public status: 400 | 404 | 409 | 410, message: string) {
    super(message);
  }
}

const publicProposalSelect = {
  title: true,
  content: true,
  items: true,
  status: true,
  total: true,
  currency: true,
  prospectName: true,
  sentAt: true,
  viewedAt: true,
  expiresAt: true,
  client: {
    select: {
      name: true,
      company: true,
    },
  },
} satisfies Prisma.ProposalSelect;

export type PublicProposal = Prisma.ProposalGetPayload<{
  select: typeof publicProposalSelect;
}>;

export async function publishProposal(id: string, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Proposal" WHERE id = ${id} FOR UPDATE`;
    if (!locked) {
      throw new ProposalError(404, "Proposal tidak ditemukan.");
    }

    const proposal = await tx.proposal.findUniqueOrThrow({ where: { id } });
    if (proposal.status === "ACCEPTED" || proposal.status === "REJECTED") {
      throw new ProposalError(409, "Proposal yang sudah diputuskan tidak dapat dikirim ulang.");
    }

    if (!proposal.clientId && proposal.prospectEmail) {
      const matches = await tx.client.count({
        where: { email: proposal.prospectEmail },
      });
      if (matches > 1) {
        throw new ProposalError(
          409,
          "Beberapa klien memiliki email yang sama. Pilih klien terlebih dahulu sebelum mengirim proposal.",
        );
      }
    }

    const expiresAt = new Date(now.getTime() + THIRTY_DAYS_MS);
    return tx.proposal.update({
      where: { id },
      data: {
        status: "SENT",
        sentAt: now,
        expiresAt,
        revokedAt: null,
      },
    });
  });
}

export async function viewProposal(token: string, now = new Date()): Promise<PublicProposal> {
  const proposal = await prisma.proposal.findUnique({
    where: { token },
    select: {
      id: true,
      status: true,
      revokedAt: true,
      expiresAt: true,
      viewedAt: true,
    },
  });

  if (!proposal || proposal.status === "DRAFT" || proposal.revokedAt) {
    throw new ProposalError(404, "Proposal tidak ditemukan.");
  }

  if (proposal.expiresAt && now.getTime() >= proposal.expiresAt.getTime()) {
    throw new ProposalError(410, "Tautan proposal sudah kedaluwarsa.");
  }

  if (proposal.status === "SENT" && !proposal.viewedAt) {
    await prisma.proposal.updateMany({
      where: {
        id: proposal.id,
        status: "SENT",
        viewedAt: null,
        revokedAt: null,
      },
      data: {
        status: "VIEWED",
        viewedAt: now,
      },
    });
  }

  const current = await prisma.proposal.findUnique({
    where: { id: proposal.id },
    select: {
      ...publicProposalSelect,
      revokedAt: true,
    },
  });

  if (!current || current.status === "DRAFT" || current.revokedAt) {
    throw new ProposalError(404, "Proposal tidak ditemukan.");
  }

  const { revokedAt: _revokedAt, ...publicData } = current;
  void _revokedAt;
  return publicData;
}

export async function decideProposal(
  token: string,
  action: ProposalAction,
  now = new Date(),
): Promise<ProposalStatus> {
  const parsed = proposalActionSchema.safeParse({ action });
  if (!parsed.success) {
    throw new ProposalError(400, "Tindakan keputusan tidak valid.");
  }

  const target: ProposalStatus = parsed.data.action === "ACCEPT" ? "ACCEPTED" : "REJECTED";

  return prisma.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Proposal" WHERE token = ${token} FOR UPDATE`;
    if (!locked) {
      throw new ProposalError(404, "Proposal tidak ditemukan.");
    }

    const proposal = await tx.proposal.findUniqueOrThrow({ where: { id: locked.id } });

    if (proposal.status === "DRAFT" || proposal.revokedAt) {
      throw new ProposalError(404, "Proposal tidak ditemukan.");
    }

    if (proposal.expiresAt && now.getTime() >= proposal.expiresAt.getTime()) {
      throw new ProposalError(410, "Tautan proposal sudah kedaluwarsa.");
    }

    if (proposal.status === target) {
      return target;
    }

    if (proposal.status === "ACCEPTED" || proposal.status === "REJECTED") {
      throw new ProposalError(409, "Keputusan proposal sudah final dan tidak dapat diubah.");
    }

    if (target === "REJECTED") {
      await tx.proposal.update({
        where: { id: proposal.id },
        data: { status: "REJECTED" },
      });
      return "REJECTED";
    }

    let clientId = proposal.clientId;
    if (clientId) {
      const existingClient = await tx.client.findUnique({ where: { id: clientId }, select: { id: true } });
      if (!existingClient) {
        throw new ProposalError(400, "Klien yang terhubung pada proposal tidak ditemukan.");
      }
    } else {
      const prospectEmail = proposal.prospectEmail?.trim() || null;
      const prospectName = proposal.prospectName?.trim() || null;

      if (prospectEmail) {
        const matches = await tx.client.findMany({
          where: { email: prospectEmail },
          select: { id: true },
        });
        if (matches.length > 1) {
          throw new ProposalError(
            409,
            "Beberapa klien memiliki email yang sama. Hubungi pemilik untuk memilih klien.",
          );
        }
        if (matches.length === 1) {
          clientId = matches[0].id;
        }
      }

      if (!clientId) {
        if (!prospectName && !prospectEmail) {
          throw new ProposalError(400, "Data klien atau prospek belum lengkap.");
        }
        const createdClient = await tx.client.create({
          data: {
            name: prospectName ?? prospectEmail!,
            email: prospectEmail,
          },
          select: { id: true },
        });
        clientId = createdClient.id;
      }
    }

    await tx.proposal.update({
      where: { id: proposal.id },
      data: {
        status: "ACCEPTED",
        clientId,
      },
    });

    await tx.project.create({
      data: {
        proposalId: proposal.id,
        clientId,
        name: proposal.title,
        status: "NEGOTIATION",
        value: proposal.total,
        currency: proposal.currency,
      },
    });

    return "ACCEPTED";
  });
}
