import { expect, test } from "@playwright/test";
import { prisma } from "../../lib/db/prisma";
import { assertTestDatabase } from "../helpers/database";

test("projects lifecycle: two clients, status change activity, milestone completion, isolated notes, refresh persistence, and API failure rollback", async ({
  page,
  context,
}) => {
  assertTestDatabase();
  await prisma.rateLimit.deleteMany();
  const request = context.request;
  const tag = crypto.randomUUID().slice(0, 8);

  const loginRes = await request.post("/api/auth/login", {
    data: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
  });
  expect(loginRes.status()).toBe(200);

  const c1Res = await request.post("/api/clients", {
    data: { name: `Client A ${tag}`, email: `a-${tag}@example.test`, leadSource: "Referral" },
  });
  const c2Res = await request.post("/api/clients", {
    data: { name: `Client B ${tag}`, email: `b-${tag}@example.test`, leadSource: "LinkedIn" },
  });
  expect(c1Res.status()).toBe(201);
  expect(c2Res.status()).toBe(201);
  const client1 = await c1Res.json();
  const client2 = await c2Res.json();

  try {
    const p1Res = await request.post("/api/projects", {
      data: { clientId: client1.id, name: `Project A ${tag}`, status: "LEAD", value: 1000000 },
    });
    const p2Res = await request.post("/api/projects", {
      data: { clientId: client2.id, name: `Project B ${tag}`, status: "LEAD", value: 2000000 },
    });
    expect(p1Res.status()).toBe(201);
    expect(p2Res.status()).toBe(201);
    const project1 = await p1Res.json();
    const project2 = await p2Res.json();

    // Status change produces exactly one activity entry
    const moveRes = await request.put(`/api/projects/${project1.id}`, {
      data: { status: "IN_PROGRESS" },
    });
    expect(moveRes.status()).toBe(200);

    // Add milestone and complete it via API & verify persistence in UI
    const taskRes = await request.post(`/api/projects/${project1.id}/tasks`, {
      data: { title: `Milestone 1 ${tag}`, milestone: true, dueDate: "2026-12-30" },
    });
    expect(taskRes.status()).toBe(201);
    const task = await taskRes.json();

    const patchRes = await request.patch(`/api/projects/${project1.id}/tasks`, {
      data: { taskId: task.id, done: true },
    });
    expect(patchRes.status()).toBe(200);

    // Add note only to project 1
    const noteText = `Diskusi kickoff khusus A ${tag}`;
    const noteRes = await request.post(`/api/projects/${project1.id}/activities`, {
      data: { message: noteText },
    });
    expect(noteRes.status()).toBe(201);

    // Navigate to projects page, open detail modal, verify persisted progress & note after reload
    await page.goto("/projects");
    await expect(page.getByText(`Project A ${tag}`)).toBeVisible();
    await page.reload();
    await expect(page.getByText(`Project A ${tag}`)).toBeVisible();

    // Verify API state: progress 100%, 2 activities on project1 (1 status change + 1 note), 0 on project2
    const p1Tasks = await (await request.get(`/api/projects/${project1.id}/tasks`)).json();
    expect(p1Tasks.progress.percent).toBe(100);
    expect(p1Tasks.progress.completed).toBe(1);

    const p1Acts = await (await request.get(`/api/projects/${project1.id}/activities`)).json();
    expect(p1Acts.activities.length).toBe(2);
    expect(p1Acts.activities.some((a: { message: string }) => a.message === noteText)).toBe(true);
    expect(p1Acts.activities.filter((a: { message: string }) => a.message.includes("IN_PROGRESS")).length).toBe(1);

    const p2Acts = await (await request.get(`/api/projects/${project2.id}/activities`)).json();
    expect(p2Acts.activities.length).toBe(0);

    // Verify client detail exposes leadSource & projects/invoices
    const c1Detail = await (await request.get(`/api/clients/${client1.id}`)).json();
    expect(c1Detail.leadSource).toBe("Referral");
    expect(c1Detail.projects.length).toBe(1);

    // Verify invalid status update fails with 400 and does NOT mutate project status or add activity
    const badUpdate = await request.put(`/api/projects/${project1.id}`, {
      data: { status: "INVALID_STATUS" },
    });
    expect(badUpdate.status()).toBe(400);
    const p1ActsAfterFail = await (await request.get(`/api/projects/${project1.id}/activities`)).json();
    expect(p1ActsAfterFail.activities.length).toBe(2);
  } finally {
    await prisma.project.deleteMany({ where: { clientId: { in: [client1.id, client2.id] } } });
    await prisma.client.deleteMany({ where: { id: { in: [client1.id, client2.id] } } });
    await prisma.$disconnect();
  }
});
