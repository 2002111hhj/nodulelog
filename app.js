'use strict';

const NLCore = (function () {
  const CROPS = {
    soybean: { label: '大豆', low: 100, high: 200 },
    peanut: { label: '花生', low: 50, high: 120 },
    milkvetch: { label: '紫云英', low: 50, high: 70 },
    alfalfa: { label: '苜蓿', low: 150, high: 250 },
    other: { label: '其他豆科', low: 40, high: 100 }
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
    if (!est || !potentialMid) return '低';
    const mid = Number(est.mid) || 0;
    const ratio = mid / potentialMid;
    if (ratio >= 0.75) return '高';
    if (ratio >= 0.4) return '中';
    return '低';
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
      items.push('初花期挖取代表性植株，统计每株根瘤数。');
      items.push('剖开根瘤记录粉红色（活跃）根瘤比例，并及时录入观测。');
      return items;
    }

    const nodules = latestObs.nodules != null ? latestObs.nodules : latestObs.nodulesPerPlant;
    const active = latestObs.active != null ? latestObs.active : latestObs.activePct;
    const est = estimateObs(cropKey, nodules, active);
    const level = levelOf(cropKey, est);

    if (level === '低') {
      items.push('固氮偏低：检查土壤酸性、磷/钼缺乏、干旱或积水，并确认播种时是否使用根瘤菌剂；下季建议根瘤菌剂拌种并做土壤 pH 检测。');
    }

    if (cropKey === 'soybean' || cropKey === 'peanut') {
      if (level === '高') {
        items.push('固氮量高：下茬建议安排玉米/小麦等需氮禾本科作物利用残效氮，并将根茬/秸秆还田。');
        if (cropKey === 'peanut') {
          items.push('花生忌连作，必须与禾本科等非豆科作物轮作。');
        }
      } else if (level === '中') {
        items.push('保持根瘤菌接种和磷/钼营养；下茬禾本科可适当减少基肥氮，并看苗追肥。');
      }
    } else if (cropKey === 'milkvetch') {
      items.push('紫云英在盛花期翻压绿肥效果最好；留种田不要翻压。');
      items.push('后茬水稻可按固氮估算适当减少氮肥用量。');
    } else if (cropKey === 'alfalfa') {
      items.push('苜蓿为多年生，不必急于轮作；每次刈割后补施磷钾肥。');
      items.push('固氮高峰通常在第 2–3 年，继续做好根瘤观测。');
    } else {
      if (level === '高') {
        items.push('固氮量较高：下茬可安排需氮作物，并将根茬还田。');
      } else if (level === '中') {
        items.push('保持根瘤菌接种和磷/钼营养，下茬可适当减少基肥氮。');
      }
    }

    if (items.length < 2) {
      items.push('继续定期观测根瘤数与粉红比例，结合土壤墒情和养分状况调整管理。');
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
        { id: 'pA', name: '东坡大豆田', crop: 'soybean', area: 0.8, sowDate: '2026-04-20' },
        { id: 'pB', name: '河边紫云英', crop: 'milkvetch', area: 0.5, sowDate: '2025-10-15' }
      ],
      observations: [
        { id: 'o1', plotId: 'pA', date: '2026-06-10', nodules: 18, active: 55, note: '初花期根瘤偏少，部分发白。' },
        { id: 'o2', plotId: 'pA', date: '2026-07-15', nodules: 34, active: 72, note: '根瘤增多，粉红比例上升。' },
        { id: 'o3', plotId: 'pA', date: '2026-08-20', nodules: 42, active: 80, note: '盛花期根瘤饱满，固氮活跃。' },
        { id: 'o4', plotId: 'pB', date: '2026-02-20', nodules: 26, active: 65, note: '越冬后恢复生长，根瘤中等。' },
        { id: 'o5', plotId: 'pB', date: '2026-03-25', nodules: 38, active: 78, note: '盛花期根瘤大而粉红，准备翻压。' }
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
    const STORAGE_KEY = 'nodulelog.v1';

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
        if (!raw) return defaultState();
        return normalizeState(JSON.parse(raw));
      } catch (e) {
        return defaultState();
      }
    }

    function saveState() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e) {
        // ignore storage failures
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
      obsList: document.getElementById('obsList'),
      adviceList: document.getElementById('adviceList'),
      loadSample: document.getElementById('loadSample'),
      clearAll: document.getElementById('clearAll')
    };

    function renderPlots() {
      const list = els.plotList;
      if (!list) return;
      if (!state.plots.length) {
        list.innerHTML = '<p class="empty">暂无地块，请先添加地块。</p>';
        return;
      }
      list.innerHTML = state.plots.map(function (plot) {
        const crop = NLCore.CROPS[plot.crop] || NLCore.CROPS.other;
        const latest = getLatestObservation(plot.id);
        let estimateText = '暂无观测';
        if (latest) {
          const est = NLCore.estimateObs(plot.crop, latest.nodules, latest.active);
          estimateText = fmt1(est.low) + '–' + fmt1(est.high) + ' kg N/ha';
        }
        return '<div class="item">' +
          '<div class="item-main">' +
            '<strong>' + esc(plot.name) + '</strong>' +
            '<span>' + esc(crop.label) + ' · ' + fmt1(plot.area) + ' ha · 播期 ' + esc(plot.sowDate || '—') + '</span>' +
            '<span>最新估算：' + estimateText + '</span>' +
          '</div>' +
          '<button type="button" data-delete-plot="' + esc(plot.id) + '">删除</button>' +
        '</div>';
      }).join('');
    }

    function renderObs() {
      const list = els.obsList;
      if (!list) return;
      if (!state.observations.length) {
        list.innerHTML = '<p class="empty">暂无观测记录。</p>';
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
        const plotName = plot ? plot.name : '（地块已删除）';
        let estimateText = '—';
        if (plot) {
          const est = NLCore.estimateObs(plot.crop, obs.nodules, obs.active);
          estimateText = fmt1(est.low) + '–' + fmt1(est.high) + ' kg N/ha';
        }
        return '<div class="item">' +
          '<div class="item-main">' +
            '<strong>' + esc(plotName) + '</strong>' +
            '<span>' + esc(obs.date) + ' · 根瘤 ' + fmt1(obs.nodules) + ' 个/株 · 活跃 ' + fmt1(obs.active) + '%</span>' +
            '<span>估算：' + estimateText + '</span>' +
            (obs.note ? '<span class="note">' + esc(obs.note) + '</span>' : '') +
          '</div>' +
          '<button type="button" data-delete-obs="' + esc(obs.id) + '">删除</button>' +
        '</div>';
      }).join('');
    }

    function renderObsPlotOptions() {
      const select = els.obsPlot;
      if (!select) return;
      const current = select.value;
      const options = ['<option value="">请选择地块</option>'].concat(
        state.plots.map(function (plot) {
          const crop = NLCore.CROPS[plot.crop] || NLCore.CROPS.other;
          return '<option value="' + esc(plot.id) + '">' + esc(plot.name) + '（' + esc(crop.label) + '）</option>';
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
      if (els.statMoney) els.statMoney.textContent = '¥' + fmt1(totals.moneyLow) + '–¥' + fmt1(totals.moneyHigh);
      if (els.statPlots) els.statPlots.textContent = state.plots.length + ' 地块 · ' + state.observations.length + ' 条观测';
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
        showFallback('至少需要 2 条观测才能显示趋势');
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
        container.innerHTML = '<p class="empty">暂无地块，先添加地块并记录观测。</p>';
        return;
      }
      container.innerHTML = state.plots.map(function (plot) {
        const crop = NLCore.CROPS[plot.crop] || NLCore.CROPS.other;
        const latest = getLatestObservation(plot.id);
        const advice = NLCore.adviceFor(plot, latest);
        let levelText = '暂无观测';
        if (latest) {
          const est = NLCore.estimateObs(plot.crop, latest.nodules, latest.active);
          levelText = '固氮水平 ' + NLCore.levelOf(plot.crop, est);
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
          alert('请填写地块名称');
          return;
        }
        if (!(area > 0)) {
          alert('面积必须大于 0');
          return;
        }
        if (!NLCore.CROPS[crop]) {
          alert('请选择作物');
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
          alert('请选择地块');
          return;
        }
        if (!date) {
          alert('请选择观测日期');
          return;
        }
        if (!(nodules >= 0)) {
          alert('根瘤数必须大于等于 0');
          return;
        }
        if (!(active >= 0 && active <= 100)) {
          alert('活跃根瘤比例必须在 0 到 100 之间');
          return;
        }
        const id = 'o' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
        state.observations.push({
          id: id,
          plotId: plotId,
          date: date,
          nodules: nodules,
          active: active,
          note: note
        });
        saveState();
        renderAll();
        els.obsForm.reset();
      });
    }

    if (els.plotList) {
      els.plotList.addEventListener('click', function (event) {
        const button = event.target.closest ? event.target.closest('button[data-delete-plot]') : null;
        if (!button) return;
        const id = button.getAttribute('data-delete-plot');
        const plot = state.plots.find(function (p) { return p.id === id; });
        if (!plot) return;
        if (!confirm('删除地块“' + plot.name + '”及其观测？')) return;
        state.plots = state.plots.filter(function (p) { return p.id !== id; });
        state.observations = state.observations.filter(function (o) { return o.plotId !== id; });
        saveState();
        renderAll();
      });
    }

    if (els.obsList) {
      els.obsList.addEventListener('click', function (event) {
        const button = event.target.closest ? event.target.closest('button[data-delete-obs]') : null;
        if (!button) return;
        const id = button.getAttribute('data-delete-obs');
        if (!confirm('删除这条观测？')) return;
        state.observations = state.observations.filter(function (o) { return o.id !== id; });
        saveState();
        renderAll();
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
        saveState();
        renderAll();
      });
    }

    if (els.clearAll) {
      els.clearAll.addEventListener('click', function () {
        if (!confirm('确定清空所有地块和观测数据？')) return;
        state = defaultState();
        saveState();
        renderAll();
      });
    }

    renderAll();
  }
}
