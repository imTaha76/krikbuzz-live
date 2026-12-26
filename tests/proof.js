import fs from 'node:fs';
import assert from 'node:assert/strict';
const input=fs.readFileSync('/tmp/results.log','utf8');
const pick=re=>{const match=input.match(re);assert.ok(match,String(re));return match[1]};
const roles=[...input.matchAll(/^Worker roles (.+)$/gm)].map(m=>JSON.parse(m[1]));
assert.equal(roles.length,2);assert.equal(roles.filter(r=>r.simulator).length,1);
assert.equal(roles.filter(r=>r.ai).length,1);
const load=JSON.parse(pick(/^BENCHMARK (.+)$/m));
assert.deepEqual(load.split,[25,25]);assert.equal(load.liveDeliveries,150);assert.equal(load.replay,'passed');
const evidence={testedAt:new Date(),environment:'isolated build, loopback networking',redis:pick(/Broker version (7\.\d+\.\d+)/),postgres:pick(/starting PostgreSQL ([\d.]+)/),roles,load,
 prediction:pick(/(Prediction race: 1 created, 11 conflicts)/),
 leaderboard:pick(/(Leaderboard matched persisted points \d+)/),
 replica:pick(/(Replica received primary chat, commentary and deliveries)/),
 orderedBalls:Number(pick(/Replica ordered deliveries (\d+)/)),
 summary:pick(/(Cross-instance recap persisted)/)};
fs.writeFileSync('/tmp/verification.json',JSON.stringify(evidence,null,2));
