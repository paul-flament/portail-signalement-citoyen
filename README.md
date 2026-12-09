# Portail de signalement citoyen

Prototype d'un portail permettant aux habitants de signaler un problème sur
l'espace public (voirie, éclairage, propreté, espaces verts, mobilier urbain)
et aux services techniques de suivre le traitement de ces signalements.

Réalisé dans le cadre d'un stage TSSR en collectivité territoriale
(décembre 2026 – janvier 2027). L'outil n'est rattaché à aucune commune :
son identité se règle dans un fichier de configuration.

> **Statut : prototype de démonstration.** Les données affichées sont fictives
> et stockées dans le navigateur. Aucun serveur, aucune base de données, aucun
> courriel réellement envoyé.

---

## Le besoin

Aujourd'hui, un habitant qui constate un nid-de-poule ou un lampadaire en panne
appelle l'accueil ou envoie un courriel. Le signalement arrive sans localisation
précise, sans photo, et rien ne garantit qu'il soit transmis au bon agent ni que
l'habitant soit tenu informé.

Ce prototype propose de traiter les trois points en même temps :

- **Localiser** le problème sur une carte plutôt que de le décrire au téléphone
- **Qualifier** et affecter le signalement côté services techniques
- **Informer** automatiquement l'habitant à chaque changement d'état

---

## Fonctionnalités

### Espace habitant

- Dépôt d'un signalement en 4 étapes : catégorie, localisation, description, confirmation
- Localisation par géolocalisation, clic sur la carte ou recherche d'adresse
  (Base Adresse Nationale)
- Détection des doublons : si un signalement existe déjà à proximité, l'habitant
  peut le confirmer plutôt que d'en créer un nouveau, et recevoir lui aussi le
  numéro de suivi et les avis d'avancement
- Signalement d'un danger immédiat, qui remonte la priorité côté agent
- Suivi d'un dossier par son numéro de référence
- Information par courriel si l'habitant a laissé son adresse

### Espace agent

- Tableau de bord : volumes, répartition par catégorie, délais de traitement,
  signalements nécessitant une action
- Liste filtrable (statut, catégorie, retard, danger, agent, période) et
  cartographie synchronisée avec les mêmes filtres
- Fiche de signalement : qualification, priorité, affectation, notes internes,
  journal horodaté de toutes les actions
- Notes corrigeables par leur auteur et par le responsable : chaque correction
  est signalée à tous, et les versions antérieures restent consultables
- Messages à l'habitant : modèles automatiques aux changements de statut,
  message libre pour le responsable, avec un délai d'annulation d'une minute
- Deux rôles distincts : agent et responsable de service
- Exports CSV et rapport PDF, filtrables par période et par critères

---

## Choix techniques

| Choix | Pourquoi |
|---|---|
| HTML / CSS / JavaScript, sans framework | Un prototype qui doit pouvoir être repris et relu par n'importe qui, sans chaîne de compilation ni dépendances à maintenir |
| Leaflet + tuiles OpenStreetMap | Cartographie libre, sans clé d'API ni facturation à l'usage, contrairement aux fonds de carte commerciaux |
| Base Adresse Nationale | Référentiel d'adresses officiel et gratuit, géré par l'État |
| `localStorage` | Permet une démonstration complète hors ligne ; à remplacer par une vraie base en production |
| Pas de DSFR | Le système de design de l'État n'est pas ouvert aux communes |

### Accessibilité

Le prototype vise le RGAA 4.1 : contrastes conformes, navigation complète au
clavier, libellés et annonces pour les lecteurs d'écran, respect de la
préférence « animations réduites ».

### Données personnelles

Le journal ne conserve aucune mesure de performance individuelle des agents
(délai par agent, volume traité), un suivi qui relèverait d'un tout autre
régime juridique. La charge d'équipe affiche uniquement les dossiers ouverts,
pour répartir le travail.

---

## Lancer le projet

Aucune installation n'est nécessaire.

```bash
git clone https://github.com/paul-flament/portail-signalement-citoyen.git
cd portail-signalement-citoyen
```

Puis ouvrir `index.html` dans un navigateur.

Pour que la géolocalisation et la recherche d'adresse fonctionnent, un petit
serveur local est préférable :

```bash
python -m http.server 8000
```

Puis ouvrir <http://localhost:8000>.

Le bouton **Réinitialiser la démo**, en haut de la page, remet le jeu de
données fictives à son état d'origine.

---

## Adapter le portail à une commune

Tout ce qui identifie la collectivité se trouve dans `config.js` : nom,
logo, signature des courriels, téléphone de l'accueil, contact du délégué
à la protection des données, centre de la carte. La version publiée
utilise une commune fictive, « Commune-Exemple ».

Pour une démonstration aux couleurs d'une vraie commune, sans rien
publier, créez un fichier `config.local.js` à côté de `config.js` :

```js
Object.assign(window.SITE, {
  name:  'Nom de la commune',
  org:   'Ville de Nom-de-la-commune',
  ofOrg: 'de la Ville de Nom-de-la-commune',
  slug:  'nom-commune',
  logo:  'logo-local.png',
  tel:   '01 23 45 67 89'
});
```

Ses valeurs remplacent celles de `config.js`. Le `.gitignore` exclut
`config.local.js` et les fichiers `logo-local.*` : ils restent sur le
poste et ne partent jamais dans le dépôt.

---

## Structure

```
index.html   Structure des pages et des deux espaces
app.css      Styles, thème et mise en page responsive
app.js       Données de démonstration, logique métier, cartographie, exports
config.js    Identité de la collectivité (version publiée : fictive)
logo.svg     Logo générique
```

---

## Limites connues

- Les données vivent dans le navigateur : aucune mise en commun entre postes
- Les courriels sont simulés, pas envoyés
- Aucune authentification réelle : le sélecteur de rôle sert uniquement à la démonstration
- Le numéro de téléphone affiché est un numéro d'exemple

---

## Pistes pour une mise en production

- Base de données et interface d'administration côté serveur
- Authentification des agents sur l'annuaire de la collectivité
- Envoi réel des courriels
- Rapprochement avec l'outil de gestion des interventions existant
- Notifications internes aux agents affectés
- Comparaison avec la période précédente dans le tableau de bord

---

## Licence et crédits

Fonds de carte © les contributeurs d'OpenStreetMap, sous licence ODbL.
Recherche d'adresse : Base Adresse Nationale.
Cartographie : Leaflet.
