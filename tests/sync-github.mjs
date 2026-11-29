import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const git='C:/Program Files/Git/cmd/git.exe';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'robot-sync-test-'));
const local=path.join(root,'local'),remote=path.join(root,'remote.git'),other=path.join(root,'other');
fs.mkdirSync(local);
function run(cwd,args){const r=spawnSync(git,args,{cwd,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
run(root,['init','--bare',remote]);run(local,['init','-b','main']);
function identity(cwd){run(cwd,['config','user.name','Sync Test']);run(cwd,['config','user.email','sync-test@example.invalid']);}
identity(local);
for(const dir of ['src','public','docs','electron','examples','scripts','tests']){fs.mkdirSync(path.join(local,dir));fs.writeFileSync(path.join(local,dir,'.keep'),'fixture');}
for(const file of ['README.md','index.html','package.json','package-lock.json','vite.config.js','launch.cmd'])fs.writeFileSync(path.join(local,file),'fixture');
fs.copyFileSync('scripts/sync-github.ps1',path.join(local,'scripts/sync-github.ps1'));
fs.writeFileSync(path.join(local,'.gitignore'),'.sync/\n.env\n');
run(local,['add','.']);run(local,['commit','-m','fixture']);run(local,['remote','add','origin',remote]);run(local,['push','-u','origin','main']);
function sync(){return spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(local,'scripts/sync-github.ps1')],{encoding:'utf8',timeout:30000});}
fs.writeFileSync(path.join(local,'src/change.txt'),'first change');fs.writeFileSync(path.join(local,'.env'),'EXAMPLE=local-only');
let r=sync();assert.equal(r.status,0,r.stderr+fs.readFileSync(path.join(local,'.sync/status.txt'),'utf8'));
assert.equal(run(remote,['show','main:src/change.txt']),'first change');assert.equal(run(local,['ls-files','.env']),'');
const head=run(local,['rev-parse','HEAD']);assert.equal(sync().status,0);assert.equal(run(local,['rev-parse','HEAD']),head);
run(root,['clone','-b','main',remote,other]);identity(other);fs.writeFileSync(path.join(other,'README.md'),'other computer');run(other,['add','.']);run(other,['commit','-m','remote update']);run(other,['push']);
fs.writeFileSync(path.join(local,'src/change.txt'),'second change');assert.equal(sync().status,1);assert.match(fs.readFileSync(path.join(local,'.sync/status.txt'),'utf8'),/Remote changes detected/);assert.equal(fs.readFileSync(path.join(local,'src/change.txt'),'utf8'),'second change');assert.equal(run(remote,['show','main:README.md']),'other computer');
console.log('PASS: automatic commit/push, unchanged skip, local secrets excluded, remote changes stop without overwrite. Fixture: '+root);
