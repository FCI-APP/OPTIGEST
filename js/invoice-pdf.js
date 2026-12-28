/* ==========================================================================
   OPTIGEST v3.0 — Générateur de Facture PDF (Téléchargement & Impression)
   Inclut toutes les mentions obligatoires d'une facture commerciale :
   - Identité & identifiants légaux du magasin (ICE, IF, RC, Patente)
   - N° de facture unique, date d'émission, date de commande/livraison
   - Coordonnées complètes du client & mutuelle/assurance
   - Détail des lignes (Monture, Verre OD, Verre OG) : Qté, PU, Total TTC
   - Total Brut, Remise, Total HT, TVA (20 %), Total TTC
   - Montant arrêté en toutes lettres (Dirhams)
   - Prise en charge mutuelle, Reste à charge, Avance versée, Solde à payer
   - Signature client ("Bon pour accord") & Cachet opticien
   ========================================================================== */

(function () {
  'use strict';

  function toNum(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
    return isNaN(n) ? 0 : n;
  }

  function fmtMoney(v) {
    return toNum(v).toFixed(2) + ' MAD';
  }

  function fmtDateFr(ymd) {
    if (!ymd || ymd.length < 10) {
      return ymd || '—';
    }
    return ymd.slice(8, 10) + '/' + ymd.slice(5, 7) + '/' + ymd.slice(0, 4);
  }

  function todayYmd() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Conversion simple d'un montant en toutes lettres (français, Dirhams)
  function intToFrench(n) {
    if (n === 0) return 'zéro';
    var units = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
    var tens = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

    function underHundred(num) {
      if (num < 20) return units[num];
      var t = Math.floor(num / 10);
      var u = num % 10;
      if (t === 7 || t === 9) {
        return tens[t] + (u === 1 && t === 7 ? '-et-' : '-') + units[10 + u];
      }
      if (u === 0) return tens[t] + (t === 8 ? 's' : '');
      if (u === 1 && t !== 8) return tens[t] + '-et-un';
      return tens[t] + '-' + units[u];
    }

    function underThousand(num) {
      var h = Math.floor(num / 100);
      var r = num % 100;
      var res = '';
      if (h > 0) {
        res += (h === 1 ? 'cent' : units[h] + ' cent' + (r === 0 ? 's' : ''));
        if (r > 0) res += ' ';
      }
      if (r > 0) res += underHundred(r);
      return res;
    }

    var millions = Math.floor(n / 1000000);
    var thousands = Math.floor((n % 1000000) / 1000);
    var rest = n % 1000;
    var parts = [];
    if (millions > 0) {
      parts.push((millions === 1 ? 'un million' : underThousand(millions) + ' millions'));
    }
    if (thousands > 0) {
      parts.push(thousands === 1 ? 'mille' : underThousand(thousands) + ' mille');
    }
    if (rest > 0) {
      parts.push(underThousand(rest));
    }
    return parts.join(' ').trim();
  }

  function amountInWords(amount) {
    var fixed = Math.max(0, toNum(amount)).toFixed(2);
    var parts = fixed.split('.');
    var dirhams = parseInt(parts[0], 10) || 0;
    var centimes = parseInt(parts[1], 10) || 0;
    var text = intToFrench(dirhams) + (dirhams > 1 ? ' dirhams' : ' dirham');
    if (centimes > 0) {
      text += ' et ' + intToFrench(centimes) + (centimes > 1 ? ' centimes' : ' centime');
    }
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function getStoreLegalInfo(state) {
    var data = window.OPTIGEST_DATA || {};
    var stores = (state && state.stores) || data.STORES || [];
    var active = stores.find(function (s) {
      return s.id === (state && state.storeId);
    }) || stores[0] || { id: 'MAG-A', name: 'OPTIGEST Optique — Magasin A' };

    return {
      companyName: 'OPTIGEST OPTIQUE SARL',
      storeName: active.name || 'Magasin A',
      storeCode: active.id || 'MAG-A',
      address: active.id === 'MAG-B' ? '45, Avenue Hassan II, Rabat' : '128, Boulevard Mohammed V, Casablanca',
      phone: active.id === 'MAG-B' ? '+212 5 37 20 45 10' : '+212 5 22 48 90 12',
      email: 'contact@optigest.ma',
      ice: '002845912000048',
      ifiscal: '45891234',
      rc: 'RC 412890 Casablanca',
      patente: '34789012'
    };
  }

  function buildInvoiceModel(state, invoiceType) {
    var pages = window.OPTIGEST_PAGES || {};
    var source = typeof pages.getPrescriptionsInvoiceData === 'function'
      ? pages.getPrescriptionsInvoiceData()
      : null;

    var form = (source && source.form) || {};
    var clientName = ((form.first_name || '') + ' ' + (form.last_name || '')).trim();

    if (!clientName) {
      return null;
    }

    var fin = (source && source.financials) || {
      totalTtc: 0,
      clientRemaining: 0,
      balanceDue: 0
    };

    var isProvisoire = invoiceType === 'provisoire';
    var invoiceTypeTitle = isProvisoire ? 'FACTURE PROVISOIRE' : 'FACTURE';
    var invoiceTypeLabel = isProvisoire ? 'Facture provisoire' : '';

    var store = getStoreLegalInfo(state);
    var issueDate = form.visit_date || form.order_date || todayYmd();
    var prefix = isProvisoire ? 'FP-' : 'FAC-';
    var invoiceNumber = prefix + issueDate.replace(/-/g, '') + '-' + String(Date.now()).slice(-4);

    var priceFrame = Math.max(0, toNum(form.price_frame));
    var priceOd = Math.max(0, toNum(form.price_lens_od));
    var priceOg = Math.max(0, toNum(form.price_lens_og));
    var grossTotal = priceFrame + priceOd + priceOg;
    var discVal = Math.max(0, toNum(form.discount_value));
    var discMad = form.discount_type === '%' ? grossTotal * (Math.min(discVal, 100) / 100) : discVal;

    var totalTtc = fin.totalTtc;
    var totalHt = totalTtc / 1.2;
    var tvaAmount = totalTtc - totalHt;
    var coverage = Math.max(0, toNum(form.insurance_coverage));
    var clientRemaining = fin.clientRemaining;
    var advance = Math.max(0, toNum(form.advance_paid));
    var balanceDue = fin.balanceDue;

    var frameDescParts = [
      form.frame_brand || '',
      form.frame_model_ref || '',
      form.frame_color_code || '',
      form.frame_material || '',
      form.frame_mount_type || ''
    ].filter(Boolean);

    var odSpec = [
      form.lens_type || '',
      form.lens_material || '',
      form.lens_brand || '',
      form.lens_range === 'Autre' ? form.lens_range_other : form.lens_range
    ].filter(Boolean).join(' · ');

    var odCorr = (form.od_sphere || form.od_cylinder || form.od_axis || form.od_addition)
      ? 'Sph ' + (form.od_sphere || '0.00') + ' / Cyl ' + (form.od_cylinder || '0.00') + ' / Axe ' + (form.od_axis || '—') + (form.od_addition ? ' / Add ' + form.od_addition : '')
      : '';

    var ogCorr = (form.og_sphere || form.og_cylinder || form.og_axis || form.og_addition)
      ? 'Sph ' + (form.og_sphere || '0.00') + ' / Cyl ' + (form.og_cylinder || '0.00') + ' / Axe ' + (form.og_axis || '—') + (form.og_addition ? ' / Add ' + form.og_addition : '')
      : '';

    var lines = [];
    if (priceFrame > 0 || frameDescParts.length > 0) {
      lines.push({
        designation: 'Monture optique' + (frameDescParts.length ? ' — ' + frameDescParts.join(' · ') : ''),
        qty: 1,
        unitPriceTtc: priceFrame,
        totalTtc: priceFrame
      });
    }
    if (priceOd > 0 || odSpec || odCorr) {
      lines.push({
        designation: 'Verre Œil Droit (OD)' + (odSpec ? ' — ' + odSpec : '') + (odCorr ? ' (' + odCorr + ')' : ''),
        qty: 1,
        unitPriceTtc: priceOd,
        totalTtc: priceOd
      });
    }
    if (priceOg > 0 || odSpec || ogCorr) {
      lines.push({
        designation: 'Verre Œil Gauche (OG)' + (odSpec ? ' — ' + odSpec : '') + (ogCorr ? ' (' + ogCorr + ')' : ''),
        qty: 1,
        unitPriceTtc: priceOg,
        totalTtc: priceOg
      });
    }
    if (lines.length === 0) {
      lines.push({
        designation: 'Équipement optique sur mesure (selon fiche prescription)',
        qty: 1,
        unitPriceTtc: totalTtc,
        totalTtc: totalTtc
      });
    }

    var insuranceLabel = form.insurance === 'Autre'
      ? (form.insurance_other || 'Autre')
      : (form.insurance || 'Aucune');

    return {
      invoiceType: isProvisoire ? 'provisoire' : 'definitive',
      invoiceTypeTitle: invoiceTypeTitle,
      invoiceTypeLabel: invoiceTypeLabel,
      invoiceNumber: invoiceNumber,
      issueDate: issueDate,
      orderDate: form.order_date || '',
      estimatedDeliveryDate: form.estimated_delivery_date || '',
      orderStatus: form.order_status || 'En attente',
      store: store,
      client: {
        name: clientName,
        address: form.address || '—',
        phone: form.phone || '—',
        email: form.email || '—',
        insurance: insuranceLabel
      },
      lines: lines,
      grossTotal: grossTotal,
      discountLabel: discVal > 0
        ? (form.discount_type === '%' ? discVal + ' % (' + fmtMoney(discMad) + ')' : fmtMoney(discMad))
        : '0.00 MAD',
      discountMad: discMad,
      totalHt: totalHt,
      tvaAmount: tvaAmount,
      totalTtc: totalTtc,
      amountWords: amountInWords(totalTtc),
      insuranceCoverage: coverage,
      clientRemaining: clientRemaining,
      advancePaid: advance,
      balanceDue: balanceDue,
      signatureData: form.signature_data || '',
      signatureAgreed: Boolean(form.signature_agreed)
    };
  }

  function buildPrintableHtml(inv) {
    var rowsHtml = inv.lines
      .map(function (line) {
        var puHt = line.unitPriceTtc / 1.2;
        return (
          '<tr>' +
          '<td>' + escapeHtml(line.designation) + '</td>' +
          '<td class="num">' + line.qty + '</td>' +
          '<td class="num">' + puHt.toFixed(2) + ' MAD</td>' +
          '<td class="num">20 %</td>' +
          '<td class="num"><strong>' + line.totalTtc.toFixed(2) + ' MAD</strong></td>' +
          '</tr>'
        );
      })
      .join('');

    var sigImgHtml = inv.signatureData
      ? '<img src="' + inv.signatureData + '" alt="Signature client" style="max-width:220px;max-height:70px;display:block;margin-top:6px;">'
      : '<div style="height:54px;border-bottom:1px dashed #94A3B8;margin-top:10px;"></div>';

    return (
      '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">' +
      '<title>Facture ' + escapeHtml(inv.invoiceNumber) + '</title>' +
      '<style>' +
      '*{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#102A32;margin:0;padding:24px;font-size:12px;line-height:1.45}' +
      '.inv-header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #FC7519;padding-bottom:14px;margin-bottom:18px}' +
      '.inv-brand h1{margin:0 0 4px;font-size:20px;color:#0F5C6E} .inv-brand p{margin:2px 0;color:#475569;font-size:11.5px}' +
      '.inv-meta{text-align:right} .inv-meta .inv-title{font-size:22px;font-weight:700;color:#FC7519;margin:0 0 6px}' +
      '.inv-meta p{margin:2px 0}' +
      '.inv-parties{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:18px}' +
      '.inv-box{border:1px solid #CBD5E1;border-radius:8px;padding:12px;background:#F8FAFC}' +
      '.inv-box h2{margin:0 0 6px;font-size:12px;text-transform:uppercase;color:#C95306;letter-spacing:.04em}' +
      '.inv-box p{margin:3px 0}' +
      'table{width:100%;border-collapse:collapse;margin-bottom:16px}' +
      'th{background:#0F5C6E;color:#fff;text-align:left;padding:8px 10px;font-size:11.5px}' +
      'td{padding:8px 10px;border-bottom:1px solid #E2E8F0;vertical-align:top}' +
      '.num{text-align:right;white-space:nowrap}' +
      '.inv-summary-wrap{display:grid;grid-template-columns:1.2fr 1fr;gap:18px;align-items:start;margin-bottom:18px}' +
      '.inv-words{background:#FFF7ED;border:1px solid #FDBA74;border-radius:8px;padding:12px}' +
      '.inv-totals{border:1px solid #CBD5E1;border-radius:8px;overflow:hidden}' +
      '.inv-total-row{display:flex;justify-content:space-between;padding:7px 12px;border-bottom:1px solid #E2E8F0}' +
      '.inv-total-row.is-main{background:#0F5C6E;color:#fff;font-weight:700;font-size:13.5px}' +
      '.inv-total-row.is-balance{background:#FFF1E6;color:#C95306;font-weight:700}' +
      '.inv-sigs{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:14px}' +
      '.inv-sig-box{border:1px solid #CBD5E1;border-radius:8px;padding:12px;min-height:100px}' +
      '.inv-footer{margin-top:20px;padding-top:10px;border-top:1px solid #CBD5E1;text-align:center;font-size:10.5px;color:#64748B}' +
      '@media print{body{padding:10mm}}' +
      '</style></head><body>' +
      '<div class="inv-header">' +
      '<div class="inv-brand">' +
      '<h1>' + escapeHtml(inv.store.companyName) + '</h1>' +
      '<p><strong>' + escapeHtml(inv.store.storeName) + '</strong></p>' +
      '<p>' + escapeHtml(inv.store.address) + '</p>' +
      '<p>Tél : ' + escapeHtml(inv.store.phone) + ' · Email : ' + escapeHtml(inv.store.email) + '</p>' +
      '</div>' +
      '<div class="inv-meta">' +
      '<div class="inv-title">' + escapeHtml(inv.invoiceTypeTitle) + '</div>' +
      (inv.invoiceTypeLabel ? '<p><strong>Statut facture :</strong> ' + escapeHtml(inv.invoiceTypeLabel) + '</p>' : '') +
      '<p><strong>N° Facture :</strong> ' + escapeHtml(inv.invoiceNumber) + '</p>' +
      '<p><strong>Date d’émission :</strong> ' + escapeHtml(fmtDateFr(inv.issueDate)) + '</p>' +
      (inv.orderDate ? '<p><strong>Date de commande :</strong> ' + escapeHtml(fmtDateFr(inv.orderDate)) + '</p>' : '') +
      (inv.estimatedDeliveryDate ? '<p><strong>Livraison estimée :</strong> ' + escapeHtml(fmtDateFr(inv.estimatedDeliveryDate)) + '</p>' : '') +
      '<p><strong>Statut commande :</strong> ' + escapeHtml(inv.orderStatus) + '</p>' +
      '</div>' +
      '</div>' +
      '<div class="inv-parties">' +
      '<div class="inv-box">' +
      '<h2>Émetteur &amp; Mentions légales</h2>' +
      '<p><strong>ICE :</strong> ' + escapeHtml(inv.store.ice) + '</p>' +
      '<p><strong>Identifiant Fiscal (IF) :</strong> ' + escapeHtml(inv.store.ifiscal) + '</p>' +
      '<p><strong>RC :</strong> ' + escapeHtml(inv.store.rc) + ' · <strong>Patente :</strong> ' + escapeHtml(inv.store.patente) + '</p>' +
      '</div>' +
      '<div class="inv-box">' +
      '<h2>Facturé à (Client)</h2>' +
      '<p><strong>' + escapeHtml(inv.client.name) + '</strong></p>' +
      '<p>Adresse : ' + escapeHtml(inv.client.address) + '</p>' +
      '<p>Tél : ' + escapeHtml(inv.client.phone) + ' · Email : ' + escapeHtml(inv.client.email) + '</p>' +
      '<p>Mutuelle / Assurance : ' + escapeHtml(inv.client.insurance) + '</p>' +
      '</div>' +
      '</div>' +
      '<table><thead><tr>' +
      '<th>Désignation</th><th class="num">Qté</th><th class="num">P.U. HT</th><th class="num">TVA</th><th class="num">Total TTC</th>' +
      '</tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
      '<div class="inv-summary-wrap">' +
      '<div class="inv-words">' +
      '<p style="margin:0 0 6px;font-weight:700;color:#C95306;">Arrêtée la présente facture à la somme de :</p>' +
      '<p style="margin:0;font-weight:700;">' + escapeHtml(inv.amountWords) + '</p>' +
      '<p style="margin:10px 0 0;font-size:11px;color:#475569;">Devise : Dirham Marocain (MAD) · Facture établie pour équipement optique, sans diagnostic médical.</p>' +
      '</div>' +
      '<div class="inv-totals">' +
      '<div class="inv-total-row"><span>Total Brut TTC</span><span>' + fmtMoney(inv.grossTotal) + '</span></div>' +
      '<div class="inv-total-row"><span>Remise</span><span>' + escapeHtml(inv.discountLabel) + '</span></div>' +
      '<div class="inv-total-row"><span>Total HT</span><span>' + fmtMoney(inv.totalHt) + '</span></div>' +
      '<div class="inv-total-row"><span>TVA (20 %)</span><span>' + fmtMoney(inv.tvaAmount) + '</span></div>' +
      '<div class="inv-total-row is-main"><span>Total TTC</span><span>' + fmtMoney(inv.totalTtc) + '</span></div>' +
      '<div class="inv-total-row"><span>Part prise en charge (Mutuelle)</span><span>' + fmtMoney(inv.insuranceCoverage) + '</span></div>' +
      '<div class="inv-total-row"><span>Reste à charge client</span><span>' + fmtMoney(inv.clientRemaining) + '</span></div>' +
      '<div class="inv-total-row"><span>Avance versée</span><span>' + fmtMoney(inv.advancePaid) + '</span></div>' +
      '<div class="inv-total-row is-balance"><span>Solde restant à payer</span><span>' + fmtMoney(inv.balanceDue) + '</span></div>' +
      '</div>' +
      '</div>' +
      '<div class="inv-sigs">' +
      '<div class="inv-sig-box">' +
      '<strong>Signature du client' + (inv.signatureAgreed ? ' (Bon pour accord)' : '') + ' :</strong>' +
      sigImgHtml +
      '</div>' +
      '<div class="inv-sig-box">' +
      '<strong>Cachet &amp; Signature de l’opticien :</strong>' +
      '<p style="margin:26px 0 0;font-size:11px;color:#64748B;">' + escapeHtml(inv.store.storeName) + '</p>' +
      '</div>' +
      '</div>' +
      '<div class="inv-footer">' +
      escapeHtml(inv.store.companyName) + ' — ICE : ' + escapeHtml(inv.store.ice) + ' · IF : ' + escapeHtml(inv.store.ifiscal) + ' · ' + escapeHtml(inv.store.rc) + ' · Patente : ' + escapeHtml(inv.store.patente) +
      '</div>' +
      '</body></html>'
    );
  }

  function printViaIframe(html) {
    var existing = document.getElementById('optigest-print-iframe');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
    var iframe = document.createElement('iframe');
    iframe.id = 'optigest-print-iframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    var doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();

    window.setTimeout(function () {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } catch (e) {
        window.print();
      }
    }, 250);
  }

  function downloadInvoicePdf(state, onNotify, invoiceType) {
    var inv = buildInvoiceModel(state, invoiceType);
    if (!inv) {
      if (onNotify) {
        onNotify('Veuillez saisir ou charger un client (Nom & Prénom) dans Prescriptions avant de télécharger la facture.');
      }
      return;
    }

    if (!window.jspdf || !window.jspdf.jsPDF) {
      if (onNotify) {
        onNotify('Ouverture de l’aperçu PDF' + (inv.invoiceTypeLabel ? ' (' + inv.invoiceTypeLabel + ')' : '') + ' pour enregistrement...');
      }
      printViaIframe(buildPrintableHtml(inv));
      return;
    }

    var jsPDF = window.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    var y = 16;

    // En-tête vendeur
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 92, 110);
    doc.text(inv.store.companyName, 14, y);

    doc.setFontSize(inv.invoiceType === 'provisoire' ? 15 : 18);
    doc.setTextColor(252, 117, 25);
    doc.text(inv.invoiceTypeTitle, 196, y, { align: 'right' });

    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(inv.store.storeName, 14, y);
    doc.text('N° Facture : ' + inv.invoiceNumber, 196, y, { align: 'right' });

    y += 5;
    doc.text(inv.store.address, 14, y);
    doc.text('Date d’émission : ' + fmtDateFr(inv.issueDate), 196, y, { align: 'right' });

    y += 5;
    doc.text('Tél : ' + inv.store.phone + ' · ' + inv.store.email, 14, y);
    doc.text(
      inv.invoiceTypeLabel
        ? 'Statut facture : ' + inv.invoiceTypeLabel + ' · ' + inv.orderStatus
        : 'Statut : ' + inv.orderStatus,
      196,
      y,
      { align: 'right' }
    );

    y += 4;
    doc.setDrawColor(252, 117, 25);
    doc.setLineWidth(0.7);
    doc.line(14, y, 196, y);

    // Mentions légales & Client
    y += 7;
    doc.setFillColor(248, 250, 252);
    doc.rect(14, y, 86, 26, 'F');
    doc.rect(108, y, 88, 26, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(201, 83, 6);
    doc.text('MENTIONS LÉGALES ÉMETTEUR', 17, y + 5);
    doc.text('FACTURÉ À (CLIENT)', 111, y + 5);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(16, 42, 50);
    doc.text('ICE : ' + inv.store.ice, 17, y + 10);
    doc.text('IF : ' + inv.store.ifiscal, 17, y + 15);
    doc.text(inv.store.rc + ' · Patente : ' + inv.store.patente, 17, y + 20);

    doc.setFont('helvetica', 'bold');
    doc.text(inv.client.name, 111, y + 10);
    doc.setFont('helvetica', 'normal');
    doc.text('Tél : ' + inv.client.phone, 111, y + 15);
    doc.text('Mutuelle : ' + inv.client.insurance, 111, y + 20);
    doc.text('Adresse : ' + inv.client.address.slice(0, 42), 111, y + 24.5);

    // Tableau des lignes
    y += 33;
    doc.setFillColor(15, 92, 110);
    doc.rect(14, y, 182, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text('Désignation', 17, y + 5.5);
    doc.text('Qté', 124, y + 5.5, { align: 'right' });
    doc.text('P.U. HT', 148, y + 5.5, { align: 'right' });
    doc.text('TVA', 166, y + 5.5, { align: 'right' });
    doc.text('Total TTC', 193, y + 5.5, { align: 'right' });

    y += 12;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(16, 42, 50);
    inv.lines.forEach(function (line) {
      var wrapped = doc.splitTextToSize(line.designation, 98);
      var puHt = line.unitPriceTtc / 1.2;
      doc.text(wrapped, 17, y);
      doc.text(String(line.qty), 124, y, { align: 'right' });
      doc.text(puHt.toFixed(2), 148, y, { align: 'right' });
      doc.text('20 %', 166, y, { align: 'right' });
      doc.text(line.totalTtc.toFixed(2) + ' MAD', 193, y, { align: 'right' });
      y += Math.max(wrapped.length * 4.5, 6) + 2;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(14, y - 2, 196, y - 2);
    });

    // Totaux
    y += 4;
    var totals = [
      ['Total Brut TTC', fmtMoney(inv.grossTotal)],
      ['Remise', inv.discountLabel],
      ['Total HT', fmtMoney(inv.totalHt)],
      ['TVA (20 %)', fmtMoney(inv.tvaAmount)],
      ['Total TTC', fmtMoney(inv.totalTtc)],
      ['Part prise en charge (Mutuelle)', fmtMoney(inv.insuranceCoverage)],
      ['Reste à charge client', fmtMoney(inv.clientRemaining)],
      ['Avance versée', fmtMoney(inv.advancePaid)],
      ['Solde restant à payer', fmtMoney(inv.balanceDue)]
    ];

    doc.setFillColor(255, 247, 237);
    doc.rect(14, y, 92, 26, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(201, 83, 6);
    doc.text('Arrêtée la présente facture à la somme de :', 17, y + 6);
    doc.setTextColor(16, 42, 50);
    var wordsWrapped = doc.splitTextToSize(inv.amountWords, 86);
    doc.text(wordsWrapped, 17, y + 12);

    var ty = y;
    totals.forEach(function (row, idx) {
      var isMain = idx === 4;
      var isBal = idx === 8;
      if (isMain) {
        doc.setFillColor(15, 92, 110);
        doc.rect(112, ty, 84, 6.5, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
      } else if (isBal) {
        doc.setFillColor(255, 241, 230);
        doc.rect(112, ty, 84, 6.5, 'F');
        doc.setTextColor(201, 83, 6);
        doc.setFont('helvetica', 'bold');
      } else {
        doc.setTextColor(16, 42, 50);
        doc.setFont('helvetica', 'normal');
      }
      doc.setFontSize(8.5);
      doc.text(row[0], 114, ty + 4.5);
      doc.text(row[1], 194, ty + 4.5, { align: 'right' });
      ty += 6.5;
    });

    y = Math.max(y + 32, ty + 8);
    doc.setTextColor(16, 42, 50);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Signature du client' + (inv.signatureAgreed ? ' (Bon pour accord)' : '') + ' :', 14, y);
    doc.text('Cachet & Signature de l’opticien :', 114, y);

    if (inv.signatureData) {
      try {
        doc.addImage(inv.signatureData, 'PNG', 14, y + 3, 55, 18);
      } catch (e) {
        // Ignore invalid image data
      }
    }

    // Pied de page légal
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      inv.store.companyName + ' — ICE : ' + inv.store.ice + ' · IF : ' + inv.store.ifiscal + ' · ' + inv.store.rc + ' · Patente : ' + inv.store.patente,
      105,
      284,
      { align: 'center' }
    );

    var safeName = inv.client.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
    var filePrefix = inv.invoiceType === 'provisoire' ? 'Facture_provisoire_' : 'Facture_';
    doc.save(filePrefix + safeName + '_' + inv.invoiceNumber + '.pdf');

    if (onNotify) {
      onNotify((inv.invoiceTypeLabel || 'Facture') + ' téléchargée : ' + inv.invoiceNumber);
    }
  }

  function printInvoicePdf(state, onNotify, invoiceType) {
    var inv = buildInvoiceModel(state, invoiceType);
    if (!inv) {
      if (onNotify) {
        onNotify('Veuillez saisir ou charger un client (Nom & Prénom) dans Prescriptions avant d’imprimer la facture.');
      }
      return;
    }
    printViaIframe(buildPrintableHtml(inv));
    if (onNotify) {
      onNotify('Préparation de l’impression PDF (' + (inv.invoiceTypeLabel || 'Facture') + ') : ' + inv.invoiceNumber + '...');
    }
  }

  window.OPTIGEST_INVOICE = {
    buildInvoiceModel: buildInvoiceModel,
    downloadInvoicePdf: downloadInvoicePdf,
    printInvoicePdf: printInvoicePdf
  };
})();
