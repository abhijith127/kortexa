const {spawn} = require("node:child_process");
const {mkdtempSync,writeFileSync,rmSync} = require("node:fs");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const assert=require("node:assert/strict");
const directory=mkdtempSync(join(tmpdir(),"kortexa-bridge-"));
writeFileSync(join(directory,"package.json"),JSON.stringify({scripts:{typecheck:"node -e \"console.log('verified')\""}}));
const port = 49152 + Math.floor(Math.random() * 10000);
const processHandle=spawn(process.execPath,["bridge/index.mjs",directory,"typecheck"], {env:{...process.env,KORTEXA_BRIDGE_PORT:String(port)}});
const timeout = setTimeout(() => processHandle.kill(), 12000);
(async()=>{
 let token;
 for await (const part of processHandle.stdout) {
  token=String(part).match(/Session token: ([a-f0-9]+)/)?.[1];
  if (token) break;
 }
 assert.ok(token);
 const base=`http://127.0.0.1:${port}/verify/`;
 assert.equal((await fetch(base+"typecheck",{method:"POST"})).status,401);
 const headers={Authorization:"Bearer "+token};
 assert.equal((await fetch(base+"build",{method:"POST",headers})).status,404);
 const result=await fetch(base+"typecheck",{method:"POST",headers}).then(response=>response.json());
 assert.equal(result.exitCode,0,result.stderr);
 assert.match(result.stdout,/verified/);
 console.log("PASS bridge authorization, command allowlist, and captured script output.");
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{clearTimeout(timeout);processHandle.kill();rmSync(directory,{recursive:true,force:true});});
