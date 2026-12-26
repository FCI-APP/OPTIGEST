# OPTIGEST v3.0 — Développement des feuilles V1 (Accès direct sans connexion)

Application web responsive en français (devise **MAD**) dédiée à la gestion multi-magasins d'optique.

- **Accès direct à l'application** : https://fci-app.github.io/OPTIGEST/
- **Mode actuel (`DEV_MODE_BYPASS_AUTH = true`)** : accès immédiat à toutes les feuilles/modules de l'application **sans écran de connexion ni création de compte**, avec stockage local temporaire (`localStorage`) pour construire et tester toutes les fonctionnalités en priorité.
- **Comptes & règles d'accès** : la création des comptes et l'activation des règles de sécurité seront mises en place à la fin, selon les règles métier définies. Aucun diagnostic médical n'est affiché ni suggéré.

---

## Arborescence du projet

```text
OPTIGEST/
├── index.html               # Squelette applicatif (sidebar 10 modules, topbar, panneau Agent Opticien IA)
├── README.md                # Documentation du projet
├── .nojekyll                # Déploiement statique direct sur GitHub Pages
├── firestore.rules          # Règles de sécurité Firestore (réactivées en phase finale)
├── assets/
│   └── Logo_OPTIGEST.jpeg   # Logo officiel OPTIGEST
├── css/
│   ├── tokens.css           # Palette bleu ciel, écritures foncées et boutons verts
│   ├── layout.css           # Grille responsive PC magasin / tablette / mobile et panneau IA
│   └── components.css       # Composants UI (navigation, KPI, graphique, tableau, coquilles)
├── js/
│   ├── demo-data.js         # Données démo par store_id et définition des 10 modules V1
│   ├── firebase-client.js   # Couche DEV_MODE_BYPASS_AUTH + localStorage (et socle Firebase prêt pour la fin)
│   ├── chart.js             # Graphique SVG interactif d'évolution des ventes (MAD)
│   └── app.js               # Contrôleur UI (navigation, store_id, recherche rapide, réseau, IA)
└── pages/
    ├── dashboard.js         # Module 01 : Tableau de bord
    └── module-shell.js      # Coquilles des Modules 02 à 10 (en cours de construction)
```

---

## Feuilles / Modules V1 (10)

1. **Tableau de bord** *(Module 01 — actif)* : 6 KPI en MAD, courbe des ventes (7j / 14j), tableau des commandes récentes (`Prête`, `En atelier`, `Livrée`, `Avance payée`) et raccourcis rapides.
2. **Gestion des clients** *(en cours de construction)*
3. **Fiche client** *(en cours de construction)*
4. **Prescriptions** *(en cours de construction)*
5. **Produits et stock** *(en cours de construction)*
6. **Commandes** *(en cours de construction)*
7. **Paiements et factures** *(en cours de construction)*
8. **Livraisons** *(en cours de construction)*
9. **Rappels WhatsApp & SMS** *(en cours de construction)*
10. **Agent Opticien IA** *(prévu en Phase 8 — Mode Hybride Google Gemini + garde-fou sans diagnostic médical + `ai_logs`)*

---

## Déploiement continu (GitHub Pages)

- Chaque `push` sur `main` met automatiquement à jour l'application en ligne sur :
  https://fci-app.github.io/OPTIGEST/
