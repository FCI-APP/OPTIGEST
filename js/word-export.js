/* ==========================================================================
   OPTIGEST v3.0 — Export Word (.doc) universel pour toutes les feuilles
   Permet de télécharger le contenu structuré de la feuille active au format
   Microsoft Word (.doc) depuis n'importe quel onglet de l'application.
   ========================================================================== */

(function () {
  'use strict';

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function todayYmd() {
    var d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function buildPrescriptionsWordBody() {
    var form = document.getElementById('prs-main-form');
    if (!form) return '';
    var html = '';
    form.querySelectorAll('.prs-section').forEach(function (sec) {
      var titleEl = sec.querySelector('.prs-section__title');
      var title = titleEl ? titleEl.textContent.trim() : 'Section';
      html += '<h2 style="color:#C95306;border-bottom:1px solid #FDBA74;padding-bottom:4px;margin-top:16px;">' + escapeHtml(title) + '</h2>';
      html += '<table border="1" cellspacing="0" cellpadding="6" style="width:100%;border-collapse:collapse;font-size:11pt;margin-bottom:10px;">';
      sec.querySelectorAll('.prs-field').forEach(function (field) {
        var lbl = field.querySelector('label');
        var ctrl = field.querySelector('input, select, textarea');
        if (!lbl || !ctrl) return;
        var val = ctrl.tagName === 'SELECT'
          ? (ctrl.options[ctrl.selectedIndex] ? ctrl.options[ctrl.selectedIndex].text : ctrl.value)
          : ctrl.value;
        html += '<tr><th align="left" style="width:38%;background:#FFF7ED;color:#102A32;">' + escapeHtml(lbl.textContent.trim()) + '</th><td>' + escapeHtml(val || '—') + '</td></tr>';
      });
      sec.querySelectorAll('.prs-checks').forEach(function (grp) {
        var checked = [];
        grp.querySelectorAll('input[type="checkbox"]:checked').forEach(function (cb) {
          checked.push(cb.value);
        });
        var prevLabel = grp.previousElementSibling ? grp.previousElementSibling.textContent.trim() : 'Sélection';
        html += '<tr><th align="left" style="width:38%;background:#FFF7ED;color:#102A32;">' + escapeHtml(prevLabel) + '</th><td>' + escapeHtml(checked.length ? checked.join(', ') : 'Aucune') + '</td></tr>';
      });
      html += '</table>';
    });
    return html;
  }

  function buildGenericSheetWordBody(mainEl) {
    var clone = mainEl.cloneNode(true);
    clone.querySelectorAll('button, .modal-backdrop, .prs-top-zones, .clients-toolbar, .table-toolbar, .stock-stepper__btn, script, svg').forEach(function (el) {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });
    clone.querySelectorAll('table').forEach(function (tbl) {
      tbl.setAttribute('border', '1');
      tbl.setAttribute('cellspacing', '0');
      tbl.setAttribute('cellpadding', '6');
      tbl.style.width = '100%';
      tbl.style.borderCollapse = 'collapse';
      tbl.style.marginBottom = '14px';
    });
    return clone.innerHTML;
  }

  function downloadActiveSheetWord(state, onNotify) {
    var mainEl = document.getElementById('main-content');
    if (!mainEl) return;

    var data = window.OPTIGEST_DATA || {};
    var mod = (data.MODULES || []).find(function (m) {
      return m.id === (state && state.activeModuleId);
    });
    var sheetTitle = mod ? mod.label : 'OPTIGEST';
    var stores = (state && state.stores) || data.STORES || [];
    var activeStore = stores.find(function (s) {
      return s.id === (state && state.storeId);
    });
    var storeName = activeStore ? activeStore.name : 'OPTIGEST';

    var bodyHtml =
      state && state.activeModuleId === 'prescriptions'
        ? buildPrescriptionsWordBody()
        : buildGenericSheetWordBody(mainEl);

    var docHtml =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" ' +
      'xmlns:w="urn:schemas-microsoft-com:office:word" ' +
      'xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8"><title>' +
      escapeHtml(sheetTitle) +
      '</title>' +
      '<style>' +
      'body{font-family:Calibri,Arial,sans-serif;color:#102A32;font-size:11pt;}' +
      'h1{color:#0F5C6E;font-size:18pt;margin-bottom:4px;}' +
      'h2{color:#C95306;font-size:13pt;margin-top:14px;}' +
      'th{background:#0F5C6E;color:#FFFFFF;text-align:left;}' +
      'td,th{border:1px solid #CBD5E1;padding:6px;font-size:10pt;}' +
      '</style></head><body>' +
      '<p style="color:#64748B;font-size:9.5pt;margin:0 0 8px;">OPTIGEST — ' +
      escapeHtml(storeName) +
      ' · Exporté le ' +
      escapeHtml(todayYmd()) +
      '</p>' +
      bodyHtml +
      '</body></html>';

    var blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var safeTitle = sheetTitle.replace(/[^a-zA-Z0-9_-]+/g, '_');
    var filename = 'OPTIGEST_' + safeTitle + '_' + todayYmd() + '.doc';

    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);

    if (onNotify) {
      onNotify('Document Word téléchargé : ' + filename);
    }
  }

  window.OPTIGEST_WORD = {
    downloadActiveSheetWord: downloadActiveSheetWord
  };
})();
