/* ═══════════════════════════════════════════════════════════
   Configuration de la collectivité

   Tout ce qui est propre à la commune qui déploie le portail
   est rassemblé ici. Cette version publiée est volontairement
   fictive.

   Pour une démonstration aux couleurs d'une vraie commune, créez
   un fichier config.local.js à côté de celui-ci : ses valeurs
   remplacent celles de ce fichier. Il est exclu du dépôt Git par
   le .gitignore, de même que les fichiers logo-local.*
   ═══════════════════════════════════════════════════════════ */
window.SITE = {
  name:     'Commune-Exemple',          // en-têtes et titre de la page
  org:      'Commune-Exemple',          // signature des courriels et du rapport PDF
  ofOrg:    'de Commune-Exemple',       // « Service expérimental … »
  slug:     'commune-exemple',          // nom des fichiers exportés
  logo:     'logo.svg',
  addrHint: 'Numéro et nom de la rue',  // aide du champ de recherche d'adresse
  tel:      'XX XX XX XX XX',           // accueil de la mairie
  dpo:      'dpo@exemple-commune.fr',   // délégué à la protection des données

  /* Centre de la carte et point de référence de la recherche
     d'adresse (Base Adresse Nationale). Le jeu de démonstration
     est positionné autour de ce point. */
  center:   [43.6164, 4.0084]
};
