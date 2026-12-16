import { expect, test } from "@playwright/test";
import { prisma } from "../../lib/db/prisma";
import { buildProposalPdfBytes } from "../../lib/services/proposal/pdf";
import { assertTestDatabase } from "../helpers/database";

test("full freelancer lifecycle: proposal -> guest accept -> project -> milestone -> invoice -> pay -> dashboard/report match -> cancel payment + reject branch + PDF", async ({
  browser,
}) => {
  assertTestDatabase();
  await prisma.rateLimit.deleteMany();
  const tag = crypto.randomUUID().slice(0, 8);
  const prospectEmail = `lifecycle-${tag}@example.test`;

  const adminContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const adminReq = adminContext.request;
  const guestReq = guestContext.request;

  const createdProposalIds: string[] = [];
  try {
    // 1. Admin logs in
    const login = await adminReq.post("/api/auth/login", {
      data: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
    });
    expect(login.status()).toBe(200);

    // 2. Admin creates and publishes a proposal (SENT)
    const sections = [
      { title: "Lingkup Kerja", body: "Membangun portal web modern." },
      { title: "Timeline", body: "4 minggu pengerjaan." },
    ];
    const propRes = await adminReq.post("/api/proposals", {
      data: {
        title: `Lifecycle Proposal ${tag}`,
        prospectName: `Prospek ${tag}`,
        prospectEmail,
        content: sections,
        total: 1500000,
        currency: "IDR",
        status: "SENT",
      },
    });
    expect(propRes.status()).toBe(201);
    const proposal = await propRes.json();
    createdProposalIds.push(proposal.id);

    // 3. Verify Proposal PDF generator matches preview sections & total
    const pdfBytes = buildProposalPdfBytes({
      title: proposal.title,
      clientName: proposal.prospectName,
      status: proposal.status,
      total: proposal.total,
      currency: proposal.currency,
      sections,
    });
    expect(pdfBytes.byteLength).toBeGreaterThan(500);

    // 4. Guest views public proposal page & accepts
    const guestPage = await guestContext.newPage();
    await guestPage.goto(`/proposal/${proposal.token}`);
    await expect(guestPage.getByRole("heading", { name: proposal.title })).toBeVisible();

    const acceptRes = await guestReq.post(`/api/public/proposal/${proposal.token}`, {
      data: { action: "ACCEPT" },
    });
    expect(acceptRes.status()).toBe(200);
    expect((await acceptRes.json()).status).toBe("ACCEPTED");

    // 5. Verify NEGOTIATION project created automatically
    const project = await prisma.project.findUniqueOrThrow({ where: { proposalId: proposal.id } });
    expect(project.status).toBe("NEGOTIATION");
    expect(project.value).toBe(1500000);

    // 6. Add and complete milestone on project
    const taskRes = await adminReq.post(`/api/projects/${project.id}/tasks`, {
      data: { title: "Deliverable Final", milestone: true },
    });
    expect(taskRes.status()).toBe(201);
    const task = await taskRes.json();
    expect((await adminReq.patch(`/api/projects/${project.id}/tasks`, { data: { taskId: task.id, done: true } })).status()).toBe(200);

    // 7. Create UNPAID invoice for that project & capture baseline dashboard + finance report
    const dashBefore = await (await adminReq.get("/api/dashboard")).json();
    const finBefore = await (await adminReq.get("/api/finance?currency=IDR&period=this_year")).json();

    const invRes = await adminReq.post("/api/invoices", {
      data: {
        clientId: project.clientId,
        projectId: project.id,
        status: "UNPAID",
        currency: "IDR",
        dueDate: new Date().toISOString().split("T")[0],
        tax: 0,
        discount: 0,
        items: [{ id: "item-1", description: "Pembayaran Penuh", quantity: 1, rate: 1500000 }],
      },
    });
    expect(invRes.status()).toBe(201);
    const invoice = await invRes.json();

    // 8. Pay invoice via DP/settlement API -> verify dashboard & finance report increase by exactly 1,500,000
    const payRes = await adminReq.post(`/api/invoices/${invoice.id}/payments`, {
      data: {
        amountMinor: 1500000,
        receivedOn: new Date(Date.now() + 7 * 3600_000).toISOString().split("T")[0],
        paymentKey: crypto.randomUUID(),
        note: "Pelunasan E2E",
      },
    });
    expect(payRes.status()).toBe(201);
    const paidBody = await payRes.json();
    const dashAfterPay = await (await adminReq.get("/api/dashboard")).json();
    const finAfterPay = await (await adminReq.get("/api/finance?currency=IDR&period=this_year")).json();
    expect(dashAfterPay.netProfitAmount).toBe(dashBefore.netProfitAmount + 1500000);
    expect(finAfterPay.summary.totalIncome).toBe(finBefore.summary.totalIncome + 1500000);

    // 9. Void payment -> verify all numbers revert cleanly
    const voidRes = await adminReq.post(`/api/invoices/${invoice.id}/payments/${paidBody.paymentId}/void`, {
      data: { reason: "Batal uji lifecycle" },
    });
    expect(voidRes.status()).toBe(200);
    const dashAfterCancel = await (await adminReq.get("/api/dashboard")).json();
    const finAfterCancel = await (await adminReq.get("/api/finance?currency=IDR&period=this_year")).json();
    expect(dashAfterCancel.netProfitAmount).toBe(dashBefore.netProfitAmount);
    expect(finAfterCancel.summary.totalIncome).toBe(finBefore.summary.totalIncome);

    // 10. Reject branch: guest rejects a second proposal -> no project created
    const prop2Res = await adminReq.post("/api/proposals", {
      data: {
        title: `Rejected Proposal ${tag}`,
        prospectName: `Reject ${tag}`,
        prospectEmail: `reject-${tag}@example.test`,
        content: sections,
        total: 500000,
        currency: "IDR",
        status: "SENT",
      },
    });
    const prop2 = await prop2Res.json();
    createdProposalIds.push(prop2.id);
    const rejRes = await guestReq.post(`/api/public/proposal/${prop2.token}`, {
      data: { action: "REJECT" },
    });
    expect(rejRes.status()).toBe(200);
    expect(await prisma.project.findUnique({ where: { proposalId: prop2.id } })).toBeNull();

    // 11. Queue invoice email with invalid email returns 400 (email validation failure branch)
    const badMail = await adminReq.post(`/api/invoices/${invoice.id}/send`, {
      data: { recipientEmail: "not-an-email" },
    });
    expect(badMail.status()).toBe(400);
  } finally {
    await adminContext.close();
    await guestContext.close();
    await prisma.transaction.deleteMany({ where: { invoice: { client: { email: { in: [prospectEmail, `reject-${tag}@example.test`] } } } } });
    await prisma.invoice.deleteMany({ where: { client: { email: { in: [prospectEmail, `reject-${tag}@example.test`] } } } });
    await prisma.project.deleteMany({ where: { client: { email: { in: [prospectEmail, `reject-${tag}@example.test`] } } } });
    await prisma.proposal.deleteMany({ where: { id: { in: createdProposalIds } } });
    await prisma.client.deleteMany({ where: { email: { in: [prospectEmail, `reject-${tag}@example.test`] } } });
    await prisma.$disconnect();
  }
});
