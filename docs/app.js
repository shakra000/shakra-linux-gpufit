(function () {
  var input = document.getElementById('input');
  var overheadEl = document.getElementById('overhead');
  var reserveEl = document.getElementById('reserve');
  var statusEl = document.getElementById('status');
  var summaryEl = document.getElementById('summary');
  var cardsEl = document.getElementById('cards');
  var sampleBtn = document.getElementById('sample');
  var clearBtn = document.getElementById('clear');

  var SAMPLE = [
    '+---------------------------------------------------------------------------------------+',
    '| NVIDIA-SMI 545.29.06              Driver Version: 545.29.06    CUDA Version: 12.3     |',
    '|-----------------------------------------+----------------------+----------------------+',
    '| GPU  Name                 Persistence-M | Bus-Id        Disp.A | Volatile Uncorr. ECC |',
    '| Fan  Temp   Perf          Pwr:Usage/Cap |         Memory-Usage | GPU-Util  Compute M. |',
    '|=========================================+======================+======================|',
    '|   0  NVIDIA GeForce RTX 3060        Off | 00000000:01:00.0  On |                  N/A |',
    '| 30%   45C    P8              20W / 170W |    512MiB / 12288MiB |      3%      Default |',
    '+-----------------------------------------+----------------------+----------------------+'
  ].join('\n');

  var LABEL = { fits: 'fits', close: 'close', no: 'no', unknown: 'unknown' };

  function numberOr(el, fallback) {
    var v = parseFloat(el.value);
    return isFinite(v) && v >= 0 ? v : fallback;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function render() {
    var text = input.value;
    if (!text.trim()) {
      summaryEl.textContent = 'Nothing pasted yet.';
      cardsEl.innerHTML = '';
      statusEl.textContent = '';
      return;
    }

    var parsed = Gpufit.parse(text);
    if (parsed.gpus.length === 0) {
      summaryEl.textContent = 'No memory numbers found.';
      cardsEl.innerHTML = '<p class="hint">I could not find a "used / total" pair of MiB numbers. Paste the whole table nvidia-smi prints, or check that it is nvidia-smi output and not something else.</p>';
      statusEl.textContent = 'Nothing to work out yet.';
      return;
    }

    var overhead = numberOr(overheadEl, Gpufit.DEFAULT_OVERHEAD_GB);
    var reserve = numberOr(reserveEl, 0);
    var tables = Gpufit.table(parsed.gpus, { overheadGb: overhead, reserveGb: reserve });

    var parts = [];
    var counts = { fits: 0, close: 0, no: 0, unknown: 0 };
    var biggest = 0;

    tables.forEach(function (t) {
      var gpu = t.gpu;
      var head = '<div class="card-head">' +
        '<h3 class="gpu-name">' + escapeHtml(gpu.name) + '</h3>' +
        '<p class="gpu-mem">' + gpu.totalMiB + ' MiB total · ' + gpu.usedMiB + ' MiB in use · ' +
        (t.freeGb === null ? 'free memory unknown' : '<strong>' + t.freeGb.toFixed(1) + ' GB free</strong>') +
        (reserve ? ' · ' + reserve + ' GB held back' : '') + '</p></div>';

      if (t.freeGb === null) {
        parts.push(head + '<p class="hint">No memory numbers for this card, so there is nothing to compare against.</p>');
        return;
      }

      var rows = t.rows.map(function (row) {
        var cells = row.cells.map(function (c) {
          counts[c.verdict] = (counts[c.verdict] || 0) + 1;
          if (c.verdict === 'fits' && row.params > biggest) biggest = row.params;
          return '<td class="cell ' + c.verdict + '"><span class="gb">' + c.gb.toFixed(1) + ' GB</span>' +
            '<span class="vtag ' + c.verdict + '">' + LABEL[c.verdict] + '</span></td>';
        }).join('');
        return '<tr><th scope="row">' + row.label + '</th>' + cells + '</tr>';
      }).join('');

      var table = '<table class="fittable">' +
        '<thead><tr><th scope="col">model</th>' +
        Gpufit.QUANTS.map(function (q) {
          return '<th scope="col">' + q.label + '<span class="qnote">' + q.note + '</span></th>';
        }).join('') +
        '</tr></thead><tbody>' + rows + '</tbody></table>';

      parts.push(head + table);
    });

    cardsEl.innerHTML = parts.join('');

    summaryEl.textContent = parsed.gpus.length + (parsed.gpus.length === 1 ? ' card' : ' cards') +
      ' · ' + counts.fits + ' fits, ' + counts.close + ' close, ' + counts.no + ' no' +
      (biggest === 0 ? ' · nothing fits, try a smaller model or a higher overhead' : ' · biggest that fits: ' + biggest + 'B');

    var notes = parsed.notes.slice();
    if (notes.length === 0) notes.push('Check the card line below before trusting the table.');
    statusEl.textContent = notes.join(' ');
  }

  sampleBtn.addEventListener('click', function () {
    input.value = SAMPLE;
    render();
    input.focus();
  });

  clearBtn.addEventListener('click', function () {
    input.value = '';
    render();
    input.focus();
  });

  input.addEventListener('input', render);
  overheadEl.addEventListener('input', render);
  reserveEl.addEventListener('input', render);

  render();
})();
