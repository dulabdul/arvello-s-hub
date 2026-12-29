import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../lib/db/prisma";
import { decideProposal, viewProposal, publishProposal } from "../../lib/services/proposal/decision";
import { assertTestDatabase, removeClients } from "../helpers/database";

test("proposal disclosure, duplicate decisions and rollback", async () => {
  assertTestDatabase();
  const now = new Date("2026-12-01T00:00Z");
  const email = crypto.randomUUID()+"@example.test";
  const create = () => prisma.proposal.create({data:{title:email,content:[],total:50,currency:"USD",prospectName:"Test",prospectEmail:email}});
  try {
    const draft = await create();
    await assert.rejects(viewProposal(draft.token,now), {status:404});
    await assert.rejects(viewProposal("invalid",now), {status:404});
    const p = await publishProposal(draft.id,now);
    await assert.rejects(viewProposal(p.token,p.expiresAt!), {status:410});
    const viewed = await viewProposal(p.token,now);
    assert.equal(viewed.status,"VIEWED");
    assert.ok(!("prospectEmail" in viewed));
    assert.deepEqual((await viewProposal(p.token,new Date(+now+1))).viewedAt,now);
    const accept = () => decideProposal(p.token,"ACCEPT",now);
    assert.deepEqual(await Promise.all([accept(),accept()]),["ACCEPTED","ACCEPTED"]);
    const project = await prisma.project.findUniqueOrThrow({where:{proposalId:p.id}});
    assert.equal(project.status,"NEGOTIATION");
    assert.equal(project.currency,"USD");
    await assert.rejects(decideProposal(p.token,"REJECT",now),{status:409});
    const second = await publishProposal((await create()).id,now);
    const results = await Promise.allSettled([decideProposal(second.token,"ACCEPT",now),decideProposal(second.token,"REJECT",now)]);
    assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
    assert.equal(await prisma.client.count({where:{email}}),1);
    await prisma.proposal.update({where:{id:second.id},data:{revokedAt:now}});
    await assert.rejects(viewProposal(second.token,now),{status:404});
    const bad = await publishProposal((await create()).id,now);
    await prisma.project.create({data:{proposalId:bad.id,clientId:project.clientId,name:email}});
    await assert.rejects(decideProposal(bad.token,"ACCEPT",now));
    assert.equal((await prisma.proposal.findUniqueOrThrow({where:{id:bad.id}})).status,"SENT");
  } finally {
    await prisma.proposal.deleteMany({where:{title:email}});
    await removeClients((await prisma.client.findMany({ where: { email }, select: { id: true } })).map((client) => client.id));
  }
});
