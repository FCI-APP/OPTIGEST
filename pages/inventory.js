/* ==========================================================================
   OPTIGEST v3.0 — Produits et stock
   Catalogue montures, verres, solaires, lentilles et accessoires en MAD.
   Listes déroulantes synchronisées avec la feuille Prescriptions pour
   faciliter la saisie (marques, matières, indices, gammes, types de montage).
   ========================================================================== */

(function () {
  'use strict';

  var CATEGORIES = ['Toutes', 'Monture', 'Verre', 'Solaire', 'Lentille', 'Accessoire'];

  var FRAME_BRAND_OPTIONS = [
    'Ray-Ban', 'Emporio Armani', 'Ralph Lauren', 'Carrera', 'Police',
    'Polaroid', 'Gucci', 'Dolce & Gabbana', 'Marc Jacobs', 'Hugo Boss',
    'Guess', 'Etnia Barcelona', 'Götti', 'Lunor', 'Jacques Durand',
    'Clément Lunetier', 'Oliver Goldsmith', 'Julbo', 'Maui Jim',
    'Vuarnet', 'Randolph', 'Autre'
  ];

  var FRAME_CATEGORY_OPTIONS = [
    'Classiques', 'Luxe et couture', 'Créateurs', 'Sport et solaire', 'Sans marque / Générique'
  ];

  var FRAME_MATERIAL_OPTIONS = [
    'Acétate', 'Métal', 'Titane', 'Injecté', 'Combinée (Acétate/Métal)', 'Bois / Corne'
  ];

  var FRAME_MOUNT_TYPE_OPTIONS = ['Cerclé', 'Demi-cerclé (Nylor)', 'Percé'];

  var LENS_TYPE_OPTIONS = [
    'Unifocal loin', 'Unifocal près', 'Progressif', 'Dégressif / Bureau',
    'Freination myopie', 'Solaire à la vue', 'Plan (sans correction)'
  ];

  var LENS_MATERIAL_OPTIONS = [
    'Organique 1.5', 'Organique 1.6', 'Organique 1.67', 'Organique 1.74', 'Polycarbonate', 'Minéral'
  ];

  var LENS_BRAND_OPTIONS = [
    'Essilor', 'Zeiss', 'Hoya', 'Rodenstock', 'Nikon', 'Seiko',
    'Novacel', 'Optiswiss', 'Kodak', 'Indo', 'Shamir', 'Autre'
  ];

  var ALL_LENS_RANGES = [
    'Varilux', 'Eyezen', 'Crizal', 'Stellest', 'Transitions', 'SmartLife',
    'DriveSafe', 'MyoCare', 'DuraVision', 'Hoyalux iD', 'MiYOSMART',
    'Hi-Vision', 'Sensity', 'B.I.G. EXACT', 'SRC', 'Volcane',
    'Leica Eyecare', 'SWISSVARIO', 'NEARIS', 'SMYLE', 'Autre'
  ];

  var LENS_RANGES_BY_BRAND = {
    Essilor: ['Varilux', 'Eyezen', 'Crizal', 'Stellest', 'Transitions', 'Autre'],
    Zeiss: ['SmartLife', 'DriveSafe', 'MyoCare', 'DuraVision', 'Autre'],
    Hoya: ['Hoyalux iD', 'MiYOSMART', 'Hi-Vision', 'Sensity', 'Autre'],
    Rodenstock: ['B.I.G. EXACT', 'Autre'],
    Nikon: ['Transitions', 'Autre'],
    Seiko: ['SRC', 'Autre'],
    Novacel: ['Volcane', 'Leica Eyecare', 'Autre'],
    Optiswiss: ['SWISSVARIO', 'Autre'],
    Kodak: ['Transitions', 'Autre'],
    Indo: ['NEARIS', 'SMYLE', 'Autre'],
    Shamir: ['Autre'],
    Autre: ALL_LENS_RANGES
  };

  var OTHER_BRANDS = ['Alcon', 'CooperVision', 'Johnson & Johnson', 'Bausch + Lomb', 'Générique', 'Autre'];
  var OTHER_SPECS = ['Standard', 'Quotidien', 'Mensuel', 'Entretien / Étui', 'Autre'];

  var localState = {
    categoryFilter: 'Toutes',
    lowStockOnly: false,
    selectedClientKey: '',
    selectedDateYmd: '',
    modalOpen: false,
    editingId: null
  };

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildOptionsHtml(list, selectedValue, placeholder) {
    var html = '';
    if (placeholder != null) {
      html += '<option value="">' + escapeHtml(placeholder) + '</option>';
    }
    var found = false;
    list.forEach(function (opt) {
      var sel = String(opt) === String(selectedValue || '') ? ' selected' : '';
      if (sel) found = true;
      html += '<option value="' + escapeHtml(opt) + '"' + sel + '>' + escapeHtml(opt) + '</option>';
    });
    if (selectedValue && !found) {
      html += '<option value="' + escapeHtml(selectedValue) + '" selected>' + escapeHtml(selectedValue) + '</option>';
    }
    return html;
  }

  function getCategoryFieldConfig(category, currentBrand) {
    if (category === 'Verre') {
      return {
        brands: LENS_BRAND_OPTIONS,
        specLabel: 'Type de verre',
        specs: LENS_TYPE_OPTIONS,
        materialLabel: 'Matière et indice',
        materials: LENS_MATERIAL_OPTIONS,
        extraLabel: 'Gamme du verre',
        extras: LENS_RANGES_BY_BRAND[currentBrand] || ALL_LENS_RANGES
      };
    }
    if (category === 'Monture' || category === 'Solaire') {
      return {
        brands: FRAME_BRAND_OPTIONS,
        specLabel: 'Catégorie de marque',
        specs: FRAME_CATEGORY_OPTIONS,
        materialLabel: 'Matière',
        materials: FRAME_MATERIAL_OPTIONS,
        extraLabel: 'Type de montage',
        extras: FRAME_MOUNT_TYPE_OPTIONS
      };
    }
    return {
      brands: OTHER_BRANDS,
      specLabel: 'Type / Format',
      specs: OTHER_SPECS,
      materialLabel: 'Matière / Gamme',
      materials: OTHER_SPECS,
      extraLabel: 'Finition / Détail',
      extras: OTHER_SPECS
    };
  }

  function ensureProductsSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    var seeds = data.PRODUCTS || [];
    if (!fb || !fb.localDb) {
      return seeds.slice();
    }
    var existing = fb.localDb.getAll(fb.COLLECTIONS.PRODUCTS);
    if (!existing || existing.length === 0) {
      fb.localDb.saveAll(fb.COLLECTIONS.PRODUCTS, seeds, { localOnly: true });
      return seeds.slice();
    }
    var seedMap = {};
    seeds.forEach(function (s) {
      seedMap[s.id] = s;
    });
    var changed = false;
    var enriched = existing.map(function (p) {
      if (!p.client_name && seedMap[p.id]) {
        changed = true;
        return Object.assign({}, p, {
          client_name: seedMap[p.id].client_name || '',
          visit_date: p.visit_date || seedMap[p.id].visit_date || ''
        });
      }
      return p;
    });
    if (changed) {
      fb.localDb.saveAll(fb.COLLECTIONS.PRODUCTS, enriched, { localOnly: true });
    }
    return enriched;
  }

  function getStockBadge(qty, threshold) {
    if (qty <= 0) {
      return '<span class="status-badge status-badge--rupture"><span class="status-badge__dot" aria-hidden="true"></span>Rupture</span>';
    }
    if (qty <= threshold) {
      return '<span class="status-badge status-badge--atelier"><span class="status-badge__dot" aria-hidden="true"></span>Stock bas</span>';
    }
    return '<span class="status-badge status-badge--livree"><span class="status-badge__dot" aria-hidden="true"></span>En stock</span>';
  }

  function renderInventoryPage(container, state, handlers) {
    var data = window.OPTIGEST_DATA;
    var fb = window.OPTIGEST_FIREBASE;
    var storesList = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
    var activeStore =
      storesList.find(function (s) {
        return s.id === state.storeId;
      }) || storesList[0];

    var storeMap = {};
    storesList.forEach(function (s) {
      storeMap[s.id] = s.shortName || s.name;
    });

    var allProducts = ensureProductsSeeded();
    var storeProducts = allProducts.filter(function (p) {
      return state.storeId === 'ALL' || p.store_id === state.storeId;
    });

    var totalUnits = storeProducts.reduce(function (sum, p) {
      return sum + Number(p.stock_qty || 0);
    }, 0);

    var lowStockProducts = storeProducts.filter(function (p) {
      return Number(p.stock_qty || 0) <= Number(p.min_stock_threshold || 3);
    });

    var outOfStockCount = storeProducts.filter(function (p) {
      return Number(p.stock_qty || 0) <= 0;
    }).length;

    var stockValueMad = storeProducts.reduce(function (sum, p) {
      return sum + Number(p.stock_qty || 0) * Number(p.unit_price_mad || 0);
    }, 0);

    var cf = window.OPTIGEST_CLIENT_FILTER;
    var clientKeywords = [];
    if (localState.selectedClientKey && cf) {
      var prsList = fb && fb.localDb ? fb.localDb.getAll(fb.COLLECTIONS.PRESCRIPTIONS) : (data.PRESCRIPTIONS || []);
      (prsList || []).forEach(function (p) {
        if (cf.matchesRecord(p, localState.selectedClientKey, localState.selectedDateYmd)) {
          [p.frame_brand, p.frame_material, p.lens_brand, p.lens_range, p.lens_type, p.lens_material].forEach(function (kw) {
            if (kw) clientKeywords.push(String(kw).toLowerCase());
          });
        }
      });
    }

    var combinedQuery = (state.searchQuery || '').trim().toLowerCase();
    var filteredProducts = storeProducts.filter(function (p) {
      var matchCat = localState.categoryFilter === 'Toutes' || p.category === localState.categoryFilter;
      var matchLow =
        !localState.lowStockOnly || Number(p.stock_qty || 0) <= Number(p.min_stock_threshold || 3);
      var hay = [p.sku, p.name, p.brand, p.spec_type, p.material, p.mount_or_range, p.category, p.client_name].join(' ').toLowerCase();
      var matchClientPrs = true;
      if (localState.selectedClientKey && cf) {
        if (p.client_name) {
          matchClientPrs = cf.matchesRecord(p, localState.selectedClientKey, localState.selectedDateYmd);
        } else {
          matchClientPrs =
            !localState.selectedDateYmd &&
            (clientKeywords.length === 0 ||
              clientKeywords.some(function (kw) {
                return hay.indexOf(kw) !== -1;
              }));
        }
      }
      var matchSearch =
        !combinedQuery ||
        hay.indexOf(combinedQuery) !== -1;

      return matchCat && matchLow && matchClientPrs && matchSearch;
    });

    var editingItem = localState.editingId
      ? allProducts.find(function (p) {
          return p.id === localState.editingId;
        })
      : null;

    var catButtonsHtml = CATEGORIES.map(function (cat) {
      var cls = localState.categoryFilter === cat ? ' is-active' : '';
      return (
        '<button type="button" class="filter-pill' +
        cls +
        '" data-inv-cat="' +
        escapeHtml(cat) +
        '">' +
        escapeHtml(cat) +
        '</button>'
      );
    }).join('');

    var rowsHtml = '';
    if (filteredProducts.length === 0) {
      rowsHtml =
        '<tr><td colspan="' +
        (state.storeId === 'ALL' ? '11' : '10') +
        '" class="table-empty">Aucun produit ne correspond aux critères sélectionnés.</td></tr>';
    } else {
      rowsHtml = filteredProducts
        .map(function (p) {
          var qty = Number(p.stock_qty || 0);
          var threshold = Number(p.min_stock_threshold || 3);
          var specsText = [p.brand, p.spec_type, p.material, p.mount_or_range].filter(Boolean).join(' · ');
          var clientLabel = p.client_name || '—';
          var visitDateLabel = p.visit_date && cf ? cf.formatDateFr(p.visit_date) : '—';
          return (
            '<tr>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(p.sku) +
            '</span></td>' +
            '<td><span class="data-table__client">' +
            escapeHtml(clientLabel) +
            '</span></td>' +
            '<td>' +
            '<span class="data-table__client">' +
            escapeHtml(p.name) +
            '</span>' +
            '<span class="data-table__equip">' +
            escapeHtml(specsText || p.brand || 'Sans marque') +
            '</span>' +
            '</td>' +
            '<td>' +
            escapeHtml(p.category) +
            '</td>' +
            (state.storeId === 'ALL'
              ? '<td>' + escapeHtml(storeMap[p.store_id] || p.store_id) + '</td>'
              : '') +
            '<td class="tabular-nums">' +
            escapeHtml(visitDateLabel) +
            '</td>' +
            '<td class="data-table__amount tabular-nums">' +
            escapeHtml(data.formatMad(Number(p.unit_price_mad || 0))) +
            '</td>' +
            '<td>' +
            '<div class="stock-stepper">' +
            '<button type="button" class="stock-stepper__btn" data-stock-dec="' +
            escapeHtml(p.id) +
            '" aria-label="Retirer 1 unité" ' +
            (qty <= 0 ? 'disabled' : '') +
            '>&minus;</button>' +
            '<span class="stock-stepper__val tabular-nums">' +
            qty +
            '</span>' +
            '<button type="button" class="stock-stepper__btn" data-stock-inc="' +
            escapeHtml(p.id) +
            '" aria-label="Ajouter 1 unité">+</button>' +
            '</div>' +
            '</td>' +
            '<td class="tabular-nums">' +
            threshold +
            '</td>' +
            '<td>' +
            getStockBadge(qty, threshold) +
            (qty <= 0
              ? (function () {
                  var alt = storeProducts.find(function (other) {
                    return other.id !== p.id && other.category === p.category && Number(other.stock_qty || 0) > 0;
                  });
                  return alt
                    ? '<span class="data-table__equip">Alternative : ' + escapeHtml(alt.name) + ' (' + alt.stock_qty + ' u.)</span>'
                    : '<span class="data-table__equip">Aucune alternative en stock</span>';
                })()
              : '') +
            (p.client_name && window.OPTIGEST_COMM
              ? '<div style="margin-top:4px;">' +
                window.OPTIGEST_COMM.renderReminderBadgeHtml(p.sku, p.client_name, p.store_id || state.storeId) +
                '</div>'
              : '') +
            '</td>' +
            '<td>' +
            '<div class="table-actions">' +
            (p.client_name && qty > 0
              ? '<button type="button" class="btn btn--primary btn--sm" data-inv-wa="' +
                escapeHtml(p.id) +
                '">Notifier WA</button>' +
                '<button type="button" class="btn btn--secondary btn--sm" data-inv-sms="' +
                escapeHtml(p.id) +
                '">Notifier SMS</button>'
              : '') +
            '<button type="button" class="btn btn--secondary btn--sm" data-inv-edit="' +
            escapeHtml(p.id) +
            '">Modifier</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-inv-delete="' +
            escapeHtml(p.id) +
            '">Supprimer</button>' +
            '</div>' +
            '</td>' +
            '</tr>'
          );
        })
        .join('');
    }

    var defaultModalStore =
      editingItem && editingItem.store_id
        ? editingItem.store_id
        : state.storeId === 'ALL'
        ? 'MAG-A'
        : state.storeId;

    var storeOptionsHtml = storesList
      .filter(function (s) {
        return s.id !== 'ALL';
      })
      .map(function (s) {
        var sel = s.id === defaultModalStore ? ' selected' : '';
        return '<option value="' + escapeHtml(s.id) + '"' + sel + '>' + escapeHtml(s.name) + '</option>';
      })
      .join('');

    var selectedCat = editingItem && editingItem.category ? editingItem.category : 'Monture';
    var selectedBrand = editingItem && editingItem.brand ? editingItem.brand : '';
    var cfg = getCategoryFieldConfig(selectedCat, selectedBrand);

    var categoryOptionsHtml = CATEGORIES.slice(1)
      .map(function (cat) {
        var sel = selectedCat === cat ? ' selected' : '';
        return '<option value="' + escapeHtml(cat) + '"' + sel + '>' + escapeHtml(cat) + '</option>';
      })
      .join('');

    var modalHtml = localState.modalOpen
      ? '<div class="modal-backdrop" id="inv-modal-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="inv-modal-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="inv-modal-title">' +
        (editingItem ? 'Modifier le produit' : 'Nouveau produit') +
        '</h2>' +
        '<button type="button" class="modal-card__close" id="inv-modal-close" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<form id="inv-form" class="modal-form">' +
        '<div class="modal-form__grid">' +
        '<div class="auth-form__field">' +
        '<label for="inv-sku">Référence (SKU) *</label>' +
        '<input type="text" id="inv-sku" required placeholder="Ex. MNT-ACE-025" value="' +
        escapeHtml(editingItem ? editingItem.sku : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-category">Catégorie *</label>' +
        '<select id="inv-category" required>' +
        categoryOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-brand">Marque</label>' +
        '<select id="inv-brand">' +
        buildOptionsHtml(cfg.brands, selectedBrand, '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-spec-type" id="inv-spec-type-label">' +
        escapeHtml(cfg.specLabel) +
        '</label>' +
        '<select id="inv-spec-type">' +
        buildOptionsHtml(cfg.specs, editingItem ? editingItem.spec_type : '', '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-material" id="inv-material-label">' +
        escapeHtml(cfg.materialLabel) +
        '</label>' +
        '<select id="inv-material">' +
        buildOptionsHtml(cfg.materials, editingItem ? editingItem.material : '', '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-mount-range" id="inv-mount-range-label">' +
        escapeHtml(cfg.extraLabel) +
        '</label>' +
        '<select id="inv-mount-range">' +
        buildOptionsHtml(cfg.extras, editingItem ? editingItem.mount_or_range : '', '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-name">Désignation *</label>' +
        '<input type="text" id="inv-name" required placeholder="Ex. RB5154 Noir ou Varilux 1.67" value="' +
        escapeHtml(editingItem ? editingItem.name : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-store">Magasin (store_id)</label>' +
        '<select id="inv-store">' +
        storeOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-client-name">Client (demandeur)</label>' +
        '<select id="inv-client-name">' +
        '<option value="">-- Sélectionner un client --</option>' +
        (cf ? cf.getClientsWithDates(state.storeId).map(function (c) {
          var sel = editingItem && editingItem.client_name === c.full_name ? ' selected' : '';
          return '<option value="' + escapeHtml(c.full_name) + '"' + sel + '>' + escapeHtml(c.full_name) + '</option>';
        }).join('') : '') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-price">Prix unitaire (MAD) *</label>' +
        '<input type="number" id="inv-price" required min="0" step="1" placeholder="1200" value="' +
        escapeHtml(editingItem ? editingItem.unit_price_mad : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-qty">Quantité en stock *</label>' +
        '<input type="number" id="inv-qty" required min="0" step="1" value="' +
        escapeHtml(editingItem ? editingItem.stock_qty : '5') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-threshold">Seuil d’alerte stock bas *</label>' +
        '<input type="number" id="inv-threshold" required min="0" step="1" value="' +
        escapeHtml(editingItem ? editingItem.min_stock_threshold : '3') +
        '">' +
        '</div>' +
        '</div>' +
        '<div class="modal-card__footer">' +
        '<button type="button" class="btn btn--secondary" id="inv-modal-cancel">Annuler</button>' +
        '<button type="submit" class="btn btn--primary">' +
        (editingItem ? 'Enregistrer les modifications' : 'Ajouter au catalogue') +
        '</button>' +
        '</div>' +
        '</form>' +
        '</div>' +
        '</div>'
      : '';

    var stockAlertsHtml =
      '<section class="alerts-box" aria-label="Alertes stock bas et ruptures">' +
      '<div class="alerts-box__header">' +
      '<h2 class="alerts-box__title">Alertes Stock &amp; Ruptures (' +
      lowStockProducts.length +
      ' référence(s) sous seuil)</h2>' +
      '</div>' +
      (window.OPTIGEST_COMM ? window.OPTIGEST_COMM.renderSenderBarHtml(state.storeId, 'inv') : '') +
      (lowStockProducts.length > 0
        ? '<div class="alerts-box__list">' +
          lowStockProducts
            .slice(0, 5)
            .map(function (p) {
              var q = Number(p.stock_qty || 0);
              var th = Number(p.min_stock_threshold || 3);
              return (
                '<div class="alerts-box__item">' +
                '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><strong>' +
                escapeHtml(p.name) +
                '</strong>' +
                (p.client_name ? ' · Client : ' + escapeHtml(p.client_name) : '') +
                ' · Stock : <strong>' +
                q +
                '</strong> / Seuil : ' +
                th +
                (p.client_name && window.OPTIGEST_COMM
                  ? window.OPTIGEST_COMM.renderReminderBadgeHtml(p.sku, p.client_name, p.store_id || state.storeId)
                  : '') +
                '</div>' +
                (q <= 0
                  ? '<span class="status-badge status-badge--rupture">Rupture</span>'
                  : '<span class="status-badge status-badge--atelier">Stock bas</span>') +
                '</div>'
              );
            })
            .join('') +
          '</div>'
        : '<div style="font-size:13px;color:var(--color-text-secondary);">Aucune rupture ou alerte de stock bas actuellement.</div>') +
      '</section>';

    container.innerHTML =
      '<section aria-labelledby="inventory-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="inventory-heading">Produits et stock</h1>' +
      '</div>' +
      '<p class="page-subtitle">Catalogue optique (listes harmonisées avec Prescriptions) pour <strong>' +
      escapeHtml(activeStore.name) +
      '</strong> (devise MAD).</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<button type="button" class="btn btn--primary" id="btn-new-product">+ Nouveau produit</button>' +
      '</div>' +
      '</div>' +
      (window.OPTIGEST_AI_BANNER
        ? window.OPTIGEST_AI_BANNER.renderHtml({
            sheetId: 'inventory',
            sheetLabel: 'Produits et stock',
            storeId: state.storeId
          })
        : '') +
      stockAlertsHtml +
      '<div class="kpi-grid kpi-grid--four" aria-label="Indicateurs stock">' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Références actives</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      storeProducts.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      totalUnits +
      ' unité(s) en stock</span><span class="kpi-card__status kpi-card__status--primary">Catalogue</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Valeur du stock</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      escapeHtml(data.formatMad(stockValueMad)) +
      '</div>' +
      '<div class="kpi-card__meta"><span>Estimation catalogue</span><span class="kpi-card__status kpi-card__status--success">MAD</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--warning">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Alertes stock bas</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      lowStockProducts.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>Seuil atteint ou dépassé</span><span class="kpi-card__status kpi-card__status--warning">À réapprovisionner</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--danger">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Ruptures de stock</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      outOfStockCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Quantité = 0</span><span class="kpi-card__status kpi-card__status--danger">' +
      (outOfStockCount > 0 ? 'Prioritaire' : 'Aucune') +
      '</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="inv-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="inv-table-title">Catalogue &amp; Niveaux de stock (' +
      filteredProducts.length +
      ')</h2>' +
      '<p class="panel-card__subtitle">Ajustez les quantités en direct (+ / &minus;) ou filtrez par catégorie.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      (cf ? cf.renderFilterControlsHtml('inv', state.storeId, localState.selectedClientKey, localState.selectedDateYmd) : '') +
      '<button type="button" class="filter-pill' +
      (localState.lowStockOnly ? ' is-active' : '') +
      '" id="inv-low-stock-toggle">Stock bas uniquement (' +
      lowStockProducts.length +
      ')</button>' +
      '</div>' +
      '</div>' +
      '<div class="panel-card__subbar">' +
      '<div class="table-toolbar" role="group" aria-label="Filtrer par catégorie">' +
      catButtonsHtml +
      '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>SKU</th>' +
      '<th>Nom &amp; Prénom</th>' +
      '<th>Produit &amp; Détails</th>' +
      '<th>Catégorie</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Date de passage</th>' +
      '<th>Prix unitaire</th>' +
      '<th>Stock</th>' +
      '<th>Seuil min.</th>' +
      '<th>État</th>' +
      '<th>Actions</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' +
      rowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</section>' +
      modalHtml +
      '</section>';

    var newBtn = container.querySelector('#btn-new-product');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        localState.editingId = null;
        localState.modalOpen = true;
        renderInventoryPage(container, state, handlers);
      });
    }

    if (cf) {
      cf.bindFilterControls(container, 'inv', localState, function () {
        renderInventoryPage(container, state, handlers);
      });
    }

    var lowToggle = container.querySelector('#inv-low-stock-toggle');
    if (lowToggle) {
      lowToggle.addEventListener('click', function () {
        localState.lowStockOnly = !localState.lowStockOnly;
        renderInventoryPage(container, state, handlers);
      });
    }

    container.querySelectorAll('[data-inv-cat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.categoryFilter = btn.getAttribute('data-inv-cat');
        renderInventoryPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-stock-dec]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-stock-dec');
        var item = allProducts.find(function (p) {
          return p.id === pid;
        });
        if (!item) return;
        var nextQty = Math.max(0, Number(item.stock_qty || 0) - 1);
        fb.localDb.update(fb.COLLECTIONS.PRODUCTS, pid, { stock_qty: nextQty }).then(function () {
          if (handlers && handlers.onNotify) {
            handlers.onNotify('Stock « ' + item.name + ' » : ' + nextQty + ' unité(s).');
          }
          renderInventoryPage(container, state, handlers);
        });
      });
    });

    container.querySelectorAll('[data-stock-inc]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-stock-inc');
        var item = allProducts.find(function (p) {
          return p.id === pid;
        });
        if (!item) return;
        var nextQty = Number(item.stock_qty || 0) + 1;
        fb.localDb.update(fb.COLLECTIONS.PRODUCTS, pid, { stock_qty: nextQty }).then(function () {
          if (handlers && handlers.onNotify) {
            handlers.onNotify('Stock « ' + item.name + ' » : ' + nextQty + ' unité(s).');
          }
          renderInventoryPage(container, state, handlers);
        });
      });
    });

    container.querySelectorAll('[data-inv-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.editingId = btn.getAttribute('data-inv-edit');
        localState.modalOpen = true;
        renderInventoryPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-inv-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-inv-delete');
        var target = allProducts.find(function (p) {
          return p.id === pid;
        });
        var label = target ? target.name : pid;
        if (window.confirm('Supprimer le produit « ' + label + ' » du catalogue ?')) {
          fb.localDb.remove(fb.COLLECTIONS.PRODUCTS, pid).then(function () {
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Produit « ' + label + ' » supprimé.');
            }
            renderInventoryPage(container, state, handlers);
          });
        }
      });
    });

    if (localState.modalOpen) {
      var closeModal = function () {
        localState.modalOpen = false;
        localState.editingId = null;
        renderInventoryPage(container, state, handlers);
      };

      var closeBtn = container.querySelector('#inv-modal-close');
      var cancelBtn = container.querySelector('#inv-modal-cancel');
      var backdrop = container.querySelector('#inv-modal-backdrop');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      if (backdrop) {
        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) {
            closeModal();
          }
        });
      }

      var catSelect = container.querySelector('#inv-category');
      var brandSelect = container.querySelector('#inv-brand');
      var specSelect = container.querySelector('#inv-spec-type');
      var matSelect = container.querySelector('#inv-material');
      var extraSelect = container.querySelector('#inv-mount-range');

      function refreshCategoryDropdowns() {
        if (!catSelect) return;
        var catVal = catSelect.value;
        var brandVal = brandSelect ? brandSelect.value : '';
        var nextCfg = getCategoryFieldConfig(catVal, brandVal);

        if (brandSelect) {
          brandSelect.innerHTML = buildOptionsHtml(nextCfg.brands, brandVal, '-- Sélectionner --');
        }
        var specLbl = container.querySelector('#inv-spec-type-label');
        if (specLbl) specLbl.textContent = nextCfg.specLabel;
        if (specSelect) {
          specSelect.innerHTML = buildOptionsHtml(nextCfg.specs, '', '-- Sélectionner --');
        }
        var matLbl = container.querySelector('#inv-material-label');
        if (matLbl) matLbl.textContent = nextCfg.materialLabel;
        if (matSelect) {
          matSelect.innerHTML = buildOptionsHtml(nextCfg.materials, '', '-- Sélectionner --');
        }
        var extraLbl = container.querySelector('#inv-mount-range-label');
        if (extraLbl) extraLbl.textContent = nextCfg.extraLabel;
        if (extraSelect) {
          extraSelect.innerHTML = buildOptionsHtml(nextCfg.extras, '', '-- Sélectionner --');
        }
      }

      if (catSelect) {
        catSelect.addEventListener('change', refreshCategoryDropdowns);
      }
      if (brandSelect) {
        brandSelect.addEventListener('change', function () {
          if (catSelect && catSelect.value === 'Verre' && extraSelect) {
            var ranges = LENS_RANGES_BY_BRAND[brandSelect.value] || ALL_LENS_RANGES;
            extraSelect.innerHTML = buildOptionsHtml(ranges, '', '-- Sélectionner --');
          }
        });
      }

      var form = container.querySelector('#inv-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var payload = {
            sku: container.querySelector('#inv-sku').value.trim().toUpperCase(),
            category: container.querySelector('#inv-category').value,
            brand: container.querySelector('#inv-brand').value,
            spec_type: container.querySelector('#inv-spec-type').value,
            material: container.querySelector('#inv-material').value,
            mount_or_range: container.querySelector('#inv-mount-range').value,
            name: container.querySelector('#inv-name').value.trim(),
            client_name: (container.querySelector('#inv-client-name') || {}).value || '',
            store_id: container.querySelector('#inv-store').value,
            unit_price_mad: Math.max(0, Number(container.querySelector('#inv-price').value || 0)),
            stock_qty: Math.max(0, parseInt(container.querySelector('#inv-qty').value || '0', 10)),
            min_stock_threshold: Math.max(0, parseInt(container.querySelector('#inv-threshold').value || '3', 10)),
            is_active: true
          };

          if (localState.editingId) {
            fb.localDb.update(fb.COLLECTIONS.PRODUCTS, localState.editingId, payload).then(function () {
              localState.modalOpen = false;
              localState.editingId = null;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Produit « ' + payload.name + ' » mis à jour.');
              }
              renderInventoryPage(container, state, handlers);
            });
          } else {
            fb.localDb.create(fb.COLLECTIONS.PRODUCTS, payload).then(function () {
              localState.modalOpen = false;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Nouveau produit « ' + payload.name + ' » ajouté au catalogue.');
              }
              renderInventoryPage(container, state, handlers);
            });
          }
        });
      }
    }

    function sendInventoryComm(id, channel) {
      var prod = storeProducts.find(function (x) {
        return x.id === id;
      });
      if (!prod || !window.OPTIGEST_COMM) return;
      var msg =
        'Bonjour ' +
        (prod.client_name || 'Client') +
        ', bonne nouvelle : votre produit demandé (« ' +
        prod.name +
        ' ») est disponible en magasin. Vous pouvez passer quand vous le souhaitez.';
      var payload = {
        storeId: prod.store_id || state.storeId,
        tenantId: state.tenantId,
        clientId: prod.client_id || '',
        clientName: prod.client_name || 'Client',
        visitDate: prod.visit_date || '',
        orderRef: prod.sku || 'STOCK',
        reminderType: 'Disponibilité produit',
        message: msg,
        onNotify: function (m) {
          if (handlers && handlers.onNotify) handlers.onNotify(m);
        },
        onDone: function () {
          renderInventoryPage(container, state, handlers);
        }
      };
      if (channel === 'wa') window.OPTIGEST_COMM.sendWhatsApp(payload);
      else window.OPTIGEST_COMM.sendSms(payload);
    }

    if (window.OPTIGEST_COMM && window.OPTIGEST_COMM.bindSenderBarEvents) {
      window.OPTIGEST_COMM.bindSenderBarEvents(
        container,
        state.storeId,
        'inv',
        handlers && handlers.onNotify,
        function () {
          renderInventoryPage(container, state, handlers);
        }
      );
    }

    container.querySelectorAll('[data-inv-wa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendInventoryComm(btn.getAttribute('data-inv-wa'), 'wa');
      });
    });

    container.querySelectorAll('[data-inv-sms]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendInventoryComm(btn.getAttribute('data-inv-sms'), 'sms');
      });
    });

    if (window.OPTIGEST_AI_BANNER) {
      window.OPTIGEST_AI_BANNER.bindEvents(container, {
        sheetId: 'inventory',
        sheetLabel: 'Produits et stock',
        storeId: state.storeId,
        tenantId: state.tenantId,
        onRerender: function () {
          renderInventoryPage(container, state, handlers);
        },
        onNotify: function (msg) {
          if (handlers && handlers.onNotify) handlers.onNotify(msg);
        },
        getDefaultTarget: function () {
          var first = storeProducts.find(function (p) { return p.client_name; }) || {};
          return {
            clientId: first.client_id || '',
            clientName: first.client_name || 'Client',
            orderRef: first.sku || 'STOCK'
          };
        },
        getContextSummary: function () {
          return JSON.stringify(
            storeProducts.slice(0, 20).map(function (p) {
              return { sku: p.sku, name: p.name, category: p.category, client: p.client_name || '', qty: p.stock_qty, min: p.min_stock_threshold, priceMad: p.unit_price_mad };
            })
          );
        }
      });
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderInventoryPage = renderInventoryPage;
})();
