/* ==========================================================================
   OPTIGEST v3.0 — Module : Prescriptions
   Feuille complète de saisie, archivage, recherche, modification et suppression
   des prescriptions optiques (7 sections, calculs temps réel, signature).
   Isolation multi-magasin (tenant_id / store_id) via localDb / Firestore.
   Aucun diagnostic médical affiché ou suggéré.
   ========================================================================== */

(function () {
  'use strict';

  var INSURANCE_OPTIONS = [
    'Aucune',
    'CNOPS',
    'CNSS',
    'AMO',
    'RMA',
    'Wafa Assurance',
    'AXA Assurance',
    'Allianz',
    'Sanlam',
    'AtlantaSanad',
    'Autre'
  ];

  var OLD_EQUIPMENT_OPTIONS = [
    'Lunettes',
    'Lentilles',
    'Lunettes + Lentilles',
    'Premier équipement'
  ];

  var ACTIVITIES_OPTIONS = [
    'Écrans',
    'Lecture',
    'Conduite',
    'Sport',
    'Plein air',
    'Conduite de nuit'
  ];

  var PRESCRIBER_TYPE_OPTIONS = ['Ophtalmologiste', 'Optométriste'];

  var PRISM_BASE_OPTIONS = [
    'Aucune',
    'Supérieure (H)',
    'Inférieure (B)',
    'Nasale (IN)',
    'Temporale (EX)'
  ];

  var LENS_TYPE_OPTIONS = [
    'Unifocal loin',
    'Unifocal près',
    'Progressif',
    'Dégressif / Bureau',
    'Freination myopie',
    'Solaire à la vue',
    'Plan (sans correction)'
  ];

  var LENS_MATERIAL_OPTIONS = [
    'Organique 1.5',
    'Organique 1.6',
    'Organique 1.67',
    'Organique 1.74',
    'Polycarbonate',
    'Minéral'
  ];

  var LENS_TREATMENT_OPTIONS = [
    'Antireflet',
    'Anti-rayures',
    'Anti-lumière bleue',
    'Photochromique / Transitions',
    'Teinté solaire',
    'Polarisé',
    'Hydrophobe / Oléophobe',
    'Miroité'
  ];

  var LENS_BRAND_OPTIONS = [
    'Essilor',
    'Zeiss',
    'Hoya',
    'Rodenstock',
    'Nikon',
    'Seiko',
    'Novacel',
    'Optiswiss',
    'Kodak',
    'Indo',
    'Shamir',
    'Autre'
  ];

  var ALL_LENS_RANGES = [
    'Varilux',
    'Eyezen',
    'Crizal',
    'Stellest',
    'Transitions',
    'SmartLife',
    'DriveSafe',
    'MyoCare',
    'DuraVision',
    'Hoyalux iD',
    'MiYOSMART',
    'Hi-Vision',
    'Sensity',
    'B.I.G. EXACT',
    'SRC',
    'Volcane',
    'Leica Eyecare',
    'SWISSVARIO',
    'NEARIS',
    'SMYLE',
    'Autre'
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

  var FRAME_ORIGIN_OPTIONS = [
    'Monture magasin',
    'Monture fournie par le client (Bon état)',
    'Monture fournie par le client (Usagée / À vérifier)'
  ];

  var COLOR_GROUPS = [
    {
      label: '1. Couleurs classiques / unies',
      items: [
        { name: 'Noir', css: '#111827' },
        { name: 'Noir mat', css: '#374151' },
        { name: 'Blanc', css: '#F9FAFB' },
        { name: 'Gris', css: '#9CA3AF' },
        { name: 'Gris anthracite', css: '#4B5563' },
        { name: 'Bleu marine', css: '#1E3A8A' },
        { name: 'Bleu roi', css: '#2563EB' },
        { name: 'Bleu ciel', css: '#38BDF8' },
        { name: 'Rouge', css: '#DC2626' },
        { name: 'Bordeaux', css: '#7F1D1D' },
        { name: 'Vert émeraude', css: '#059669' },
        { name: 'Vert kaki', css: '#4D7C0F' },
        { name: 'Rose', css: '#EC4899' },
        { name: 'Violet', css: '#7C3AED' },
        { name: 'Marron', css: '#78350F' },
        { name: 'Beige', css: '#E7D8C9' },
        { name: 'Doré', css: 'linear-gradient(135deg,#D4AF37,#FDE68A)' },
        { name: 'Argenté', css: 'linear-gradient(135deg,#9CA3AF,#F3F4F6)' },
        { name: 'Cuivre / Bronze', css: 'linear-gradient(135deg,#92400E,#D97706)' },
        { name: 'Champagne', css: '#F3E5AB' },
        { name: 'Transparent / Cristal', css: 'linear-gradient(135deg,#E2E8F0,#FFFFFF)' }
      ]
    },
    {
      label: '2. Effets & matières optiques',
      items: [
        { name: 'Écaille (Tortoise) foncée', css: 'linear-gradient(135deg,#3B1D0A,#78350F,#1F1209)' },
        { name: 'Écaille claire / miel', css: 'linear-gradient(135deg,#92400E,#F59E0B,#78350F)' },
        { name: 'Havane', css: 'linear-gradient(135deg,#5C2D16,#9A4D23)' },
        { name: 'Bois naturel', css: 'linear-gradient(135deg,#854D0E,#CA8A04)' },
        { name: 'Nacre', css: 'linear-gradient(135deg,#F8FAFC,#FCE7F3,#E0F2FE)' }
      ]
    },
    {
      label: '3. Dégradés montures',
      items: [
        { name: 'Dégradé Noir → Transparent', css: 'linear-gradient(180deg,#111827 25%,#F8FAFC 100%)' },
        { name: 'Dégradé Écaille → Miel', css: 'linear-gradient(180deg,#451A03 25%,#F59E0B 100%)' },
        { name: 'Dégradé Bleu marine → Ciel', css: 'linear-gradient(180deg,#1E3A8A 25%,#7DD3FC 100%)' },
        { name: 'Dégradé Bordeaux → Rose', css: 'linear-gradient(180deg,#7F1D1D 25%,#F9A8D4 100%)' },
        { name: 'Dégradé Brun → Beige', css: 'linear-gradient(180deg,#78350F 25%,#F5E6D3 100%)' },
        { name: 'Dégradé Gris → Cristal', css: 'linear-gradient(180deg,#4B5563 25%,#F1F5F9 100%)' }
      ]
    },
    {
      label: '4. Teintes & dégradés verres solaires',
      items: [
        { name: 'Gris uni', css: '#6B7280' },
        { name: 'Vert G15', css: '#365314' },
        { name: 'Brun uni', css: '#713F12' },
        { name: 'Dégradé Gris', css: 'linear-gradient(180deg,#4B5563 20%,#E5E7EB 100%)' },
        { name: 'Dégradé Brun', css: 'linear-gradient(180deg,#713F12 20%,#FDE68A 100%)' },
        { name: 'Dégradé Bleu', css: 'linear-gradient(180deg,#1D4ED8 20%,#BAE6FD 100%)' },
        { name: 'Dégradé Rose', css: 'linear-gradient(180deg,#BE185D 20%,#FBCFE8 100%)' },
        { name: 'Dégradé Violet', css: 'linear-gradient(180deg,#6D28D9 20%,#DDD6FE 100%)' },
        { name: 'Miroir Bleu', css: 'linear-gradient(135deg,#0284C7,#38BDF8,#0369A1)' },
        { name: 'Miroir Argent', css: 'linear-gradient(135deg,#94A3B8,#F8FAFC,#64748B)' },
        { name: 'Miroir Or', css: 'linear-gradient(135deg,#B45309,#FDE047,#CA8A04)' }
      ]
    }
  ];

  function findColorEntry(val) {
    var v = String(val || '').trim();
    for (var i = 0; i < COLOR_GROUPS.length; i++) {
      var items = COLOR_GROUPS[i].items;
      for (var j = 0; j < items.length; j++) {
        if (items[j].name === v) return items[j];
      }
    }
    return null;
  }

  function getColorSwatchCss(val) {
    var entry = findColorEntry(val);
    return entry ? entry.css : '#E2E8F0';
  }

  function buildColorSelectOptions(selectedVal) {
    var v = String(selectedVal || '').trim();
    var isPreset = Boolean(findColorEntry(v));
    var html = '<option value="">-- Sélectionner une couleur --</option>';
    COLOR_GROUPS.forEach(function (grp) {
      html += '<optgroup label="' + escapeHtml(grp.label) + '">';
      grp.items.forEach(function (item) {
        var sel = item.name === v ? ' selected' : '';
        html += '<option value="' + escapeHtml(item.name) + '"' + sel + '>' + escapeHtml(item.name) + '</option>';
      });
      html += '</optgroup>';
    });
    var otherSel = v && !isPreset ? ' selected' : '';
    html += '<option value="Autre"' + otherSel + '>Autre / Personnalisée</option>';
    return html;
  }

  var FRAME_CATEGORY_OPTIONS = [
    'Classiques',
    'Luxe et couture',
    'Créateurs',
    'Sport et solaire',
    'Sans marque / Générique'
  ];

  var FRAME_BRAND_OPTIONS = [
    'Ray-Ban',
    'Emporio Armani',
    'Ralph Lauren',
    'Carrera',
    'Police',
    'Polaroid',
    'Gucci',
    'Dolce & Gabbana',
    'Marc Jacobs',
    'Hugo Boss',
    'Guess',
    'Etnia Barcelona',
    'Götti',
    'Lunor',
    'Jacques Durand',
    'Clément Lunetier',
    'Oliver Goldsmith',
    'Julbo',
    'Maui Jim',
    'Vuarnet',
    'Randolph',
    'Autre'
  ];

  var FRAME_MATERIAL_OPTIONS = [
    'Acétate',
    'Métal',
    'Titane',
    'Injecté',
    'Combinée (Acétate/Métal)',
    'Bois / Corne'
  ];

  var FRAME_MOUNT_TYPE_OPTIONS = ['Cerclé', 'Demi-cerclé (Nylor)', 'Percé'];

  var ORDER_STATUS_OPTIONS = [
    'En attente',
    'Commandée au laboratoire',
    'En cours de montage',
    'Prête en magasin',
    'Livrée'
  ];

  var DRAFT_STORAGE_KEY = 'optigest_prs_draft_v1';

  var localState = {
    loadedId: null,
    selectedClientKey: '',
    selectedPrescriptionId: '',
    feedback: null, // { type: 'error' | 'success', message: string }
    confirmDeleteOpen: false,
    activeDemoIndex: -1,
    nextDemoCursor: 0,
    form: null
  };

  var DEMO_PRESCRIPTION_PROFILES = [
    {
      shortLabel: '1 · Progressif',
      summary: 'Progressif · Essilor Varilux · Organique 1.67',
      deliveryDays: 5,
      data: {
        last_name: 'Benali',
        first_name: 'Salma',
        address: '24, Rue Oued Ziz, Agdal, Rabat',
        phone: '06 61 45 78 90',
        email: 'salma.benali@exemple.ma',
        insurance: 'CNOPS',

        old_equipment: 'Lunettes',
        old_correction: 'OD -1.25 (-0.50) 90° / OG -1.00 (-0.25) 85°',
        activities: ['Écrans', 'Conduite', 'Lecture'],

        prescriber_name: 'Dr. M. Benjelloun',
        prescriber_type: 'Ophtalmologiste',
        od_sphere: '-1.50',
        od_cylinder: '-0.50',
        od_axis: '90',
        od_addition: '1.25',
        od_prism: '',
        od_prism_base: 'Aucune',
        og_sphere: '-1.25',
        og_cylinder: '-0.25',
        og_axis: '85',
        og_addition: '1.25',
        og_prism: '',
        og_prism_base: 'Aucune',

        ep_far_od: '31.5',
        ep_far_og: '31.0',
        ep_near_od: '29.5',
        ep_near_og: '29.0',
        height_od: '19.0',
        height_og: '19.0',
        vertex_distance: '12.0',
        pantoscopic_angle: '8',
        frame_wrap_angle: '5',

        lens_type: 'Progressif',
        lens_material: 'Organique 1.67',
        lens_treatments: ['Antireflet', 'Anti-lumière bleue', 'Hydrophobe / Oléophobe'],
        lens_brand: 'Essilor',
        lens_range: 'Varilux',

        frame_origin: 'Monture magasin',
        frame_category: 'Classiques',
        frame_brand: 'Ray-Ban',
        frame_model_ref: 'RB5154',
        frame_color_code: 'Noir',
        frame_material: 'Combinée (Acétate/Métal)',
        frame_mount_type: 'Cerclé',
        frame_calibre: '51',
        frame_bridge: '21',
        frame_temple: '145',

        price_frame: '1450',
        price_lens_od: '950',
        price_lens_og: '950',
        discount_value: '10',
        discount_type: '%',
        insurance_coverage: '800',
        advance_paid: '1000',
        order_status: 'Commandée au laboratoire',
        signature_agreed: true
      }
    },
    {
      shortLabel: '2 · Forte myopie',
      summary: 'Unifocal loin · Zeiss SmartLife · Organique 1.74',
      deliveryDays: 4,
      data: {
        last_name: 'El Idrissi',
        first_name: 'Youssef',
        address: '112, Bd d’Anfa, Maârif, Casablanca',
        phone: '06 62 18 34 55',
        email: 'y.elidrissi@exemple.ma',
        insurance: 'CNSS',

        old_equipment: 'Lunettes + Lentilles',
        old_correction: 'OD -4.75 (-1.00) 175° / OG -5.25 (-1.25) 10°',
        activities: ['Écrans', 'Conduite', 'Conduite de nuit'],

        prescriber_name: 'Dr. K. Alaoui',
        prescriber_type: 'Ophtalmologiste',
        od_sphere: '-5.25',
        od_cylinder: '-1.00',
        od_axis: '175',
        od_addition: '',
        od_prism: '',
        od_prism_base: 'Aucune',
        og_sphere: '-5.75',
        og_cylinder: '-1.25',
        og_axis: '10',
        og_addition: '',
        og_prism: '',
        og_prism_base: 'Aucune',

        ep_far_od: '33.0',
        ep_far_og: '32.5',
        ep_near_od: '31.0',
        ep_near_og: '30.5',
        height_od: '21.5',
        height_og: '21.5',
        vertex_distance: '12.5',
        pantoscopic_angle: '9',
        frame_wrap_angle: '4',

        lens_type: 'Unifocal loin',
        lens_material: 'Organique 1.74',
        lens_treatments: ['Antireflet', 'Anti-rayures', 'Hydrophobe / Oléophobe'],
        lens_brand: 'Zeiss',
        lens_range: 'SmartLife',

        frame_origin: 'Monture magasin',
        frame_category: 'Luxe et couture',
        frame_brand: 'Hugo Boss',
        frame_model_ref: 'BOSS-1345',
        frame_color_code: 'Dégradé Bleu marine → Ciel',
        frame_material: 'Titane',
        frame_mount_type: 'Demi-cerclé (Nylor)',
        frame_calibre: '53',
        frame_bridge: '18',
        frame_temple: '145',

        price_frame: '1890',
        price_lens_od: '1150',
        price_lens_og: '1150',
        discount_value: '200',
        discount_type: 'MAD',
        insurance_coverage: '1200',
        advance_paid: '1500',
        order_status: 'En cours de montage',
        signature_agreed: true
      }
    },
    {
      shortLabel: '3 · Enfant myopie',
      summary: 'Freination myopie · Hoya MiYOSMART · Polycarbonate',
      deliveryDays: 3,
      data: {
        last_name: 'Mansouri',
        first_name: 'Kenza',
        address: 'Rés. Les Jardins, Guéliz, Marrakech',
        phone: '06 68 72 91 04',
        email: 'parent.mansouri@exemple.ma',
        insurance: 'Wafa Assurance',

        old_equipment: 'Premier équipement',
        old_correction: 'Premier équipement scolaire',
        activities: ['Lecture', 'Écrans', 'Sport'],

        prescriber_name: 'Dr. N. Chraibi',
        prescriber_type: 'Ophtalmologiste',
        od_sphere: '-2.00',
        od_cylinder: '-0.50',
        od_axis: '180',
        od_addition: '',
        od_prism: '',
        od_prism_base: 'Aucune',
        og_sphere: '-2.25',
        og_cylinder: '-0.25',
        og_axis: '5',
        og_addition: '',
        og_prism: '',
        og_prism_base: 'Aucune',

        ep_far_od: '27.5',
        ep_far_og: '27.5',
        ep_near_od: '26.0',
        ep_near_og: '26.0',
        height_od: '17.5',
        height_og: '17.5',
        vertex_distance: '11.5',
        pantoscopic_angle: '7',
        frame_wrap_angle: '4',

        lens_type: 'Freination myopie',
        lens_material: 'Polycarbonate',
        lens_treatments: ['Antireflet', 'Anti-rayures', 'Hydrophobe / Oléophobe'],
        lens_brand: 'Hoya',
        lens_range: 'MiYOSMART',

        frame_origin: 'Monture magasin',
        frame_category: 'Créateurs',
        frame_brand: 'Etnia Barcelona',
        frame_model_ref: 'KIDS-402',
        frame_color_code: 'Dégradé Bordeaux → Rose',
        frame_material: 'Acétate',
        frame_mount_type: 'Cerclé',
        frame_calibre: '46',
        frame_bridge: '16',
        frame_temple: '130',

        price_frame: '790',
        price_lens_od: '1250',
        price_lens_og: '1250',
        discount_value: '5',
        discount_type: '%',
        insurance_coverage: '1500',
        advance_paid: '800',
        order_status: 'Prête en magasin',
        signature_agreed: true
      }
    },
    {
      shortLabel: '4 · Bureau',
      summary: 'Dégressif / Bureau · Rodenstock B.I.G. EXACT · 1.6',
      deliveryDays: 6,
      data: {
        last_name: 'Berrada',
        first_name: 'Hassan',
        address: '8, Avenue Mohammed VI, Tanger',
        phone: '06 61 90 12 48',
        email: 'h.berrada@exemple.ma',
        insurance: 'AXA Assurance',

        old_equipment: 'Lunettes',
        old_correction: 'OD +1.00 / OG +1.25 (Add 1.75)',
        activities: ['Écrans', 'Lecture'],

        prescriber_name: 'Dr. A. Tazi',
        prescriber_type: 'Optométriste',
        od_sphere: '+1.25',
        od_cylinder: '-0.25',
        od_axis: '45',
        od_addition: '2.00',
        od_prism: '',
        od_prism_base: 'Aucune',
        og_sphere: '+1.50',
        og_cylinder: '-0.50',
        og_axis: '135',
        og_addition: '2.00',
        og_prism: '',
        og_prism_base: 'Aucune',

        ep_far_od: '32.5',
        ep_far_og: '32.0',
        ep_near_od: '30.0',
        ep_near_og: '29.5',
        height_od: '20.0',
        height_og: '20.0',
        vertex_distance: '12.0',
        pantoscopic_angle: '10',
        frame_wrap_angle: '6',

        lens_type: 'Dégressif / Bureau',
        lens_material: 'Organique 1.6',
        lens_treatments: ['Antireflet', 'Anti-lumière bleue'],
        lens_brand: 'Rodenstock',
        lens_range: 'B.I.G. EXACT',

        frame_origin: 'Monture magasin',
        frame_category: 'Créateurs',
        frame_brand: 'Lunor',
        frame_model_ref: 'A5-234',
        frame_color_code: 'Écaille (Tortoise) foncée',
        frame_material: 'Acétate',
        frame_mount_type: 'Cerclé',
        frame_calibre: '49',
        frame_bridge: '20',
        frame_temple: '145',

        price_frame: '2200',
        price_lens_od: '820',
        price_lens_og: '820',
        discount_value: '150',
        discount_type: 'MAD',
        insurance_coverage: '1000',
        advance_paid: '1200',
        order_status: 'En attente',
        signature_agreed: false
      }
    },
    {
      shortLabel: '5 · Solaire vue',
      summary: 'Solaire à la vue polarisé · Zeiss DriveSafe · 1.6',
      deliveryDays: 2,
      data: {
        last_name: 'Chraibi',
        first_name: 'Nadia',
        address: '45, Rue Ibn Sina, Ville Nouvelle, Fès',
        phone: '06 64 33 56 19',
        email: 'nadia.chraibi@exemple.ma',
        insurance: 'RMA',

        old_equipment: 'Lunettes',
        old_correction: 'OD -0.75 / OG -1.00',
        activities: ['Plein air', 'Conduite', 'Sport'],

        prescriber_name: 'Dr. S. Lahlou',
        prescriber_type: 'Ophtalmologiste',
        od_sphere: '-1.00',
        od_cylinder: '-0.25',
        od_axis: '110',
        od_addition: '',
        od_prism: '',
        od_prism_base: 'Aucune',
        og_sphere: '-1.25',
        og_cylinder: '-0.50',
        og_axis: '70',
        og_addition: '',
        og_prism: '',
        og_prism_base: 'Aucune',

        ep_far_od: '30.5',
        ep_far_og: '30.0',
        ep_near_od: '28.5',
        ep_near_og: '28.0',
        height_od: '22.0',
        height_og: '22.0',
        vertex_distance: '13.0',
        pantoscopic_angle: '8',
        frame_wrap_angle: '8',

        lens_type: 'Solaire à la vue',
        lens_material: 'Organique 1.6',
        lens_treatments: ['Polarisé', 'Teinté solaire', 'Antireflet', 'Hydrophobe / Oléophobe'],
        lens_brand: 'Zeiss',
        lens_range: 'DriveSafe',

        frame_origin: 'Monture magasin',
        frame_category: 'Sport et solaire',
        frame_brand: 'Maui Jim',
        frame_model_ref: 'MJ-808',
        frame_color_code: 'Dégradé Écaille → Miel',
        frame_material: 'Injecté',
        frame_mount_type: 'Cerclé',
        frame_calibre: '55',
        frame_bridge: '18',
        frame_temple: '140',

        price_frame: '1650',
        price_lens_od: '780',
        price_lens_og: '780',
        discount_value: '10',
        discount_type: '%',
        insurance_coverage: '889',
        advance_paid: '2000',
        order_status: 'Livrée',
        signature_agreed: true
      }
    }
  ];

  function loadDraftFromStorage() {
    try {
      var raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.form && typeof parsed.form === 'object') {
        return parsed;
      }
    } catch (_e) {
      // ignore
    }
    return null;
  }

  function saveDraftToStorage() {
    try {
      if (!localState.form) return;
      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          loadedId: localState.loadedId || null,
          form: localState.form
        })
      );
    } catch (_e) {
      // ignore
    }
  }

  function clearDraftFromStorage() {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch (_e) {
      // ignore
    }
  }

  function todayYmd() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function addDaysYmd(days) {
    var d = new Date();
    d.setDate(d.getDate() + (Number(days) || 0));
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function createEmptyForm(withDefaultVisitDate) {
    var defaultToday = withDefaultVisitDate ? todayYmd() : '';
    var defaultDelivery = withDefaultVisitDate ? addDaysYmd(5) : '';
    return {
      // 1. Informations générales du client
      last_name: '',
      first_name: '',
      address: '',
      phone: '',
      email: '',
      insurance: 'Aucune',
      insurance_other: '',
      visit_date: defaultToday,

      // 2. Antécédents et profil visuel
      old_equipment: '',
      old_correction: '',
      activities: [],

      // 3. Ordonnance médicale
      prescriber_name: '',
      prescriber_type: 'Ophtalmologiste',
      prescription_date: '',
      od_sphere: '',
      od_cylinder: '',
      od_axis: '',
      od_addition: '',
      od_prism: '',
      od_prism_base: 'Aucune',
      og_sphere: '',
      og_cylinder: '',
      og_axis: '',
      og_addition: '',
      og_prism: '',
      og_prism_base: 'Aucune',

      // 4. Mesures de l'opticien
      ep_far_od: '',
      ep_far_og: '',
      ep_near_od: '',
      ep_near_og: '',
      height_od: '',
      height_og: '',
      vertex_distance: '',
      pantoscopic_angle: '',
      frame_wrap_angle: '',

      // 5. Demande de verres
      lens_type: '',
      lens_material: '',
      lens_treatments: [],
      lens_brand: '',
      lens_range: '',
      lens_range_other: '',

      // 6. Cadre / Monture
      frame_origin: '',
      frame_category: '',
      frame_brand: '',
      frame_model_ref: '',
      frame_color_code: '',
      frame_material: '',
      frame_mount_type: '',
      frame_calibre: '',
      frame_bridge: '',
      frame_temple: '',

      // 7. Suivi commercial, atelier et dates prévues (obligatoires)
      price_frame: '',
      price_lens_od: '',
      price_lens_og: '',
      discount_value: '',
      discount_type: 'MAD',
      insurance_coverage: '',
      advance_paid: '',
      datePrevueCommande: defaultToday,
      datePrevueLivraison: defaultDelivery,
      datePrevuePaiement: defaultDelivery,
      order_date: defaultToday,
      estimated_delivery_date: defaultDelivery,
      order_status: 'En attente',
      signature_data: '',
      signature_agreed: false
    };
  }

  if (!localState.form) {
    var initialDraft = loadDraftFromStorage();
    if (initialDraft) {
      localState.form = Object.assign(createEmptyForm(true), initialDraft.form);
      localState.loadedId = initialDraft.loadedId || null;
    } else {
      localState.form = createEmptyForm(true);
    }
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateFr(ymd) {
    if (!ymd || ymd.length < 10) {
      return ymd || '—';
    }
    return ymd.slice(8, 10) + '/' + ymd.slice(5, 7) + '/' + ymd.slice(0, 4);
  }

  function toNum(val) {
    var n = parseFloat(String(val == null ? '' : val).replace(',', '.'));
    return isNaN(n) ? 0 : n;
  }

  function formatMoney(val) {
    return toNum(val).toFixed(2) + ' MAD';
  }

  function computeFinancials(f) {
    var frame = Math.max(0, toNum(f.price_frame));
    var od = Math.max(0, toNum(f.price_lens_od));
    var og = Math.max(0, toNum(f.price_lens_og));
    var gross = frame + od + og;
    var discVal = Math.max(0, toNum(f.discount_value));
    var discountMad = f.discount_type === '%' ? gross * (Math.min(discVal, 100) / 100) : discVal;
    var totalTtc = Math.max(0, gross - discountMad);
    var coverage = Math.max(0, toNum(f.insurance_coverage));
    var clientRemaining = Math.max(0, totalTtc - coverage);
    var advance = Math.max(0, toNum(f.advance_paid));
    var balanceDue = Math.max(0, clientRemaining - advance);
    return {
      totalTtc: totalTtc,
      clientRemaining: clientRemaining,
      balanceDue: balanceDue
    };
  }

  function ensurePrescriptionsSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.PRESCRIPTIONS || []).slice();
    }
    return fb.localDb.seedIfEmpty(fb.COLLECTIONS.PRESCRIPTIONS, data.PRESCRIPTIONS || []);
  }

  function getClientsList() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.CLIENTS || []).slice();
    }
    return fb.localDb.seedIfEmpty(fb.COLLECTIONS.CLIENTS, data.CLIENTS || []);
  }

  function splitFullName(fullName) {
    var parts = String(fullName || '').trim().split(/\s+/);
    if (parts.length <= 1) {
      return { first_name: parts[0] || '', last_name: '' };
    }
    return {
      first_name: parts[0],
      last_name: parts.slice(1).join(' ')
    };
  }

  function buildFullName(firstName, lastName) {
    return (String(firstName || '').trim() + ' ' + String(lastName || '').trim()).trim();
  }

  function normalizeClientKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  function upsertClientFromForm(form, storeId, tenantId) {
    var fb = window.OPTIGEST_FIREBASE;
    if (!fb || !fb.localDb) {
      return null;
    }
    var fullName = buildFullName(form.first_name, form.last_name);
    var clients = getClientsList();
    var match = clients.find(function (c) {
      return (
        normalizeClientKey(c.full_name) === normalizeClientKey(fullName) &&
        (c.store_id === storeId || !storeId)
      );
    });

    if (match) {
      var patch = {
        full_name: fullName,
        phone: form.phone || match.phone || '',
        email: form.email || match.email || '',
        address: form.address || match.address || '',
        insurance: form.insurance === 'Autre' ? form.insurance_other || 'Autre' : form.insurance || match.insurance || 'Aucune'
      };
      fb.localDb.update(fb.COLLECTIONS.CLIENTS, match.id, patch);
      return match.id;
    }

    var newId = 'cli_' + Date.now().toString(36);
    var newClient = {
      id: newId,
      tenant_id: tenantId || 'demo-tenant',
      store_id: storeId || 'MAG-A',
      code: 'CL-' + String(clients.length + 1).padStart(3, '0'),
      full_name: fullName,
      phone: form.phone || '',
      email: form.email || '',
      address: form.address || '',
      insurance: form.insurance === 'Autre' ? form.insurance_other || 'Autre' : form.insurance || 'Aucune',
      last_visit: form.visit_date || todayYmd(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    var updated = [newClient].concat(clients);
    fb.localDb.saveAll(fb.COLLECTIONS.CLIENTS, updated);
    return newId;
  }

  function syncFirestoreRecord() {
    // Synchronisation Cloud Firestore temps réel gérée de façon centralisée
    // dans js/firebase-client.js (localDb.saveAll / create / update / remove).
  }

  function mapPrescriptionToForm(p, clientsList) {
    var base = createEmptyForm(false);
    var matchedClient = (clientsList || []).find(function (c) {
      return c.id === p.client_id || normalizeClientKey(c.full_name) === normalizeClientKey(p.client_name);
    });
    var split = splitFullName(p.client_name || (matchedClient && matchedClient.full_name) || '');

    var rawInsurance = p.insurance || (matchedClient && matchedClient.insurance) || 'Aucune';
    var isStandardInsurance = INSURANCE_OPTIONS.indexOf(rawInsurance) !== -1;

    var rawRange = p.lens_range || '';
    var isStandardRange = !rawRange || ALL_LENS_RANGES.indexOf(rawRange) !== -1;

    return Object.assign(base, {
      last_name: p.last_name != null ? p.last_name : split.last_name,
      first_name: p.first_name != null ? p.first_name : split.first_name,
      address: p.address != null ? p.address : (matchedClient && matchedClient.address) || '',
      phone: p.phone != null ? p.phone : (matchedClient && matchedClient.phone) || '',
      email: p.email != null ? p.email : (matchedClient && matchedClient.email) || '',
      insurance: isStandardInsurance ? rawInsurance : 'Autre',
      insurance_other: isStandardInsurance ? p.insurance_other || '' : rawInsurance,
      visit_date: p.visit_date || p.prescription_date || '',

      old_equipment: p.old_equipment || '',
      old_correction: p.old_correction || '',
      activities: Array.isArray(p.activities) ? p.activities.slice() : [],

      prescriber_name: p.prescriber_name || '',
      prescriber_type: p.prescriber_type || 'Ophtalmologiste',
      prescription_date: p.prescription_date || '',
      od_sphere: cleanNumStr(p.od_sphere),
      od_cylinder: cleanNumStr(p.od_cylinder),
      od_axis: cleanAngleStr(p.od_axis),
      od_addition: cleanNumStr(p.od_addition),
      od_prism: cleanNumStr(p.od_prism),
      od_prism_base: p.od_prism_base || 'Aucune',
      og_sphere: cleanNumStr(p.og_sphere),
      og_cylinder: cleanNumStr(p.og_cylinder),
      og_axis: cleanAngleStr(p.og_axis),
      og_addition: cleanNumStr(p.og_addition),
      og_prism: cleanNumStr(p.og_prism),
      og_prism_base: p.og_prism_base || 'Aucune',

      ep_far_od: cleanNumStr(p.ep_far_od),
      ep_far_og: cleanNumStr(p.ep_far_og),
      ep_near_od: cleanNumStr(p.ep_near_od),
      ep_near_og: cleanNumStr(p.ep_near_og),
      height_od: cleanNumStr(p.height_od),
      height_og: cleanNumStr(p.height_og),
      vertex_distance: cleanNumStr(p.vertex_distance),
      pantoscopic_angle: cleanNumStr(p.pantoscopic_angle),
      frame_wrap_angle: cleanNumStr(p.frame_wrap_angle),

      lens_type: p.lens_type || '',
      lens_material: p.lens_material || '',
      lens_treatments: Array.isArray(p.lens_treatments) ? p.lens_treatments.slice() : [],
      lens_brand: p.lens_brand || '',
      lens_range: isStandardRange ? rawRange : 'Autre',
      lens_range_other: isStandardRange ? p.lens_range_other || '' : rawRange,

      frame_origin: p.frame_origin || '',
      frame_category: p.frame_category || '',
      frame_brand: p.frame_brand || '',
      frame_model_ref: p.frame_model_ref || '',
      frame_color_code: p.frame_color_code || '',
      frame_material: p.frame_material || '',
      frame_mount_type: p.frame_mount_type || '',
      frame_calibre: cleanNumStr(p.frame_calibre),
      frame_bridge: cleanNumStr(p.frame_bridge),
      frame_temple: cleanNumStr(p.frame_temple),

      price_frame: cleanNumStr(p.price_frame),
      price_lens_od: cleanNumStr(p.price_lens_od),
      price_lens_og: cleanNumStr(p.price_lens_og),
      discount_value: cleanNumStr(p.discount_value),
      discount_type: p.discount_type || 'MAD',
      insurance_coverage: cleanNumStr(p.insurance_coverage),
      advance_paid: cleanNumStr(p.advance_paid),
      datePrevueCommande:
        p.datePrevueCommande ||
        (p.workflowStatus && p.workflowStatus.commande && p.workflowStatus.commande.datePrevue) ||
        p.order_date ||
        p.visit_date ||
        '',
      datePrevueLivraison:
        p.datePrevueLivraison ||
        (p.workflowStatus && p.workflowStatus.livraison && p.workflowStatus.livraison.datePrevue) ||
        p.estimated_delivery_date ||
        '',
      datePrevuePaiement:
        p.datePrevuePaiement ||
        (p.workflowStatus && p.workflowStatus.paiement && p.workflowStatus.paiement.datePrevue) ||
        p.estimated_delivery_date ||
        p.visit_date ||
        '',
      order_date: p.datePrevueCommande || p.order_date || '',
      estimated_delivery_date: p.datePrevueLivraison || p.estimated_delivery_date || '',
      order_status:
        (p.workflowStatus && p.workflowStatus.commande && p.workflowStatus.commande.status) ||
        p.order_status ||
        'En attente',
      signature_data: p.signature_data || '',
      signature_agreed: Boolean(p.signature_agreed)
    });
  }

  function cleanNumStr(v) {
    if (v == null || v === '—' || v === '') {
      return '';
    }
    return String(v).replace(/[^\d.,+-]/g, '');
  }

  function cleanAngleStr(v) {
    if (v == null || v === '—' || v === '') {
      return '';
    }
    return String(v).replace(/[^\d]/g, '');
  }

  function buildOptionsHtml(list, selectedValue, placeholder) {
    var html = '';
    if (placeholder !== undefined && placeholder !== null) {
      html += '<option value="">' + escapeHtml(placeholder) + '</option>';
    }
    list.forEach(function (opt) {
      var val = typeof opt === 'string' ? opt : opt.value;
      var lbl = typeof opt === 'string' ? opt : opt.label;
      var sel = String(val) === String(selectedValue || '') ? ' selected' : '';
      html += '<option value="' + escapeHtml(val) + '"' + sel + '>' + escapeHtml(lbl) + '</option>';
    });
    return html;
  }

  function renderCheckboxesHtml(name, options, selectedList) {
    var set = {};
    (selectedList || []).forEach(function (item) {
      set[item] = true;
    });
    return options
      .map(function (opt) {
        var checked = set[opt] ? ' checked' : '';
        return (
          '<label class="prs-check-chip">' +
          '<input type="checkbox" name="' +
          escapeHtml(name) +
          '" value="' +
          escapeHtml(opt) +
          '"' +
          checked +
          '>' +
          '<span>' +
          escapeHtml(opt) +
          '</span>' +
          '</label>'
        );
      })
      .join('');
  }

  function getClientOptionsAndVisits(allClients, storePrescriptions) {
    var clientMap = {};
    allClients.forEach(function (c) {
      var key = normalizeClientKey(c.full_name);
      if (key && !clientMap[key]) {
        clientMap[key] = {
          key: key,
          label: (c.full_name || '').trim(),
          id: c.id
        };
      }
    });
    storePrescriptions.forEach(function (p) {
      var name = (p.client_name || buildFullName(p.first_name, p.last_name)).trim();
      var key = normalizeClientKey(name);
      if (key && !clientMap[key]) {
        clientMap[key] = {
          key: key,
          label: name,
          id: p.client_id || ''
        };
      }
    });

    var clientList = Object.keys(clientMap)
      .map(function (k) {
        return clientMap[k];
      })
      .sort(function (a, b) {
        return a.label.localeCompare(b.label, 'fr');
      });

    var visitsForSelected = [];
    if (localState.selectedClientKey) {
      visitsForSelected = storePrescriptions
        .filter(function (p) {
          var pName = (p.client_name || buildFullName(p.first_name, p.last_name)).trim();
          return normalizeClientKey(pName) === localState.selectedClientKey;
        })
        .sort(function (a, b) {
          var da = a.visit_date || a.prescription_date || '';
          var db = b.visit_date || b.prescription_date || '';
          return String(db).localeCompare(String(da));
        });
    }

    return {
      clients: clientList,
      visits: visitsForSelected
    };
  }

  function renderPrescriptionsPage(container, state, handlers) {
    var data = window.OPTIGEST_DATA;
    var fb = window.OPTIGEST_FIREBASE;
    var storesList = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
    var activeStore =
      storesList.find(function (s) {
        return s.id === state.storeId;
      }) || storesList[0];
    var targetStoreId = state.storeId === 'ALL' ? 'MAG-A' : state.storeId;
    var tenantId = state.tenantId || (fb && fb.DEV_PROFILE && fb.DEV_PROFILE.tenant_id) || 'demo-tenant';

    var allPrescriptions = ensurePrescriptionsSeeded();
    var allClients = getClientsList();

    var storePrescriptions = allPrescriptions.filter(function (p) {
      return state.storeId === 'ALL' || p.store_id === state.storeId;
    });
    var storeClients = allClients.filter(function (c) {
      return state.storeId === 'ALL' || c.store_id === state.storeId;
    });

    var lookup = getClientOptionsAndVisits(storeClients, storePrescriptions);
    if (!localState.form) {
      var savedDraft = loadDraftFromStorage();
      if (savedDraft) {
        localState.form = Object.assign(createEmptyForm(true), savedDraft.form);
        localState.loadedId = savedDraft.loadedId || null;
      } else {
        localState.form = createEmptyForm(true);
      }
    }
    var f = localState.form;
    var fin = computeFinancials(f);

    var rangeList = LENS_RANGES_BY_BRAND[f.lens_brand] || ALL_LENS_RANGES;

    var feedbackHtml = localState.feedback
      ? '<div class="prs-feedback prs-feedback--' +
        escapeHtml(localState.feedback.type) +
        '" role="alert">' +
        '<span>' +
        escapeHtml(localState.feedback.message) +
        '</span>' +
        '<button type="button" class="prs-feedback__close" id="prs-feedback-close" aria-label="Fermer le message">&times;</button>' +
        '</div>'
      : '';

    var clientDropdownHtml =
      '<option value="">-- Choisir un client (' +
      lookup.clients.length +
      ') --</option>' +
      lookup.clients
        .map(function (c) {
          var sel = c.key === localState.selectedClientKey ? ' selected' : '';
          return '<option value="' + escapeHtml(c.key) + '"' + sel + '>' + escapeHtml(c.label) + '</option>';
        })
        .join('');

    var dateDropdownHtml = !localState.selectedClientKey
      ? '<option value="">-- Choisir d’abord un client --</option>'
      : lookup.visits.length === 0
      ? '<option value="">Aucune prescription enregistrée</option>'
      : '<option value="">-- Choisir une date (' +
        lookup.visits.length +
        ') --</option>' +
        lookup.visits
          .map(function (v) {
            var ymd = v.visit_date || v.prescription_date || '';
            var sel = v.id === localState.selectedPrescriptionId ? ' selected' : '';
            return '<option value="' + escapeHtml(v.id) + '"' + sel + '>' + escapeHtml(formatDateFr(ymd)) + '</option>';
          })
          .join('');

    var confirmModalHtml = localState.confirmDeleteOpen
      ? '<div class="modal-backdrop" id="prs-delete-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="prs-delete-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="prs-delete-title">Confirmer la suppression</h2>' +
        '<button type="button" class="modal-card__close" id="prs-delete-cancel-x" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<div class="modal-form">' +
        '<p style="margin:0;color:var(--color-text-secondary);font-size:13.5px;">Voulez-vous vraiment supprimer cette fiche de prescription de la base de données ? Cette action est irréversible et videra la feuille.</p>' +
        '<div class="modal-card__footer">' +
        '<button type="button" class="btn btn--secondary" id="prs-delete-cancel">Annuler</button>' +
        '<button type="button" class="btn btn--primary" id="prs-delete-confirm">Confirmer la suppression</button>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '</div>'
      : '';

    container.innerHTML =
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title">Prescriptions</h1>' +
      '<span class="demo-badge">' +
      (localState.loadedId ? 'Mode édition · Fiche chargée' : 'Nouvelle saisie') +
      '</span>' +
      '</div>' +
      '<p class="page-subtitle">Feuille complète d’enregistrement optique, centrage, verres, monture et suivi commercial — ' +
      escapeHtml(activeStore.name) +
      '.</p>' +
      '</div>' +
      '</div>' +
      (window.OPTIGEST_AI_BANNER
        ? window.OPTIGEST_AI_BANNER.renderHtml({
            sheetId: 'prescriptions',
            sheetLabel: 'Prescriptions',
            storeId: state.storeId
          })
        : '') +
      feedbackHtml +
      /* ===== DEUX ZONES D'ACTION EN HAUT ===== */
      '<section class="prs-top-zones" aria-label="Zones d’action Prescriptions">' +
      '<div class="prs-zone">' +
      '<div class="prs-zone__header">' +
      '<h2 class="prs-zone__title">1. Zone de saisie</h2>' +
      '<span class="prs-zone__badge">Enregistrement direct</span>' +
      '</div>' +
      '<div class="prs-zone__actions">' +
      '<button type="button" class="btn btn--primary" id="prs-btn-archive">Archiver</button>' +
      '</div>' +
      '<div class="prs-demo-picker" aria-label="Exemples de démonstration Prescriptions">' +
      '<span class="prs-demo-picker__label">Exemples Démo (5 profils variés) :</span>' +
      '<div class="prs-demo-picker__list">' +
      DEMO_PRESCRIPTION_PROFILES.map(function (prof, idx) {
        var isActive = localState.activeDemoIndex === idx;
        return (
          '<button type="button" class="prs-demo-pill' +
          (isActive ? ' prs-demo-pill--active' : '') +
          '" data-prs-demo-idx="' +
          idx +
          '" title="' +
          escapeHtml(prof.data.first_name + ' ' + prof.data.last_name + ' — ' + prof.summary) +
          '">' +
          escapeHtml(prof.shortLabel) +
          '</button>'
        );
      }).join('') +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="prs-zone">' +
      '<div class="prs-zone__header">' +
      '<h2 class="prs-zone__title">2. Zone de modification</h2>' +
      '<span class="prs-zone__badge">' +
      storePrescriptions.length +
      ' fiche(s) archivée(s)</span>' +
      '</div>' +
      '<div class="prs-modify-controls">' +
      '<div class="prs-field">' +
      '<label for="prs-lookup-client">Nom &amp; Prénom du client</label>' +
      '<select id="prs-lookup-client">' +
      clientDropdownHtml +
      '</select>' +
      '</div>' +
      '<div class="prs-field">' +
      '<label for="prs-lookup-date">Date de passage</label>' +
      '<select id="prs-lookup-date"' +
      (!localState.selectedClientKey ? ' disabled' : '') +
      '>' +
      dateDropdownHtml +
      '</select>' +
      '</div>' +
      '</div>' +
      '<div class="prs-zone__actions">' +
      '<button type="button" class="btn btn--primary" id="prs-btn-find">Trouver</button>' +
      '<button type="button" class="btn btn--primary" id="prs-btn-modify">Modifier</button>' +
      '<button type="button" class="btn btn--secondary" id="prs-btn-delete">Supprimer</button>' +
      '</div>' +
      '</div>' +
      '</section>' +
      /* ===== FORMULAIRE 7 SECTIONS ===== */
      '<form id="prs-main-form" class="prs-form" novalidate>' +
      /* SECTION 1 */
      '<section class="prs-section">' +
      '<div class="prs-section__header">' +
      '<h2 class="prs-section__title"><span class="prs-section__num">1</span> Informations générales du client</h2>' +
      '</div>' +
      '<div class="prs-section__body">' +
      '<div class="prs-grid prs-grid--4">' +
      '<div class="prs-field"><label for="prs-last-name">Nom *</label><input type="text" id="prs-last-name" data-prs-field="last_name" value="' +
      escapeHtml(f.last_name) +
      '" placeholder="Ex. Benali" required></div>' +
      '<div class="prs-field"><label for="prs-first-name">Prénom *</label><input type="text" id="prs-first-name" data-prs-field="first_name" value="' +
      escapeHtml(f.first_name) +
      '" placeholder="Ex. Salma" required></div>' +
      '<div class="prs-field"><label for="prs-phone">N° de téléphone</label><input type="tel" id="prs-phone" data-prs-field="phone" value="' +
      escapeHtml(f.phone) +
      '" placeholder="Ex. 06 12 34 56 78"></div>' +
      '<div class="prs-field"><label for="prs-email">E-mail</label><input type="email" id="prs-email" data-prs-field="email" value="' +
      escapeHtml(f.email) +
      '" placeholder="client@exemple.ma"></div>' +
      '</div>' +
      '<div class="prs-grid prs-grid--3">' +
      '<div class="prs-field"><label for="prs-address">Adresse</label><input type="text" id="prs-address" data-prs-field="address" value="' +
      escapeHtml(f.address) +
      '" placeholder="Quartier, ville..."></div>' +
      '<div class="prs-field"><label for="prs-insurance">Mutuelle ou assurance</label><select id="prs-insurance" data-prs-field="insurance">' +
      buildOptionsHtml(INSURANCE_OPTIONS, f.insurance, null) +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-visit-date">Date de la visite</label><input type="date" id="prs-visit-date" data-prs-field="visit_date" value="' +
      escapeHtml(f.visit_date) +
      '"></div>' +
      '</div>' +
      '<div class="prs-grid prs-grid--3" id="prs-insurance-other-wrap"' +
      (f.insurance === 'Autre' ? '' : ' hidden') +
      '>' +
      '<div class="prs-field"><label for="prs-insurance-other">Préciser la mutuelle / assurance</label><input type="text" id="prs-insurance-other" data-prs-field="insurance_other" value="' +
      escapeHtml(f.insurance_other) +
      '" placeholder="Nom de la mutuelle ou assurance"></div>' +
      '</div>' +
      '</div>' +
      '</section>' +
      /* SECTION 2 */
      '<section class="prs-section">' +
      '<div class="prs-section__header">' +
      '<h2 class="prs-section__title"><span class="prs-section__num">2</span> Antécédents et profil visuel</h2>' +
      '</div>' +
      '<div class="prs-section__body">' +
      '<div class="prs-grid prs-grid--2">' +
      '<div class="prs-field"><label for="prs-old-equipment">Ancien équipement</label><select id="prs-old-equipment" data-prs-field="old_equipment">' +
      buildOptionsHtml(OLD_EQUIPMENT_OPTIONS, f.old_equipment, '-- Sélectionner --') +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-old-correction">Ancienne correction</label><input type="text" id="prs-old-correction" data-prs-field="old_correction" value="' +
      escapeHtml(f.old_correction) +
      '" placeholder="Ex. OD -1.25 (-0.50) 90° / OG -1.00"></div>' +
      '</div>' +
      '<div>' +
      '<span class="prs-checks-label">Activités principales</span>' +
      '<div class="prs-checks">' +
      renderCheckboxesHtml('activities', ACTIVITIES_OPTIONS, f.activities) +
      '</div>' +
      '</div>' +
      '</div>' +
      '</section>' +
      /* SECTION 3 */
      '<section class="prs-section">' +
      '<div class="prs-section__header">' +
      '<h2 class="prs-section__title"><span class="prs-section__num">3</span> Ordonnance médicale</h2>' +
      '</div>' +
      '<div class="prs-section__body">' +
      '<div class="prs-grid prs-grid--3">' +
      '<div class="prs-field"><label for="prs-prescriber-name">Nom du prescripteur</label><input type="text" id="prs-prescriber-name" data-prs-field="prescriber_name" value="' +
      escapeHtml(f.prescriber_name) +
      '" placeholder="Ex. Dr. M. Benjelloun"></div>' +
      '<div class="prs-field"><label for="prs-prescriber-type">Type de prescripteur</label><select id="prs-prescriber-type" data-prs-field="prescriber_type">' +
      buildOptionsHtml(PRESCRIBER_TYPE_OPTIONS, f.prescriber_type, null) +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-prescription-date">Date de l’ordonnance</label><input type="date" id="prs-prescription-date" data-prs-field="prescription_date" value="' +
      escapeHtml(f.prescription_date) +
      '"></div>' +
      '</div>' +
      '<div class="prs-eye-section">' +
      '<div class="prs-eye-section__title">Œil Droit (OD)</div>' +
      '<div class="prs-eye-grid--6">' +
      '<div class="prs-field"><label for="prs-od-sph">Sphère (Sph)</label><input type="number" step="0.25" id="prs-od-sph" data-prs-field="od_sphere" value="' +
      escapeHtml(f.od_sphere) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field"><label for="prs-od-cyl">Cylindre (Cyl)</label><input type="number" step="0.25" id="prs-od-cyl" data-prs-field="od_cylinder" value="' +
      escapeHtml(f.od_cylinder) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field"><label for="prs-od-axis">Axe (0°–180°)</label><input type="number" min="0" max="180" step="1" id="prs-od-axis" data-prs-field="od_axis" value="' +
      escapeHtml(f.od_axis) +
      '" placeholder="0"></div>' +
      '<div class="prs-field"><label for="prs-od-add">Addition (Add)</label><input type="number" min="0.50" max="3.50" step="0.25" id="prs-od-add" data-prs-field="od_addition" value="' +
      escapeHtml(f.od_addition) +
      '" placeholder="+0.50 à +3.50"></div>' +
      '<div class="prs-field"><label for="prs-od-prism">Prisme</label><input type="number" step="0.25" min="0" id="prs-od-prism" data-prs-field="od_prism" value="' +
      escapeHtml(f.od_prism) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field"><label for="prs-od-prism-base">Base du prisme</label><select id="prs-od-prism-base" data-prs-field="od_prism_base">' +
      buildOptionsHtml(PRISM_BASE_OPTIONS, f.od_prism_base, null) +
      '</select></div>' +
      '</div>' +
      '</div>' +
      '<div class="prs-eye-section">' +
      '<div class="prs-eye-section__title">Œil Gauche (OG)</div>' +
      '<div class="prs-eye-grid--6">' +
      '<div class="prs-field"><label for="prs-og-sph">Sphère (Sph)</label><input type="number" step="0.25" id="prs-og-sph" data-prs-field="og_sphere" value="' +
      escapeHtml(f.og_sphere) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field"><label for="prs-og-cyl">Cylindre (Cyl)</label><input type="number" step="0.25" id="prs-og-cyl" data-prs-field="og_cylinder" value="' +
      escapeHtml(f.og_cylinder) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field"><label for="prs-og-axis">Axe (0°–180°)</label><input type="number" min="0" max="180" step="1" id="prs-og-axis" data-prs-field="og_axis" value="' +
      escapeHtml(f.og_axis) +
      '" placeholder="0"></div>' +
      '<div class="prs-field"><label for="prs-og-add">Addition (Add)</label><input type="number" min="0.50" max="3.50" step="0.25" id="prs-og-add" data-prs-field="og_addition" value="' +
      escapeHtml(f.og_addition) +
      '" placeholder="+0.50 à +3.50"></div>' +
      '<div class="prs-field"><label for="prs-og-prism">Prisme</label><input type="number" step="0.25" min="0" id="prs-og-prism" data-prs-field="og_prism" value="' +
      escapeHtml(f.og_prism) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field"><label for="prs-og-prism-base">Base du prisme</label><select id="prs-og-prism-base" data-prs-field="og_prism_base">' +
      buildOptionsHtml(PRISM_BASE_OPTIONS, f.og_prism_base, null) +
      '</select></div>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</section>' +
      /* SECTION 4 */
      '<section class="prs-section">' +
      '<div class="prs-section__header">' +
      '<h2 class="prs-section__title"><span class="prs-section__num">4</span> Mesures de l’opticien (Centrage et montage)</h2>' +
      '</div>' +
      '<div class="prs-section__body">' +
      '<div class="prs-grid prs-grid--3">' +
      '<div class="prs-field"><label for="prs-ep-far-od">Écart pupillaire (EP) vision de loin — OD (mm)</label><input type="number" step="0.5" min="0" id="prs-ep-far-od" data-prs-field="ep_far_od" value="' +
      escapeHtml(f.ep_far_od) +
      '" placeholder="Ex. 31.0"></div>' +
      '<div class="prs-field"><label for="prs-ep-far-og">Écart pupillaire (EP) vision de loin — OG (mm)</label><input type="number" step="0.5" min="0" id="prs-ep-far-og" data-prs-field="ep_far_og" value="' +
      escapeHtml(f.ep_far_og) +
      '" placeholder="Ex. 31.0"></div>' +
      '<div class="prs-field"><label for="prs-ep-near-od">Écart pupillaire (EP) vision de près — OD (mm)</label><input type="number" step="0.5" min="0" id="prs-ep-near-od" data-prs-field="ep_near_od" value="' +
      escapeHtml(f.ep_near_od) +
      '" placeholder="Ex. 29.0"></div>' +
      '<div class="prs-field"><label for="prs-ep-near-og">Écart pupillaire (EP) vision de près — OG (mm)</label><input type="number" step="0.5" min="0" id="prs-ep-near-og" data-prs-field="ep_near_og" value="' +
      escapeHtml(f.ep_near_og) +
      '" placeholder="Ex. 29.0"></div>' +
      '<div class="prs-field"><label for="prs-height-od">Hauteur de montage (H) — OD (mm)</label><input type="number" step="0.5" min="0" id="prs-height-od" data-prs-field="height_od" value="' +
      escapeHtml(f.height_od) +
      '" placeholder="Ex. 18.5"></div>' +
      '<div class="prs-field"><label for="prs-height-og">Hauteur de montage (H) — OG (mm)</label><input type="number" step="0.5" min="0" id="prs-height-og" data-prs-field="height_og" value="' +
      escapeHtml(f.height_og) +
      '" placeholder="Ex. 18.5"></div>' +
      '<div class="prs-field"><label for="prs-vertex">Distance verre-œil (mm)</label><input type="number" step="0.5" min="0" id="prs-vertex" data-prs-field="vertex_distance" value="' +
      escapeHtml(f.vertex_distance) +
      '" placeholder="Ex. 12.0"></div>' +
      '<div class="prs-field"><label for="prs-panto">Angle pantoscopique (°)</label><input type="number" step="0.5" id="prs-panto" data-prs-field="pantoscopic_angle" value="' +
      escapeHtml(f.pantoscopic_angle) +
      '" placeholder="Ex. 8"></div>' +
      '<div class="prs-field"><label for="prs-wrap">Galbe de la monture (°)</label><input type="number" step="0.5" id="prs-wrap" data-prs-field="frame_wrap_angle" value="' +
      escapeHtml(f.frame_wrap_angle) +
      '" placeholder="Ex. 5"></div>' +
      '</div>' +
      '</div>' +
      '</section>' +
      /* SECTION 5 */
      '<section class="prs-section">' +
      '<div class="prs-section__header">' +
      '<h2 class="prs-section__title"><span class="prs-section__num">5</span> Demande de verres</h2>' +
      '</div>' +
      '<div class="prs-section__body">' +
      '<div class="prs-grid prs-grid--4">' +
      '<div class="prs-field"><label for="prs-lens-type">Type de verre</label><select id="prs-lens-type" data-prs-field="lens_type">' +
      buildOptionsHtml(LENS_TYPE_OPTIONS, f.lens_type, '-- Sélectionner --') +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-lens-material">Matière et indice</label><select id="prs-lens-material" data-prs-field="lens_material">' +
      buildOptionsHtml(LENS_MATERIAL_OPTIONS, f.lens_material, '-- Sélectionner --') +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-lens-brand">Marque du verre / Verrier</label><select id="prs-lens-brand" data-prs-field="lens_brand">' +
      buildOptionsHtml(LENS_BRAND_OPTIONS, f.lens_brand, '-- Sélectionner --') +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-lens-range">Gamme du verre</label><select id="prs-lens-range" data-prs-field="lens_range">' +
      buildOptionsHtml(rangeList, f.lens_range, '-- Sélectionner --') +
      '</select></div>' +
      '</div>' +
      '<div class="prs-grid prs-grid--4" id="prs-lens-range-other-wrap"' +
      (f.lens_range === 'Autre' ? '' : ' hidden') +
      '>' +
      '<div class="prs-field"><label for="prs-lens-range-other">Préciser la gamme du verre</label><input type="text" id="prs-lens-range-other" data-prs-field="lens_range_other" value="' +
      escapeHtml(f.lens_range_other) +
      '" placeholder="Nom de la gamme"></div>' +
      '</div>' +
      '<div>' +
      '<span class="prs-checks-label">Traitements et teintes</span>' +
      '<div class="prs-checks">' +
      renderCheckboxesHtml('lens_treatments', LENS_TREATMENT_OPTIONS, f.lens_treatments) +
      '</div>' +
      '</div>' +
      '</div>' +
      '</section>' +
      /* SECTION 6 */
      '<section class="prs-section">' +
      '<div class="prs-section__header">' +
      '<h2 class="prs-section__title"><span class="prs-section__num">6</span> Cadre / Monture</h2>' +
      '</div>' +
      '<div class="prs-section__body">' +
      '<div class="prs-grid prs-grid--4">' +
      '<div class="prs-field"><label for="prs-frame-origin">Origine</label><select id="prs-frame-origin" data-prs-field="frame_origin">' +
      buildOptionsHtml(FRAME_ORIGIN_OPTIONS, f.frame_origin, '-- Sélectionner --') +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-frame-category">Catégorie de marque</label><select id="prs-frame-category" data-prs-field="frame_category">' +
      buildOptionsHtml(FRAME_CATEGORY_OPTIONS, f.frame_category, '-- Sélectionner --') +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-frame-brand">Marque de la monture</label><select id="prs-frame-brand" data-prs-field="frame_brand">' +
      buildOptionsHtml(FRAME_BRAND_OPTIONS, f.frame_brand, '-- Sélectionner --') +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-frame-ref">Référence du modèle</label><input type="text" id="prs-frame-ref" data-prs-field="frame_model_ref" value="' +
      escapeHtml(f.frame_model_ref) +
      '" placeholder="Ex. RB5154"></div>' +
      '</div>' +
      '<div class="prs-grid prs-grid--3">' +
      '<div class="prs-field"><label for="prs-frame-color-select">Couleur (monture / verres)</label>' +
      '<div class="color-swatch-row">' +
      '<span class="color-swatch-dot" id="prs-frame-color-swatch" style="background:' +
      escapeHtml(getColorSwatchCss(f.frame_color_code)) +
      ';" aria-hidden="true"></span>' +
      '<select id="prs-frame-color-select" style="flex:1;">' +
      buildColorSelectOptions(f.frame_color_code) +
      '</select>' +
      '</div>' +
      '<input type="text" id="prs-frame-color-custom" placeholder="Préciser la couleur personnalisée..." value="' +
      escapeHtml(f.frame_color_code && !findColorEntry(f.frame_color_code) ? f.frame_color_code : '') +
      '"' +
      (f.frame_color_code && !findColorEntry(f.frame_color_code) ? '' : ' hidden') +
      ' style="margin-top:6px;">' +
      '</div>' +
      '<div class="prs-field"><label for="prs-frame-material">Matière</label><select id="prs-frame-material" data-prs-field="frame_material">' +
      buildOptionsHtml(FRAME_MATERIAL_OPTIONS, f.frame_material, '-- Sélectionner --') +
      '</select></div>' +
      '<div class="prs-field"><label for="prs-frame-mount">Type de montage</label><select id="prs-frame-mount" data-prs-field="frame_mount_type">' +
      buildOptionsHtml(FRAME_MOUNT_TYPE_OPTIONS, f.frame_mount_type, '-- Sélectionner --') +
      '</select></div>' +
      '</div>' +
      '<div class="prs-grid prs-grid--3">' +
      '<div class="prs-field"><label for="prs-frame-calibre">Dimension — Calibre (mm)</label><input type="number" step="1" min="0" id="prs-frame-calibre" data-prs-field="frame_calibre" value="' +
      escapeHtml(f.frame_calibre) +
      '" placeholder="Ex. 51"></div>' +
      '<div class="prs-field"><label for="prs-frame-bridge">Dimension — Pont (mm)</label><input type="number" step="1" min="0" id="prs-frame-bridge" data-prs-field="frame_bridge" value="' +
      escapeHtml(f.frame_bridge) +
      '" placeholder="Ex. 21"></div>' +
      '<div class="prs-field"><label for="prs-frame-temple">Dimension — Longueur des branches (mm)</label><input type="number" step="1" min="0" id="prs-frame-temple" data-prs-field="frame_temple" value="' +
      escapeHtml(f.frame_temple) +
      '" placeholder="Ex. 145"></div>' +
      '</div>' +
      '</div>' +
      '</section>' +
      /* SECTION 7 */
      '<section class="prs-section">' +
      '<div class="prs-section__header">' +
      '<h2 class="prs-section__title"><span class="prs-section__num">7</span> Suivi commercial et atelier</h2>' +
      '</div>' +
      '<div class="prs-section__body">' +
      '<div class="prs-grid prs-grid--4">' +
      '<div class="prs-field"><label for="prs-price-frame">Prix de la monture (MAD)</label><input type="number" step="0.01" min="0" id="prs-price-frame" data-prs-field="price_frame" data-prs-calc="1" value="' +
      escapeHtml(f.price_frame) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field"><label for="prs-price-od">Prix du verre OD (MAD)</label><input type="number" step="0.01" min="0" id="prs-price-od" data-prs-field="price_lens_od" data-prs-calc="1" value="' +
      escapeHtml(f.price_lens_od) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field"><label for="prs-price-og">Prix du verre OG (MAD)</label><input type="number" step="0.01" min="0" id="prs-price-og" data-prs-field="price_lens_og" data-prs-calc="1" value="' +
      escapeHtml(f.price_lens_og) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field"><label for="prs-discount-val">Remise éventuelle</label><div class="prs-input-group"><input type="number" step="0.01" min="0" id="prs-discount-val" data-prs-field="discount_value" data-prs-calc="1" value="' +
      escapeHtml(f.discount_value) +
      '" placeholder="0"><select id="prs-discount-type" data-prs-field="discount_type" data-prs-calc="1">' +
      buildOptionsHtml(['MAD', '%'], f.discount_type, null) +
      '</select></div></div>' +
      '</div>' +
      '<div class="prs-grid prs-grid--5">' +
      '<div class="prs-field prs-field--computed"><label for="prs-total-ttc">Total TTC</label><input type="text" id="prs-total-ttc" readonly value="' +
      escapeHtml(formatMoney(fin.totalTtc)) +
      '"></div>' +
      '<div class="prs-field"><label for="prs-insurance-cov">Part prise en charge (MAD)</label><input type="number" step="0.01" min="0" id="prs-insurance-cov" data-prs-field="insurance_coverage" data-prs-calc="1" value="' +
      escapeHtml(f.insurance_coverage) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field prs-field--computed"><label for="prs-client-rem">Reste à charge client</label><input type="text" id="prs-client-rem" readonly value="' +
      escapeHtml(formatMoney(fin.clientRemaining)) +
      '"></div>' +
      '<div class="prs-field"><label for="prs-advance-paid">Avance versé (MAD)</label><input type="number" step="0.01" min="0" id="prs-advance-paid" data-prs-field="advance_paid" data-prs-calc="1" value="' +
      escapeHtml(f.advance_paid) +
      '" placeholder="0.00"></div>' +
      '<div class="prs-field prs-field--computed"><label for="prs-balance-due">Solde restant à payer</label><input type="text" id="prs-balance-due" readonly value="' +
      escapeHtml(formatMoney(fin.balanceDue)) +
      '"></div>' +
      '</div>' +
      '<div class="prs-grid prs-grid--4">' +
      '<div class="prs-field"><label for="prs-date-prevue-commande">Date prévue de commande *</label><input type="date" id="prs-date-prevue-commande" data-prs-field="datePrevueCommande" value="' +
      escapeHtml(f.datePrevueCommande || f.order_date || '') +
      '" required></div>' +
      '<div class="prs-field"><label for="prs-date-prevue-livraison">Date prévue de livraison *</label><input type="date" id="prs-date-prevue-livraison" data-prs-field="datePrevueLivraison" value="' +
      escapeHtml(f.datePrevueLivraison || f.estimated_delivery_date || '') +
      '" required></div>' +
      '<div class="prs-field"><label for="prs-date-prevue-paiement">Date prévue de paiement *</label><input type="date" id="prs-date-prevue-paiement" data-prs-field="datePrevuePaiement" value="' +
      escapeHtml(f.datePrevuePaiement || f.estimated_delivery_date || '') +
      '" required></div>' +
      '<div class="prs-field"><label for="prs-order-status">Statut de la commande</label><select id="prs-order-status" data-prs-field="order_status">' +
      buildOptionsHtml(ORDER_STATUS_OPTIONS, f.order_status, null) +
      '</select></div>' +
      '</div>' +
      '<div class="prs-signature-wrap">' +
      '<span class="prs-checks-label">Signature du client</span>' +
      '<div class="prs-signature-box">' +
      '<canvas id="prs-signature-canvas" class="prs-signature-canvas" width="760" height="130"></canvas>' +
      '</div>' +
      '<div class="prs-signature-footer">' +
      '<label class="prs-check-chip">' +
      '<input type="checkbox" id="prs-signature-agreed"' +
      (f.signature_agreed ? ' checked' : '') +
      '>' +
      '<span>Bon pour accord</span>' +
      '</label>' +
      '<button type="button" class="btn btn--secondary btn--sm" id="prs-signature-clear">Effacer la signature</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</section>' +
      '</form>' +
      confirmModalHtml;

    bindFormEvents(container, state, handlers, targetStoreId, tenantId);
  }

  function bindFormEvents(container, state, handlers, targetStoreId, tenantId) {
    var fb = window.OPTIGEST_FIREBASE;

    function notify(msg) {
      if (handlers && handlers.onNotify) {
        handlers.onNotify(msg);
      }
    }

    function setFeedback(type, message) {
      localState.feedback = { type: type, message: message };
      notify(message);
    }

    function refreshCalculatedFields() {
      var fin = computeFinancials(localState.form);
      var elTotal = document.getElementById('prs-total-ttc');
      var elClientRem = document.getElementById('prs-client-rem');
      var elBalance = document.getElementById('prs-balance-due');
      if (elTotal) elTotal.value = formatMoney(fin.totalTtc);
      if (elClientRem) elClientRem.value = formatMoney(fin.clientRemaining);
      if (elBalance) elBalance.value = formatMoney(fin.balanceDue);
    }

    var feedbackCloseBtn = document.getElementById('prs-feedback-close');
    if (feedbackCloseBtn) {
      feedbackCloseBtn.addEventListener('click', function () {
        localState.feedback = null;
        renderPrescriptionsPage(container, state, handlers);
      });
    }

    // Input & select bindings (keep focus without full re-render)
    container.querySelectorAll('[data-prs-field]').forEach(function (el) {
      var field = el.getAttribute('data-prs-field');
      var evt = el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input';
      el.addEventListener(evt, function () {
        localState.form[field] = el.value;

        if (field === 'insurance') {
          var wrap = document.getElementById('prs-insurance-other-wrap');
          if (wrap) wrap.hidden = el.value !== 'Autre';
        }

        if (field === 'lens_brand') {
          var rangeSelect = document.getElementById('prs-lens-range');
          var newRanges = LENS_RANGES_BY_BRAND[el.value] || ALL_LENS_RANGES;
          if (rangeSelect) {
            if (newRanges.indexOf(localState.form.lens_range) === -1) {
              localState.form.lens_range = '';
            }
            rangeSelect.innerHTML = buildOptionsHtml(newRanges, localState.form.lens_range, '-- Sélectionner --');
          }
        }

        if (field === 'lens_range') {
          var rangeOtherWrap = document.getElementById('prs-lens-range-other-wrap');
          if (rangeOtherWrap) rangeOtherWrap.hidden = el.value !== 'Autre';
        }

        if (el.hasAttribute('data-prs-calc')) {
          refreshCalculatedFields();
        }
        saveDraftToStorage();
      });
    });

    // Checkboxes (activities & lens_treatments)
    container.querySelectorAll('input[type="checkbox"][name="activities"], input[type="checkbox"][name="lens_treatments"]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var name = cb.getAttribute('name');
        var checked = [];
        container.querySelectorAll('input[type="checkbox"][name="' + name + '"]:checked').forEach(function (item) {
          checked.push(item.value);
        });
        localState.form[name] = checked;
        saveDraftToStorage();
      });
    });

    // Bon pour accord checkbox
    var agreedCb = document.getElementById('prs-signature-agreed');
    if (agreedCb) {
      agreedCb.addEventListener('change', function () {
        localState.form.signature_agreed = agreedCb.checked;
      });
    }

    // Signature Canvas
    initSignatureCanvas();

    // Lookup client change -> update Date de passage dropdown
    var lookupClient = document.getElementById('prs-lookup-client');
    if (lookupClient) {
      lookupClient.addEventListener('change', function () {
        localState.selectedClientKey = lookupClient.value;
        localState.selectedPrescriptionId = '';
        localState.feedback = null;
        renderPrescriptionsPage(container, state, handlers);
      });
    }

    var lookupDate = document.getElementById('prs-lookup-date');
    if (lookupDate) {
      lookupDate.addEventListener('change', function () {
        localState.selectedPrescriptionId = lookupDate.value;
      });
    }

    function buildRecordPayload(existingRecord, clientId) {
      var f = localState.form;
      var fin = computeFinancials(f);
      var fullName = buildFullName(f.first_name, f.last_name);
      var visitDate = f.visit_date || todayYmd();
      var effectiveInsurance = f.insurance === 'Autre' ? (f.insurance_other || 'Autre').trim() : f.insurance;
      var effectiveRange = f.lens_range === 'Autre' ? (f.lens_range_other || 'Autre').trim() : f.lens_range;
      var epCombined =
        f.ep_far_od && f.ep_far_og
          ? f.ep_far_od + ' / ' + f.ep_far_og + ' mm'
          : f.ep_far_od || f.ep_far_og || '—';

      return Object.assign({}, existingRecord || {}, {
        tenant_id: (existingRecord && existingRecord.tenant_id) || tenantId,
        store_id: (existingRecord && existingRecord.store_id) || targetStoreId,
        client_id: clientId || (existingRecord && existingRecord.client_id) || '',
        client_name: fullName,
        last_name: f.last_name.trim(),
        first_name: f.first_name.trim(),
        address: f.address.trim(),
        phone: f.phone.trim(),
        email: f.email.trim(),
        insurance: effectiveInsurance,
        insurance_other: f.insurance_other.trim(),
        visit_date: visitDate,

        old_equipment: f.old_equipment,
        old_correction: f.old_correction.trim(),
        activities: (f.activities || []).slice(),

        prescriber_name: f.prescriber_name.trim() || 'Ordonnance externe',
        prescriber_type: f.prescriber_type,
        prescription_date: f.prescription_date || visitDate,
        od_sphere: f.od_sphere || '0.00',
        od_cylinder: f.od_cylinder || '0.00',
        od_axis: f.od_axis ? f.od_axis + '°' : '—',
        od_addition: f.od_addition || '—',
        od_prism: f.od_prism || '',
        od_prism_base: f.od_prism_base || 'Aucune',
        og_sphere: f.og_sphere || '0.00',
        og_cylinder: f.og_cylinder || '0.00',
        og_axis: f.og_axis ? f.og_axis + '°' : '—',
        og_addition: f.og_addition || '—',
        og_prism: f.og_prism || '',
        og_prism_base: f.og_prism_base || 'Aucune',

        ep_far_od: f.ep_far_od,
        ep_far_og: f.ep_far_og,
        ep_near_od: f.ep_near_od,
        ep_near_og: f.ep_near_og,
        pupillary_distance: epCombined,
        height_od: f.height_od,
        height_og: f.height_og,
        vertex_distance: f.vertex_distance,
        pantoscopic_angle: f.pantoscopic_angle,
        frame_wrap_angle: f.frame_wrap_angle,

        lens_type: f.lens_type,
        lens_material: f.lens_material,
        lens_treatments: (f.lens_treatments || []).slice(),
        lens_brand: f.lens_brand,
        lens_range: effectiveRange,
        lens_range_other: f.lens_range_other.trim(),

        frame_origin: f.frame_origin,
        frame_category: f.frame_category,
        frame_brand: f.frame_brand,
        frame_model_ref: f.frame_model_ref.trim(),
        frame_color_code: f.frame_color_code.trim(),
        frame_material: f.frame_material,
        frame_mount_type: f.frame_mount_type,
        frame_calibre: f.frame_calibre,
        frame_bridge: f.frame_bridge,
        frame_temple: f.frame_temple,

        price_frame: toNum(f.price_frame),
        price_lens_od: toNum(f.price_lens_od),
        price_lens_og: toNum(f.price_lens_og),
        discount_value: toNum(f.discount_value),
        discount_type: f.discount_type || 'MAD',
        total_ttc: fin.totalTtc,
        insurance_coverage: toNum(f.insurance_coverage),
        client_remaining: fin.clientRemaining,
        advance_paid: toNum(f.advance_paid),
        balance_due: fin.balanceDue,
        datePrevueCommande: f.datePrevueCommande || f.order_date || visitDate,
        datePrevueLivraison: f.datePrevueLivraison || f.estimated_delivery_date || '',
        datePrevuePaiement: f.datePrevuePaiement || f.datePrevueLivraison || f.estimated_delivery_date || visitDate,
        order_date: f.datePrevueCommande || f.order_date || visitDate,
        estimated_delivery_date: f.datePrevueLivraison || f.estimated_delivery_date || '',
        order_status: f.order_status || 'En attente',
        workflowStatus: (function () {
          var prevWf = (existingRecord && existingRecord.workflowStatus) || {};
          var prevCmd = prevWf.commande || {};
          var prevLiv = prevWf.livraison || {};
          var prevPay = prevWf.paiement || {};
          var dCmd = f.datePrevueCommande || f.order_date || visitDate;
          var dLiv = f.datePrevueLivraison || f.estimated_delivery_date || '';
          var dPay = f.datePrevuePaiement || dLiv || visitDate;
          var nowTs = new Date().toISOString();
          var cmdStatus = prevCmd.confirmedAvailableAt
            ? prevCmd.status || 'Disponible'
            : f.order_status || 'En attente';
          var livStatus = prevLiv.confirmedDeliveredAt
            ? 'Livrée'
            : cmdStatus === 'Livrée'
            ? 'Livrée'
            : cmdStatus === 'Disponible' || cmdStatus === 'Prête en magasin'
            ? 'Prête'
            : prevLiv.status || 'Planifiée';
          var payStatus =
            fin.balanceDue <= 0
              ? 'Encaissé'
              : dPay && dPay < todayYmd()
              ? 'En retard'
              : 'Échéance due';
          return {
            commande: Object.assign({}, prevCmd, {
              status: cmdStatus,
              datePrevue: dCmd,
              confirmedAvailableAt: prevCmd.confirmedAvailableAt || null,
              stockDecremented: Boolean(prevCmd.stockDecremented),
              stockDecrementResult: prevCmd.stockDecrementResult || null,
              updatedAt: nowTs
            }),
            livraison: Object.assign({}, prevLiv, {
              status: livStatus,
              datePrevue: dLiv,
              qualityChecked: Boolean(prevLiv.qualityChecked || livStatus === 'Prête' || livStatus === 'Livrée'),
              confirmedDeliveredAt: prevLiv.confirmedDeliveredAt || null,
              stockDecremented: Boolean(prevLiv.stockDecremented),
              stockDecrementResult: prevLiv.stockDecrementResult || null,
              updatedAt: nowTs
            }),
            paiement: Object.assign({}, prevPay, {
              status: payStatus,
              datePrevue: dPay,
              totalTtc: fin.totalTtc,
              paidMad: toNum(f.advance_paid),
              dueMad: fin.balanceDue,
              lastPaymentAt: prevPay.lastPaymentAt || (toNum(f.advance_paid) > 0 ? visitDate : null),
              updatedAt: nowTs
            })
          };
        })(),
        remindersLog: Array.isArray(existingRecord && existingRecord.remindersLog)
          ? existingRecord.remindersLog.slice()
          : [],
        signature_data: f.signature_data || '',
        signature_agreed: Boolean(f.signature_agreed),
        updated_at: new Date().toISOString()
      });
    }

    function validateRequiredPrescriptionFields(formObj) {
      var ln = String(formObj.last_name || '').trim();
      var fn = String(formObj.first_name || '').trim();
      if (!ln || !fn) {
        return 'Veuillez saisir obligatoirement le Nom et le Prénom du client.';
      }
      var dCmd = String(formObj.datePrevueCommande || formObj.order_date || '').trim();
      var dLiv = String(formObj.datePrevueLivraison || formObj.estimated_delivery_date || '').trim();
      var dPay = String(formObj.datePrevuePaiement || '').trim();
      if (!dCmd) {
        return 'La « Date prévue de commande » est obligatoire pour calculer les délais et rappels.';
      }
      if (!dLiv) {
        return 'La « Date prévue de livraison » est obligatoire pour calculer les délais et rappels.';
      }
      if (!dPay) {
        return 'La « Date prévue de paiement » est obligatoire pour suivre les échéances et rappels.';
      }
      return '';
    }

    function autoFeedAllSheetsFromPrescription(payload, isUpdate) {
      var data = window.OPTIGEST_DATA || {};
      var yearTag = (payload.visit_date || todayYmd()).slice(0, 4);
      var suffix = String(payload.id || Date.now()).slice(-4).toUpperCase();
      var defaultOrderRef = 'CMD-' + yearTag + '-' + suffix;
      var defaultInvoiceRef = 'FAC-' + yearTag + '-' + suffix;
      var framePart = [payload.frame_brand, payload.frame_material, payload.frame_mount_type].filter(Boolean).join(' · ');
      var lensPart = [payload.lens_type, payload.lens_material, payload.lens_brand, payload.lens_range].filter(Boolean).join(' · ');
      var equipSummary =
        framePart && lensPart
          ? 'Monture: ' + framePart + ' | Verres: ' + lensPart
          : framePart || lensPart || 'Équipement optique sur mesure';

      var totalTtc = Number(payload.total_ttc || 0);
      var advancePaid = Number(payload.advance_paid || 0);
      var balanceDue = Number(payload.balance_due != null ? payload.balance_due : Math.max(0, totalTtc - advancePaid));
      var wf = payload.workflowStatus || {};
      var cmdWf = wf.commande || {};
      var livWf = wf.livraison || {};
      var payWf = wf.paiement || {};

      var dCmd = payload.datePrevueCommande || payload.order_date || payload.visit_date || todayYmd();
      var dLiv = payload.datePrevueLivraison || payload.estimated_delivery_date || dCmd;
      var dPay = payload.datePrevuePaiement || dLiv;

      // 1. Commandes (ORDERS) — import / mise à jour ciblée depuis Prescriptions
      var existingOrders = fb.localDb.seedIfEmpty(fb.COLLECTIONS.ORDERS, data.ORDERS || []);
      var linkedOrder = existingOrders.find(function (o) {
        return o && o.prescription_id === payload.id;
      });
      var orderRef = (linkedOrder && linkedOrder.ref) || defaultOrderRef;
      var effectiveOrderStatus = (cmdWf && cmdWf.status) || payload.order_status || 'En attente';
      var orderRecord = Object.assign({}, linkedOrder || {}, {
        id: (linkedOrder && linkedOrder.id) || 'ord_' + payload.id.replace(/^prs_/, ''),
        prescription_id: payload.id,
        tenant_id: payload.tenant_id,
        store_id: payload.store_id,
        storeName: payload.store_id,
        ref: orderRef,
        client_id: payload.client_id,
        client: payload.client_name,
        phone: payload.phone || '',
        visit_date: payload.visit_date,
        date: formatDateFr(dCmd),
        order_date: dCmd,
        datePrevueCommande: dCmd,
        datePrevueLivraison: dLiv,
        datePrevuePaiement: dPay,
        equipment: equipSummary,
        frame_brand: payload.frame_brand || '',
        frame_model_ref: payload.frame_model_ref || '',
        frame_material: payload.frame_material || '',
        frame_mount_type: payload.frame_mount_type || '',
        frame_origin: payload.frame_origin || '',
        lens_type: payload.lens_type || '',
        lens_material: payload.lens_material || '',
        lens_brand: payload.lens_brand || '',
        lens_range: payload.lens_range || '',
        totalMad: totalTtc,
        paidMad: advancePaid,
        dueMad: balanceDue,
        dueState: balanceDue <= 0 ? 'zero' : dPay < todayYmd() ? 'blocked' : 'pending',
        status: effectiveOrderStatus,
        confirmed_available_at: cmdWf.confirmedAvailableAt || (linkedOrder && linkedOrder.confirmed_available_at) || null,
        stock_decremented: Boolean(cmdWf.stockDecremented || (linkedOrder && linkedOrder.stock_decremented))
      });
      var nextOrders = linkedOrder
        ? existingOrders.map(function (o) {
            return o && o.id === linkedOrder.id ? orderRecord : o;
          })
        : [orderRecord].concat(existingOrders);
      fb.localDb.saveAll(fb.COLLECTIONS.ORDERS, nextOrders);

      // 2. Paiements et factures (PAYMENTS) — consolidé avec datePrevuePaiement
      var existingPayments = fb.localDb.seedIfEmpty(fb.COLLECTIONS.PAYMENTS, data.PAYMENTS || []);
      var linkedPayment = existingPayments.find(function (p) {
        return p && p.prescription_id === payload.id;
      });
      var invoiceRef = (linkedPayment && linkedPayment.invoice_ref) || defaultInvoiceRef;
      var payStatus =
        balanceDue <= 0 ? 'Encaissé' : dPay < todayYmd() ? 'En retard' : 'Échéance due';
      var paymentRecord = Object.assign({}, linkedPayment || {}, {
        id: (linkedPayment && linkedPayment.id) || 'pay_' + payload.id.replace(/^prs_/, ''),
        prescription_id: payload.id,
        tenant_id: payload.tenant_id,
        store_id: payload.store_id,
        invoice_ref: invoiceRef,
        order_ref: orderRef,
        client_id: payload.client_id,
        client_name: payload.client_name,
        visit_date: payload.visit_date,
        datePrevuePaiement: dPay,
        due_date: dPay,
        amount_mad: advancePaid > 0 ? advancePaid : totalTtc,
        total_ttc: totalTtc,
        paid_mad: advancePaid,
        due_mad: balanceDue,
        payment_method: (linkedPayment && linkedPayment.payment_method) || 'Espèces',
        paid_at: (payWf && payWf.lastPaymentAt) || payload.visit_date,
        status: payStatus
      });
      var nextPayments = linkedPayment
        ? existingPayments.map(function (p) {
            return p && p.id === linkedPayment.id ? paymentRecord : p;
          })
        : [paymentRecord].concat(existingPayments);
      fb.localDb.saveAll(fb.COLLECTIONS.PAYMENTS, nextPayments);

      // 3. Livraisons (DELIVERIES) — délais basés sur datePrevueLivraison
      var existingDeliveries = fb.localDb.seedIfEmpty(fb.COLLECTIONS.DELIVERIES, data.DELIVERIES || []);
      var linkedDelivery = existingDeliveries.find(function (d) {
        return d && d.prescription_id === payload.id;
      });
      var deliveryStatus =
        (livWf && livWf.status) ||
        (effectiveOrderStatus === 'Livrée'
          ? 'Livrée'
          : effectiveOrderStatus === 'Disponible' || effectiveOrderStatus === 'Prête en magasin'
          ? 'Prête'
          : 'Planifiée');
      var deliveryRecord = Object.assign({}, linkedDelivery || {}, {
        id: (linkedDelivery && linkedDelivery.id) || 'del_' + payload.id.replace(/^prs_/, ''),
        prescription_id: payload.id,
        tenant_id: payload.tenant_id,
        store_id: payload.store_id,
        order_ref: orderRef,
        client_id: payload.client_id,
        client_name: payload.client_name,
        phone: payload.phone || '',
        visit_date: payload.visit_date,
        datePrevueLivraison: dLiv,
        scheduled_date: dLiv,
        equipment_summary: equipSummary,
        frame_brand: payload.frame_brand || '',
        frame_model_ref: payload.frame_model_ref || '',
        frame_origin: payload.frame_origin || '',
        lens_brand: payload.lens_brand || '',
        lens_range: payload.lens_range || '',
        lens_type: payload.lens_type || '',
        due_mad: balanceDue,
        quality_checked: Boolean(
          (livWf && livWf.qualityChecked) ||
            (linkedDelivery && linkedDelivery.quality_checked) ||
            deliveryStatus === 'Prête' ||
            deliveryStatus === 'Livrée'
        ),
        confirmed_delivered_at:
          (livWf && livWf.confirmedDeliveredAt) || (linkedDelivery && linkedDelivery.confirmed_delivered_at) || null,
        stock_decremented: Boolean(
          (livWf && livWf.stockDecremented) ||
            (cmdWf && cmdWf.stockDecremented) ||
            (linkedDelivery && linkedDelivery.stock_decremented)
        ),
        status: deliveryStatus
      });
      var nextDeliveries = linkedDelivery
        ? existingDeliveries.map(function (d) {
            return d && d.id === linkedDelivery.id ? deliveryRecord : d;
          })
        : [deliveryRecord].concat(existingDeliveries);
      fb.localDb.saveAll(fb.COLLECTIONS.DELIVERIES, nextDeliveries);

      // 4. Comptabilité & Trésorerie (client_ledger) — incluant datePrevuePaiement
      var existingLedger = fb.localDb.seedIfEmpty('client_ledger', data.CLIENT_LEDGER || []);
      var linkedLedger = existingLedger.find(function (l) {
        return l && l.prescription_id === payload.id;
      });
      var ledgerRecord = Object.assign({}, linkedLedger || {}, {
        id: (linkedLedger && linkedLedger.id) || 'clg_' + payload.id.replace(/^prs_/, ''),
        prescription_id: payload.id,
        tenant_id: payload.tenant_id,
        store_id: payload.store_id,
        date: payload.visit_date,
        visit_date: payload.visit_date,
        datePrevuePaiement: dPay,
        ref: invoiceRef,
        client_name: payload.client_name,
        total_mad: totalTtc,
        received_mad: advancePaid,
        due_mad: balanceDue,
        payment_method: (linkedLedger && linkedLedger.payment_method) || 'Espèces'
      });
      var nextLedger = linkedLedger
        ? existingLedger.map(function (l) {
            return l && l.id === linkedLedger.id ? ledgerRecord : l;
          })
        : [ledgerRecord].concat(existingLedger);
      fb.localDb.saveAll('client_ledger', nextLedger);

      // NOTE ARCHITECTURE : Produits et stocks (#inventory) est saisi manuellement
      // par l'opticien pour l'inventaire réel (montures, verres, solaires, lentilles, accessoires).
      // Aucun produit n'est auto-injecté ici ; la décrémentation atomique se fait
      // lors de la confirmation de disponibilité (Commandes) ou de livraison (Livraisons).

      // 5. Rappels WhatsApp & SMS (REMINDERS) — calculés à partir des 3 dates prévues
      var existingReminders = fb.localDb.seedIfEmpty(fb.COLLECTIONS.REMINDERS, data.REMINDERS || []);
      var today = todayYmd();
      var plannedEntries = [
        {
          slot: 'commande',
          id: 'rem_cmd_' + payload.id.replace(/^prs_/, ''),
          reminder_type: 'Commande prête',
          scheduled_date: dCmd,
          due_mad: balanceDue,
          status:
            effectiveOrderStatus === 'Livrée'
              ? 'Envoyé'
              : effectiveOrderStatus === 'Disponible' || effectiveOrderStatus === 'Prête en magasin' || dCmd <= today
              ? 'À envoyer'
              : 'Planifié',
          message:
            'Bonjour ' +
            payload.client_name +
            ', suivi de votre commande optique (' +
            orderRef +
            ', date prévue : ' +
            formatDateFr(dCmd) +
            ').'
        },
        {
          slot: 'livraison',
          id: 'rem_liv_' + payload.id.replace(/^prs_/, ''),
          reminder_type: 'Livraison prévue',
          scheduled_date: dLiv,
          due_mad: balanceDue,
          status:
            deliveryStatus === 'Livrée'
              ? 'Envoyé'
              : deliveryStatus === 'Prête' || dLiv <= today
              ? 'À envoyer'
              : 'Planifié',
          message:
            'Bonjour ' +
            payload.client_name +
            ', votre équipement optique (' +
            orderRef +
            ') est prévu pour retrait le ' +
            formatDateFr(dLiv) +
            '.'
        }
      ];
      if (balanceDue > 0) {
        plannedEntries.push({
          slot: 'paiement',
          id: 'rem_pay_' + payload.id.replace(/^prs_/, ''),
          reminder_type: 'Échéance / Solde dû',
          scheduled_date: dPay,
          due_mad: balanceDue,
          status: dPay <= today ? 'À envoyer' : 'Planifié',
          message:
            'Bonjour ' +
            payload.client_name +
            ', rappel d’échéance (' +
            formatDateFr(dPay) +
            ') pour votre dossier ' +
            orderRef +
            ' (reste à régler : ' +
            Math.round(balanceDue) +
            ' MAD).'
        });
      }

      var updatedReminders = existingReminders.slice();
      plannedEntries.forEach(function (entry) {
        var idx = updatedReminders.findIndex(function (r) {
          return r && (r.id === entry.id || (r.prescription_id === payload.id && r.reminder_slot === entry.slot));
        });
        if (idx !== -1) {
          var prev = updatedReminders[idx];
          updatedReminders[idx] = Object.assign({}, prev, {
            client_id: payload.client_id,
            client_name: payload.client_name,
            first_name: payload.first_name || '',
            last_name: payload.last_name || '',
            phone: payload.phone || '',
            order_ref: orderRef,
            scheduled_date: entry.scheduled_date,
            due_mad: entry.due_mad,
            status: prev.status === 'Envoyé' ? 'Envoyé' : entry.status,
            message: prev.status === 'Envoyé' ? prev.message : entry.message
          });
        } else {
          updatedReminders.unshift({
            id: entry.id,
            prescription_id: payload.id,
            reminder_slot: entry.slot,
            tenant_id: payload.tenant_id,
            store_id: payload.store_id,
            order_ref: orderRef,
            client_id: payload.client_id,
            client_name: payload.client_name,
            first_name: payload.first_name || '',
            last_name: payload.last_name || '',
            phone: payload.phone || '',
            visit_date: payload.visit_date,
            channel: 'WhatsApp',
            reminder_type: entry.reminder_type,
            scheduled_date: entry.scheduled_date,
            due_mad: entry.due_mad,
            status: entry.status,
            message: entry.message
          });
        }
      });

      if (balanceDue <= 0) {
        updatedReminders = updatedReminders.filter(function (r) {
          return !(r && r.prescription_id === payload.id && r.reminder_slot === 'paiement' && r.status !== 'Envoyé');
        });
      }

      fb.localDb.saveAll(fb.COLLECTIONS.REMINDERS, updatedReminders);
    }

    function removeLinkedProjectionsForPrescription(prescriptionId) {
      if (!prescriptionId || !fb || !fb.localDb) return;
      var cols = [
        fb.COLLECTIONS.ORDERS,
        fb.COLLECTIONS.PAYMENTS,
        fb.COLLECTIONS.DELIVERIES,
        fb.COLLECTIONS.REMINDERS,
        'client_ledger'
      ];
      cols.forEach(function (col) {
        var list = fb.localDb.getAll(col) || [];
        var filtered = list.filter(function (item) {
          return !(item && item.prescription_id === prescriptionId);
        });
        if (filtered.length !== list.length) {
          fb.localDb.saveAll(col, filtered);
        }
      });
    }

    // ZONE 1 : EXEMPLES DÉMO (1 À 5)
    var demoPillBtns = container.querySelectorAll('[data-prs-demo-idx]');
    for (var dpi = 0; dpi < demoPillBtns.length; dpi++) {
      demoPillBtns[dpi].addEventListener('click', function () {
        var idx = parseInt(this.getAttribute('data-prs-demo-idx'), 10);
        if (!isNaN(idx)) {
          fillPrescriptionsDemo(idx);
          renderPrescriptionsPage(container, state, handlers);
        }
      });
    }

    // ZONE 1 : ARCHIVER
    var archiveBtn = document.getElementById('prs-btn-archive');
    if (archiveBtn) {
      archiveBtn.addEventListener('click', function () {
        var validationError = validateRequiredPrescriptionFields(localState.form);
        if (validationError) {
          setFeedback('error', validationError);
          renderPrescriptionsPage(container, state, handlers);
          return;
        }
        var clientId = upsertClientFromForm(localState.form, targetStoreId, tenantId);
        var newId = 'prs_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        var payload = buildRecordPayload(
          {
            id: newId,
            tenant_id: tenantId,
            store_id: targetStoreId,
            created_at: new Date().toISOString()
          },
          clientId
        );

        var all = ensurePrescriptionsSeeded();
        fb.localDb.saveAll(fb.COLLECTIONS.PRESCRIPTIONS, [payload].concat(all));
        autoFeedAllSheetsFromPrescription(payload, false);
        syncFirestoreRecord('create', fb.COLLECTIONS.PRESCRIPTIONS, newId, payload);

        localState.loadedId = null;
        localState.activeDemoIndex = -1;
        localState.selectedClientKey = '';
        localState.selectedPrescriptionId = '';
        localState.form = createEmptyForm(false);
        clearDraftFromStorage();
        setFeedback(
          'success',
          'Prescription de « ' +
            payload.client_name +
            ' » archivée (dates prévues enregistrées) et synchronisée avec Clients, Commandes, Livraisons, Paiements, Comptabilité, BDD, TDB et Rappels.'
        );
        renderPrescriptionsPage(container, state, handlers);
      });
    }

    // ZONE 2 : TROUVER
    var findBtn = document.getElementById('prs-btn-find');
    if (findBtn) {
      findBtn.addEventListener('click', function () {
        if (!localState.selectedClientKey) {
          setFeedback('error', 'Veuillez sélectionner un client dans la zone de modification.');
          renderPrescriptionsPage(container, state, handlers);
          return;
        }
        if (!localState.selectedPrescriptionId) {
          setFeedback('error', 'Veuillez sélectionner une date de passage pour ce client.');
          renderPrescriptionsPage(container, state, handlers);
          return;
        }
        var all = ensurePrescriptionsSeeded();
        var clients = getClientsList();
        var found = all.find(function (p) {
          return p.id === localState.selectedPrescriptionId;
        });
        if (!found) {
          setFeedback('error', 'Aucune prescription trouvée pour cette sélection.');
          renderPrescriptionsPage(container, state, handlers);
          return;
        }
        localState.loadedId = found.id;
        localState.activeDemoIndex = -1;
        localState.form = mapPrescriptionToForm(found, clients);
        saveDraftToStorage();
        setFeedback(
          'success',
          'Fiche de « ' +
            (found.client_name || buildFullName(found.first_name, found.last_name)) +
            ' » (' +
            formatDateFr(found.visit_date || found.prescription_date) +
            ') chargée dans le formulaire.'
        );
        renderPrescriptionsPage(container, state, handlers);
      });
    }

    // ZONE 2 : MODIFIER
    var modifyBtn = document.getElementById('prs-btn-modify');
    if (modifyBtn) {
      modifyBtn.addEventListener('click', function () {
        if (!localState.loadedId) {
          setFeedback('error', 'Aucune fiche n’est actuellement chargée. Sélectionnez un client, une date et cliquez sur « Trouver ».');
          renderPrescriptionsPage(container, state, handlers);
          return;
        }
        var validationError = validateRequiredPrescriptionFields(localState.form);
        if (validationError) {
          setFeedback('error', validationError);
          renderPrescriptionsPage(container, state, handlers);
          return;
        }

        var all = ensurePrescriptionsSeeded();
        var existing = all.find(function (p) {
          return p.id === localState.loadedId;
        });
        if (!existing) {
          setFeedback('error', 'La fiche chargée est introuvable dans la base de données.');
          renderPrescriptionsPage(container, state, handlers);
          return;
        }

        var clientId = upsertClientFromForm(localState.form, existing.store_id || targetStoreId, existing.tenant_id || tenantId);
        var updatedPayload = buildRecordPayload(existing, clientId);
        fb.localDb.update(fb.COLLECTIONS.PRESCRIPTIONS, existing.id, updatedPayload);
        autoFeedAllSheetsFromPrescription(updatedPayload, true);
        syncFirestoreRecord('update', fb.COLLECTIONS.PRESCRIPTIONS, existing.id, updatedPayload);

        setFeedback(
          'success',
          'Fiche de « ' +
            updatedPayload.client_name +
            ' » mise à jour et synchronisée avec toutes les feuilles (statuts workflow préservés).'
        );
        renderPrescriptionsPage(container, state, handlers);
      });
    }

    // ZONE 2 : SUPPRIMER
    var deleteBtn = document.getElementById('prs-btn-delete');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', function () {
        var targetId = localState.selectedPrescriptionId || localState.loadedId;
        if (!targetId) {
          setFeedback('error', 'Veuillez sélectionner un client et une date (ou charger une fiche) avant de supprimer.');
          renderPrescriptionsPage(container, state, handlers);
          return;
        }
        localState.confirmDeleteOpen = true;
        renderPrescriptionsPage(container, state, handlers);
      });
    }

    var cancelDelete = function () {
      localState.confirmDeleteOpen = false;
      renderPrescriptionsPage(container, state, handlers);
    };

    var cancelBtn = document.getElementById('prs-delete-cancel');
    var cancelX = document.getElementById('prs-delete-cancel-x');
    var backdrop = document.getElementById('prs-delete-backdrop');
    if (cancelBtn) cancelBtn.addEventListener('click', cancelDelete);
    if (cancelX) cancelX.addEventListener('click', cancelDelete);
    if (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) cancelDelete();
      });
    }

    var confirmBtn = document.getElementById('prs-delete-confirm');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', function () {
        var targetId = localState.selectedPrescriptionId || localState.loadedId;
        if (targetId) {
          fb.localDb.remove(fb.COLLECTIONS.PRESCRIPTIONS, targetId);
          removeLinkedProjectionsForPrescription(targetId);
          syncFirestoreRecord('delete', fb.COLLECTIONS.PRESCRIPTIONS, targetId);
        }
        localState.confirmDeleteOpen = false;
        localState.loadedId = null;
        localState.selectedPrescriptionId = '';
        localState.form = createEmptyForm(false);
        clearDraftFromStorage();
        setFeedback('success', 'La fiche de prescription et ses projections opérationnelles ont été supprimées (les archives historiques restent conservées).');
        renderPrescriptionsPage(container, state, handlers);
      });
    }

    var colorSel = document.getElementById('prs-frame-color-select');
    var colorCustom = document.getElementById('prs-frame-color-custom');
    var colorSwatch = document.getElementById('prs-frame-color-swatch');
    if (colorSel) {
      colorSel.addEventListener('change', function () {
        if (colorSel.value === 'Autre') {
          if (colorCustom) {
            colorCustom.hidden = false;
            colorCustom.focus();
            localState.form.frame_color_code = colorCustom.value;
          }
          if (colorSwatch) colorSwatch.style.background = '#E2E8F0';
        } else {
          if (colorCustom) colorCustom.hidden = true;
          localState.form.frame_color_code = colorSel.value;
          if (colorSwatch) colorSwatch.style.background = getColorSwatchCss(colorSel.value);
        }
        saveDraftToStorage();
      });
    }
    if (colorCustom) {
      colorCustom.addEventListener('input', function () {
        localState.form.frame_color_code = colorCustom.value;
        saveDraftToStorage();
      });
    }

    if (window.OPTIGEST_AI_BANNER) {
      window.OPTIGEST_AI_BANNER.bindEvents(container, {
        sheetId: 'prescriptions',
        sheetLabel: 'Prescriptions',
        storeId: state.storeId,
        tenantId: state.tenantId,
        onRerender: function () {
          renderPrescriptionsPage(container, state, handlers);
        },
        onNotify: function (msg) {
          if (handlers && handlers.onNotify) handlers.onNotify(msg);
        },
        getDefaultTarget: function () {
          var fCur = localState.form || {};
          return {
            clientId: '',
            clientName: ((fCur.first_name || '') + ' ' + (fCur.last_name || '')).trim() || 'Client',
            phone: fCur.phone || '',
            orderRef: 'PRS'
          };
        },
        getContextSummary: function () {
          var fCur = localState.form || {};
          return JSON.stringify({
            client: ((fCur.first_name || '') + ' ' + (fCur.last_name || '')).trim(),
            phone: fCur.phone,
            insurance: fCur.insurance,
            activities: fCur.activities,
            od: { sph: fCur.od_sphere, cyl: fCur.od_cylinder, axe: fCur.od_axis, add: fCur.od_addition },
            og: { sph: fCur.og_sphere, cyl: fCur.og_cylinder, axe: fCur.og_axis, add: fCur.og_addition },
            lens: { type: fCur.lens_type, material: fCur.lens_material, brand: fCur.lens_brand, range: fCur.lens_range, treatments: fCur.lens_treatments },
            frame: { brand: fCur.frame_brand, color: fCur.frame_color_code, material: fCur.frame_material, mount: fCur.frame_mount_type }
          });
        },
        onApplyPrefill: function (pf) {
          if (!pf) return;
          ['last_name', 'first_name', 'phone', 'email', 'address', 'insurance', 'od_sphere', 'od_cylinder', 'od_axis', 'od_addition', 'og_sphere', 'og_cylinder', 'og_axis', 'og_addition'].forEach(function (k) {
            if (pf[k] != null && String(pf[k]).trim() !== '') {
              localState.form[k] = String(pf[k]).trim();
            }
          });
          if (Array.isArray(pf.activities) && pf.activities.length > 0) {
            localState.form.activities = pf.activities;
          }
          saveDraftToStorage();
          setFeedback('success', 'Aperçu appliqué à la fiche Prescriptions. Vérifiez les champs avant d’archiver.');
          renderPrescriptionsPage(container, state, handlers);
        }
      });
    }
  }

  function initSignatureCanvas() {
    var canvas = document.getElementById('prs-signature-canvas');
    var clearBtn = document.getElementById('prs-signature-clear');
    if (!canvas || !canvas.getContext) {
      return;
    }
    var ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#102A32';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (localState.form && localState.form.signature_data) {
      var img = new Image();
      img.onload = function () {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = localState.form.signature_data;
    }

    var drawing = false;

    function getPos(e) {
      var rect = canvas.getBoundingClientRect();
      var clientX = e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
      var clientY = e.touches && e.touches.length ? e.touches[0].clientY : e.clientY;
      return {
        x: ((clientX - rect.left) / rect.width) * canvas.width,
        y: ((clientY - rect.top) / rect.height) * canvas.height
      };
    }

    function startDraw(e) {
      drawing = true;
      var p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      e.preventDefault();
    }

    function moveDraw(e) {
      if (!drawing) return;
      var p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      e.preventDefault();
    }

    function endDraw() {
      if (!drawing) return;
      drawing = false;
      try {
        localState.form.signature_data = canvas.toDataURL('image/png');
      } catch (err) {
        // ignore
      }
    }

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', moveDraw);
    window.addEventListener('mouseup', endDraw);

    canvas.addEventListener('touchstart', startDraw, { passive: false });
    canvas.addEventListener('touchmove', moveDraw, { passive: false });
    window.addEventListener('touchend', endDraw);

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (localState.form) {
          localState.form.signature_data = '';
        }
      });
    }
  }

  function clearPrescriptionsForm() {
    localState.loadedId = null;
    localState.activeDemoIndex = -1;
    localState.form = createEmptyForm(false);
    clearDraftFromStorage();
    localState.feedback = {
      type: 'success',
      message: 'Tous les champs de la feuille Prescriptions ont été vidés.'
    };
  }

  function getPrescriptionsInvoiceData() {
    var f = localState.form || createEmptyForm(false);
    return {
      loadedId: localState.loadedId,
      form: Object.assign({}, f),
      financials: computeFinancials(f)
    };
  }

  function fillPrescriptionsDemo(indexArg) {
    var total = DEMO_PRESCRIPTION_PROFILES.length;
    var idx;
    if (typeof indexArg === 'number' && !isNaN(indexArg) && indexArg >= 0 && indexArg < total) {
      idx = Math.floor(indexArg);
    } else {
      idx = localState.nextDemoCursor % total;
    }
    localState.nextDemoCursor = (idx + 1) % total;
    localState.activeDemoIndex = idx;

    var profile = DEMO_PRESCRIPTION_PROFILES[idx];
    var today = todayYmd();
    var deliveryDays = profile.deliveryDays || 5;
    var cmdYmd = addDaysYmd(Math.max(1, Math.floor(deliveryDays / 2)));
    var deliveryYmd = addDaysYmd(deliveryDays);
    var paymentYmd = addDaysYmd(deliveryDays + 2);

    var clonedData = Object.assign({}, profile.data, {
      activities: Array.isArray(profile.data.activities) ? profile.data.activities.slice() : [],
      lens_treatments: Array.isArray(profile.data.lens_treatments) ? profile.data.lens_treatments.slice() : [],
      visit_date: today,
      prescription_date: today,
      datePrevueCommande: cmdYmd,
      datePrevueLivraison: deliveryYmd,
      datePrevuePaiement: paymentYmd,
      order_date: cmdYmd,
      estimated_delivery_date: deliveryYmd
    });

    localState.loadedId = null;
    localState.form = Object.assign(createEmptyForm(true), clonedData);
    saveDraftToStorage();

    var clientName = buildFullName(profile.data.first_name, profile.data.last_name);
    localState.feedback = {
      type: 'success',
      message:
        'Démo ' +
        (idx + 1) +
        '/' +
        total +
        ' chargée : ' +
        clientName +
        ' (' +
        profile.summary +
        '). Cliquez à nouveau sur « Démo » ou choisissez un profil (1 à 5) pour changer d’exemple.'
    };

    return {
      index: idx,
      total: total,
      clientName: clientName,
      summary: profile.summary,
      shortLabel: profile.shortLabel
    };
  }

  function getPrescriptionsDemoProfiles() {
    return DEMO_PRESCRIPTION_PROFILES.map(function (p, i) {
      return {
        index: i,
        shortLabel: p.shortLabel,
        summary: p.summary,
        clientName: buildFullName(p.data.first_name, p.data.last_name)
      };
    });
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderPrescriptionsPage = renderPrescriptionsPage;
  window.OPTIGEST_PAGES.clearPrescriptionsForm = clearPrescriptionsForm;
  window.OPTIGEST_PAGES.getPrescriptionsInvoiceData = getPrescriptionsInvoiceData;
  window.OPTIGEST_PAGES.fillPrescriptionsDemo = fillPrescriptionsDemo;
  window.OPTIGEST_PAGES.getPrescriptionsDemoProfiles = getPrescriptionsDemoProfiles;
})();
