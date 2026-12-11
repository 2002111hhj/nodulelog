'use strict';

const NLCore = (function () {
  const CROPS = {
    soybean: { label: 'Soybean', low: 100, high: 200 },
    peanut: { label: 'Peanut', low: 50, high: 120 },
    milkvetch: { label: 'Chinese milk vetch', low: 50, high: 70 },
    alfalfa: { label: 'Alfalfa', low: 150, high: 250 },
    other: { label: 'Other legume', low: 40, high: 100 }
  };

  const UREA_N_FRACTION = 0.46;

  function getCrop(cropKey) {
    return CROPS[cropKey] || CROPS.other;
  }

  function clamp(value, min, max) {
    const n = Number(value);
    if (!isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  function estimateObs(cropKey, nodulesPerPlant, activePct) {
    const crop = getCrop(cropKey);
    const nodules = Math.max(0, Number(nodulesPerPlant) || 0);
    const active = clamp(activePct, 0, 100);
    const factor = Math.min(nodules / 40, 1) * (active / 100);
    const low = crop.low * factor;
    const high = crop.high * factor;
    return { low: low, high: high, mid: (low + high) / 2 };
  }

  function levelOf(cropKey, est) {
    const crop = getCrop(cropKey);
    const potentialMid = (crop.low + crop.high) / 2;
    if (!est || !potentialMid) return 'Low';
    const mid = Number(est.mid) || 0;
    const ratio = mid / potentialMid;
    if (ratio >= 0.75) return 'High';
    if (ratio >= 0.4) return 'Moderate';
    return 'Low';
  }

  function latestObservationForPlot(state, plotId) {
    const observations = (state && state.observations) || [];
    const list = observations.filter(function (o) { return o.plotId === plotId; });
    if (!list.length) return null;
    list.sort(function (a, b) {
      const da = String(a.date || '');
      const db = String(b.date || '');
      if (da === db) return String(b.id || '').localeCompare(String(a.id || ''));
      return db.localeCompare(da);
    });
    return list[0];
  }

  function adviceFor(plot, latestObs) {
    const cropKey = plot && plot.crop ? plot.crop : 'other';
    const items = [];

    if (!latestObs) {
      items.push('Dig representative plants at early flowering and count nodules per plant.');
      items.push('Cut nodules open and record the share of pink (active) nodules, then enter the observation promptly.');
      return items;
    }

    const nodules = latestObs.nodules != null ? latestObs.nodules : latestObs.nodulesPerPlant;
    const active = latestObs.active != null ? latestObs.active : latestObs.activePct;
    const est = estimateObs(cropKey, nodules, active);
    const level = levelOf(cropKey, est);

    if (level === 'Low') {
      items.push('Low fixation: check soil acidity, phosphorus/molybdenum deficiency, drought or waterlogging, and confirm whether rhizobium inoculant was used at sowing; for the next season, treat seed with rhizobium inoculant and test soil pH.');
    }

    if (cropKey === 'soybean' || cropKey === 'peanut') {
      if (level === 'High') {
        items.push('High fixation: plant a nitrogen-demanding cereal such as maize or wheat in the next rotation to use residual nitrogen, and return roots/stubble to the field.');
        if (cropKey === 'peanut') {
          items.push('Peanut must not follow peanut; rotate with a non-legume such as a cereal.');
        }
      } else if (level === 'Moderate') {
        items.push('Maintain rhizobium inoculation and phosphorus/molybdenum nutrition; the next cereal crop can receive slightly less basal nitrogen, with top-dressing by crop condition.');
      }
    } else if (cropKey === 'milkvetch') {
      items.push('Chinese milk vetch gives the best green-manure effect when ploughed in at full flowering; do not plough in seed-production fields.');
      items.push('The following rice crop can reduce nitrogen fertilizer according to the fixation estimate.');
    } else if (cropKey === 'alfalfa') {
      items.push('Alfalfa is perennial, so there is no need to rush rotation; apply phosphorus and potassium after each cutting.');
      items.push('Fixation usually peaks in years 2–3; continue nodule observations.');
    } else {
      if (level === 'High') {
        items.push('Relatively high fixation: the next crop can be a nitrogen-demanding crop, and roots/stubble should be returned to the field.');
      } else if (level === 'Moderate') {
        items.push('Maintain rhizobium inoculation and phosphorus/molybdenum nutrition; the next crop can receive slightly less basal nitrogen.');
      }
    }

    if (items.length < 2) {
      items.push('Continue regular observations of nodule number and pink share, and adjust management based on soil moisture and nutrient status.');
    }

    return items.slice(0, 3);
  }

  function dashboardTotals(state) {
    const plots = (state && state.plots) || [];
    const price = state && state.settings && isFinite(Number(state.settings.ureaPrice))
      ? Number(state.settings.ureaPrice)
      : 2.2;
    let lowKg = 0;
    let highKg = 0;

    plots.forEach(function (plot) {
      const latest = latestObservationForPlot(state, plot.id);
      if (!latest) return;
      const est = estimateObs(plot.crop, latest.nodules, latest.active);
      const area = Number(plot.area) || 0;
      if (!(area > 0)) return;
      lowKg += est.low * area;
      highKg += est.high * area;
    });

    const ureaLow = lowKg / UREA_N_FRACTION;
    const ureaHigh = highKg / UREA_N_FRACTION;

    return {
      lowKg: lowKg,
      highKg: highKg,
      ureaLow: ureaLow,
      ureaHigh: ureaHigh,
      moneyLow: ureaLow * price,
      moneyHigh: ureaHigh * price
    };
  }

  function sampleData() {
    return {
      plots: [
        { id: 'pA', name: 'East-slope soybean field', crop: 'soybean', area: 0.8, sowDate: '2026-04-20' },
        { id: 'pB', name: 'Riverside Chinese milk vetch', crop: 'milkvetch', area: 0.5, sowDate: '2025-10-15' }
      ],
      observations: [
        { id: 'o1', plotId: 'pA', date: '2026-06-10', nodules: 18, active: 55, note: 'At early flowering, nodules are somewhat few and some are white.' },
        { id: 'o2', plotId: 'pA', date: '2026-07-15', nodules: 34, active: 72, note: 'Nodules are increasing and the pink share is rising.' },
        { id: 'o3', plotId: 'pA', date: '2026-08-20', nodules: 42, active: 80, note: 'At full flowering, nodules are plump and fixation is active.' },
        { id: 'o4', plotId: 'pB', date: '2026-02-20', nodules: 26, active: 65, note: 'Growth resumed after overwintering; nodules are moderate.' },
        { id: 'o5', plotId: 'pB', date: '2026-03-25', nodules: 38, active: 78, note: 'At full flowering, nodules are large and pink; ready for ploughing in.' }
      ],
      settings: { ureaPrice: 2.2 }
    };
  }

  return {
    CROPS: CROPS,
    estimateObs: estimateObs,
    levelOf: levelOf,
    adviceFor: adviceFor,
    dashboardTotals: dashboardTotals,
    sampleData: sampleData
  };
})();

if (typeof window !== 'undefined') {
  window.NLCore = NLCore;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = NLCore;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

  function initApp() {
    const STORAGE_KEY = 'nodulelog.v2';

    function defaultState() {
      return { plots: [], observations: [], settings: { ureaPrice: 2.2 } };
    }

    function normalizeState(raw) {
      const s = raw && typeof raw === 'object' ? raw : {};
      return {
        plots: Array.isArray(s.plots) ? s.plots : [],
        observations: Array.isArray(s.observations) ? s.observations : [],
        settings: {
          ureaPrice: s.settings && isFinite(Number(s.settings.ureaPrice))
            ? Number(s.settings.ureaPrice)
            : 2.2
        }
      };
    }

    function loadState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return normalizeState(NLCore.sampleData());
        return normalizeState(JSON.parse(raw));
      } catch (e) {
        return defaultState();
      }
    }

    function saveState() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        return true;
      } catch (e) {
        return false;
      }
    }

    function fmt1(value) {
      const n = Number(value);
      return isFinite(n) ? n.toFixed(1) : '0.0';
    }

    function esc(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function getLatestObservation(plotId) {
      const list = state.observations.filter(function (o) { return o.plotId === plotId; });
      if (!list.length) return null;
      list.sort(function (a, b) {
        const da = String(a.date || '');
        const db = String(b.date || '');
        if (da === db) return String(b.id || '').localeCompare(String(a.id || ''));
        return db.localeCompare(da);
      });
      return list[0];
    }

    let state = loadState();

    const els = {
      statN: document.getElementById('statN'),
      statUrea: document.getElementById('statUrea'),
      statMoney: document.getElementById('statMoney'),
      statPlots: document.getElementById('statPlots'),
      ureaPrice: document.getElementById('ureaPrice'),
      trendChart: document.getElementById('trendChart'),
      cropChart: document.getElementById('cropChart'),
      chartFallback: document.getElementById('chartFallback'),
      plotForm: document.getElementById('plotForm'),
      plotName: document.getElementById('plotName'),
      plotArea: document.getElementById('plotArea'),
      plotCrop: document.getElementById('plotCrop'),
      plotSowDate: document.getElementById('plotSowDate'),
      plotList: document.getElementById('plotList'),
      obsForm: document.getElementById('obsForm'),
      obsPlot: document.getElementById('obsPlot'),
      obsDate: document.getElementById('obsDate'),
      obsNodules: document.getElementById('obsNodules'),
      obsActive: document.getElementById('obsActive'),
      obsNote: document.getElementById('obsNote'),
      obsPhoto: document.getElementById('obsPhoto'),
      photoName: document.getElementById('photoName'),
      photoPreview: document.getElementById('photoPreview'),
      photoPreviewImg: document.getElementById('photoPreviewImg'),
      photoRemove: document.getElementById('photoRemove'),
      photoOverlay: document.getElementById('photoOverlay'),
      photoOverlayImg: document.getElementById('photoOverlayImg'),
      photoOverlayClose: document.getElementById('photoOverlayClose'),
      obsList: document.getElementById('obsList'),
      adviceList: document.getElementById('adviceList'),
      loadSample: document.getElementById('loadSample'),
      clearAll: document.getElementById('clearAll')
    };

    let pendingPhoto = null;

    function clearPendingPhoto() {
      pendingPhoto = null;
      if (els.obsPhoto) els.obsPhoto.value = '';
      if (els.photoName) els.photoName.textContent = '';
      if (els.photoPreview) els.photoPreview.hidden = true;
      if (els.photoPreviewImg) els.photoPreviewImg.src = '';
    }

    function closePhotoOverlay() {
      if (els.photoOverlayImg) els.photoOverlayImg.src = '';
      if (els.photoOverlay) els.photoOverlay.hidden = true;
    }

    function openPhotoOverlay(obsId) {
      if (!els.photoOverlay || !els.photoOverlayImg) return;
      const obs = state.observations.find(function (o) { return o.id === obsId; });
      if (!obs || typeof obs.photo !== 'string' || obs.photo.indexOf('data:image/') !== 0) return;
      els.photoOverlayImg.src = obs.photo;
      els.photoOverlay.hidden = false;
    }

    function renderPlots() {
      if (!els.plotList) return;
      if (!state.plots.length) {
        els.plotList.innerHTML = '<p class="empty">No plots yet. Add your first plot below.</p>';
        return;
      }
      function num1(value) {
        var n = Number(value);
        if (!isFinite(n)) n = 0;
        return Math.round(n * 10) / 10;
      }
      var html = [];
      for (var i = 0; i < state.plots.length; i++) {
        var plot = state.plots[i];
        var plotName = plot.name || '';
        var cropLabel = (NLCore.CROPS[plot.crop] && NLCore.CROPS[plot.crop].label) || plot.crop || '';
        var area = Number(plot.area) || 0;
        var latest = getLatestObservation(plot.id);
        var card = '<article class="plot-card"><div class="plot-card-head"><div><h3 class="plot-name">' + esc(plotName) + '</h3><span class="crop-badge">' + esc(cropLabel) + '</span></div><button type="button" class="btn-quiet btn-small" data-delete-plot="' + esc(plot.id) + '">Delete</button></div>';
        if (latest) {
          var est = NLCore.estimateObs(plot.crop, latest.nodules, latest.active);
          var low = Number(est.low) || 0;
          var high = Number(est.high) || 0;
          var totalLow = low * area;
          var totalHigh = high * area;
          var nodules = Number(latest.nodules);
          if (!isFinite(nodules)) nodules = 0;
          var active = Number(latest.active);
          if (!isFinite(active)) active = 0;
          var nodFill = Math.max(0, Math.min(100, (nodules / 40) * 100));
          var activeFill = Math.max(0, Math.min(100, active));
          card += '<div class="plot-estimate"><strong class="plot-big">' + fmt1(low) + '–' + fmt1(high) + '</strong> <span class="plot-unit">kg N/ha</span></div>';
          card += '<div class="plot-sub">' + fmt1(totalLow) + '–' + fmt1(totalHigh) + ' kg N on ' + fmt1(area) + ' ha · latest ' + esc(latest.date || '') + '</div>';
          card += '<div class="meter-row"><span class="meter-label">Nodules per plant</span><div class="meter"><div class="meter-fill" style="width:' + nodFill.toFixed(1) + '%"></div></div><span class="meter-value">' + num1(nodules) + '</span></div>';
          card += '<div class="meter-row"><span class="meter-label">Pink (active) nodules</span><div class="meter"><div class="meter-fill pink" style="width:' + activeFill.toFixed(1) + '%"></div></div><span class="meter-value">' + num1(active) + '%</span></div>';
        } else {
          card += '<p class="plot-none">No observations yet. Dig a plant at early flowering and record nodule count and pink share.</p>';
        }
        var meta = plot.sowDate ? 'Sown ' + esc(plot.sowDate) + ' · ' + fmt1(area) + ' ha' : fmt1(area) + ' ha';
        card += '<div class="plot-meta">' + meta + '</div></article>';
        html.push(card);
      }
      els.plotList.innerHTML = html.join('');
    }

    function renderObs() {
      const list = els.obsList;
      if (!list) return;
      if (!state.observations.length) {
        list.innerHTML = '<p class="empty">No observations yet.</p>';
        return;
      }
      const rows = state.observations.slice().sort(function (a, b) {
        const da = String(a.date || '');
        const db = String(b.date || '');
        if (da === db) return String(b.id || '').localeCompare(String(a.id || ''));
        return db.localeCompare(da);
      });

      list.innerHTML = rows.map(function (obs) {
        const plot = state.plots.find(function (p) { return p.id === obs.plotId; });
        const plotName = plot ? plot.name : '(Plot deleted)';
        let estimateText = '—';
        if (plot) {
          const est = NLCore.estimateObs(plot.crop, obs.nodules, obs.active);
          estimateText = fmt1(est.low) + '–' + fmt1(est.high) + ' kg N/ha';
        }
        const photoHtml = typeof obs.photo === 'string' && obs.photo.indexOf('data:image/') === 0
          ? '<img class="obs-thumb" src="' + esc(obs.photo) + '" alt="Observation photo" data-photo-obs="' + esc(obs.id) + '" tabindex="0" role="button" aria-label="View observation photo">'
          : '';
        return '<div class="item">' +
          photoHtml +
          '<div class="item-main">' +
            '<strong>' + esc(plotName) + '</strong>' +
            '<span>' + esc(obs.date) + ' · Nodules per plant ' + fmt1(obs.nodules) + ' · Active ' + fmt1(obs.active) + '%</span>' +
            '<span>Estimate: ' + estimateText + '</span>' +
            (obs.note ? '<span class="note">' + esc(obs.note) + '</span>' : '') +
          '</div>' +
          '<button type="button" data-delete-obs="' + esc(obs.id) + '">Delete</button>' +
        '</div>';
      }).join('');
    }

    function renderObsPlotOptions() {
      const select = els.obsPlot;
      if (!select) return;
      const current = select.value;
      const options = ['<option value="">Select a plot</option>'].concat(
        state.plots.map(function (plot) {
          const crop = NLCore.CROPS[plot.crop] || NLCore.CROPS.other;
          return '<option value="' + esc(plot.id) + '">' + esc(plot.name) + ' (' + esc(crop.label) + ')</option>';
        })
      );
      select.innerHTML = options.join('');
      if (current && state.plots.some(function (p) { return p.id === current; })) {
        select.value = current;
      }
    }

    function renderDashboard() {
      var totals = NLCore.dashboardTotals(state);
      if (els.statN) {
        els.statN.textContent = fmt1(totals.lowKg) + '–' + fmt1(totals.highKg);
      }
      if (els.statUrea) {
        els.statUrea.textContent = fmt1(totals.ureaLow) + '–' + fmt1(totals.ureaHigh);
      }
      if (els.statMoney) {
        els.statMoney.textContent = '¥' + fmt1(totals.moneyLow) + '–' + fmt1(totals.moneyHigh);
      }
      if (els.statPlots) {
        var plotCount = state.plots.length;
        var obsCount = state.observations.length;
        els.statPlots.textContent = plotCount + (plotCount === 1 ? ' plot' : ' plots') + ' · ' + obsCount + (obsCount === 1 ? ' observation' : ' observations') + ' · latest observation per plot';
      }
      if (els.ureaPrice && document.activeElement !== els.ureaPrice) {
        els.ureaPrice.value = state.settings.ureaPrice;
      }
      renderRangeBar(totals);
      renderCropChart();
      drawTrendChart();
    }

    function renderRangeBar(totals) {
      var el = document.getElementById('rangeBar');
      if (!el) return;
      var low = Number(totals.lowKg) || 0;
      var high = Number(totals.highKg) || 0;
      var max = high > 0 ? high * 1.25 : 0;
      function pct(value) {
        if (max <= 0) return 0;
        var p = (Number(value) || 0) / max * 100;
        if (p < 0) p = 0;
        if (p > 100) p = 100;
        return p;
      }
      var leftPct = Math.max(0, Math.min(100, pct(low)));
      var rightPct = Math.max(0, Math.min(100, pct(high)));
      var widthPct = Math.max(0, Math.min(100, rightPct - leftPct));
      var mid = (low + high) / 2;
      var maxLabel = max > 0 ? String(Math.round(max)) : '0';
      var html = '<div class="range-track"><div class="range-fill" style="left:' + leftPct.toFixed(1) + '%;width:' + widthPct.toFixed(1) + '%"></div></div>';
      html += '<div class="range-scale"><span>0</span><span class="range-mid" style="left:' + Math.max(9, Math.min(91, (leftPct + rightPct) / 2)).toFixed(1) + '%">' + esc(fmt1(mid) + ' kg N') + '</span><span>' + esc(maxLabel) + '</span></div>';
      el.innerHTML = html;
    }

    function renderCropChart() {
      var container = els.cropChart || els.cropBars || els.barChart;
      if (!container) return;

      var plots = state.plots || [];
      if (!plots.length) {
        container.innerHTML = '<p class="bar-empty">Add a plot and record an observation to see the chart.</p>';
        return;
      }

      var items = [];
      var maxHigh = 0;

      for (var i = 0; i < plots.length; i++) {
        var plot = plots[i];
        var area = Number(plot.area);
        if (!isFinite(area)) area = 0;
        var crop = NLCore.CROPS && NLCore.CROPS[plot.crop];
        var cropLabel = crop ? crop.label : plot.crop;
        var latest = getLatestObservation(plot.id);
        var item = {
          plot: plot,
          areaText: String(area),
          cropLabel: cropLabel || '',
          hasObs: false,
          totalLow: 0,
          totalHigh: 0,
          totalMid: 0
        };
        if (latest) {
          var est = NLCore.estimateObs(plot.crop, latest.nodules, latest.active);
          if (est) {
            var low = Number(est.low);
            var high = Number(est.high);
            var mid = Number(est.mid);
            if (isFinite(low) && isFinite(high) && isFinite(mid)) {
              item.hasObs = true;
              item.totalLow = low * area;
              item.totalHigh = high * area;
              item.totalMid = mid * area;
              if (item.totalHigh > maxHigh) maxHigh = item.totalHigh;
            }
          }
        }
        items.push(item);
      }

      var scaleMax = maxHigh * 1.1;
      if (!(scaleMax > 0)) scaleMax = 1;

      function pct(value) {
        var p = value / scaleMax * 100;
        if (!isFinite(p)) p = 0;
        if (p < 0) p = 0;
        if (p > 100) p = 100;
        return p.toFixed(1);
      }

      items.sort(function (a, b) {
        if (a.hasObs && !b.hasObs) return -1;
        if (!a.hasObs && b.hasObs) return 1;
        if (a.hasObs && b.hasObs) return b.totalMid - a.totalMid;
        return 0;
      });

      var html = '';
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        var name = esc(String(it.plot.name || ''));
        var cropText = esc(String(it.cropLabel || ''));
        var labelHtml = '<div class="bar-label"><span class="bar-name">' + name + '</span><span class="bar-crop">' + cropText + ' · ' + it.areaText + ' ha</span></div>';
        if (it.hasObs) {
          var left = pct(it.totalLow);
          var widthPct = pct(it.totalHigh - it.totalLow);
          var midLeft = pct(it.totalMid);
          html += '<div class="bar-row">' + labelHtml + '<div class="bar-track"><div class="bar-range" style="left:' + left + '%;width:' + widthPct + '%"></div><div class="bar-mid" style="left:' + midLeft + '%"></div></div><div class="bar-value">' + fmt1(it.totalLow) + '–' + fmt1(it.totalHigh) + ' <span class="bar-unit">kg N</span></div></div>';
        } else {
          html += '<div class="bar-row">' + labelHtml + '<div class="bar-track"></div><div class="bar-value bar-none">No observations yet</div></div>';
        }
      }
      container.innerHTML = html;
    }

    function drawTrendChart() {
      var SVG_NS = 'http://www.w3.org/2000/svg';
      var svg = els.trendChart;
      if (!svg) return;
      svg.setAttribute('viewBox', '0 0 680 260');
      var content = svg.querySelector('g[data-chart-content="1"]');
      if (!content) {
        content = document.createElementNS(SVG_NS, 'g');
        content.setAttribute('data-chart-content', '1');
        svg.appendChild(content);
      }
      while (content.firstChild) {
        content.removeChild(content.firstChild);
      }
      function addSvg(tag, attrs) {
        var el = document.createElementNS(SVG_NS, tag);
        if (attrs) {
          for (var k in attrs) {
            if (Object.prototype.hasOwnProperty.call(attrs, k)) {
              el.setAttribute(k, attrs[k]);
            }
          }
        }
        content.appendChild(el);
        return el;
      }
      function parseDate(value) {
        if (typeof value !== 'string') return NaN;
        var m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return NaN;
        var y = Number(m[1]);
        var mo = Number(m[2]);
        var d = Number(m[3]);
        var t = Date.UTC(y, mo - 1, d);
        var dt = new Date(t);
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return NaN;
        return t;
      }
      function mmdd(ts) {
        var d = new Date(ts);
        var mo = d.getUTCMonth() + 1;
        var day = d.getUTCDate();
        return (mo < 10 ? '0' + mo : String(mo)) + '-' + (day < 10 ? '0' + day : String(day));
      }

      var colors = ['#1a7f37', '#b45309', '#2563eb', '#9333ea', '#0f766e', '#be123c'];
      var plots = state.plots || [];
      var observations = state.observations || [];
      var series = [];
      var maxMid = 0;
      var validPointCount = 0;
      var minT = Infinity;
      var maxT = -Infinity;

      for (var i = 0; i < plots.length; i++) {
        var plot = plots[i];
        var points = [];
        for (var j = 0; j < observations.length; j++) {
          var obs = observations[j];
          if (obs.plotId !== plot.id) continue;
          var t = parseDate(obs.date);
          if (!isFinite(t)) continue;
          var est = NLCore.estimateObs(plot.crop, obs.nodules, obs.active);
          var mid = est ? Number(est.mid) : NaN;
          if (!isFinite(mid)) continue;
          points.push({ t: t, mid: mid });
          validPointCount++;
          if (mid > maxMid) maxMid = mid;
          if (t < minT) minT = t;
          if (t > maxT) maxT = t;
        }
        if (points.length) {
          points.sort(function (a, b) { return a.t - b.t; });
          series.push({ plot: plot, color: colors[series.length % colors.length], points: points });
        }
      }

      if (!validPointCount) {
        if (els.chartFallback) {
          els.chartFallback.style.display = '';
          els.chartFallback.textContent = 'Record an observation to see the trend';
        }
        return;
      }
      if (els.chartFallback) {
        els.chartFallback.style.display = 'none';
      }

      var width = 680;
      var height = 260;
      var left = 52;
      var right = 28;
      var bottom = 36;
      var legendItems = [];
      var legendX = left;
      var legendRow = 0;
      for (var s = 0; s < series.length; s++) {
        var name = String(series[s].plot.name || '');
        var itemWidth = 34 + name.length * 7.5;
        if (legendX + itemWidth > width - right && legendX > left) {
          legendRow++;
          legendX = left;
        }
        legendItems.push({ x: legendX, row: legendRow });
        legendX += itemWidth;
      }
      var legendRows = legendRow + 1;
      var top = 16 + legendRows * 22 + 10;
      var plotWidth = width - left - right;
      var plotHeight = height - top - bottom;
      var maxY = Math.max(1, maxMid * 1.15);
      var dateSpan = maxT - minT;

      function xFor(t) {
        if (dateSpan <= 0) return left + plotWidth / 2;
        return left + ((t - minT) / dateSpan) * plotWidth;
      }
      function yFor(v) {
        return top + plotHeight - (v / maxY) * plotHeight;
      }

      for (var g = 0; g < 4; g++) {
        var val = (maxY * g) / 3;
        var gy = yFor(val);
        addSvg('line', { x1: left, y1: gy, x2: left + plotWidth, y2: gy, stroke: '#e3e6e8', 'stroke-width': 1 });
        var gridLabel = addSvg('text', { x: left - 8, y: gy + 4, 'font-size': 14, fill: '#59636e', 'text-anchor': 'end', 'font-family': 'inherit' });
        gridLabel.textContent = fmt1(val);
      }

      for (var li = 0; li < series.length; li++) {
        var item = legendItems[li];
        var lx = item.x;
        var ly = 16 + item.row * 22;
        addSvg('line', { x1: lx, y1: ly, x2: lx + 18, y2: ly, stroke: series[li].color, 'stroke-width': 3, 'stroke-linecap': 'round' });
        var legendText = addSvg('text', { x: lx + 24, y: ly + 5, 'font-size': 14, fill: '#1f2328', 'font-family': 'inherit' });
        legendText.textContent = String(series[li].plot.name || '');
      }

      var labelY = height - 12;
      if (dateSpan <= 0) {
        var centeredLabel = addSvg('text', { x: left + plotWidth / 2, y: labelY, 'font-size': 14, fill: '#59636e', 'text-anchor': 'middle', 'font-family': 'inherit' });
        centeredLabel.textContent = mmdd(minT);
      } else {
        var firstLabel = addSvg('text', { x: left, y: labelY, 'font-size': 14, fill: '#59636e', 'text-anchor': 'start', 'font-family': 'inherit' });
        firstLabel.textContent = mmdd(minT);
        var lastLabel = addSvg('text', { x: left + plotWidth, y: labelY, 'font-size': 14, fill: '#59636e', 'text-anchor': 'end', 'font-family': 'inherit' });
        lastLabel.textContent = mmdd(maxT);
        if (dateSpan > 60 * 24 * 60 * 60 * 1000) {
          var midT = minT + dateSpan / 2;
          var midLabel = addSvg('text', { x: xFor(midT), y: labelY, 'font-size': 14, fill: '#59636e', 'text-anchor': 'middle', 'font-family': 'inherit' });
          midLabel.textContent = mmdd(midT);
        }
      }

      for (var si = 0; si < series.length; si++) {
        var ser = series[si];
        var pts = [];
        for (var pi = 0; pi < ser.points.length; pi++) {
          var p = ser.points[pi];
          p.x = xFor(p.t);
          p.y = yFor(p.mid);
          pts.push(p.x + ',' + p.y);
        }
        if (ser.points.length >= 2) {
          addSvg('polyline', { points: pts.join(' '), fill: 'none', stroke: ser.color, 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
        }
        for (var ci = 0; ci < ser.points.length; ci++) {
          var pt = ser.points[ci];
          addSvg('circle', { cx: pt.x, cy: pt.y, r: 5, fill: '#fff', stroke: ser.color, 'stroke-width': 2.5 });
          var valueLabel = addSvg('text', { x: pt.x, y: pt.y - 10, 'font-size': 14, 'font-weight': 600, fill: ser.color, 'text-anchor': 'middle', 'font-family': 'inherit' });
          valueLabel.textContent = fmt1(pt.mid);
        }
      }
    }

    function renderAdvice() {
      if (!els.adviceList) return;
      if (!state.plots.length) {
        els.adviceList.innerHTML = '<p class="empty">No plots yet. Add a plot and record observations first.</p>';
        return;
      }
      function levelText(level) {
        if (level === 'High') return 'High fixation';
        if (level === 'Moderate') return 'Moderate fixation';
        if (level === 'Low') return 'Low fixation';
        return 'No observations yet';
      }
      function levelClass(level) {
        if (level === 'High') return 'level-high';
        if (level === 'Moderate') return 'level-moderate';
        if (level === 'Low') return 'level-low';
        return 'level-none';
      }
      var html = [];
      for (var i = 0; i < state.plots.length; i++) {
        var plot = state.plots[i];
        var plotName = plot.name || '';
        var cropLabel = (NLCore.CROPS[plot.crop] && NLCore.CROPS[plot.crop].label) || plot.crop || '';
        var latest = getLatestObservation(plot.id);
        var level = null;
        if (latest) {
          var est = NLCore.estimateObs(plot.crop, latest.nodules, latest.active);
          level = NLCore.levelOf(plot.crop, est);
        }
        var badgeText = latest ? levelText(level) : 'No observations yet';
        var badgeClass = latest ? levelClass(level) : 'level-none';
        var items = NLCore.adviceFor(plot, latest);
        if (!Array.isArray(items)) items = [];
        var list = '';
        for (var j = 0; j < items.length; j++) {
          list += '<li>' + esc(items[j]) + '</li>';
        }
        html.push('<article class="advice-card"><div class="advice-card-head"><h3>' + esc(plotName) + '</h3><span class="level-badge ' + badgeClass + '">' + badgeText + '</span><span class="muted">' + esc(cropLabel) + '</span></div><ul>' + list + '</ul></article>');
      }
      els.adviceList.innerHTML = html.join('');
    }

    function renderAll() {
      renderPlots();
      renderObs();
      renderObsPlotOptions();
      renderDashboard();
      renderAdvice();
    }

    if (els.ureaPrice) {
      els.ureaPrice.value = state.settings.ureaPrice;
    }

    if (els.plotForm) {
      els.plotForm.addEventListener('submit', function (event) {
        event.preventDefault();
        const name = els.plotName ? els.plotName.value.trim() : '';
        const area = els.plotArea ? Number(els.plotArea.value) : NaN;
        const crop = els.plotCrop ? els.plotCrop.value : '';
        const sowDate = els.plotSowDate ? els.plotSowDate.value : '';
        if (!name) {
          alert('Enter a plot name');
          return;
        }
        if (!(area > 0)) {
          alert('Area must be greater than 0');
          return;
        }
        if (!NLCore.CROPS[crop]) {
          alert('Select a crop');
          return;
        }
        const id = 'p' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
        state.plots.push({ id: id, name: name, area: area, crop: crop, sowDate: sowDate });
        saveState();
        renderAll();
        els.plotForm.reset();
      });
    }

    if (els.obsForm) {
      els.obsForm.addEventListener('submit', function (event) {
        event.preventDefault();
        const plotId = els.obsPlot ? els.obsPlot.value : '';
        const date = els.obsDate ? els.obsDate.value : '';
        const nodules = els.obsNodules ? Number(els.obsNodules.value) : NaN;
        const active = els.obsActive ? Number(els.obsActive.value) : NaN;
        const note = els.obsNote ? els.obsNote.value.trim() : '';
        if (!plotId) {
          alert('Select a plot');
          return;
        }
        if (!date) {
          alert('Select an observation date');
          return;
        }
        if (!(nodules >= 0)) {
          alert('Nodule count must be 0 or greater');
          return;
        }
        if (!(active >= 0 && active <= 100)) {
          alert('Active nodule share must be between 0 and 100');
          return;
        }
        const id = 'o' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
        const obs = {
          id: id,
          plotId: plotId,
          date: date,
          nodules: nodules,
          active: active,
          note: note
        };
        if (pendingPhoto) {
          obs.photo = pendingPhoto;
        }
        state.observations.push(obs);
        const saved = saveState();
        if (!saved && obs.photo) {
          delete obs.photo;
          saveState();
          alert('Storage is full, so the observation was saved without its photo.');
        }
        renderAll();
        els.obsForm.reset();
        clearPendingPhoto();
      });
    }

    if (els.obsPhoto) {
      els.obsPhoto.addEventListener('change', function () {
        const files = els.obsPhoto.files;
        const file = files && files[0];
        if (!file) return;
        if (!file.type || file.type.indexOf('image/') !== 0) {
          alert('Please choose an image file.');
          clearPendingPhoto();
          return;
        }
        if (typeof FileReader === 'undefined' || typeof Image === 'undefined') {
          alert('Could not read that photo. Please try another image.');
          clearPendingPhoto();
          return;
        }
        const reader = new FileReader();
        reader.onload = function () {
          const image = new Image();
          image.onload = function () {
            try {
              const naturalWidth = image.naturalWidth || image.width;
              const naturalHeight = image.naturalHeight || image.height;
              if (!naturalWidth || !naturalHeight) {
                alert('Could not read that photo. Please try another image.');
                clearPendingPhoto();
                return;
              }
              const scale = Math.min(1, 800 / Math.max(naturalWidth, naturalHeight));
              const width = Math.max(1, Math.round(naturalWidth * scale));
              const height = Math.max(1, Math.round(naturalHeight * scale));
              const canvas = document.createElement('canvas');
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d');
              if (!ctx) {
                alert('Could not read that photo. Please try another image.');
                clearPendingPhoto();
                return;
              }
              ctx.drawImage(image, 0, 0, width, height);
              const dataURL = canvas.toDataURL('image/jpeg', 0.7);
              if (dataURL.length > 900000) {
                alert('That photo is too large to store in this browser. Try a smaller image.');
                clearPendingPhoto();
                return;
              }
              pendingPhoto = dataURL;
              if (els.photoPreviewImg) els.photoPreviewImg.src = dataURL;
              if (els.photoPreview) els.photoPreview.hidden = false;
              if (els.photoName) els.photoName.textContent = file.name;
            } catch (e) {
              alert('Could not read that photo. Please try another image.');
              clearPendingPhoto();
            }
          };
          image.onerror = function () {
            alert('Could not read that photo. Please try another image.');
            clearPendingPhoto();
          };
          image.src = reader.result;
        };
        reader.onerror = function () {
          alert('Could not read that photo. Please try another image.');
          clearPendingPhoto();
        };
        try {
          reader.readAsDataURL(file);
        } catch (e) {
          alert('Could not read that photo. Please try another image.');
          clearPendingPhoto();
        }
      });
    }

    if (els.photoRemove) {
      els.photoRemove.addEventListener('click', clearPendingPhoto);
    }

    if (els.photoOverlay) {
      els.photoOverlay.addEventListener('click', closePhotoOverlay);
    }

    if (els.photoOverlayClose) {
      els.photoOverlayClose.addEventListener('click', closePhotoOverlay);
    }

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' && event.key !== 'Esc') return;
      if (!els.photoOverlay || els.photoOverlay.hidden) return;
      closePhotoOverlay();
    });

    if (els.plotList) {
      els.plotList.addEventListener('click', function (event) {
        const button = event.target.closest ? event.target.closest('button[data-delete-plot]') : null;
        if (!button) return;
        const id = button.getAttribute('data-delete-plot');
        const plot = state.plots.find(function (p) { return p.id === id; });
        if (!plot) return;
        if (!confirm('Delete plot "' + plot.name + '" and its observations?')) return;
        state.plots = state.plots.filter(function (p) { return p.id !== id; });
        state.observations = state.observations.filter(function (o) { return o.plotId !== id; });
        saveState();
        renderAll();
      });
    }

    if (els.obsList) {
      els.obsList.addEventListener('click', function (event) {
        const thumb = event.target.closest ? event.target.closest('img.obs-thumb[data-photo-obs]') : null;
        if (thumb) {
          openPhotoOverlay(thumb.getAttribute('data-photo-obs'));
          return;
        }
        const button = event.target.closest ? event.target.closest('button[data-delete-obs]') : null;
        if (!button) return;
        const id = button.getAttribute('data-delete-obs');
        if (!confirm('Delete this observation?')) return;
        state.observations = state.observations.filter(function (o) { return o.id !== id; });
        saveState();
        renderAll();
      });

      els.obsList.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar') return;
        const thumb = event.target.closest ? event.target.closest('img.obs-thumb[data-photo-obs]') : null;
        if (!thumb) return;
        event.preventDefault();
        openPhotoOverlay(thumb.getAttribute('data-photo-obs'));
      });
    }

    if (els.ureaPrice) {
      els.ureaPrice.addEventListener('change', function () {
        const value = Number(els.ureaPrice.value);
        if (isFinite(value) && value >= 0) {
          state.settings.ureaPrice = value;
          saveState();
          renderDashboard();
        }
      });
    }

    if (els.loadSample) {
      els.loadSample.addEventListener('click', function () {
        if ((state.plots.length || state.observations.length) &&
            !confirm('Replace your current plots and observations with the sample data?')) return;
        state = NLCore.sampleData();
        clearPendingPhoto();
        closePhotoOverlay();
        saveState();
        renderAll();
      });
    }

    if (els.clearAll) {
      els.clearAll.addEventListener('click', function () {
        if (!confirm('Clear all plots and observations?')) return;
        state = defaultState();
        clearPendingPhoto();
        closePhotoOverlay();
        saveState();
        renderAll();
      });
    }

    renderAll();
  }
}
