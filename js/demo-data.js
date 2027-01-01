/* ==========================================================================
   OPTIGEST v3.0 — Phase 1 (Mode Démo uniquement)
   Jeu de données statiques de démonstration par store_id et définition des 10 modules V1.
   Aucune donnée réelle, aucun appel base de données, aucun diagnostic médical.
   ========================================================================== */

(function () {
  'use strict';

  const ICONS = {
    dashboard: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
    clients: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    clientFile: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><circle cx="10" cy="13" r="2"/><path d="M7 18a3 3 0 0 1 6 0"/></svg>',
    prescriptions: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>',
    inventory: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
    orders: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>',
    payments: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>',
    deliveries: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="3" width="15" height="13" rx="1"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
    reminders: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
    aiAgent: '<svg class="nav-item__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>'
  };

  const MODULES = [
    {
      id: 'prescriptions',
      code: 'Module 01',
      label: 'Prescriptions',
      status: 'active',
      icon: ICONS.prescriptions,
      plannedPhase: 'Module actif (stockage local)',
      description: 'Archivage structuré des ordonnances optiques fournies par le client, sans aucun diagnostic médical.'
    },
    {
      id: 'clients',
      code: 'Module 03',
      label: 'Gestion des clients',
      status: 'active',
      icon: ICONS.clients,
      plannedPhase: 'Module actif (stockage local)',
      description: 'Répertoire clients multi-magasins avec recherche, création de dossiers et historique commercial.'
    },
    {
      id: 'orders',
      code: 'Module 04',
      label: 'Commandes',
      status: 'active',
      icon: ICONS.orders,
      plannedPhase: 'Module actif (stockage local)',
      description: 'Création et suivi de bout en bout des commandes optiques (avance payée, atelier, prête, livrée).'
    },
    {
      id: 'inventory',
      code: 'Module 05',
      label: 'Produits et stock',
      status: 'active',
      icon: ICONS.inventory,
      plannedPhase: 'Module actif (stockage local)',
      description: 'Catalogue montures, verres et accessoires, mouvements d’atelier et seuils d’alerte par magasin.'
    },
    {
      id: 'deliveries',
      code: 'Module 06',
      label: 'Livraisons',
      status: 'active',
      icon: ICONS.deliveries,
      plannedPhase: 'Module actif (stockage local)',
      description: 'Planification des retraits en magasin, remises clients et contrôle qualité avant livraison.'
    },
    {
      id: 'payments',
      code: 'Module 07',
      label: 'Paiements et factures',
      status: 'active',
      icon: ICONS.payments,
      plannedPhase: 'Module actif (stockage local)',
      description: 'Encaissements en MAD, gestion des échéances, factures et contrôle des soldes dus.'
    },
    {
      id: 'accounting',
      code: 'Module 08',
      label: 'Comptabilité & Trésorerie',
      status: 'active',
      icon: ICONS.payments,
      plannedPhase: 'Module actif (stockage local)',
      description: 'Suivi comptable journalier, mensuel et annuel : encaissements clients, dettes, paiements fournisseurs et solde net.'
    },
    {
      id: 'bdd',
      code: 'Module 09',
      label: 'Archives & BDD',
      status: 'active',
      icon: ICONS.prescriptions,
      plannedPhase: 'Module actif (stockage local)',
      description: 'Base de données intégrale de toutes les fiches archivées depuis Prescriptions, avec filtres par période et client.'
    },
    {
      id: 'dashboard',
      code: 'Module 10',
      label: 'Analyse & Pilotage',
      status: 'active',
      icon: ICONS.dashboard,
      plannedPhase: 'Module actif (alimenté exclusivement par BDD)',
      description: 'KPI, évolution des ventes en MAD et dossiers récents calculés exclusivement depuis la BDD du magasin actif.'
    },
    {
      id: 'reminders',
      code: 'Module 11',
      label: 'Rappels WhatsApp & SMS',
      status: 'active',
      icon: ICONS.reminders,
      plannedPhase: 'Module actif (stockage local)',
      description: 'Relances WhatsApp et SMS pour commandes prêtes, échéances et rendez-vous d’ajustage.'
    },
    {
      id: 'ai-agent',
      code: 'Module 12',
      label: 'Agent Opticien IA',
      status: 'active',
      icon: ICONS.aiAgent,
      plannedPhase: 'Module actif (Gemini 3.5 Flash Lite + Micro)',
      description: 'Assistant opticien-lunetier propulsé par Gemini 3.5 Flash Lite avec dictée vocale et transfert vers Rappels WhatsApp & SMS.'
    }
  ];

  const STORES = [
    {
      id: 'MAG-A',
      name: 'Magasin A — Casablanca Maarif',
      shortName: 'Magasin A',
      scopeLabel: 'store_id = MAG-A (aperçu UI démo)'
    },
    {
      id: 'MAG-B',
      name: 'Magasin B — Rabat Agdal',
      shortName: 'Magasin B',
      scopeLabel: 'store_id = MAG-B (aperçu UI démo)'
    },
    {
      id: 'ALL',
      name: 'Vue Globale Admin',
      shortName: 'Vue Globale',
      scopeLabel: 'Vue consolidée Admin (MAG-A + MAG-B)'
    }
  ];

  const SALES_LABELS_14D = [
    '11/12', '12/12', '13/12', '14/12', '15/12', '16/12', '17/12',
    '18/12', '19/12', '20/12', '21/12', '22/12', '23/12', '24/12'
  ];

  const SALES_MAG_A_14D = [
    11200, 12800, 13400, 9800, 11900, 14200, 13600,
    12400, 13900, 15100, 10800, 13200, 13750, 14850
  ];

  const SALES_MAG_B_14D = [
    7400, 8100, 8900, 6500, 7800, 9200, 8700,
    8200, 9100, 9850, 7100, 8650, 9200, 9600
  ];

  const SALES_ALL_14D = SALES_MAG_A_14D.map(function (val, idx) {
    return val + SALES_MAG_B_14D[idx];
  });

  const KPI_BY_STORE = {
    'MAG-A': [
      {
        id: 'kpi-ventes',
        label: 'Ventes du jour',
        value: '14 850 MAD',
        detail: '9 dossiers enregistrés',
        statusText: '+8 % vs veille (démo)',
        statusTone: 'success',
        cardTone: 'primary',
        icon: 'sales'
      },
      {
        id: 'kpi-encaissements',
        label: 'Encaissements',
        value: '11 200 MAD',
        detail: 'Espèces, TPE & virements',
        statusText: '75 % encaissé',
        statusTone: 'success',
        cardTone: 'success',
        icon: 'cash'
      },
      {
        id: 'kpi-pretes',
        label: 'Commandes prêtes',
        value: '7',
        detail: 'Contrôle atelier validé',
        statusText: 'En attente de retrait',
        statusTone: 'primary',
        cardTone: 'primary',
        icon: 'ready'
      },
      {
        id: 'kpi-livraisons',
        label: 'Livraisons du jour',
        value: '5',
        detail: 'Remises magasin planifiées',
        statusText: '3 déjà livrées',
        statusTone: 'success',
        cardTone: 'accent',
        icon: 'delivery'
      },
      {
        id: 'kpi-echeances',
        label: 'Échéances dues',
        value: '3',
        detail: '4 350 MAD à recouvrer',
        statusText: '1 solde bloqué',
        statusTone: 'danger',
        cardTone: 'danger',
        icon: 'due'
      },
      {
        id: 'kpi-stock',
        label: 'Alertes stock bas',
        value: '4',
        detail: 'Montures & verres stock',
        statusText: 'Seuil atteint',
        statusTone: 'warning',
        cardTone: 'warning',
        icon: 'stock'
      }
    ],
    'MAG-B': [
      {
        id: 'kpi-ventes',
        label: 'Ventes du jour',
        value: '9 600 MAD',
        detail: '6 dossiers enregistrés',
        statusText: '+4 % vs veille (démo)',
        statusTone: 'success',
        cardTone: 'primary',
        icon: 'sales'
      },
      {
        id: 'kpi-encaissements',
        label: 'Encaissements',
        value: '7 900 MAD',
        detail: 'Espèces & TPE magasin',
        statusText: '82 % encaissé',
        statusTone: 'success',
        cardTone: 'success',
        icon: 'cash'
      },
      {
        id: 'kpi-pretes',
        label: 'Commandes prêtes',
        value: '5',
        detail: 'Contrôle atelier validé',
        statusText: 'En attente de retrait',
        statusTone: 'primary',
        cardTone: 'primary',
        icon: 'ready'
      },
      {
        id: 'kpi-livraisons',
        label: 'Livraisons du jour',
        value: '4',
        detail: 'Remises magasin planifiées',
        statusText: '2 déjà livrées',
        statusTone: 'success',
        cardTone: 'accent',
        icon: 'delivery'
      },
      {
        id: 'kpi-echeances',
        label: 'Échéances dues',
        value: '2',
        detail: '2 150 MAD à recouvrer',
        statusText: 'Échéance proche',
        statusTone: 'warning',
        cardTone: 'warning',
        icon: 'due'
      },
      {
        id: 'kpi-stock',
        label: 'Alertes stock bas',
        value: '3',
        detail: 'Montures solaires & étuis',
        statusText: 'À réapprovisionner',
        statusTone: 'warning',
        cardTone: 'warning',
        icon: 'stock'
      }
    ],
    'ALL': [
      {
        id: 'kpi-ventes',
        label: 'Ventes du jour',
        value: '24 450 MAD',
        detail: '15 dossiers (2 magasins)',
        statusText: '+6,4 % vs veille (démo)',
        statusTone: 'success',
        cardTone: 'primary',
        icon: 'sales'
      },
      {
        id: 'kpi-encaissements',
        label: 'Encaissements',
        value: '19 100 MAD',
        detail: 'Consolidé MAG-A & MAG-B',
        statusText: '78 % encaissé',
        statusTone: 'success',
        cardTone: 'success',
        icon: 'cash'
      },
      {
        id: 'kpi-pretes',
        label: 'Commandes prêtes',
        value: '12',
        detail: '7 MAG-A · 5 MAG-B',
        statusText: 'En attente de retrait',
        statusTone: 'primary',
        cardTone: 'primary',
        icon: 'ready'
      },
      {
        id: 'kpi-livraisons',
        label: 'Livraisons du jour',
        value: '9',
        detail: '5 MAG-A · 4 MAG-B',
        statusText: '5 déjà livrées',
        statusTone: 'success',
        cardTone: 'accent',
        icon: 'delivery'
      },
      {
        id: 'kpi-echeances',
        label: 'Échéances dues',
        value: '5',
        detail: '6 500 MAD à recouvrer',
        statusText: '1 solde bloqué',
        statusTone: 'danger',
        cardTone: 'danger',
        icon: 'due'
      },
      {
        id: 'kpi-stock',
        label: 'Alertes stock bas',
        value: '7',
        detail: '4 MAG-A · 3 MAG-B',
        statusText: 'Réassort conseillé',
        statusTone: 'warning',
        cardTone: 'warning',
        icon: 'stock'
      }
    ]
  };

  const ORDERS = [
    {
      ref: 'CMD-2026-1048',
      client: 'Salma Benali',
      equipment: 'Monture acétate écaille + Verres anti-reflet',
      storeId: 'MAG-A',
      storeName: 'Magasin A',
      totalMad: 2850,
      dueMad: 0,
      dueState: 'zero',
      date: '24/12/2026',
      status: 'Prête'
    },
    {
      ref: 'CMD-2026-1047',
      client: 'Youssef El Idrissi',
      equipment: 'Monture titane + Verres progressifs',
      storeId: 'MAG-A',
      storeName: 'Magasin A',
      totalMad: 4200,
      dueMad: 2100,
      dueState: 'blocked',
      date: '24/12/2026',
      status: 'Avance payée'
    },
    {
      ref: 'CMD-2026-1046',
      client: 'Nadia Tazi',
      equipment: 'Monture solaire polarisée catégorie 3',
      storeId: 'MAG-B',
      storeName: 'Magasin B',
      totalMad: 1650,
      dueMad: 0,
      dueState: 'zero',
      date: '24/12/2026',
      status: 'Livrée'
    },
    {
      ref: 'CMD-2026-1045',
      client: 'Karim Chraibi',
      equipment: 'Monture métal léger + Verres amincis',
      storeId: 'MAG-B',
      storeName: 'Magasin B',
      totalMad: 3100,
      dueMad: 1200,
      dueState: 'pending',
      date: '23/12/2026',
      status: 'En atelier'
    },
    {
      ref: 'CMD-2026-1044',
      client: 'Fatima Zahra Alaoui',
      equipment: 'Monture acétate + Verres photochromiques',
      storeId: 'MAG-A',
      storeName: 'Magasin A',
      totalMad: 3450,
      dueMad: 950,
      dueState: 'pending',
      date: '23/12/2026',
      status: 'En atelier'
    },
    {
      ref: 'CMD-2026-1043',
      client: 'Mehdi Berrada',
      equipment: 'Monture optique classique + Traitement filtre lumière bleue',
      storeId: 'MAG-A',
      storeName: 'Magasin A',
      totalMad: 1950,
      dueMad: 0,
      dueState: 'zero',
      date: '23/12/2026',
      status: 'Livrée'
    },
    {
      ref: 'CMD-2026-1042',
      client: 'Hajar Kettani',
      equipment: 'Monture percée + Verres organiques traités',
      storeId: 'MAG-B',
      storeName: 'Magasin B',
      totalMad: 2700,
      dueMad: 0,
      dueState: 'zero',
      date: '22/12/2026',
      status: 'Prête'
    },
    {
      ref: 'CMD-2026-1041',
      client: 'Omar Sefrioui',
      equipment: 'Pack 2e paire solaire + Monture sport',
      storeId: 'MAG-B',
      storeName: 'Magasin B',
      totalMad: 2250,
      dueMad: 950,
      dueState: 'pending',
      date: '22/12/2026',
      status: 'Avance payée'
    }
  ];

  var CLIENTS = [
    {
      id: 'cli_001',
      code: 'CLI-2026-0101',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      full_name: 'Salma Benali',
      phone: '+212XXXXXXXXXX',
      email: 'salma.benali@exemple.ma',
      city: 'Casablanca',
      address: 'Bd Bir Anzarane, Maarif',
      last_visit: '2026-12-24',
      orders_count: 3,
      balance_due_mad: 0,
      notes: 'Préfère les montures acétate légères.'
    },
    {
      id: 'cli_002',
      code: 'CLI-2026-0102',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      full_name: 'Youssef El Idrissi',
      phone: '+212XXXXXXXXXX',
      email: 'y.elidrissi@exemple.ma',
      city: 'Casablanca',
      address: 'Rue Jura, Maarif',
      last_visit: '2026-12-24',
      orders_count: 2,
      balance_due_mad: 2100,
      notes: 'Règlement en 2 tranches convenu en magasin.'
    },
    {
      id: 'cli_003',
      code: 'CLI-2026-0103',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      full_name: 'Nadia Tazi',
      phone: '+212XXXXXXXXXX',
      email: 'nadia.tazi@exemple.ma',
      city: 'Rabat',
      address: 'Av. Fal Ould Oumeir, Agdal',
      last_visit: '2026-12-24',
      orders_count: 1,
      balance_due_mad: 0,
      notes: 'Client solaires polarisées.'
    },
    {
      id: 'cli_004',
      code: 'CLI-2026-0104',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      full_name: 'Karim Chraibi',
      phone: '+212XXXXXXXXXX',
      email: 'k.chraibi@exemple.ma',
      city: 'Rabat',
      address: 'Av. de France, Agdal',
      last_visit: '2026-12-23',
      orders_count: 2,
      balance_due_mad: 1200,
      notes: 'En attente de montage atelier.'
    },
    {
      id: 'cli_005',
      code: 'CLI-2026-0105',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      full_name: 'Fatima Zahra Alaoui',
      phone: '+212XXXXXXXXXX',
      email: 'fz.alaoui@exemple.ma',
      city: 'Casablanca',
      address: 'Quartier Racine',
      last_visit: '2026-12-23',
      orders_count: 4,
      balance_due_mad: 950,
      notes: 'Client fidèle depuis 2024.'
    },
    {
      id: 'cli_006',
      code: 'CLI-2026-0106',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      full_name: 'Mehdi Berrada',
      phone: '+212XXXXXXXXXX',
      email: 'm.berrada@exemple.ma',
      city: 'Casablanca',
      address: 'Bd d’Anfa',
      last_visit: '2026-12-23',
      orders_count: 1,
      balance_due_mad: 0,
      notes: ''
    },
    {
      id: 'cli_007',
      code: 'CLI-2026-0107',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      full_name: 'Hajar Kettani',
      phone: '+212XXXXXXXXXX',
      email: 'h.kettani@exemple.ma',
      city: 'Rabat',
      address: 'Quartier Hassan',
      last_visit: '2026-12-22',
      orders_count: 2,
      balance_due_mad: 0,
      notes: 'Prévenir par WhatsApp dès réception.'
    },
    {
      id: 'cli_008',
      code: 'CLI-2026-0108',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      full_name: 'Omar Sefrioui',
      phone: '+212XXXXXXXXXX',
      email: 'o.sefrioui@exemple.ma',
      city: 'Salé',
      address: 'Av. Mohammed V',
      last_visit: '2026-12-22',
      orders_count: 1,
      balance_due_mad: 950,
      notes: 'Pack 2e paire solaire.'
    }
  ];

  var PRESCRIPTIONS = [
    {
      id: 'prs_001',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_id: 'cli_001',
      client_name: 'Salma Benali',
      prescriber_name: 'Dr. M. Benjelloun (Externe)',
      prescription_date: '2026-12-18',
      od_sphere: '-1.50',
      od_cylinder: '-0.50',
      od_axis: '90°',
      od_addition: '—',
      og_sphere: '-1.25',
      og_cylinder: '-0.25',
      og_axis: '85°',
      og_addition: '—',
      pupillary_distance: '62 mm'
    },
    {
      id: 'prs_002',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_id: 'cli_002',
      client_name: 'Youssef El Idrissi',
      prescriber_name: 'Dr. K. Bennani (Externe)',
      prescription_date: '2026-12-20',
      od_sphere: '+1.25',
      od_cylinder: '-0.75',
      od_axis: '180°',
      od_addition: '+2.00',
      og_sphere: '+1.50',
      og_cylinder: '-0.50',
      og_axis: '175°',
      og_addition: '+2.00',
      pupillary_distance: '64 mm'
    },
    {
      id: 'prs_003',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      client_id: 'cli_004',
      client_name: 'Karim Chraibi',
      prescriber_name: 'Dr. S. Lahlou (Externe)',
      prescription_date: '2026-12-19',
      od_sphere: '-2.25',
      od_cylinder: '0.00',
      od_axis: '—',
      od_addition: '—',
      og_sphere: '-2.00',
      og_cylinder: '-0.50',
      og_axis: '10°',
      og_addition: '—',
      pupillary_distance: '63 mm'
    }
  ];

  var PAYMENTS = [
    {
      id: 'pay_001',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_id: 'cli_001',
      client_name: 'Salma Benali',
      order_ref: 'CMD-2026-1048',
      amount_mad: 2850,
      payment_method: 'TPE',
      paid_at: '2026-12-24',
      status: 'Encaissé'
    },
    {
      id: 'pay_002',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_id: 'cli_002',
      client_name: 'Youssef El Idrissi',
      order_ref: 'CMD-2026-1047',
      amount_mad: 2100,
      payment_method: 'Espèces',
      paid_at: '2026-12-24',
      status: 'Encaissé'
    },
    {
      id: 'pay_003',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      client_id: 'cli_003',
      client_name: 'Nadia Tazi',
      order_ref: 'CMD-2026-1046',
      amount_mad: 1650,
      payment_method: 'TPE',
      paid_at: '2026-12-24',
      status: 'Encaissé'
    },
    {
      id: 'pay_004',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      client_id: 'cli_004',
      client_name: 'Karim Chraibi',
      order_ref: 'CMD-2026-1045',
      amount_mad: 1900,
      payment_method: 'Virement',
      paid_at: '2026-12-23',
      status: 'Encaissé'
    },
    {
      id: 'pay_005',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_id: 'cli_005',
      client_name: 'Fatima Zahra Alaoui',
      order_ref: 'CMD-2026-1044',
      amount_mad: 2500,
      payment_method: 'Espèces',
      paid_at: '2026-12-23',
      status: 'Encaissé'
    },
    {
      id: 'pay_006',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      invoice_ref: 'FAC-2026-2006',
      client_id: 'cli_002',
      client_name: 'Youssef El Idrissi',
      order_ref: 'CMD-2026-1047',
      amount_mad: 2100,
      payment_method: 'Chèque',
      paid_at: '2026-12-28',
      status: 'En retard'
    },
    {
      id: 'pay_007',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      invoice_ref: 'FAC-2026-2007',
      client_id: 'cli_006',
      client_name: 'Karim Chraibi',
      order_ref: 'CMD-2026-1045',
      amount_mad: 1200,
      payment_method: 'Virement',
      paid_at: '2026-12-29',
      status: 'Échéance due'
    }
  ];

  var PRODUCTS = [
    {
      id: 'prd_001',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_name: 'Salma Benali',
      visit_date: '2026-12-24',
      sku: 'MNT-ACE-014',
      name: 'Monture Acétate Écaille Classic',
      category: 'Monture',
      brand: 'Ray-Ban',
      unit_price_mad: 1450,
      stock_qty: 8,
      min_stock_threshold: 3,
      is_active: true
    },
    {
      id: 'prd_002',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_name: 'Youssef El Idrissi',
      visit_date: '2026-12-20',
      sku: 'MNT-TIT-009',
      name: 'Monture Titane Ultra-Légère',
      category: 'Monture',
      brand: 'Silhouette',
      unit_price_mad: 2200,
      stock_qty: 2,
      min_stock_threshold: 3,
      is_active: true
    },
    {
      id: 'prd_003',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_name: 'Salma Benali',
      visit_date: '2026-12-24',
      sku: 'VRR-AR-167',
      name: 'Verre Organique 1.67 Anti-Reflet Bleu',
      category: 'Verre',
      brand: 'Essilor',
      unit_price_mad: 650,
      stock_qty: 14,
      min_stock_threshold: 6,
      is_active: true
    },
    {
      id: 'prd_004',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_name: 'Youssef El Idrissi',
      visit_date: '2026-12-20',
      sku: 'VRR-PRG-160',
      name: 'Verre Progressif Indice 1.60',
      category: 'Verre',
      brand: 'Zeiss',
      unit_price_mad: 1800,
      stock_qty: 2,
      min_stock_threshold: 4,
      is_active: true
    },
    {
      id: 'prd_005',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_name: 'Nadia Tazi',
      visit_date: '2026-12-23',
      sku: 'SOL-POL-021',
      name: 'Solaire Polarisée Catégorie 3 Noir',
      category: 'Solaire',
      brand: 'Polaroid',
      unit_price_mad: 950,
      stock_qty: 0,
      min_stock_threshold: 3,
      is_active: true
    },
    {
      id: 'prd_006',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      client_name: 'Nadia Tazi',
      visit_date: '2026-12-23',
      sku: 'ACC-ETU-004',
      name: 'Étui rigide microfibre OPTIGEST',
      category: 'Accessoire',
      brand: 'Atelier',
      unit_price_mad: 90,
      stock_qty: 3,
      min_stock_threshold: 5,
      is_active: true
    },
    {
      id: 'prd_007',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      client_name: 'Karim Chraibi',
      visit_date: '2026-12-19',
      sku: 'MNT-MET-018',
      name: 'Monture Métal Doré Fin',
      category: 'Monture',
      brand: 'Vogue',
      unit_price_mad: 1250,
      stock_qty: 6,
      min_stock_threshold: 3,
      is_active: true
    },
    {
      id: 'prd_008',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      client_name: 'Kenza Berrada',
      visit_date: '2026-12-21',
      sku: 'SOL-AVI-005',
      name: 'Solaire Aviateur Verre Minéral',
      category: 'Solaire',
      brand: 'Ray-Ban',
      unit_price_mad: 1650,
      stock_qty: 2,
      min_stock_threshold: 3,
      is_active: true
    },
    {
      id: 'prd_009',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      client_name: 'Karim Chraibi',
      visit_date: '2026-12-19',
      sku: 'LEN-HYD-030',
      name: 'Boîte 30 Lentilles Journalières Confort',
      category: 'Lentille',
      brand: 'Alcon',
      unit_price_mad: 320,
      stock_qty: 12,
      min_stock_threshold: 5,
      is_active: true
    },
    {
      id: 'prd_010',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      client_name: 'Kenza Berrada',
      visit_date: '2026-12-21',
      sku: 'ACC-SPR-002',
      name: 'Spray Nettoyant Anti-Buée 60 ml',
      category: 'Accessoire',
      brand: 'Atelier',
      unit_price_mad: 65,
      stock_qty: 2,
      min_stock_threshold: 6,
      is_active: true
    }
  ];

  var DELIVERIES = [
    {
      id: 'del_001',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      order_ref: 'CMD-2026-1048',
      client_id: 'cli_001',
      client_name: 'Salma Benali',
      equipment_summary: 'Monture acétate écaille + Verres anti-reflet',
      scheduled_date: '2026-12-27',
      quality_checked: true,
      status: 'Prête',
      notes: 'Ajustage branches vérifié.'
    },
    {
      id: 'del_002',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      order_ref: 'CMD-2026-1044',
      client_id: 'cli_005',
      client_name: 'Fatima Zahra Alaoui',
      equipment_summary: 'Monture acétate + Verres photochromiques',
      scheduled_date: '2026-12-28',
      quality_checked: false,
      status: 'Planifiée',
      notes: 'En attente de contrôle atelier.'
    },
    {
      id: 'del_003',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      order_ref: 'CMD-2026-1043',
      client_id: 'cli_006',
      client_name: 'Mehdi Berrada',
      equipment_summary: 'Monture optique classique + Traitement filtre lumière bleue',
      scheduled_date: '2026-12-23',
      quality_checked: true,
      status: 'Livrée',
      notes: 'Remis en main propre avec étui.'
    },
    {
      id: 'del_004',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      order_ref: 'CMD-2026-1046',
      client_id: 'cli_003',
      client_name: 'Nadia Tazi',
      equipment_summary: 'Monture solaire polarisée catégorie 3',
      scheduled_date: '2026-12-24',
      quality_checked: true,
      status: 'Livrée',
      notes: 'Client satisfait.'
    },
    {
      id: 'del_005',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      order_ref: 'CMD-2026-1042',
      client_id: 'cli_007',
      client_name: 'Hajar Kettani',
      equipment_summary: 'Monture percée + Verres organiques traités',
      scheduled_date: '2026-12-27',
      quality_checked: true,
      status: 'Prête',
      notes: 'Rappel WhatsApp à envoyer.'
    }
  ];

  var CLIENT_LEDGER = [
    { id: 'clg_001', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-12-27', doc_ref: 'FAC-2026-2008', client_name: 'Salma Benali', total_mad: 2850, received_mad: 2850, payment_method: 'Carte', status: 'Soldé' },
    { id: 'clg_002', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-12-27', doc_ref: 'CMD-2026-1047', client_name: 'Youssef El Idrissi', total_mad: 4200, received_mad: 2100, payment_method: 'Espèces', status: 'Partiel' },
    { id: 'clg_003', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-12-24', doc_ref: 'FAC-2026-2001', client_name: 'Mehdi Berrada', total_mad: 1950, received_mad: 1950, payment_method: 'Virement', status: 'Soldé' },
    { id: 'clg_004', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-12-20', doc_ref: 'CMD-2026-1044', client_name: 'Fatima Zahra Alaoui', total_mad: 3450, received_mad: 2500, payment_method: 'Espèces', status: 'Partiel' },
    { id: 'clg_005', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-12-12', doc_ref: 'CMD-2026-1031', client_name: 'Amina Mansouri', total_mad: 1800, received_mad: 0, payment_method: 'Chèque', status: 'Impayé' },
    { id: 'clg_006', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-11-18', doc_ref: 'FAC-2026-1890', client_name: 'Salma Benali', total_mad: 3100, received_mad: 3100, payment_method: 'Carte', status: 'Soldé' },
    { id: 'clg_007', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-10-10', doc_ref: 'FAC-2026-1740', client_name: 'Youssef El Idrissi', total_mad: 2600, received_mad: 2600, payment_method: 'Espèces', status: 'Soldé' },
    { id: 'clg_008', tenant_id: 'demo-tenant', store_id: 'MAG-B', date: '2026-12-27', doc_ref: 'FAC-2026-2003', client_name: 'Nadia Tazi', total_mad: 1650, received_mad: 1650, payment_method: 'Carte', status: 'Soldé' },
    { id: 'clg_009', tenant_id: 'demo-tenant', store_id: 'MAG-B', date: '2026-12-23', doc_ref: 'CMD-2026-1045', client_name: 'Karim Chraibi', total_mad: 3100, received_mad: 1900, payment_method: 'Virement', status: 'Partiel' },
    { id: 'clg_010', tenant_id: 'demo-tenant', store_id: 'MAG-B', date: '2026-12-15', doc_ref: 'FAC-2026-1988', client_name: 'Hajar Kettani', total_mad: 2700, received_mad: 2700, payment_method: 'Espèces', status: 'Soldé' },
    { id: 'clg_011', tenant_id: 'demo-tenant', store_id: 'MAG-B', date: '2026-12-08', doc_ref: 'CMD-2026-1041', client_name: 'Omar Sefrioui', total_mad: 2250, received_mad: 1300, payment_method: 'Chèque', status: 'Partiel' },
    { id: 'clg_012', tenant_id: 'demo-tenant', store_id: 'MAG-B', date: '2026-11-22', doc_ref: 'FAC-2026-1910', client_name: 'Nadia Tazi', total_mad: 2400, received_mad: 2400, payment_method: 'Carte', status: 'Soldé' }
  ];

  var SUPPLIER_LEDGER = [
    { id: 'sup_001', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-12-27', supplier_name: 'Essilor Maroc', invoice_ref: 'FRN-ESS-4412', total_mad: 4500, paid_mad: 4500, payment_method: 'Virement', status: 'Payé' },
    { id: 'sup_002', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-12-22', supplier_name: 'Luxottica Distribution', invoice_ref: 'FRN-LUX-1190', total_mad: 6800, paid_mad: 3400, payment_method: 'Chèque', status: 'Partiel' },
    { id: 'sup_003', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-12-14', supplier_name: 'Zeiss Vision Care', invoice_ref: 'FRN-ZEI-0891', total_mad: 3200, paid_mad: 0, payment_method: 'Virement', status: 'À payer' },
    { id: 'sup_004', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-11-19', supplier_name: 'Essilor Maroc', invoice_ref: 'FRN-ESS-4205', total_mad: 3900, paid_mad: 3900, payment_method: 'Virement', status: 'Payé' },
    { id: 'sup_005', tenant_id: 'demo-tenant', store_id: 'MAG-A', date: '2026-10-12', supplier_name: 'Safilo Group', invoice_ref: 'FRN-SAF-0318', total_mad: 2800, paid_mad: 2800, payment_method: 'Chèque', status: 'Payé' },
    { id: 'sup_006', tenant_id: 'demo-tenant', store_id: 'MAG-B', date: '2026-12-27', supplier_name: 'Alcon Maroc', invoice_ref: 'FRN-ALC-7712', total_mad: 2100, paid_mad: 2100, payment_method: 'Virement', status: 'Payé' },
    { id: 'sup_007', tenant_id: 'demo-tenant', store_id: 'MAG-B', date: '2026-12-16', supplier_name: 'Luxottica Distribution', invoice_ref: 'FRN-LUX-1155', total_mad: 4900, paid_mad: 2000, payment_method: 'Chèque', status: 'Partiel' },
    { id: 'sup_008', tenant_id: 'demo-tenant', store_id: 'MAG-B', date: '2026-11-20', supplier_name: 'Essilor Maroc', invoice_ref: 'FRN-ESS-4219', total_mad: 3100, paid_mad: 3100, payment_method: 'Virement', status: 'Payé' }
  ];

  var REMINDERS = [
    {
      id: 'rem_001',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      order_ref: 'CMD-2026-1048',
      client_id: 'cli_001',
      client_name: 'Salma Benali',
      phone: '+212XXXXXXXXXX',
      visit_date: '2026-12-27',
      channel: 'WhatsApp',
      reminder_type: 'Commande prête',
      scheduled_date: '2026-12-28',
      due_mad: 0,
      status: 'À envoyer',
      message: 'Bonjour Salma Benali, votre équipement optique (CMD-2026-1048) est prêt en magasin. Vous pouvez passer le retirer quand vous le souhaitez.'
    },
    {
      id: 'rem_002',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      order_ref: 'CMD-2026-1047',
      client_id: 'cli_002',
      client_name: 'Youssef El Idrissi',
      phone: '+212XXXXXXXXXX',
      visit_date: '2026-12-27',
      channel: 'WhatsApp',
      reminder_type: 'Échéance / Solde dû',
      scheduled_date: '2026-12-30',
      due_mad: 2100,
      status: 'Planifié',
      message: 'Bonjour Youssef El Idrissi, rappel concernant votre dossier CMD-2026-1047 : un solde de 2 100 MAD reste à régler lors du retrait.'
    },
    {
      id: 'rem_003',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-A',
      order_ref: 'CMD-2026-1044',
      client_id: 'cli_004',
      client_name: 'Fatima Zahra Alaoui',
      phone: '+212XXXXXXXXXX',
      visit_date: '2026-12-20',
      channel: 'SMS',
      reminder_type: 'Commande prête',
      scheduled_date: '2026-12-27',
      due_mad: 950,
      status: 'Envoyé',
      message: 'OPTIGEST : Bonjour Fatima Zahra Alaoui, vos lunettes (CMD-2026-1044) sont prêtes en magasin.'
    },
    {
      id: 'rem_004',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      order_ref: 'CMD-2026-1042',
      client_id: 'cli_007',
      client_name: 'Hajar Kettani',
      phone: '+212XXXXXXXXXX',
      visit_date: '2026-12-27',
      channel: 'WhatsApp',
      reminder_type: 'Commande prête',
      scheduled_date: '2026-12-28',
      due_mad: 0,
      status: 'À envoyer',
      message: 'Bonjour Hajar Kettani, votre commande CMD-2026-1042 est prête en magasin. À très bientôt !'
    },
    {
      id: 'rem_005',
      tenant_id: 'demo-tenant',
      store_id: 'MAG-B',
      order_ref: 'CMD-2026-1045',
      client_id: 'cli_006',
      client_name: 'Karim Chraibi',
      phone: '+212XXXXXXXXXX',
      visit_date: '2026-12-23',
      channel: 'SMS',
      reminder_type: 'Échéance / Solde dû',
      scheduled_date: '2026-12-29',
      due_mad: 1200,
      status: 'Planifié',
      message: 'OPTIGEST : Bonjour Karim Chraibi, rappel d’échéance pour la commande CMD-2026-1045 (reste 1 200 MAD).'
    }
  ];

  function formatMad(amount) {
    return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' MAD';
  }

  window.OPTIGEST_DATA = {
    MODULES: MODULES,
    STORES: STORES,
    KPI_BY_STORE: KPI_BY_STORE,
    SALES_SERIES: {
      labels14: SALES_LABELS_14D,
      'MAG-A': SALES_MAG_A_14D,
      'MAG-B': SALES_MAG_B_14D,
      'ALL': SALES_ALL_14D
    },
    ORDERS: ORDERS,
    CLIENTS: CLIENTS,
    PRESCRIPTIONS: PRESCRIPTIONS,
    PAYMENTS: PAYMENTS,
    PRODUCTS: PRODUCTS,
    DELIVERIES: DELIVERIES,
    REMINDERS: REMINDERS,
    CLIENT_LEDGER: CLIENT_LEDGER,
    SUPPLIER_LEDGER: SUPPLIER_LEDGER,
    formatMad: formatMad
  };
})();
