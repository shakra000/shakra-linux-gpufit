/* gpufit: read nvidia-smi output, work out which model sizes fit in VRAM.
   Pure functions only, no DOM, so the same file runs in the page and in the tests. */
(function (root) {
  var QUANTS = [
    { key: 'fp16', label: 'fp16', note: '2 bytes per parameter', bytes: 2 },
    { key: 'int8', label: 'int8', note: '1 byte per parameter', bytes: 1 },
    { key: 'int4', label: 'int4', note: '0.5 bytes per parameter', bytes: 0.5 }
  ];

  var SIZES = [
    { params: 0.5, label: '0.5B' },
    { params: 1, label: '1B' },
    { params: 3, label: '3B' },
    { params: 7, label: '7B' },
    { params: 8, label: '8B' },
    { params: 13, label: '13B' },
    { params: 30, label: '30B' },
    { params: 70, label: '70B' }
  ];

  var DEFAULT_OVERHEAD_GB = 1.5;
  var MIB_PER_GB = 1024;

  function parse(text) {
    var lines = String(text || '').split(/\r?\n/);
    var names = [];
    var mems = [];
    var lspci = [];

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];

      var nameHit = line.match(/^\|\s*\d+\s+(.+?)\s{2,}(On|Off|N\/A)\s*\|/);
      if (nameHit) names.push(nameHit[1].trim());

      var memRe = /(\d+)\s*MiB\s*\/\s*(\d+)\s*MiB/g;
      var memHit;
      while ((memHit = memRe.exec(line)) !== null) {
        mems.push({ usedMiB: parseInt(memHit[1], 10), totalMiB: parseInt(memHit[2], 10) });
      }

      var busHit = line.match(/^[0-9a-f:.]+\s+(?:VGA compatible controller|3D controller|Display controller)(?:\s*\[[^\]]*\])?:\s*(.+)$/i);
      if (busHit) lspci.push(busHit[1].trim());
    }

    var gpus = [];
    for (var m = 0; m < mems.length; m++) {
      gpus.push({
        name: names[m] || ('GPU ' + m),
        totalMiB: mems[m].totalMiB,
        usedMiB: mems[m].usedMiB
      });
    }

    var notes = [];
    if (gpus.length === 0) {
      var totalOnly = String(text || '').match(/(\d{3,6})\s*MiB/i);
      if (totalOnly) {
        gpus.push({ name: names[0] || lspci[0] || 'GPU 0', totalMiB: parseInt(totalOnly[1], 10), usedMiB: 0 });
        notes.push('No "used / total" pair found, so I read the first MiB number as the total and assumed nothing else is using the card.');
      } else if (lspci.length > 0) {
        gpus.push({ name: lspci[0], totalMiB: null, usedMiB: null });
        notes.push('That looks like lspci output: it names the card but does not say how much memory it has. Paste the nvidia-smi table, or type the memory in by hand.');
      }
    }

    return { gpus: gpus, notes: notes };
  }

  function freeGb(gpu, reserveGb) {
    if (!gpu || gpu.totalMiB === null) return null;
    var free = (gpu.totalMiB - gpu.usedMiB) / MIB_PER_GB;
    return Math.max(0, free - (reserveGb || 0));
  }

  function needGb(paramsB, bytesPerParam, overheadGb) {
    var overhead = (overheadGb === undefined || overheadGb === null) ? DEFAULT_OVERHEAD_GB : overheadGb;
    return paramsB * bytesPerParam + overhead;
  }

  function verdict(need, free) {
    if (free === null || free <= 0) return 'unknown';
    if (need <= free * 0.9) return 'fits';
    if (need <= free) return 'close';
    return 'no';
  }

  function table(gpus, options) {
    var opts = options || {};
    var reserve = opts.reserveGb || 0;
    return (gpus || []).map(function (gpu) {
      var free = freeGb(gpu, reserve);
      var rows = SIZES.map(function (size) {
        var cells = QUANTS.map(function (q) {
          var need = needGb(size.params, q.bytes, opts.overheadGb);
          return {
            quant: q.key,
            gb: Math.round(need * 10) / 10,
            verdict: verdict(need, free)
          };
        });
        return { label: size.label, params: size.params, cells: cells };
      });
      return { gpu: gpu, freeGb: free === null ? null : Math.round(free * 10) / 10, rows: rows };
    });
  }

  var api = {
    QUANTS: QUANTS,
    SIZES: SIZES,
    DEFAULT_OVERHEAD_GB: DEFAULT_OVERHEAD_GB,
    parse: parse,
    freeGb: freeGb,
    needGb: needGb,
    verdict: verdict,
    table: table
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Gpufit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
