import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { prisma } from "../../lib/db/prisma";
import { getPortfolio, profileKey } from "../../lib/db/portfolio";
import PortfolioPage from "../../app/(public)/portfolio/page";
import { assertTestDatabase } from "../helpers/database";

test("portfolio only exposes published completed projects and never leaks internal data", async () => {
  assertTestDatabase();
  const tag = crypto.randomUUID();
  const internalDescription = `INTERNAL-SECRET-${tag}`;
  const internalValue = 987654321;
  const clientEmail = `secret-client-${tag}@example.test`;
  const clientPhone = "+6281299998888";

  const previousProfile = await prisma.setting.findUnique({ where: { key: profileKey } });
  const client = await prisma.client.create({
    data: {
      name: `Private Client ${tag}`,
      company: `Private Corp ${tag}`,
      email: clientEmail,
      phone: clientPhone,
    },
  });

  try {
    await prisma.setting.deleteMany({ where: { key: profileKey } });

    const privateCompleted = await prisma.project.create({
      data: {
        clientId: client.id,
        name: `Private Completed ${tag}`,
        description: internalDescription,
        status: "COMPLETED",
        value: internalValue,
        isPublished: false,
      },
    });

    const incompletePublished = await prisma.project.create({
      data: {
        clientId: client.id,
        name: `Incomplete Published ${tag}`,
        description: internalDescription,
        status: "IN_PROGRESS",
        value: internalValue,
        isPublished: true,
        publicSummary: `Should not appear ${tag}`,
      },
    });

    const publicProject = await prisma.project.create({
      data: {
        clientId: client.id,
        name: `Public Showcase ${tag}`,
        description: internalDescription,
        status: "COMPLETED",
        value: internalValue,
        isPublished: true,
        publicSummary: `Public summary ${tag}`,
        stack: ["Next.js", "PostgreSQL"],
        caseStudy: `Case study details ${tag}`,
        demoUrl: "https://example.com/demo",
        repoUrl: "https://github.com/example/repo",
      },
    });

    const portfolio = await getPortfolio();
    assert.equal(portfolio.profile, null);

    const names = portfolio.projects.map((p) => p.name);
    assert.ok(names.includes(publicProject.name));
    assert.ok(!names.includes(privateCompleted.name));
    assert.ok(!names.includes(incompletePublished.name));

    const exposed = portfolio.projects.find((p) => p.name === publicProject.name)!;
    assert.ok(!("description" in exposed));
    assert.ok(!("value" in exposed));
    assert.ok(!("clientId" in exposed));
    assert.ok(!("client" in exposed));

    const html = renderToStaticMarkup(await PortfolioPage());
    assert.ok(html.includes("Pemilik portofolio belum menambahkan profil."));
    assert.ok(html.includes(publicProject.name));
    assert.ok(html.includes(`Public summary ${tag}`));
    assert.ok(!html.includes(privateCompleted.name));
    assert.ok(!html.includes(incompletePublished.name));
    assert.ok(!html.includes(internalDescription));
    assert.ok(!html.includes(String(internalValue)));
    assert.ok(!html.includes(clientEmail));
    assert.ok(!html.includes(clientPhone));
    assert.ok(!html.includes(client.name));

    // Revoking publication removes the project immediately
    await prisma.project.update({
      where: { id: publicProject.id },
      data: { isPublished: false },
    });

    const afterRevoke = await getPortfolio();
    assert.ok(!afterRevoke.projects.some((p) => p.name === publicProject.name));

    const htmlAfterRevoke = renderToStaticMarkup(await PortfolioPage());
    assert.ok(!htmlAfterRevoke.includes(publicProject.name));
  } finally {
    await prisma.client.delete({ where: { id: client.id } });
    if (previousProfile) {
      await prisma.setting.upsert({
        where: { key: profileKey },
        create: { key: profileKey, value: previousProfile.value },
        update: { value: previousProfile.value },
      });
    } else {
      await prisma.setting.deleteMany({ where: { key: profileKey } });
    }
  }
});
