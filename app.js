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
      const list = els.plotList;
      if (!list) return;
      if (!state.plots.length) {
        list.innerHTML = '<p class="empty">No plots yet. Add a plot first.</p>';
        return;
      }
      list.innerHTML = state.plots.map(function (plot) {
        const crop = NLCore.CROPS[plot.crop] || NLCore.CROPS.other;
        const latest = getLatestObservation(plot.id);
        let estimateText = 'No observations yet';
        if (latest) {
          const est = NLCore.estimateObs(plot.crop, latest.nodules, latest.active);
          estimateText = fmt1(est.low) + '–' + fmt1(est.high) + ' kg N/ha';
        }
        return '<div class="item">' +
          '<div class="item-main">' +
            '<strong>' + esc(plot.name) + '</strong>' +
            '<span>' + esc(crop.label) + ' · ' + fmt1(plot.area) + ' ha · Sowing date ' + esc(plot.sowDate || '—') + '</span>' +
            '<span>Latest estimate: ' + estimateText + '</span>' +
          '</div>' +
          '<button type="button" data-delete-plot="' + esc(plot.id) + '">Delete</button>' +
        '</div>';
      }).join('');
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
      const totals = NLCore.dashboardTotals(state);
      if (els.statN) els.statN.textContent = fmt1(totals.lowKg) + '–' + fmt1(totals.highKg);
      if (els.statUrea) els.statUrea.textContent = fmt1(totals.ureaLow) + '–' + fmt1(totals.ureaHigh);
      if (els.statMoney) els.statMoney.textContent = '¥' + fmt1(totals.moneyLow) + '–' + fmt1(totals.moneyHigh);
      if (els.statPlots) els.statPlots.textContent = state.plots.length + ' plots · ' + state.observations.length + ' observations';
      if (els.ureaPrice && document.activeElement !== els.ureaPrice) {
        els.ureaPrice.value = state.settings.ureaPrice;
      }
      drawTrendChart();
    }

    function drawTrendChart() {
      const svg = els.trendChart;
      if (!svg) return;

      const NS = 'http://www.w3.org/2000/svg';
      let content = svg.querySelector('g[data-chart-content="1"]');
      if (!content) {
        content = document.createElementNS(NS, 'g');
        content.setAttribute('data-chart-content', '1');
        svg.appendChild(content);
      }
      while (content.firstChild) content.removeChild(content.firstChild);

      const fallback = els.chartFallback;
      function showFallback(message) {
        if (fallback) {
          fallback.textContent = message;
          fallback.style.display = '';
        }
      }
      function hideFallback() {
        if (fallback) fallback.style.display = 'none';
      }

      const points = state.observations.map(function (obs) {
        const plot = state.plots.find(function (p) { return p.id === obs.plotId; });
        if (!plot) return null;
        const est = NLCore.estimateObs(plot.crop, obs.nodules, obs.active);
        return {
          date: String(obs.date || ''),
          id: String(obs.id || ''),
          mid: est.mid
        };
      }).filter(Boolean).sort(function (a, b) {
        if (a.date === b.date) return a.id.localeCompare(b.id);
        return a.date.localeCompare(b.date);
      });

      if (points.length < 2) {
        showFallback('At least 2 observations are needed to show a trend');
        return;
      }
      hideFallback();

      let width = 600;
      let height = 220;
      const viewBox = svg.viewBox && svg.viewBox.baseVal;
      if (viewBox && viewBox.width && viewBox.height) {
        width = viewBox.width;
        height = viewBox.height;
      } else {
        svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
      }

      const left = 46;
      const right = 24;
      const top = 20;
      const bottom = 38;
      const plotLeft = left;
      const plotRight = width - right;
      const plotTop = top;
      const plotBottom = height - bottom;

      const maxData = Math.max.apply(null, points.map(function (p) { return p.mid; }));
      const yMax = Math.max(1, maxData * 1.15);

      function xAt(index) {
        return plotLeft + (index / (points.length - 1)) * (plotRight - plotLeft);
      }
      function yAt(value) {
        return plotBottom - (value / yMax) * (plotBottom - plotTop);
      }

      function addSvg(tag, attrs, textContent) {
        const node = document.createElementNS(NS, tag);
        if (attrs) {
          Object.keys(attrs).forEach(function (key) {
            node.setAttribute(key, attrs[key]);
          });
        }
        if (textContent != null) node.textContent = textContent;
        content.appendChild(node);
        return node;
      }

      addSvg('line', { x1: plotLeft, y1: plotTop, x2: plotLeft, y2: plotBottom, stroke: '#b8c9b8', 'stroke-width': '1' });
      addSvg('line', { x1: plotLeft, y1: plotBottom, x2: plotRight, y2: plotBottom, stroke: '#b8c9b8', 'stroke-width': '1' });
      addSvg('text', { x: plotLeft, y: plotTop - 6, 'font-size': '10', fill: '#555' }, 'kg N/ha');

      const polylinePoints = points.map(function (point, index) {
        return xAt(index) + ',' + yAt(point.mid);
      }).join(' ');

      addSvg('polyline', {
        points: polylinePoints,
        fill: 'none',
        stroke: '#2f7d32',
        'stroke-width': '2.5',
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round'
      });

      points.forEach(function (point, index) {
        const x = xAt(index);
        const y = yAt(point.mid);
        addSvg('circle', {
          cx: x,
          cy: y,
          r: '4',
          fill: '#2f7d32',
          stroke: '#ffffff',
          'stroke-width': '1.5'
        });
        addSvg('text', {
          x: x,
          y: y - 8,
          'text-anchor': 'middle',
          'font-size': '9',
          fill: '#1b5e20'
        }, fmt1(point.mid));
        addSvg('text', {
          x: x,
          y: plotBottom + 18,
          'text-anchor': 'middle',
          'font-size': '10',
          fill: '#555'
        }, point.date.length >= 10 ? point.date.slice(5) : point.date);
      });
    }

    function renderAdvice() {
      const container = els.adviceList;
      if (!container) return;
      if (!state.plots.length) {
        container.innerHTML = '<p class="empty">No plots yet. Add a plot and record observations first.</p>';
        return;
      }
      container.innerHTML = state.plots.map(function (plot) {
        const crop = NLCore.CROPS[plot.crop] || NLCore.CROPS.other;
        const latest = getLatestObservation(plot.id);
        const advice = NLCore.adviceFor(plot, latest);
        let levelText = 'No observations yet';
        if (latest) {
          const est = NLCore.estimateObs(plot.crop, latest.nodules, latest.active);
          levelText = 'Fixation level ' + NLCore.levelOf(plot.crop, est);
        }
        return '<div class="advice-card">' +
          '<h3>' + esc(plot.name) + ' <small>' + esc(crop.label) + ' · ' + levelText + '</small></h3>' +
          '<ul>' + advice.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') + '</ul>' +
        '</div>';
      }).join('');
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
