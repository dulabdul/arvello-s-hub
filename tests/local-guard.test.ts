import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("local launcher rejects non-local database targets before starting Prisma",()=>{
  const run=(database:string,direct:string)=>spawnSync(process.execPath,["scripts/guard-local.mjs","--migration"],{
    env:{NODE_ENV:"development",DATABASE_URL:database,DIRECT_URL:direct,GITHUB_ACTIONS:"false"},
  }).status;
  const local="postgresql://127.0.0.1:55432/fh_test";
  assert.equal(run(local,local),0);
  assert.equal(run("postgresql://outside.invalid/db",local),1);
  assert.equal(run(local,"postgresql://outside.invalid/db"),1);
  assert.equal(run(local,local+"?host=outside.invalid"),1);
  assert.equal(run(local,""),1);
});

import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

test("Next development env precedence is checked before startup",()=>{
  const cwd=mkdtempSync(resolve(tmpdir(),"fh-env-"));
  const guard=resolve("scripts/guard-local.mjs");
  const run=()=>spawnSync(process.execPath,[guard],{cwd,env:{NODE_ENV:"development"}}).status;
  const local="postgresql://127.0.0.1:55432/fh_test";
  try{
    writeFileSync(resolve(cwd,".env"),"DATABASE_URL="+local+"\nDIRECT_URL="+local);
    assert.equal(run(),0);
    writeFileSync(resolve(cwd,".env.local"),"DATABASE_URL=postgresql://external.invalid/db");
    assert.equal(run(),1);
  } finally {
    for(const name of [".env",".env.local"]) unlinkSync(resolve(cwd,name));
    rmdirSync(cwd);
  }
});
