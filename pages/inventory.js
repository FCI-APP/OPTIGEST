/* ==========================================================================
   OPTIGEST v3.0 — Module 05 : Produits et stock
   Catalogue montures, verres, solaires, lentilles et accessoires en MAD.
   Mouvements rapides (+/-), seuils d'alerte stock bas et stockage local.
   ========================================================================== */

(function () {
  'use strict';

  var CATEGORIES = ['Toutes', 'Monture', 'Verre', 'Solaire', 'Lentille', 'Accessoire'];

  var localState = {
    categoryFilter: 'Toutes',
    lowStockOnly: false,
    localSearch: '',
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

  function ensureProductsSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.PRODUCTS || []).slice();
    }
    var existing = fb.localDb.getAll(fb.COLLECTIONS.PRODUCTS);
    if (!existing || existing.length === 0) {
      fb.localDb.saveAll(fb.COLLECTIONS.PRODUCTS, data.PRODUCTS || []);
      return (data.PRODUCTS || []).slice();
    }
    return existing;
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

    var combinedQuery = (localState.localSearch || state.searchQuery || '').trim().toLowerCase();
    var filteredProducts = storeProducts.filter(function (p) {
      var matchCat = localState.categoryFilter === 'Toutes' || p.category === localState.categoryFilter;
      var matchLow =
        !localState.lowStockOnly || Number(p.stock_qty || 0) <= Number(p.min_stock_threshold || 3);
      var matchSearch =
        !combinedQuery ||
        String(p.sku || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(p.name || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(p.brand || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(p.category || '').toLowerCase().indexOf(combinedQuery) !== -1;

      return matchCat && matchLow && matchSearch;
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
        (state.storeId === 'ALL' ? '9' : '8') +
        '" class="table-empty">Aucun produit ne correspond aux critères sélectionnés.</td></tr>';
    } else {
      rowsHtml = filteredProducts
        .map(function (p) {
          var qty = Number(p.stock_qty || 0);
          var threshold = Number(p.min_stock_threshold || 3);
          return (
            '<tr>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(p.sku) +
            '</span></td>' +
            '<td>' +
            '<span class="data-table__client">' +
            escapeHtml(p.name) +
            '</span>' +
            '<span class="data-table__equip">' +
            escapeHtml(p.brand || 'Sans marque') +
            '</span>' +
            '</td>' +
            '<td>' +
            escapeHtml(p.category) +
            '</td>' +
            (state.storeId === 'ALL'
              ? '<td>' + escapeHtml(storeMap[p.store_id] || p.store_id) + '</td>'
              : '') +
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
            '</td>' +
            '<td>' +
            '<div class="table-actions">' +
            '<button type="button" class="btn btn--secondary btn--sm" data-inv-edit="' +
            escapeHtml(p.id) +
            '">Modifier</button>' +
            '<button type="button" class="btn btn--danger-outline btn--sm" data-inv-delete="' +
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

    var categoryOptionsHtml = CATEGORIES.slice(1)
      .map(function (cat) {
        var sel = editingItem && editingItem.category === cat ? ' selected' : '';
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
        '<label for="inv-name">Désignation *</label>' +
        '<input type="text" id="inv-name" required placeholder="Ex. Monture Acétate Noir" value="' +
        escapeHtml(editingItem ? editingItem.name : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-brand">Marque</label>' +
        '<input type="text" id="inv-brand" placeholder="Ex. Ray-Ban, Essilor..." value="' +
        escapeHtml(editingItem ? editingItem.brand : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="inv-store">Magasin (store_id)</label>' +
        '<select id="inv-store">' +
        storeOptionsHtml +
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

    container.innerHTML =
      '<section aria-labelledby="inventory-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="inventory-heading">Produits et stock</h1>' +
      '<span class="demo-badge">Module 05 · Stockage local</span>' +
      '</div>' +
      '<p class="page-subtitle">Catalogue optique et mouvements d’atelier pour <strong>' +
      escapeHtml(activeStore.name) +
      '</strong> (devise MAD).</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<button type="button" class="btn btn--primary" id="btn-new-product">+ Nouveau produit</button>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-grid kpi-grid--four" aria-label="Indicateurs stock">' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Références catalogue</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      storeProducts.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      escapeHtml(activeStore.shortName) +
      '</span><span class="kpi-card__status kpi-card__status--primary">Articles actifs</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Unités en stock</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      totalUnits +
      '</div>' +
      '<div class="kpi-card__meta"><span>Quantité disponible</span><span class="kpi-card__status kpi-card__status--success">Inventaire</span></div>' +
      '</article>' +
      '<article class="kpi-card ' +
      (outOfStockCount > 0 ? 'kpi-card--danger' : 'kpi-card--warning') +
      '">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Alertes stock bas</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      lowStockProducts.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      outOfStockCount +
      ' rupture(s)</span><span class="kpi-card__status ' +
      (outOfStockCount > 0 ? 'kpi-card__status--danger' : 'kpi-card__status--warning') +
      '">' +
      (lowStockProducts.length > 0 ? 'Réassort conseillé' : 'Stock OK') +
      '</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--accent">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Valeur du stock</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      escapeHtml(data.formatMad(stockValueMad)) +
      '</div>' +
      '<div class="kpi-card__meta"><span>Valorisation prix unitaire</span><span class="kpi-card__status kpi-card__status--primary">MAD</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="inv-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="inv-table-title">Catalogue produits (' +
      filteredProducts.length +
      ')</h2>' +
      '<p class="panel-card__subtitle">Ajustez le stock en un clic (&minus; / +) ou filtrez par catégorie et alertes.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      '<input type="search" id="inv-local-search" class="clients-toolbar__search" placeholder="Réf., produit, marque..." value="' +
      escapeHtml(localState.localSearch) +
      '">' +
      '<button type="button" id="inv-low-stock-toggle" class="filter-pill' +
      (localState.lowStockOnly ? ' is-active' : '') +
      '">Alertes stock bas (' +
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
      '<th>Produit &amp; Marque</th>' +
      '<th>Catégorie</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Prix unitaire</th>' +
      '<th>Stock</th>' +
      '<th>Seuil</th>' +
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

    var searchInput = container.querySelector('#inv-local-search');
    if (searchInput) {
      searchInput.addEventListener('input', function (e) {
        localState.localSearch = e.target.value;
        renderInventoryPage(container, state, handlers);
        var restored = container.querySelector('#inv-local-search');
        if (restored) {
          restored.focus();
          restored.setSelectionRange(restored.value.length, restored.value.length);
        }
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

    function adjustStock(pid, delta) {
      var target = allProducts.find(function (p) {
        return p.id === pid;
      });
      if (!target) {
        return;
      }
      var nextQty = Math.max(0, Number(target.stock_qty || 0) + delta);
      fb.localDb.update(fb.COLLECTIONS.PRODUCTS, pid, { stock_qty: nextQty }).then(function () {
        if (handlers && handlers.onNotify) {
          handlers.onNotify(target.sku + ' : stock mis à jour (' + nextQty + ').');
        }
        renderInventoryPage(container, state, handlers);
      });
    }

    container.querySelectorAll('[data-stock-dec]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        adjustStock(btn.getAttribute('data-stock-dec'), -1);
      });
    });

    container.querySelectorAll('[data-stock-inc]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        adjustStock(btn.getAttribute('data-stock-inc'), 1);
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
        if (window.confirm('Supprimer le produit « ' + label + ' » du catalogue local ?')) {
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

      var form = container.querySelector('#inv-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var payload = {
            sku: container.querySelector('#inv-sku').value.trim().toUpperCase(),
            category: container.querySelector('#inv-category').value,
            name: container.querySelector('#inv-name').value.trim(),
            brand: container.querySelector('#inv-brand').value.trim(),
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
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderInventoryPage = renderInventoryPage;
})();
