# OPTIGEST v3.0 — Phase 1 : Squelette UI & Tableau de bord (Mode Démo)

Application web responsive en français (devise **MAD**) dédiée à la gestion multi-magasins d'optique, conçue selon l'identité visuelle validée **« Prisme & Atelier »**.

> **Important (Phase 1)** : Ce livrable correspond uniquement au squelette UI et au **Module 01 (Tableau de bord)** en **mode démo statique**. Aucune logique métier finale, aucun appel base de données et aucune connexion à l'API Google Gemini ne sont actifs à ce stade. Aucun diagnostic médical n'est affiché ni suggéré.

---

## Arborescence du projet

```text
OPTIGEST/
├── index.html               # Squelette applicatif (sidebar, topbar, main, panneau Agent IA)
├── README.md                # Documentation de la Phase 1
├── assets/
│   └── Logo_OPTIGEST.jpeg    # Logo officiel OPTIGEST (déplacé depuis la racine)
├── css/
│   ├── tokens.css           # Palette « Prisme & Atelier » et couleurs sémantiques
│   ├── layout.css           # Grille responsive PC magasin / tablette / mobile et panneau IA
│   └── components.css       # Composants UI (navigation, KPI, graphique, tableau, coquilles)
├── js/
│   ├── demo-data.js         # Données démo statiques par store_id et définition des 10 modules V1
│   ├── chart.js             # Graphique SVG interactif d'évolution des ventes (MAD)
│   └── app.js               # Contrôleur UI (navigation, store_id, recherche démo, statut réseau, IA)
└── pages/
    ├── dashboard.js         # Module 01 : Tableau de bord démo
    └── module-shell.js      # Coquilles propres des Modules 02 à 10
```

---

## Identité visuelle « Prisme & Atelier »

- **Variables principales** :
  - `--color-primary: #0F5C6E`
  - `--color-accent: #D9822B`
  - `--color-bg: #F6F9FA`
  - `--color-surface: #FFFFFF`
  - `--color-text: #102A32`
- **Couleurs sémantiques** :
  - Succès / soldé : `#15803D`
  - Alerte / échéance proche : `#D97706`
  - Retard / solde bloqué : `#B91C1C`

---

## État d'avancement (Périmètre clair)

### Réalisé — Phase 1
- Déplacement du logo vers `assets/logo-optigest.png` et intégration en haut de la barre latérale à côté du titre **OPTIGEST**.
- Navigation latérale responsive vers les **10 modules V1** :
  1. **Tableau de bord** (actif, mode démo)
  2. Gestion des clients *(coquille)*
  3. Fiche client *(coquille)*
  4. Prescriptions *(coquille)*
  5. Produits et stock *(coquille)*
  6. Commandes *(coquille)*
  7. Paiements et factures *(coquille)*
  8. Livraisons *(coquille)*
  9. Rappels WhatsApp & SMS *(coquille)*
  10. Agent Opticien IA *(coquille)*
- Barre supérieure : sélecteur de magasin actif (`store_id` : Magasin A / Magasin B / Vue Globale Admin), indicateur de statut réseau (`En ligne`), recherche rapide démo et profil utilisateur démo.
- **Module 01 — Tableau de bord démo** :
  - 6 cartes KPI (*Ventes du jour*, *Encaissements*, *Commandes prêtes*, *Livraisons du jour*, *Échéances dues*, *Alertes stock bas*)
  - Graphique d'évolution des ventes en MAD (7 jours / 14 jours)
  - Tableau des commandes récentes avec filtres de statut (*Prête*, *En atelier*, *Livrée*, *Avance payée*)
  - Raccourcis rapides (*+ Nouvelle Commande*, *Nouveau client*, *Agent IA*)
- Bouton flottant **Agent IA** ouvrant/fermant un panneau latéral coquille précisant l'activation du **Mode Hybride** (Google Gemini + garde-fou sans diagnostic médical + `ai_logs`) en **Phase 8**.

### En cours / Prévu — Phases suivantes (Phases 2 à 7)
- Implémentation fonctionnelle progressive des Modules 02 à 09.
- Base de données, authentification, permissions par rôle et **isolation multi-magasins (`store_id`) appliquée côté serveur et base de données** (et non uniquement dans l'interface).

### Prévu plus tard — Phase 8
- Activation de l'**Agent Opticien IA** en Mode Hybride (Google Gemini côté serveur, garde-fou strict sans diagnostic médical et journalisation `ai_logs`).

---

## Déploiement (procédure identique à FCI & GA — sans PowerShell)

- **Application en ligne (GitHub Pages)** : `https://fci-app.github.io/OPTIGEST/` (déploiement automatique à chaque `push` sur `main`, `build_type: legacy`, dossier racine `/`).
- **Base de données & Auth (Firebase `optigest-app`, forfait Spark)** :
  1. Dans la **Console Firebase → Authentication → Settings → Authorized domains**, vérifier que `fci-app.github.io` est autorisé.
  2. Dans la **Console Firebase → Firestore Database → Rules**, copier-coller [firestore.rules](firestore.rules) et cliquer sur **Publier**.

