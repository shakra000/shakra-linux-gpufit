const assert = require('assert');
const g = require('../docs/gpufit.js');

const SAMPLE = `+---------------------------------------------------------------------------------------+
| NVIDIA-SMI 545.29.06              Driver Version: 545.29.06    CUDA Version: 12.3     |
|-----------------------------------------+----------------------+----------------------+
| GPU  Name                 Persistence-M | Bus-Id        Disp.A | Volatile Uncorr. ECC |
| Fan  Temp   Perf          Pwr:Usage/Cap |         Memory-Usage | GPU-Util  Compute M. |
|=========================================+======================+======================|
|   0  NVIDIA GeForce RTX 3060        Off | 00000000:01:00.0  On |                  N/A |
| 30%   45C    P8              20W / 170W |    512MiB / 12288MiB |      3%      Default |
+-----------------------------------------+----------------------+----------------------+`;

let n = 0;
function ok(name, fn) { fn(); n++; console.log('ok ' + n + ' - ' + name); }

ok('reads the card name', () => assert.strictEqual(g.parse(SAMPLE).gpus[0].name, 'NVIDIA GeForce RTX 3060'));
ok('reads total memory', () => assert.strictEqual(g.parse(SAMPLE).gpus[0].totalMiB, 12288));
ok('reads used memory', () => assert.strictEqual(g.parse(SAMPLE).gpus[0].usedMiB, 512));
ok('finds exactly one card', () => assert.strictEqual(g.parse(SAMPLE).gpus.length, 1));
ok('free memory is total minus used', () => assert.strictEqual(g.freeGb(g.parse(SAMPLE).gpus[0]), 11.5));
ok('reserve is taken off free memory', () => assert.strictEqual(g.freeGb(g.parse(SAMPLE).gpus[0], 2), 9.5));

const two = SAMPLE + '\n' + SAMPLE.replace('RTX 3060', 'RTX 4090').replace('512MiB / 12288MiB', '2048MiB / 24564MiB');
ok('reads two cards', () => assert.strictEqual(g.parse(two).gpus.length, 2));
ok('second card keeps its own numbers', () => assert.strictEqual(g.parse(two).gpus[1].totalMiB, 24564));
ok('second card name', () => assert.strictEqual(g.parse(two).gpus[1].name, 'NVIDIA GeForce RTX 4090'));

const lspci = '01:00.0 VGA compatible controller: NVIDIA Corporation GA106 [GeForce RTX 3060] (rev a1)';
ok('lspci names the card', () => assert.strictEqual(g.parse(lspci).gpus[0].name, 'NVIDIA Corporation GA106 [GeForce RTX 3060] (rev a1)'));
ok('lspci leaves memory unknown', () => assert.strictEqual(g.parse(lspci).gpus[0].totalMiB, null));
ok('lspci gets a note', () => assert.strictEqual(g.parse(lspci).notes.length, 1));

ok('7B at fp16 needs 15.5 GB with default overhead', () => assert.strictEqual(g.needGb(7, 2, 1.5), 15.5));
ok('7B at int4 needs 5 GB', () => assert.strictEqual(g.needGb(7, 0.5, 1.5), 5));
ok('overhead defaults when missing', () => assert.strictEqual(g.needGb(7, 2), 15.5));

ok('5 GB in 11.5 GB free fits', () => assert.strictEqual(g.verdict(5, 11.5), 'fits'));
ok('11 GB in 11.5 GB free is close', () => assert.strictEqual(g.verdict(11, 11.5), 'close'));
ok('15.5 GB in 11.5 GB free does not fit', () => assert.strictEqual(g.verdict(15.5, 11.5), 'no'));
ok('unknown free memory gives unknown', () => assert.strictEqual(g.verdict(5, null), 'unknown'));

const t = g.table(g.parse(SAMPLE).gpus)[0];
ok('table has one row per model size', () => assert.strictEqual(t.rows.length, g.SIZES.length));
ok('table has one cell per quantisation', () => assert.strictEqual(t.rows[0].cells.length, 3));
const row7 = t.rows.find(r => r.label === '7B');
ok('7B fp16 is no on a 3060', () => assert.strictEqual(row7.cells.find(c => c.quant === 'fp16').verdict, 'no'));
ok('7B int4 is fits on a 3060', () => assert.strictEqual(row7.cells.find(c => c.quant === 'int4').verdict, 'fits'));
ok('70B int4 is no on a 3060', () => assert.strictEqual(t.rows.find(r => r.label === '70B').cells.find(c => c.quant === 'int4').verdict, 'no'));

ok('empty input gives no cards and no crash', () => { const r = g.parse(''); assert.deepStrictEqual(r.gpus, []); });

console.log('\n' + n + ' checks passed');
