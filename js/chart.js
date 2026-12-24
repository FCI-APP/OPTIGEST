/* ==========================================================================
   OPTIGEST v3.0 — Phase 1
   Graphique SVG interactif d'évolution des ventes en MAD (sans dépendance externe)
   ========================================================================== */

(function () {
  'use strict';

  function renderSalesChart(container, labels, values, storeName) {
    if (!container || !labels || !values || values.length === 0) {
      return;
    }

    var formatMad = window.OPTIGEST_DATA.formatMad;
    var svgWidth = 820;
    var svgHeight = 250;
    var padTop = 22;
    var padRight = 24;
    var padBottom = 38;
    var padLeft = 64;

    var plotW = svgWidth - padLeft - padRight;
    var plotH = svgHeight - padTop - padBottom;

    var maxVal = Math.max.apply(null, values);
    var niceMax = Math.ceil((maxVal * 1.15) / 2500) * 2500;
    if (niceMax < 5000) {
      niceMax = 5000;
    }

    var stepX = values.length > 1 ? plotW / (values.length - 1) : plotW;
    var points = values.map(function (val, index) {
      var x = padLeft + index * stepX;
      var y = padTop + plotH - (val / niceMax) * plotH;
      return { x: x, y: y, value: val, label: labels[index] };
    });

    var linePath = points
      .map(function (pt, idx) {
        return (idx === 0 ? 'M ' : 'L ') + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1);
      })
      .join(' ');

    var areaPath =
      linePath +
      ' L ' +
      points[points.length - 1].x.toFixed(1) +
      ' ' +
      (padTop + plotH).toFixed(1) +
      ' L ' +
      points[0].x.toFixed(1) +
      ' ' +
      (padTop + plotH).toFixed(1) +
      ' Z';

    var gridLinesHtml = '';
    var ySteps = 4;
    for (var i = 0; i <= ySteps; i++) {
      var ratio = i / ySteps;
      var yPos = padTop + plotH - ratio * plotH;
      var tickVal = Math.round(niceMax * ratio);
      var tickLabel = tickVal === 0 ? '0' : (tickVal / 1000).toFixed(tickVal % 1000 === 0 ? 0 : 1).replace('.', ',') + 'k';

      gridLinesHtml +=
        '<line x1="' +
        padLeft +
        '" y1="' +
        yPos.toFixed(1) +
        '" x2="' +
        (svgWidth - padRight) +
        '" y2="' +
        yPos.toFixed(1) +
        '" stroke="#DCE6E9" stroke-dasharray="' +
        (i === 0 ? '0' : '4 4') +
        '" stroke-width="1"/>' +
        '<text x="' +
        (padLeft - 10) +
        '" y="' +
        (yPos + 4).toFixed(1) +
        '" text-anchor="end" fill="#6C858D" font-size="11.5" font-weight="500">' +
        tickLabel +
        '</text>';
    }

    var xLabelsHtml = points
      .map(function (pt, idx) {
        var skip = values.length > 10 && idx % 2 === 1 && idx !== values.length - 1;
        if (skip) {
          return '';
        }
        return (
          '<text x="' +
          pt.x.toFixed(1) +
          '" y="' +
          (svgHeight - 12) +
          '" text-anchor="middle" fill="#6C858D" font-size="11.5" font-weight="500">' +
          pt.label +
          '</text>'
        );
      })
      .join('');

    var nodesHtml = points
      .map(function (pt, idx) {
        var isLast = idx === points.length - 1;
        return (
          '<g class="chart-point" data-index="' +
          idx +
          '" tabindex="0" role="button" aria-label="Ventes du ' +
          pt.label +
          ' : ' +
          formatMad(pt.value) +
          '" style="cursor:pointer;">' +
          '<circle cx="' +
          pt.x.toFixed(1) +
          '" cy="' +
          pt.y.toFixed(1) +
          '" r="14" fill="transparent"/>' +
          '<circle class="chart-point__dot" cx="' +
          pt.x.toFixed(1) +
          '" cy="' +
          pt.y.toFixed(1) +
          '" r="' +
          (isLast ? '5.5' : '4.2') +
          '" fill="' +
          (isLast ? '#D9822B' : '#FFFFFF') +
          '" stroke="' +
          (isLast ? '#FFFFFF' : '#0F5C6E') +
          '" stroke-width="2.5"/>' +
          '</g>'
        );
      })
      .join('');

    var gradientId = 'optigest-sales-grad-' + Date.now();
    var svgMarkup =
      '<svg class="chart-svg" viewBox="0 0 ' +
      svgWidth +
      ' ' +
      svgHeight +
      '" role="img" aria-label="Graphique d’évolution des ventes en MAD pour ' +
      storeName +
      '">' +
      '<defs>' +
      '<linearGradient id="' +
      gradientId +
      '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#0F5C6E" stop-opacity="0.22"/>' +
      '<stop offset="100%" stop-color="#0F5C6E" stop-opacity="0.01"/>' +
      '</linearGradient>' +
      '</defs>' +
      gridLinesHtml +
      '<path d="' +
      areaPath +
      '" fill="url(#' +
      gradientId +
      ')"/>' +
      '<path d="' +
      linePath +
      '" fill="none" stroke="#0F5C6E" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"/>' +
      xLabelsHtml +
      nodesHtml +
      '</svg>' +
      '<div class="chart-tooltip tabular-nums" id="sales-chart-tooltip" aria-live="polite"></div>';

    container.innerHTML = svgMarkup;

    var tooltip = container.querySelector('#sales-chart-tooltip');
    var pointGroups = container.querySelectorAll('.chart-point');

    function showPoint(idx) {
      var pt = points[idx];
      if (!pt || !tooltip) {
        return;
      }
      tooltip.innerHTML =
        '<strong>' +
        pt.label +
        '/2026</strong> · ' +
        formatMad(pt.value) +
        ' <span style="opacity:0.75;">(' +
        storeName +
        ')</span>';
      tooltip.classList.add('is-visible');
    }

    function hidePoint() {
      if (tooltip) {
        tooltip.classList.remove('is-visible');
      }
    }

    pointGroups.forEach(function (group) {
      var idx = Number(group.getAttribute('data-index'));
      group.addEventListener('mouseenter', function () {
        showPoint(idx);
      });
      group.addEventListener('focus', function () {
        showPoint(idx);
      });
      group.addEventListener('mouseleave', hidePoint);
      group.addEventListener('blur', hidePoint);
    });
  }

  window.OPTIGEST_CHART = {
    renderSalesChart: renderSalesChart
  };
})();
