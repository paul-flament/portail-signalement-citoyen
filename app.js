/* ══════════════════════════════════════════════════════════════
   Portail de signalement citoyen
   Prototype fonctionnel. Les données sont stockées localement
   (localStorage) ; aucune information ne quitte le navigateur.
   ══════════════════════════════════════════════════════════════ */
'use strict';

/* ───────────────────── Référentiels ───────────────────── */

/* « tone » pilote la couleur de la puce de catégorie. Les teintes
   recoupent volontairement celles des statuts (jaune, bleu, vert) :
   c'est la FORME qui les distingue — puce à coins légers et sans
   bordure pour la catégorie, pastille ronde bordée pour le statut. */
const CATS = [
  { id:'voirie',    label:'Voirie',           hint:'Nid-de-poule, trottoir, signalisation', icon:'i-road',  service:'Voirie & réseaux',      tone:'slate' },
  { id:'eclairage', label:'Éclairage public', hint:'Lampadaire, armoire électrique',        icon:'i-bulb',  service:'Éclairage public',      tone:'amber' },
  { id:'proprete',  label:'Propreté',         hint:'Dépôt sauvage, tag, corbeille',         icon:'i-trash', service:'Propreté urbaine',      tone:'blue'  },
  { id:'espaces',   label:'Espaces verts',    hint:'Arbre, haie, arrosage, parc',           icon:'i-tree',  service:'Espaces verts',         tone:'green' },
  { id:'mobilier',  label:'Mobilier urbain',  hint:'Banc, abribus, panneau, aire de jeux',  icon:'i-bench', service:'Patrimoine bâti',       tone:'terra' },
  { id:'autre',     label:'Autre',            hint:'Tout autre désordre constaté',          icon:'i-help',  service:'Accueil & orientation', tone:'mauve' }
];

const STATUS = {
  nouveau: { label:'Nouveau',  short:'new',  icon:'i-dot'   },
  cours:   { label:'En cours', short:'prog', icon:'i-clock' },
  resolu:  { label:'Résolu',   short:'done', icon:'i-check' }
};

/* La priorité n'est pas déclarée par l'usager : un dossier arrive
   « Non qualifiée » et c'est le service qui tranche. L'ordre du
   tableau place les non qualifiées en tête — ce sont elles qui
   réclament une décision. */
const PRIO = {
  nq: { label:'Non qualifiée', cls:'prio--nq', rank:0 },
  h:  { label:'Haute',         cls:'prio--h',  rank:1 },
  m:  { label:'Moyenne',       cls:'prio--m',  rank:2 },
  l:  { label:'Basse',         cls:'prio--l',  rank:3 }
};

/* Agents du service, pour l'affectation par le responsable. */
const AGENTS = ['M. Arnaud', 'L. Pujol', 'K. Mercier', 'S. Varela'];
const ME     = 'M. Arnaud';

/* Un dossier non traité au-delà de ce délai est signalé en retard. */
const LATE_DAYS = 7;

/* Deux rayons, parce que les deux usages n'ont pas le même coût
   d'erreur. Côté agent, signaler un doublon à tort fait perdre du
   temps : on reste serré. Côté habitant, poser la question ne coûte
   presque rien — il répond non — alors que laisser passer un
   doublon crée un dossier de plus. D'où un seuil plus large, qui
   absorbe aussi l'imprécision d'un GPS de téléphone en ville. */
const DUP_RADIUS     = 50;   // rapprochement signalé dans la fiche agent
const DUP_ASK_RADIUS = 80;   // question posée à l'usager au dépôt

/* Configuration de la collectivité : voir config.js. Valeurs de
   secours si le fichier manque, pour que le portail démarre quand même. */
const SITE = Object.assign({
  name:'Commune-Exemple', org:'Commune-Exemple', ofOrg:'de Commune-Exemple',
  slug:'commune-exemple', logo:'logo.svg', addrHint:'Numéro et nom de la rue',
  tel:'XX XX XX XX XX', dpo:'dpo@exemple-commune.fr', center:[46.6, 2.4]
}, window.SITE || {});

const CENTER = SITE.center;
const TILES  = 'https://tile.openstreetmap.de/{z}/{x}/{y}.png';
const ATTRIB = '&copy; <a href="https://www.openstreetmap.org/copyright">les contributeurs d\u2019OpenStreetMap</a> · tuiles openstreetmap.de';

/* Identité de la collectivité dans les parties statiques de la page. */
(function applySite(){
  document.title = `Signalement citoyen — ${SITE.name}`;
  const meta = document.querySelector('meta[name=description]');
  if (meta) meta.content = `Service de signalement des problèmes de voirie, éclairage et propreté — ${SITE.name}.`;
  document.querySelectorAll('[data-site]').forEach(el => { el.textContent = SITE[el.dataset.site] || ''; });
  document.querySelectorAll('img[data-site-logo]').forEach(img => {
    img.src = SITE.logo;
    if (img.alt) img.alt = SITE.name;
  });
  const addr = document.getElementById('fAddr');
  if (addr) addr.placeholder = SITE.addrHint;
})();

/* Commandes de la carte en français (Leaflet les fournit en anglais). */
if (typeof L !== 'undefined'){
  L.Control.Zoom.mergeOptions({ zoomInTitle:'Zoom avant', zoomOutTitle:'Zoom arrière' });
  L.Control.Attribution.mergeOptions({ prefix:'<a href="https://leafletjs.com">Leaflet</a>' });
}

/* ───────────────────── Jeu de démonstration ───────────────────── */

const SEED = [
  { id:'SIG-2026-1042', cat:'voirie',    status:'nouveau', prio:'nq', danger:true, date:'2026-12-07', lat:43.6151, lng:4.0098,
    address:'Avenue du 8 Mai 1945',  detail:'Face au n° 34',
    desc:"Affaissement de chaussée d'environ 50 cm de diamètre sur la voie de droite. Plusieurs deux-roues ont dû faire un écart.",
    mail:'c.berthier@example.fr', agent:null },

  { id:'SIG-2026-1041', cat:'eclairage', status:'nouveau', prio:'nq', date:'2026-12-07', lat:43.6182, lng:4.0061,
    address:'Rue des Violettes',     detail:'Entre le n° 8 et le n° 14',
    desc:"Trois lampadaires consécutifs éteints depuis environ une semaine. Le trottoir est très sombre le soir.",
    mail:'', agent:null },

  { id:'SIG-2026-1040', cat:'mobilier',  status:'nouveau', prio:'nq', date:'2026-12-06', lat:43.6160, lng:4.0089,
    address:'Place de la Libération', detail:'Devant la mairie',
    desc:"Lattes de l'assise d'un banc public descellées, risque d'écharde.",
    mail:'m.roussel@example.fr', agent:null },

  { id:'SIG-2026-1039', cat:'proprete',  status:'cours',   prio:'m', date:'2026-11-24', lat:43.6139, lng:4.0124,
    address:'Chemin de Vauguières',   detail:'Abords du rond-point',
    desc:"Dépôt sauvage de gravats et de deux pneus sur le bas-côté.",
    mail:'', agent:'L. Pujol' },

  { id:'SIG-2026-1038', cat:'espaces',   status:'cours',   prio:'h',  danger:true, date:'2026-12-04', lat:43.6174, lng:4.0047,
    address:'Parc municipal',         detail:'Allée principale, côté nord',
    desc:"Grosse branche fendue qui surplombe le cheminement piéton. Risque de chute sur la voie.",
    mail:'f.alonso@example.fr', agent:'K. Mercier' },

  { id:'SIG-2026-1037', cat:'voirie',    status:'cours',   prio:'m', date:'2026-12-03', lat:43.6146, lng:4.0072,
    address:'Boulevard Jean Macé',    detail:'Hauteur du collège',
    desc:"Marquage au sol du passage piéton presque entièrement effacé devant l'entrée des élèves.",
    mail:'', agent:'L. Pujol' },

  { id:'SIG-2026-1036', cat:'eclairage', status:'cours',   prio:'l', date:'2026-11-19', lat:43.6193, lng:4.0092,
    address:'Rue Paul Fort',          detail:'Angle avec la rue Michelet',
    desc:"Lampadaire qui clignote de façon continue depuis plusieurs nuits.",
    mail:'j.nguyen@example.fr', agent:'K. Mercier' },

  { id:'SIG-2026-1035', cat:'proprete',  status:'resolu',  prio:'m', date:'2026-11-28', done:'2026-12-02', lat:43.6157, lng:4.0113,
    address:'Rue Léon Gambetta',      detail:'Près de l\'arrêt de bus',
    desc:"Corbeille de rue débordante depuis le week-end, détritus au sol.",
    mail:'', agent:'S. Varela' },

  { id:'SIG-2026-1034', cat:'voirie',    status:'resolu',  prio:'h', date:'2026-11-26', done:'2026-11-28', lat:43.6168, lng:4.0056,
    address:'Avenue Gabriel Aldié',   detail:'Sortie du giratoire',
    desc:"Plaque d'égout descellée qui claque au passage des véhicules.",
    mail:'p.ferrand@example.fr', agent:'L. Pujol' },

  { id:'SIG-2026-1033', cat:'mobilier',  status:'resolu',  prio:'l', date:'2026-11-24', done:'2026-12-01', lat:43.6135, lng:4.0081,
    address:'Stade André Cancel',     detail:'Entrée visiteurs',
    desc:"Panneau d'information municipal arraché de son support.",
    mail:'', agent:'S. Varela' },

  { id:'SIG-2026-1032', cat:'espaces',   status:'resolu',  prio:'m', date:'2026-11-21', done:'2026-11-25', lat:43.6186, lng:4.0104,
    address:'Rue des Lilas',          detail:'Le long du mur d\'enceinte',
    desc:"Haie non taillée qui déborde largement sur le trottoir, passage difficile avec une poussette.",
    mail:'a.delcourt@example.fr', agent:'K. Mercier' },

  { id:'SIG-2026-1031', cat:'voirie',    status:'resolu',  prio:'m', date:'2026-11-18', done:'2026-11-27', lat:43.6128, lng:4.0066,
    address:'Avenue de la Mer',       detail:'Avant le pont',
    desc:"Grille d'évacuation des eaux pluviales obstruée, stagnation après la pluie.",
    mail:'', agent:'L. Pujol' },

  { id:'SIG-2026-1030', cat:'proprete',  status:'resolu',  prio:'l', date:'2026-11-14', done:'2026-11-17', lat:43.6171, lng:4.0119,
    address:'Rue Diderot',            detail:'Façade du local associatif',
    desc:"Tag sur le mur extérieur du local, environ deux mètres de large.",
    mail:'t.marchand@example.fr', agent:'S. Varela' },

  { id:'SIG-2026-1029', cat:'eclairage', status:'resolu',  prio:'h', date:'2026-11-09', done:'2026-11-12', lat:43.6149, lng:4.0043,
    address:'Chemin du Faubourg du Nord', detail:'Zone non éclairée sur 80 m',
    desc:"Armoire électrique hors service, tout le tronçon est dans le noir.",
    mail:'', agent:'K. Mercier' },

  { id:'SIG-2026-1028', cat:'autre',     status:'resolu',  prio:'l', date:'2026-11-04', done:'2026-11-13', lat:43.6163, lng:4.0128,
    address:'Rue Roger Salengro',     detail:'Trottoir pair',
    desc:"Borne d'incendie qui fuit légèrement en permanence.",
    mail:'n.lefevre@example.fr', agent:'L. Pujol' },

  { id:'SIG-2026-1027', cat:'espaces',   status:'resolu',  prio:'m', date:'2026-10-29', done:'2026-11-06', lat:43.6142, lng:4.0101,
    address:'Square des Écoles',      detail:'Aire de jeux',
    desc:"Sol souple de l'aire de jeux décollé sur environ un mètre carré.",
    mail:'', agent:'S. Varela' }
];

/* ───────────────────── Persistance ───────────────────── */

/* Clé de stockage versionnée. Restée à « v2 » jusqu'ici, elle faisait
   recharger indéfiniment les données d'anciennes versions : un
   navigateur ayant servi aux tests présentait des dossiers sans les
   nouveautés (danger, non-qualification), sans moyen de repartir à zéro. */
const KEY = `signalement-citoyen.${SITE.slug}.v6`;

/* ───────────────────── Journal du dossier ─────────────────────
   Un fil unique mêle deux natures d'entrée :
     · « sys »  — événement automatique, jamais modifiable
     · « note » — saisie d'un agent, modifiable par son auteur et
                  par le responsable de service
   Rien n'est jamais supprimé : une modification empile l'ancienne
   version dans « edits », consultable par le responsable. Ce choix
   d'ajout seul est la règle usuelle pour une trace administrative
   opposable. */

const NOTE_MAX = 280;

const stamp = (d, h = 9, m = 0) =>
  `${d}T${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;

function entry(kind, at, text, author){
  return { kind, at, text, author: author || null, edits: [] };
}

/* Reconstitue un journal plausible pour les dossiers de démonstration. */
function sentMail(r, kind, at){
  const m = mailTemplate(kind, r);
  const e = entry('mail', at, m.body, null);
  e.subject = m.subject; e.to = [r.mail]; e.state = 'sent';
  return e;
}

function seedJournal(r){
  const j = [entry('sys', stamp(r.date, 8, 12), 'Signalement déposé par un usager')];
  if (r.danger) j.push(entry('sys', stamp(r.date, 8, 13), "Danger immédiat déclaré par l'usager"));
  if (r.mail)   j.push(sentMail(r, 'ack', stamp(r.date, 8, 14)));

  if (r.status !== 'nouveau'){
    j.push(entry('sys', stamp(r.date, 9, 30), 'Dossier qualifié et pris en charge'));
    if (r.agent) j.push(entry('sys', stamp(r.date, 9, 31), `Affecté à ${r.agent}`));
    if (r.mail)  j.push(sentMail(r, 'taken', stamp(r.date, 9, 32)));
  }
  if (r.status === 'resolu' && r.done){
    j.push(entry('sys', stamp(r.done, 15, 5), 'Intervention réalisée, dossier résolu'));
    if (r.mail) j.push(sentMail(r, 'done', stamp(r.done, 15, 6)));
  }
  return j;
}

/* Quelques notes d'agents, pour que le fil ne soit pas vide en démo. */
const SEED_NOTES = {
  'SIG-2026-1039': [['2026-11-26', 10, 15, 'L. Pujol', "Benne commandée auprès du prestataire, passage prévu en fin de semaine."],
                    ['2026-12-02', 8, 40, 'L. Pujol', "Prestataire en retard, relancé ce matin. Nouvelle date annoncée\u00a0: lundi."]],
  'SIG-2026-1038': [['2026-12-04', 16, 20, 'K. Mercier', "Périmètre de sécurité posé. Nacelle nécessaire, intervention à planifier avec l'élagueur."]],
  'SIG-2026-1036': [['2026-11-21', 11, 5, 'K. Mercier', "Diagnostic sur place\u00a0: problème de ballast, pas d'alimentation. Pièce à commander."]],
  'SIG-2026-1037': [['2026-12-05', 14, 0, 'L. Pujol', "À coupler avec le marquage prévu rue Michelet pour mutualiser le déplacement."]]
};


/* Les journaux ne sont pas construits ici : leurs gabarits de
   courriel dépendent de constantes déclarées plus bas. La
   construction est faite par initJournals() au démarrage, une fois
   tout le module évalué. */
function load(){
  try {
    const raw = localStorage.getItem(KEY);
    if (raw){
      const d = JSON.parse(raw);
      if (Array.isArray(d) && d.length) return d;
    }
  } catch(_) {}
  return SEED.map(r => ({ ...r }));
}

function initJournals(){
  DATA.forEach(r => {
    if (!r.journal){
      r.journal = seedJournal(r);
      (SEED_NOTES[r.id] || []).forEach(([d, h, m, who, txt]) =>
        r.journal.push(entry('note', stamp(d, h, m), txt, who)));
      /* Reprise d'un stockage antérieur au journal : la note unique
         devient une entrée du fil plutôt que d'être perdue. */
      if (r.note) r.journal.push(entry('note', stamp(r.date, 10, 0), r.note, ME));
      r.journal.sort((a, b) => a.at.localeCompare(b.at));
    }
    delete r.note;
    if (!PRIO[r.prio]) r.prio = 'nq';
    /* Un envoi resté « programmé » : s'il est encore dans sa fenêtre
       d'annulation, on le réarme pour le temps restant ; sinon son
       échéance est passée et il est considéré comme parti. Le marquer
       « envoyé » d'office privait l'agent de son droit d'annuler. */
    r.journal.forEach(e => {
      if (e.kind !== 'mail' || e.state !== 'pending') return;
      if (e.due && e.due > Date.now()) armMail(r, e);
      else e.state = 'sent';
    });
  });
}
function save(){
  try { localStorage.setItem(KEY, JSON.stringify(DATA)); } catch(_) {}
}

let DATA = load();

/* ───────────────────── Utilitaires ───────────────────── */

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const cat    = id => CATS.find(c => c.id === id) || CATS[CATS.length - 1];
const esc    = s  => String(s ?? '').replace(/[&<>"']/g, m =>
                  ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
const icon   = (id, cls = 'ic') => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

const MONTHS = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
function fDate(iso){
  if (!iso) return '—';
  const d = new Date(iso + 'T12:00:00');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
function fShort(iso){
  if (!iso) return '—';
  const d = new Date(iso + 'T12:00:00');
  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
}
/* Date du jour en heure LOCALE. toISOString() renvoie la date UTC :
   à Paris, entre minuit et 1 h (2 h l'été), elle donnait la veille —
   un signalement déposé à 0 h 30 le 10 aurait été daté du 9. */
const today = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`;
};

/* Nombre décimal à la française : virgule. Les coordonnées GPS
   gardent le point, convention internationale, et sans ambiguïté
   avec la virgule qui sépare latitude et longitude. */
const dec = (n, d = 1) => n.toFixed(d).replace('.', ',');

/* Accord du nom selon le nombre. En français, 0 et 1 prennent le
   singulier : « 0 signalement », « 1 résultat ». */
const plur = (n, sing, plu) => `${n}\u00a0${n > 1 ? plu : sing}`;

/* Horodatage d'affichage : « 7 déc. · 08:12 » */
function fDT(iso){
  if (!iso) return '—';
  const [d, t] = String(iso).split('T');
  return `${fDate(d)} · ${(t || '').slice(0, 5)}`;
}
const nowStamp = () => {
  const n = new Date();
  return `${today()}T${String(n.getHours()).padStart(2,'0')}:${String(n.getMinutes()).padStart(2,'0')}`;
};

/* Ajoute une entrée système au journal d'un dossier. */
function logSys(r, text){
  (r.journal ||= []).push(entry('sys', nowStamp(), text));
}

/* ═══════════════════ Courriels à l'usager ═══════════════════
   Trois envois partent automatiquement : accusé de réception au
   dépôt, prise en charge, résolution. Ils sont entièrement
   gabarités — personne n'est là pour les rédiger au moment où ils
   partent. Le quatrième, libre, est réservé au responsable et passe
   par un écran de composition avec aperçu.
   Chaque envoi est différé : le délai laisse le temps de revenir
   sur un changement de statut erroné avant que le message ne parte.
   Le texte intégral est consigné au journal, car six mois plus tard
   il faut pouvoir retrouver ce qui a été promis à l'habitant. */

const MAIRIE   = `Services techniques — ${SITE.org}`;
const TEL      = SITE.tel;
const MAIL_DELAY_S = 60;                    // 600 s en production

const NOREPLY = ref =>
  `Cette adresse ne reçoit pas de réponse. Pour tout échange concernant ce `
+ `signalement, contactez l'accueil de la mairie au ${TEL} en citant la référence ${ref}.`;

/* « sub » : version destinée à un habitant qui a confirmé le
   signalement d'un autre. Ce n'est pas son dépôt : la date du dépôt
   initial ne lui dit rien, la tournure change. */
function mailTemplate(kind, r, free, sub){
  const quoi = `«\u00a0${cat(r.cat).label} — ${r.address}\u00a0»`;
  const le   = fDate(r.date);

  if (kind === 'ackdup') return {
    subject: `Votre confirmation a bien été enregistrée — ${r.id}`,
    body:
`Bonjour,

Vous avez confirmé un signalement déjà enregistré par nos services, concernant ${quoi}.

Référence\u00a0: ${r.id}

Votre confirmation a été ajoutée au dossier existant\u00a0: elle indique aux services que plusieurs habitants sont concernés.

${r.status === 'cours'
  ? "Ce signalement est déjà pris en charge. Vous serez informé dès que l'intervention aura été réalisée."
  : 'Vous serez informé de sa prise en charge, puis de sa résolution.'}

Conservez cette référence pour tout échange avec la mairie.

${NOREPLY(r.id)}

${MAIRIE}`
  };

  if (kind === 'ack') return {
    subject: `Votre signalement a bien été enregistré — ${r.id}`,
    body:
`Bonjour,

Nous avons bien reçu votre signalement du ${le} concernant ${quoi}.

Référence\u00a0: ${r.id}

Il va être examiné par nos services. Vous serez informé de sa prise en charge, puis de sa résolution.

Conservez cette référence pour tout échange avec la mairie.${
  r.danger ? `

En cas de danger immédiat pour les personnes, n'attendez pas notre réponse\u00a0: composez le 17.` : ''}

${NOREPLY(r.id)}

${MAIRIE}`
  };

  if (kind === 'taken') return {
    subject: `Votre signalement ${r.id} a été pris en charge`,
    body:
`Bonjour,

${sub ? 'Le signalement que vous avez confirmé' : `Votre signalement déposé le ${le}`}, concernant ${quoi}, a été transmis au service compétent et pris en charge.

Vous serez informé dès que l'intervention aura été réalisée.

${NOREPLY(r.id)}

${MAIRIE}`
  };

  if (kind === 'done') return {
    subject: `Votre signalement ${r.id} a été traité`,
    body:
`Bonjour,

L'intervention liée ${sub ? 'au signalement que vous avez confirmé' : `à votre signalement du ${le}`}, ${quoi}, a été réalisée le ${fDate(r.done || today())}.

Si le problème persiste, vous pouvez déposer un nouveau signalement en mentionnant cette référence.

Merci d'avoir contribué à l'entretien de notre commune.

${NOREPLY(r.id)}

${MAIRIE}`
  };

  return {   // 'free' — message libre du responsable
    subject: `Votre signalement ${r.id} — information`,
    body:
`Bonjour,

Concernant ${sub ? 'le signalement que vous avez confirmé' : `votre signalement du ${le}`}, ${quoi}\u00a0:

${free || ''}

${NOREPLY(r.id)}

${MAIRIE}`
  };
}

/* Envois différés en attente, par référence de dossier. */
const pending = new Map();

/* Destinataires des avis : l'auteur, s'il a laissé son adresse, et
   les habitants qui ont confirmé le signalement en demandant à être
   informés. Chacun reçoit son propre courriel : personne ne voit
   jamais l'adresse d'un autre. */
const subsOf     = r => (r.subs || []).map(s => s.mail);
const recipients = r => [...new Set([r.mail, ...subsOf(r)].filter(Boolean))];
const toList     = e => Array.isArray(e.to) ? e.to : (e.to ? [e.to] : []);
const mailKey    = (r, e) => `${r.id}|${e.at}|${e.uid || ''}`;

/* Libellé lisible des destinataires, sans jamais lister les abonnés. */
function toLabel(r){
  const n = recipients(r).length - (r.mail ? 1 : 0);
  if (!n) return r.mail;
  const subs = plur(n, 'habitant ayant confirmé', 'habitants ayant confirmé');
  return r.mail ? `${r.mail} et ${subs}` : subs;
}

/* kind « ack » : l'auteur seul, au dépôt. kind « ackdup » : le seul
   habitant qui vient de confirmer (only). Les autres avis partent à
   tous les destinataires, en envois individuels. */
function sendMail(r, kind, free, only){
  const to = kind === 'ackdup' ? [only]
           : kind === 'ack'    ? [r.mail].filter(Boolean)
           : recipients(r);
  if (!to.length) return;                    // personne à informer
  const forSub  = kind === 'ackdup' || !r.mail;
  const m = mailTemplate(kind, r, free, forSub);
  const e = entry('mail', nowStamp(), m.body, null);
  e.subject = m.subject;
  e.to      = to;
  e.uid     = Math.random().toString(36).slice(2, 8);
  if (kind === 'ackdup') e.aud = 'sub';
  else if (r.mail && kind !== 'ack' && subsOf(r).some(x => x !== r.mail))
    e.textSub = mailTemplate(kind, r, free, true).body;
  e.state   = 'pending';
  e.due     = Date.now() + MAIL_DELAY_S * 1000;
  (r.journal ||= []).push(e);
  armMail(r, e);
  return e;
}

/* Programme l'expédition à l'échéance « due ». Séparé de sendMail
   pour pouvoir réarmer, au rechargement, un envoi encore dans sa
   fenêtre d'annulation au lieu de le déclarer parti trop tôt. */
function armMail(r, e){
  const wait = Math.max(0, (e.due || 0) - Date.now());
  const t = setTimeout(() => {
    e.state = 'sent';
    pending.delete(mailKey(r, e));
    save();
    if (selected === r.id) openDetail(r.id);
  }, wait);
  pending.set(mailKey(r, e), { t, r, e });
}

/* Écran de composition du message libre. Le responsable ne clique
   jamais « Envoyer » sans avoir lu, à l'écran, exactement ce que
   l'habitant va recevoir. */
const mDlg = $('#mDlg');
let mCtx = null;

function openCompose(r, id){
  mCtx = { r, id };
  $('#mTo').textContent   = toLabel(r);
  $('#mSubNote').hidden   = !(r.mail && subsOf(r).length);
  $('#mDelay').textContent = MAIL_DELAY_S;
  $('#mFree').value = '';

  const recent = (r.journal || []).some(e =>
    e.kind === 'mail' && e.state !== 'cancelled' &&
    (Date.now() - new Date(e.at).getTime()) < 10 * 60 * 1000);
  $('#mRecent').hidden = !recent;

  updateCompose();
  /* returnValue n'est pas remis à zéro par showModal() : sans cette
     ligne, la valeur « ok » d'un envoi précédent survit, et seule
     l'implémentation du navigateur empêche qu'Échap ne vaille envoi. */
  mDlg.returnValue = '';
  mDlg.showModal();
  $('#mFree').focus();
}

function updateCompose(){
  if (!mCtx) return;
  const free = $('#mFree').value.trim();
  const m = mailTemplate('free', mCtx.r, free || '…', !mCtx.r.mail);
  $('#mSubj').textContent = m.subject;
  $('#mPrev').textContent = m.body;
  $('#mCount').textContent = `${$('#mFree').value.length} / 400`;
  $('#mGo').disabled = free.length === 0;
}

$('#mFree').addEventListener('input', updateCompose);

mDlg.addEventListener('close', () => {
  if (mDlg.returnValue !== 'ok' || !mCtx) return;
  const { r, id } = mCtx;
  const free = $('#mFree').value.trim();
  if (!free) return;
  sendMail(r, 'free', free);
  save();
  if (selected === id) openDetail(id);
  announce(`Courriel programmé vers ${toLabel(r)}, annulable pendant ${MAIL_DELAY_S} secondes`);
});

function cancelMail(r, e){
  const key = mailKey(r, e);
  const p = pending.get(key);
  if (p){ clearTimeout(p.t); pending.delete(key); }
  e.state = 'cancelled';
  save();
}
function days(a, b){
  return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
}
function ago(iso){
  const n = days(iso, today());
  if (n <= 0) return "aujourd'hui";
  if (n === 1) return 'hier';
  if (n < 7)  return `il y a ${n} jours`;
  if (n < 14) return 'la semaine dernière';
  return `il y a ${Math.floor(n / 7)} semaines`;
}

/* Un dossier est « en retard » s'il est ouvert depuis plus de
   LATE_DAYS jours sans avoir été résolu. */
const isLate = r => r.status !== 'resolu' && days(r.date, today()) > LATE_DAYS;

/* Distance en mètres entre deux points (formule de haversine). */
function metres(aLat, aLng, bLat, bLng){
  const R = 6371000, rad = d => d * Math.PI / 180;
  const dLat = rad(bLat - aLat), dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2
          + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* Signalements ouverts de même catégorie situés à proximité :
   très probablement le même désordre rapporté plusieurs fois. */
function nearDuplicates(r){
  if (r.status === 'resolu') return [];
  return DATA
    .filter(o => o.id !== r.id && o.cat === r.cat && o.status !== 'resolu')
    .map(o => ({ r:o, d:Math.round(metres(r.lat, r.lng, o.lat, o.lng)) }))
    .filter(o => o.d <= DUP_RADIUS)
    .sort((a, b) => a.d - b.d);
}

function badge(st){
  const s = STATUS[st];
  return `<span class="badge badge--${s.short}">${icon(s.icon)}${s.label}</span>`;
}
function catPill(id){
  const c = cat(id);
  return `<span class="cpill cpill--${c.tone}">${icon(c.icon)}${esc(c.label)}</span>`;
}

function prioTag(p){
  const o = PRIO[p] || PRIO.nq;
  return `<span class="prio ${o.cls}"><i aria-hidden="true"></i>${o.label}</span>`;
}

/* Annonce aux technologies d'assistance (RGAA 7.4) */
let liveTimer;
function announce(msg){
  const el = $('#live');
  clearTimeout(liveTimer);
  el.textContent = '';
  liveTimer = setTimeout(() => { el.textContent = msg; }, 60);
}

/* La bibliothèque cartographique est chargée depuis un CDN :
   l'application doit rester utilisable si elle est indisponible. */
const hasMap = () => typeof L !== 'undefined';

function mapOff(sel){
  const el = $(sel);
  if (!el) return;
  el.innerHTML = `<div class="mapoff">${icon('i-map')}
    <b>Cartographie momentanément indisponible</b>
    <span>La position reste enregistrée avec le signalement.</span></div>`;
}

/* Fabrique une couche de tuiles ; invalidateSize corrige le
   rendu lorsque le conteneur était masqué à l'initialisation. */
function tiles(map){
  L.tileLayer(TILES, { attribution: ATTRIB, maxZoom: 18 }).addTo(map);
  setTimeout(() => map.invalidateSize(), 120);
}
/* Le repère sélectionné bat trois fois puis conserve un état
   distinctif permanent : anneau, taille accrue, plan supérieur.
   Le battement attire l'œil, l'état permanent permet de retrouver
   la sélection après avoir regardé ailleurs — et il subsiste pour
   les personnes qui ont désactivé les animations. */
/* « sel » pose l'état permanent — anneau, taille accrue, plan
   supérieur. « beat » ajoute le battement d'appel, et n'est vrai
   qu'au moment précis où l'agent choisit un dossier : un filtrage
   ou un changement de priorité redessine la couche sans relancer
   l'animation, qui n'aurait alors rien à signaler. */
function pinIcon(status, catId, sel, beat){
  const col = { nouveau:'#d99b15', cours:'#1b5e8c', resolu:'#4a7c22' }[status];
  const d   = sel ? 32 : 26;
  const cls = 'pinmark' + (sel ? ' is-sel' : '') + (sel && beat ? ' is-beat' : '');
  return L.divIcon({
    className: sel ? 'pinsel' : '',
    iconSize: [d, d], iconAnchor: [d / 2, d / 2], popupAnchor: [0, -d / 2],
    html: `<span class="${cls}" style="width:${d}px;height:${d}px;background:${col}">
           <svg viewBox="0 0 24 24" width="${sel ? 16 : 13}" height="${sel ? 16 : 13}" fill="none" stroke="#fff"
           stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><use href="#${cat(catId).icon}"/></svg></span>`
  });
}
function popupHtml(r){
  return `<strong>${esc(cat(r.cat).label)}</strong><br>${esc(r.address)}<br>
          <small>${esc(STATUS[r.status].label)} · déposé le ${fShort(r.date)}<br>
          Réf. ${esc(r.id)}</small>`;
}

/* ═══════════════════════════════════════════════════════════
                   BASCULE ENTRE LES DEUX ESPACES
   ═══════════════════════════════════════════════════════════ */

$$('.seg button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));

function setMode(mode){
  $$('.seg button').forEach(b =>
    b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
  $('#app-citizen').hidden = mode !== 'citizen';
  $('#app-agent').hidden   = mode !== 'agent';
  if (mode === 'agent'){ renderAgent(); if (agentView === 'map') initAgentMap(); }
  else { renderHome(); }
  announce(mode === 'agent' ? 'Espace agent affiché' : 'Espace habitant affiché');
}

/* ═══════════════════════════════════════════════════════════
                        ESPACE HABITANT
   ═══════════════════════════════════════════════════════════ */

const TITLES = {
  home:'Signalement citoyen', cat:'Nouveau signalement',
  form:'Nouveau signalement', done:'Confirmation', map:'Carte des signalements',
  track:'Suivi de signalement'
};
let screen = 'home';
const draft = { cat:null, photo:null, coords:CENTER.slice() };

function go(to){
  screen = to;
  $$('#cBody .screen').forEach(s => {
    const on = s.id === 's-' + to;
    s.hidden = !on;
    s.classList.toggle('is-on', on);
  });
  $('#cTitle').textContent = TITLES[to];
  $('#cBack').hidden = !['cat','form','done','track'].includes(to);

  const tab = { home:'home', cat:'cat', form:'cat', done:'home', map:'map', track:'track' }[to];
  $$('.c-tabs button').forEach(b => {
    const on = b.dataset.go === tab;
    b.classList.toggle('is-on', on);
    if (on) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current');
  });

  $('#cBody').scrollTop = 0;
  if (to === 'home') renderHome();
  if (to === 'cat')  renderCats();
  if (to === 'form') initFormMap();
  if (to === 'map')  initPublicMap();
  if (to === 'track'){ $('#tResult').hidden = true; $('#tErr').hidden = true; }

  // Déplace le focus en tête d'écran pour la navigation au clavier
  const sec = $('#s-' + to);
  const h = sec.querySelector('h2');
  if (h){ h.tabIndex = -1; h.focus({ preventScroll:true }); }
}

$('#cBack').addEventListener('click', () =>
  go({ cat:'home', form:'cat', done:'home', track:'home' }[screen] || 'home'));

document.addEventListener('click', e => {
  const t = e.target.closest('[data-go]');
  if (t) go(t.dataset.go);
});

/* ───── Accueil ───── */
function renderHome(){
  const open = DATA.filter(r => r.status !== 'resolu').length;
  const done = DATA.filter(r => r.status === 'resolu').length;
  $('#kTotal').textContent = DATA.length;
  $('#kOpen').textContent  = open;
  $('#kDone').textContent  = done;

  $('#cFeed').innerHTML = [...DATA]
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, 5)
    .map(r => `<li>
        <span class="fic">${icon(cat(r.cat).icon)}</span>
        <span class="ftx"><b>${esc(cat(r.cat).label)}</b><span>${esc(r.address)} · ${ago(r.date)}</span></span>
        ${badge(r.status)}
      </li>`).join('');
}

/* ───── Catégories ───── */
function renderCats(){
  $('#cCats').innerHTML = CATS.map(c => `<li>
      <button type="button" data-cat="${c.id}">
        <span class="cic">${icon(c.icon)}</span>
        <b>${esc(c.label)}</b><span>${esc(c.hint)}</span>
      </button></li>`).join('');

  $$('#cCats button').forEach(b => b.addEventListener('click', () => {
    draft.cat = b.dataset.cat;
    draft.photo = null;
    draft.dupDismissed = false;
    draft.address = null;
    $('#fAddr').value = ''; $('#fAddrClear').hidden = true; closeAddr();
    $('#fDup').hidden = true;
    $('#dConfirmed').hidden = true;
    $('#dMailSent').hidden = true;
    $('#cForm').reset();
    resetDrop();
    $('#fMailErr').hidden = true;
    $('#fCrumb').textContent = cat(draft.cat).label;
    go('form');
  }));
}

/* ───── Formulaire ───── */
function resetDrop(){
  const d = $('#fDrop');
  d.classList.remove('has');
  d.innerHTML = `${icon('i-camera','drop__ic')}
    <span class="drop__t">Ajouter une photo</span>
    <span class="drop__s">Appareil photo ou galerie</span>`;
}

$('#fPhoto').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const fr = new FileReader();
  fr.onload = ev => {
    draft.photo = ev.target.result;
    const d = $('#fDrop');
    d.classList.add('has');
    d.innerHTML = `<img src="${draft.photo}" alt="Aperçu de la photo jointe au signalement">
      <span class="bar">Photo ajoutée${icon('i-check')}</span>`;
    announce('Photo ajoutée au signalement');
  };
  fr.readAsDataURL(f);
});

let fMap, fMark;

/* Point d'entrée unique de la position du brouillon : carte,
   recherche d'adresse et contrôle de doublon passent tous par là. */
function setDraftCoords(lat, lng, moveMap){
  draft.coords = [lat, lng];
  $('#fCoord').textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  if (fMark) fMark.setLatLng([lat, lng]);
  if (moveMap && fMap) fMap.setView([lat, lng], 18);
  checkDuplicates();
}

function initFormMap(){
  if (!hasMap()){ mapOff('#fMap'); $('#fCoord').textContent = ''; return; }
  setTimeout(() => {
    const build = c => {
      if (fMap){ fMap.remove(); fMap = null; }
      fMap = L.map('fMap', { zoomControl:true }).setView(c, 17);
      tiles(fMap);
      fMark = L.marker(c, { draggable:true, icon:pinIcon('nouveau', draft.cat || 'autre'),
                            keyboard:true, alt:'Repère de localisation déplaçable' }).addTo(fMap);
      setDraftCoords(c[0], c[1], false);
      fMark.on('dragend', e => {
        const p = e.target.getLatLng();
        setDraftCoords(p.lat, p.lng, false);
      });
      fMap.on('click', e => setDraftCoords(e.latlng.lat, e.latlng.lng, false));
    };
    if (navigator.geolocation){
      navigator.geolocation.getCurrentPosition(
        p => build([p.coords.latitude, p.coords.longitude]),
        () => build(CENTER.slice()),
        { timeout:4000, maximumAge:60000 }
      );
    } else build(CENTER.slice());
  }, 80);
}

/* ═══════════ Détection de doublon au dépôt ═══════════
   Trois personnes signalant le même nid-de-poule, ce sont trois
   dossiers à traiter pour une seule intervention. Mieux vaut le
   dire à l'usager pendant qu'il saisit : confirmer un signalement
   existant vaut mieux qu'en ouvrir un de plus. */
function checkDuplicates(){
  const box = $('#fDup');
  if (!box || draft.dupDismissed || !draft.cat){ if (box) box.hidden = true; return; }

  const near = DATA
    .filter(r => r.cat === draft.cat && r.status !== 'resolu')
    .map(r => ({ r, d:Math.round(metres(draft.coords[0], draft.coords[1], r.lat, r.lng)) }))
    .filter(x => x.d <= DUP_ASK_RADIUS)
    .sort((a, b) => a.d - b.d)
    .slice(0, 2);

  if (!near.length){ box.hidden = true; return; }

  box.innerHTML = `
    <h4>${icon('i-alert')}Un signalement existe déjà à cet endroit</h4>
    <p>Confirmer celui-ci aide les services&nbsp;: ils sauront que plusieurs habitants
       sont concernés, sans avoir un dossier de plus à traiter.</p>
    ${near.map(x => `<div class="dw-item">
      <b>${esc(cat(x.r.cat).label)} — ${esc(x.r.address)}</b>
      <span>${esc(x.r.desc.slice(0, 110))}${x.r.desc.length > 110 ? '…' : ''}</span>
      <span>Déposé le ${fShort(x.r.date)} · à ${x.d} m · ${esc(STATUS[x.r.status].label)}</span>
    </div>`).join('')}
    <div class="dw-act">
      <button type="button" class="btn btn--sm btn--accent" data-dupok="${esc(near[0].r.id)}">
        ${icon('i-check')}C'est le même problème
      </button>
      <button type="button" class="btn btn--sm btn--ghost" data-dupno="1">
        Non, c'est un autre problème
      </button>
    </div>`;
  box.hidden = false;

  $('#fDup [data-dupno]').addEventListener('click', () => {
    draft.dupDismissed = true;
    box.hidden = true;
    announce('Vous pouvez poursuivre votre signalement');
  });

  $('#fDup [data-dupok]').addEventListener('click', e => askDupMail(e.currentTarget.dataset.dupok));
}

/* Après « C'est le même problème » : l'adresse est demandée ici, car
   l'usager quitte le formulaire sans atteindre le champ habituel.
   Sans elle, il repartirait avec un numéro affiché une seule fois. */
function askDupMail(id){
  const r = DATA.find(x => x.id === id);
  const box = $('#fDup');
  if (!r || !box) return;
  box.innerHTML = `
    <h4>${icon('i-mail')}Être informé de l'avancement</h4>
    <p>Vous recevrez le numéro de suivi, puis un avis à la prise en charge et à la résolution.</p>
    <div class="dw-mail">
      <label for="fDupMail">Votre adresse électronique <span>(facultatif)</span></label>
      <input type="email" id="fDupMail" autocomplete="email" placeholder="prenom.nom@exemple.fr"
        aria-describedby="fDupMailErr" value="${esc($('#fMail').value.trim())}">
      <p class="err" id="fDupMailErr" hidden></p>
    </div>
    <div class="dw-act">
      <button type="button" class="btn btn--sm btn--accent" data-dupgo="1">${icon('i-check')}Confirmer le signalement</button>
      <button type="button" class="btn btn--sm btn--ghost" data-dupback="1">Retour</button>
    </div>`;
  $('#fDupMail').focus();
  announce("Indiquez votre adresse électronique si vous souhaitez être informé. Ce champ est facultatif.");

  $('#fDup [data-dupback]').addEventListener('click', () => {
    checkDuplicates();
    const b = $('#fDup [data-dupok]');
    if (b) b.focus();
  });

  $('#fDup [data-dupgo]').addEventListener('click', () => {
    const inp  = $('#fDupMail');
    const mail = inp.value.trim();
    const err  = $('#fDupMailErr');
    if (mail && !MAIL_RE.test(mail)){
      err.innerHTML = `${icon('i-alert')}Cette adresse électronique ne semble pas valide.`;
      err.hidden = false;
      inp.setAttribute('aria-invalid', 'true');
      inp.focus();
      announce('Erreur\u00a0: adresse électronique invalide');
      return;
    }
    confirmDup(r, mail);
  });
}

function confirmDup(r, mail){
  r.confirmations = (r.confirmations || 0) + 1;
  const subscribe = mail && !recipients(r).includes(mail);
  if (subscribe) (r.subs ||= []).push({ mail, at:nowStamp() });
  logSys(r, `Signalement confirmé par un autre usager (${r.confirmations} au total)${
    subscribe ? ', qui demande à être informé par courriel' : ''}`);
  /* Une confirmation est un signal de priorité : plusieurs
     habitants constatent le même désordre. */
  if (r.prio === 'nq' || r.prio === 'l'){
    const from = PRIO[r.prio].label;
    r.prio = 'm';
    logSys(r, `Priorité relevée automatiquement\u00a0: ${from} → Moyenne (signalements multiples)`);
  }
  if (mail) sendMail(r, 'ackdup', null, mail);
  save();
  $('#dRef').textContent = r.id;
  $('#dConfirmed').hidden = false;
  showMailSent(mail);
  go('done');
  announce(`Signalement ${r.id} confirmé${mail ? '. Un courriel reprenant cette référence vous a été envoyé' : ''}`);
}

/* Rappel, sur l'écran final, que la référence part aussi par courriel. */
function showMailSent(mail){
  const p = $('#dMailSent');
  p.hidden = !mail;
  if (mail) p.innerHTML = `${icon('i-mail')}<span>Un courriel reprenant cette référence vous a été envoyé à <b>${esc(mail)}</b>.</span>`;
}

/* Le rappel du 17 n'apparaît qu'au moment où l'usager déclare
   un danger : un formulaire municipal n'est pas un canal d'urgence,
   et c'est là qu'il faut le dire, pas en bas de page. */
$$('input[name=dgr]').forEach(r => r.addEventListener('change', () => {
  const on = $('input[name=dgr]:checked').value === 'oui';
  $('#fDgrWarn').hidden = !on;
  if (on) announce("Danger immédiat\u00a0: en cas d'urgence, composez le 17");
}));

const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

$('#cForm').addEventListener('submit', e => {
  e.preventDefault();
  const mail = $('#fMail').value.trim();
  const err  = $('#fMailErr');

  if (mail && !MAIL_RE.test(mail)){
    err.innerHTML = `${icon('i-alert')}Cette adresse électronique ne semble pas valide.`;
    err.hidden = false;
    $('#fMail').setAttribute('aria-invalid','true');
    $('#fMail').focus();
    announce('Erreur\u00a0: adresse électronique invalide');
    return;
  }
  err.hidden = true;
  $('#fMail').removeAttribute('aria-invalid');

  /* Référence séquentielle : on reprend le plus grand numéro existant. */
  const year = new Date().getFullYear();
  const last = DATA.reduce((m, r) => {
    const n = parseInt(String(r.id).split('-').pop(), 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 1042);
  const id = `SIG-${year}-${last + 1}`;

  const danger = $('input[name=dgr]:checked').value === 'oui';

  const rec = {
    id, cat:draft.cat, status:'nouveau', prio:'nq', danger, date:today(),
    lat:draft.coords[0], lng:draft.coords[1],
    address:draft.address || 'Position signalée par l\'usager',
    detail:`${draft.coords[0].toFixed(5)}, ${draft.coords[1].toFixed(5)}`,
    desc:$('#fDesc').value.trim() || 'Aucune description fournie.',
    mail, agent:null, photo:draft.photo || null, journal:[]
  };
  rec.journal.push(entry('sys', nowStamp(), 'Signalement déposé par un usager'));
  if (danger) rec.journal.push(entry('sys', nowStamp(), "Danger immédiat déclaré par l'usager"));

  DATA.unshift(rec);
  if (mail) sendMail(rec, 'ack');     // accusé de réception
  save();

  $('#dRef').textContent = id;
  showMailSent(mail);
  go('done');
  announce(`Signalement enregistré sous la référence ${id}${mail ? '. Un courriel reprenant cette référence vous a été envoyé' : ''}`);
});

/* ═══════════════ Recherche d'adresse ═══════════════
   La Base Adresse Nationale est le géocodeur officiel français :
   gratuit, sans clé, maintenu par l'État, et c'est le référentiel
   que la commune alimente elle-même. Préférable à un service tiers
   pour une collectivité. */

const BAN = 'https://api-adresse.data.gouv.fr/search/';
let addrTimer, addrAbort;

function closeAddr(){
  $('#fAddrList').hidden = true;
  $('#fAddr').setAttribute('aria-expanded', 'false');
}

function searchAddress(q){
  const list = $('#fAddrList');
  if (addrAbort) addrAbort.abort();
  addrAbort = new AbortController();

  list.innerHTML = `<li class="msg">Recherche…</li>`;
  list.hidden = false;
  $('#fAddr').setAttribute('aria-expanded', 'true');

  const url = `${BAN}?q=${encodeURIComponent(q)}&limit=5&autocomplete=1`
            + `&lat=${CENTER[0]}&lon=${CENTER[1]}`;

  fetch(url, { signal: addrAbort.signal })
    .then(r => r.ok ? r.json() : Promise.reject(r.status))
    .then(d => {
      const f = (d.features || []).filter(x => x.geometry && x.properties);
      if (!f.length){
        list.innerHTML = `<li class="msg">Aucune adresse trouvée. Placez le repère à la main sur la carte.</li>`;
        return;
      }
      list.innerHTML = f.map((x, i) => {
        const p = x.properties;
        const [lng, lat] = x.geometry.coordinates;
        return `<li role="option" aria-selected="false">
          <button type="button" data-lat="${lat}" data-lng="${lng}" data-lab="${esc(p.label)}">
            <b>${esc(p.name || p.label)}</b>
            <span>${esc([p.postcode, p.city].filter(Boolean).join(' '))}</span>
          </button></li>`;
      }).join('');

      $$('#fAddrList button').forEach(b => b.addEventListener('click', () => {
        const lat = +b.dataset.lat, lng = +b.dataset.lng;
        draft.address = b.dataset.lab;
        $('#fAddr').value = b.dataset.lab;
        $('#fAddrClear').hidden = false;
        closeAddr();
        setDraftCoords(lat, lng, true);
        announce(`Position placée sur ${b.dataset.lab}`);
      }));
    })
    .catch(err => {
      if (err && err.name === 'AbortError') return;
      /* Le service peut être injoignable : la saisie manuelle sur
         la carte reste disponible, l'usager n'est pas bloqué. */
      list.innerHTML = `<li class="msg">Recherche d'adresse momentanément indisponible.
        Placez le repère directement sur la carte.</li>`;
    });
}

$('#fAddr').addEventListener('input', e => {
  const q = e.target.value.trim();
  $('#fAddrClear').hidden = !q;
  clearTimeout(addrTimer);
  if (q.length < 4){ closeAddr(); return; }
  addrTimer = setTimeout(() => searchAddress(q), 350);
});

$('#fAddr').addEventListener('keydown', e => {
  if (e.key === 'Escape') closeAddr();
  if (e.key === 'ArrowDown'){
    const first = $('#fAddrList button');
    if (first){ e.preventDefault(); first.focus(); }
  }
});

$('#fAddrClear').addEventListener('click', () => {
  $('#fAddr').value = ''; $('#fAddrClear').hidden = true;
  closeAddr(); $('#fAddr').focus();
});

/* ═══════════ Suivi d'un signalement par l'habitant ═══════════
   N'expose que l'information publique : catégorie, lieu, dates et
   avancement. Jamais les notes internes, jamais le nom de l'agent,
   jamais l'adresse de courriel du déposant. */

$('#tForm').addEventListener('submit', e => {
  e.preventDefault();
  const ref = $('#tRef').value.trim().toUpperCase();
  const err = $('#tErr'), box = $('#tResult');

  if (!ref){
    err.innerHTML = `${icon('i-alert')}Saisissez une référence.`;
    err.hidden = false; box.hidden = true; return;
  }
  const r = DATA.find(x => x.id.toUpperCase() === ref);
  if (!r){
    err.innerHTML = `${icon('i-alert')}Aucun signalement ne porte cette référence. Vérifiez votre accusé de réception.`;
    err.hidden = false; box.hidden = true;
    announce('Référence introuvable');
    return;
  }

  err.hidden = true;
  const c = cat(r.cat);
  const taken = (r.journal || []).find(x => x.kind === 'sys' && /pris en charge/i.test(x.text));
  const steps = [
    { on:true, cur:r.status === 'nouveau', t:'Signalement reçu',
      d:`Déposé le ${fDate(r.date)}` },
    { on:r.status !== 'nouveau', cur:r.status === 'cours', t:'Pris en charge par les services',
      d:r.status !== 'nouveau' ? (taken ? fDate(taken.at.slice(0,10)) : fDate(r.date)) : 'En attente de qualification' },
    { on:r.status === 'resolu', cur:r.status === 'resolu', t:'Intervention réalisée',
      d:r.done ? fDate(r.done) : 'À venir' }
  ];

  box.innerHTML = `<div class="tcard">
    <div class="tcard__top">
      <div><h3>${esc(c.label)}</h3><p>${esc(r.id)}</p></div>
      ${badge(r.status)}
    </div>
    <dl class="tmeta">
      <div><dt>Lieu</dt><dd>${esc(r.address)}</dd></div>
      <div><dt>Déposé le</dt><dd>${fDate(r.date)}</dd></div>
      <div><dt>Service</dt><dd>${esc(c.service)}</dd></div>
      ${r.confirmations ? `<div><dt>Signalé par</dt><dd>${r.confirmations + 1} personnes</dd></div>` : ''}
    </dl>
    <h4 class="eyebrow">Avancement</h4>
    <ul class="tsteps">${steps.map(s =>
      `<li class="${s.on ? 'on' : ''} ${s.cur ? 'cur' : ''}"><b>${esc(s.t)}</b><span>${esc(s.d)}</span></li>`
    ).join('')}</ul>
    <p class="tnote">Pour toute question sur ce signalement, contactez l'accueil de la mairie
      au ${TEL} en citant la référence ${esc(r.id)}.</p>
  </div>`;
  box.hidden = false;
  announce(`Signalement ${r.id}\u00a0: ${STATUS[r.status].label}`);
});

/* ───── Carte publique ───── */
let pMap;
function initPublicMap(){
  if (!hasMap()){ mapOff('#cMap'); return; }
  setTimeout(() => {
    if (pMap){ pMap.remove(); pMap = null; }
    pMap = L.map('cMap').setView(CENTER, 15);
    tiles(pMap);
    DATA.forEach(r => L.marker([r.lat, r.lng], {
      icon: pinIcon(r.status, r.cat),
      alt : `${cat(r.cat).label} — ${r.address} — ${STATUS[r.status].label}`
    }).addTo(pMap).bindPopup(popupHtml(r)));
  }, 80);
}

/* ═══════════════════════════════════════════════════════════
                         ESPACE AGENT
   ═══════════════════════════════════════════════════════════ */

let agentView = 'board';
let filters   = { status:new Set(), cats:new Set(), q:'', late:false, nq:false,
                  danger:false, openNoAgent:false, unassigned:false, agent:null };

/* Période d'analyse du tableau de bord. Elle ne touche pas aux
   filtres de la liste : ce sont deux mécanismes distincts, sur
   deux écrans distincts. */
let period = 'd30';

/* Les quatre critères du groupe « Restreindre à ». Ils resserrent
   le résultat au lieu de l'élargir, contrairement aux cases d'un
   même groupe — d'où leur séparation visuelle. */
const RESTRICTIONS = [
  { k:'late',        label:'En retard',           hint:`Ouverts depuis plus de ${LATE_DAYS} jours` },
  { k:'nq',          label:'À qualifier',         hint:'Priorité non encore fixée par le service' },
  { k:'danger',      label:'Danger déclaré',      hint:"Danger immédiat signalé par l'usager" },
  { k:'openNoAgent', label:'En cours sans agent', hint:'Dossiers en cours sans agent affecté' }
];

const PERIODS = [
  { id:'d7',      label:'7 derniers jours'  },
  { id:'d30',     label:'30 derniers jours' },
  { id:'month',   label:'Mois en cours'     },
  { id:'quarter', label:'Trimestre en cours'},
  { id:'all',     label:'Depuis le début'   }
];

const isoOfDate = d =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

/* Bornes d'une période, en dates locales. Partagée par le tableau
   de bord et la fenêtre d'export. */
function rangeOf(key){
  const n = new Date(), y = n.getFullYear(), m = n.getMonth();
  switch (key){
    case 'd7':      { const a = new Date(n); a.setDate(a.getDate() - 6);  return [isoOfDate(a), today()]; }
    case 'd30':     { const a = new Date(n); a.setDate(a.getDate() - 29); return [isoOfDate(a), today()]; }
    case 'month':   return [isoOfDate(new Date(y, m, 1)),     isoOfDate(new Date(y, m + 1, 0))];
    case 'last':    return [isoOfDate(new Date(y, m - 1, 1)), isoOfDate(new Date(y, m, 0))];
    case 'quarter': { const q = Math.floor(m / 3); return [isoOfDate(new Date(y, q * 3, 1)), isoOfDate(new Date(y, q * 3 + 3, 0))]; }
    default:        return ['', ''];
  }
}

/* Un dossier appartient-il à la période, selon la date voulue. */
function inPeriod(iso){
  if (!iso) return false;
  const [a, b] = rangeOf(period);
  return (!a || iso >= a) && (!b || iso <= b);
}

const ofPeriod   = () => DATA.filter(r => inPeriod(r.date));         // déposés
const doneInPeriod = () => DATA.filter(r => r.status === 'resolu' && r.done && inPeriod(r.done));
let sortKey   = 'date', sortDir = 'desc';
let selected  = null;
let role      = 'agent';   // 'agent' ou 'chef'

$('#roleSel').addEventListener('change', e => {
  role = e.target.value;
  renderLoad();
  if (selected) openDetail(selected);
  announce(role === 'chef'
    ? 'Profil responsable de service\u00a0: vous pouvez affecter les dossiers à un agent'
    : 'Profil agent\u00a0: vous pouvez prendre en charge les dossiers');
});

$$('.a-side > ul > li > button').forEach(b => b.addEventListener('click', () => {
  gotoView(b.dataset.av);
  const h = $('#v-' + agentView + ' h2');
  if (h){ h.tabIndex = -1; h.focus({ preventScroll:true }); }
  announce(`Section ${b.dataset.av === 'board' ? 'Tableau de bord' : b.dataset.av === 'list' ? 'Signalements' : 'Cartographie'} affichée`);
}));

/* Jeu de données après application des filtres */
/* Prédicats des restrictions, définis une seule fois : le filtre
   et le compteur de la facette s'appuient sur le même, ce qui leur
   interdit de diverger. C'est précisément ce qui avait fait mentir
   le compteur « Non affectés ». */
const TESTS = {
  late:        isLate,
  nq:          r => r.prio === 'nq' && r.status !== 'resolu',
  danger:      r => r.danger && r.status !== 'resolu',
  openNoAgent: r => r.status === 'cours' && !r.agent,
  unassigned:  r => !r.agent && r.status !== 'resolu'
};

/* Un enregistrement satisfait-il les filtres actifs ? « skip »
   laisse de côté certains critères, pour calculer le compteur
   d'une facette sans qu'elle s'auto-exclue. */
function passes(r, skip = []){
  const f = filters, on = k => !skip.includes(k);

  if (on('status') && f.status.size && !f.status.has(r.status)) return false;
  if (on('cats')   && f.cats.size   && !f.cats.has(r.cat))      return false;

  for (const k of ['late','nq','danger','openNoAgent','unassigned'])
    if (on(k) && f[k] && !TESTS[k](r)) return false;

  if (on('agent') && f.agent && r.agent !== f.agent) return false;

  if (f.q){
    const hay = `${r.id} ${r.address} ${r.detail} ${r.desc} ${cat(r.cat).label} ${r.agent || ''}`.toLowerCase();
    if (!hay.includes(f.q.toLowerCase().trim())) return false;
  }
  return true;
}

/* Combien de résultats si cette facette était retenue, compte tenu
   des autres filtres. On ignore le groupe de la facette elle-même,
   sinon les chiffres sautent dès qu'on coche dans la même liste. */
const countFacet = (pred, skip) => DATA.filter(r => pred(r) && passes(r, skip)).length;

function rows(){
  const out = DATA.filter(r => passes(r));
  const ord = { nouveau:0, cours:1, resolu:2 };
  out.sort((a, b) => {
    let v;
    if (sortKey === 'status') v = ord[a.status] - ord[b.status];
    /* Rang inversé : le tri « décroissant » par défaut doit donner
       le plus urgent en tête, donc les non qualifiées d'abord. */
    else if (sortKey === 'prio')  v = (PRIO[b.prio] || PRIO.nq).rank - (PRIO[a.prio] || PRIO.nq).rank;
    else if (sortKey === 'agent') v = (a.agent || 'zz').localeCompare(b.agent || 'zz');
    else if (sortKey === 'id')    v = a.id.localeCompare(b.id);
    else v = a.date.localeCompare(b.date);
    return sortDir === 'asc' ? v : -v;
  });
  return out;
}

function renderAgent(){
  renderFacets();
  renderTiles();
  renderBars();
  renderDelays();
  renderUrgent();
  renderPeriod();
  renderJumps();
  renderLoad();
  renderChips();
  renderTable();
  drawMarkers();
  $('#navCount').textContent = DATA.length;
  /* Le bandeau de synthèse est écrit par renderTiles(), qui seul
     connaît la période retenue. */
}

/* ───── Facettes ───── */
/* Une ligne de facette. Elle est désactivée quand elle ne peut
   rien ramener — sauf si elle est déjà cochée, auquel cas il faut
   pouvoir la décocher pour sortir du cul-de-sac. */
function facet(attr, val, label, n, on, title){
  const dead = n === 0 && !on;
  return `<li><button type="button" ${attr}="${esc(val)}" aria-pressed="${on}"
      ${dead ? 'disabled' : ''}${title ? ` title="${esc(title)}"` : ''}>
    <span class="ck" aria-hidden="true">${icon('i-check')}</span>
    ${esc(label)}<span class="n">${n}</span></button></li>`;
}

function renderFacets(){
  $('#aFacets').innerHTML = Object.entries(STATUS).map(([k, s]) =>
    facet('data-st', k, s.label,
          countFacet(r => r.status === k, ['status']),
          filters.status.has(k))).join('');

  $('#aCatFacets').innerHTML = CATS.map(c => {
    if (!DATA.some(r => r.cat === c.id)) return '';
    return facet('data-ct', c.id, c.label,
                 countFacet(r => r.cat === c.id, ['cats']),
                 filters.cats.has(c.id));
  }).join('');

  /* Bascule groupée : cocher tout puis décocher une ou deux cases
     va plus vite que de cocher les autres une par une. */
  allBtn('#aAllSt',  filters.status, Object.keys(STATUS), 'statut');
  allBtn('#aAllCat', filters.cats,   CATS.filter(c => DATA.some(r => r.cat === c.id)).map(c => c.id), 'catégorie');

  /* Agent : une seule valeur à la fois, les dossiers n'ayant qu'un
     affectataire. « Non affectés » appartient au même groupe, donc
     les deux critères s'ignorent mutuellement au comptage. */
  $('#aAgentFacets').innerHTML = [null, ...AGENTS].map(a => {
    if (!DATA.some(r => a ? r.agent === a : TESTS.unassigned(r))) return '';
    return facet('data-ag', a || '', a || 'Non affectés',
                 countFacet(a ? r => r.agent === a : TESTS.unassigned, ['agent','unassigned']),
                 a ? filters.agent === a : filters.unassigned);
  }).join('');

  $$('#aAgentFacets button').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.ag;
    if (a){ filters.agent = filters.agent === a ? null : a; filters.unassigned = false; }
    else  { filters.unassigned = !filters.unassigned; filters.agent = null; }
    refresh('Filtre par agent modifié');
  }));

  /* Restrictions : chacune resserre le résultat, au lieu d'élargir
     comme le font les cases d'un même groupe. D'où l'intitulé. */
  $('#aAgeFacets').innerHTML = RESTRICTIONS.map(x =>
    facet('data-rs', x.k, x.label,
          countFacet(TESTS[x.k], [x.k]),
          filters[x.k], x.hint)).join('');

  $$('#aAgeFacets button').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.rs;
    filters[k] = !filters[k];
    refresh(`Restriction ${RESTRICTIONS.find(x => x.k === k).label} ${filters[k] ? 'activée' : 'retirée'}`);
  }));

  $$('#aFacets button').forEach(b => b.addEventListener('click', () => {
    toggle(filters.status, b.dataset.st);
    refresh(`Filtre ${STATUS[b.dataset.st].label} ${filters.status.has(b.dataset.st) ? 'activé' : 'retiré'}`);
  }));
  $$('#aCatFacets button').forEach(b => b.addEventListener('click', () => {
    toggle(filters.cats, b.dataset.ct);
    refresh(`Filtre ${cat(b.dataset.ct).label} ${filters.cats.has(b.dataset.ct) ? 'activé' : 'retiré'}`);
  }));
}
function toggle(set, v){ set.has(v) ? set.delete(v) : set.add(v); }

/* Lien « Tout cocher / Tout décocher » d'un groupe de facettes.
   Le libellé suit l'état : on ne propose de décocher que lorsque
   tout est déjà coché. */
function allBtn(sel, set, keys, nom){
  const el = $(sel);
  if (!el) return;
  const full = keys.length > 0 && keys.every(k => set.has(k));
  el.textContent = full ? 'Tout décocher' : 'Tout cocher';
  el.onclick = () => {
    if (full) keys.forEach(k => set.delete(k));
    else      keys.forEach(k => set.add(k));
    refresh(full ? `Filtres de ${nom} effacés` : `Tous les ${nom}s cochés`);
  };
}

/* Un filtre s'applique partout : facettes, pastilles, tableau ET carte.
   Le tableau de bord, lui, reste une vue d'ensemble non filtrée : un
   délai moyen calculé sur deux dossiers ne voudrait rien dire. Plutôt
   que d'expliquer à l'agent que son clic est resté sans effet, on le
   conduit là où le filtre agit. */
function refresh(msg){
  renderFacets(); renderChips(); renderTable(); drawMarkers();
  if (msg) announce(`${msg}. ${plur(rows().length,'résultat','résultats')}.`);
}

/* ───── Période d'analyse ───── */
function renderPeriod(){
  $('#aPeriod').innerHTML = PERIODS.map(p => `<li>
    <button type="button" data-per="${p.id}" aria-pressed="${period === p.id}">
      <span class="ck ck--round" aria-hidden="true">${icon('i-dot')}</span>
      ${esc(p.label)}</button></li>`).join('');

  $$('#aPeriod button').forEach(b => b.addEventListener('click', () => {
    period = b.dataset.per;
    renderPeriod(); renderTiles(); renderBars(); renderDelays(); renderJumps(); renderLoad();
    announce(`Période d'analyse\u00a0: ${PERIODS.find(p => p.id === period).label}`);
  }));
}

/* ───── Accès rapides ─────
   Ces lignes assument le changement d'écran : elles appliquent un
   filtre puis basculent sur la liste. C'est pour cela qu'elles ne
   ressemblent pas à des cases à cocher. */
const JUMPS = [
  { k:'nq',          label:'À qualifier'        },
  { k:'late',        label:'En retard',        alert:true },
  { k:'danger',      label:'Danger déclaré',   alert:true },
  { k:'unassigned',  label:'Non affectés'       },
  { k:'openNoAgent', label:'En cours sans agent', alert:true }
];

function renderJumps(){
  $('#aJumps').innerHTML = JUMPS.map(j => {
    const n = DATA.filter(TESTS[j.k]).length;
    return `<li><button type="button" data-jump="${j.k}"${n ? '' : ' disabled'}
        aria-label="${esc(j.label)} — ${plur(n,'signalement','signalements')}">
      ${esc(j.label)}
      <span class="n${j.alert && n ? ' n--alert' : ''}">${n}</span>
      <svg class="ic go" aria-hidden="true"><use href="#i-right"/></svg></button></li>`;
  }).join('');

  $$('#aJumps button').forEach(b => b.addEventListener('click', () => {
    clearAll();
    filters[b.dataset.jump] = true;
    renderFacets(); renderChips(); renderTable(); drawMarkers();
    gotoView('list');
    announce(`${plur(rows().length,'signalement affiché','signalements affichés')}`);
  }));
}

/* ───── Charge de l'équipe ─────
   Dossiers ouverts par agent, pour répartir le travail. Aucune
   mesure de rapidité ni de volume traité : ce serait un suivi
   individuel de la performance, soumis à un tout autre régime. */
function renderLoad(){
  const card = $('#cLoad');
  card.hidden = role !== 'chef';
  if (card.hidden) return;

  const open = DATA.filter(r => r.status !== 'resolu');
  const lines = [
    { key:null, label:'Non affectés', n:open.filter(r => !r.agent).length, none:true },
    ...AGENTS.map(a => ({ key:a, label:a, n:open.filter(r => r.agent === a).length }))
  ].sort((a, b) => (a.none ? -1 : b.none ? 1 : b.n - a.n));

  const max = Math.max(1, ...lines.map(l => l.n));
  $('#aLoad').innerHTML = lines.map(l => `<li>
    <button type="button" data-load="${esc(l.key || '')}"${l.n ? '' : ' disabled'}
        aria-label="${esc(l.label)} — ${plur(l.n,'dossier ouvert','dossiers ouverts')}">
      <span class="ln">${icon(l.none ? 'i-help' : 'i-user')}${esc(l.label)}</span>
      <span class="lt"><span class="lf${l.none ? ' lf--none' : ''}" style="width:${l.n / max * 100}%"></span></span>
      <span class="lv">${l.n}</span>
      <svg class="ic go" aria-hidden="true"><use href="#i-right"/></svg></button></li>`).join('');

  $$('#aLoad button').forEach(b => b.addEventListener('click', () => {
    const who = b.dataset.load;
    clearAll();
    if (who) filters.agent = who; else filters.unassigned = true;
    filters.status.add('nouveau'); filters.status.add('cours');
    renderFacets(); renderChips(); renderTable(); drawMarkers();
    gotoView('list');
    announce(`${plur(rows().length,'dossier ouvert affiché','dossiers ouverts affichés')}`);
  }));
}

/* ───── Filtres actifs ─────
   Les pastilles sont dupliquées dans la liste et dans la carte :
   les deux vues partagent exactement le même jeu de filtres. */
function clearAll(){
  filters = { status:new Set(), cats:new Set(), q:'', late:false, nq:false,
              danger:false, openNoAgent:false, unassigned:false, agent:null };
  syncSearch('');
  refresh('Tous les filtres effacés');
}

function renderChips(){
  const c = [];
  /* Un groupe entièrement coché ne retire rien : afficher ses
     pastilles laisserait croire à un filtrage qui n'existe pas. */
  const allSt  = Object.keys(STATUS).every(k => filters.status.has(k));
  const catIds = CATS.filter(x => DATA.some(r => r.cat === x.id)).map(x => x.id);
  const allCat = catIds.length > 0 && catIds.every(k => filters.cats.has(k));

  if (!allSt)  filters.status.forEach(s => c.push({ k:'status', v:s, l:STATUS[s].label }));
  if (!allCat) filters.cats.forEach(s   => c.push({ k:'cats',   v:s, l:cat(s).label }));
  if (filters.late)       c.push({ k:'late',       v:'', l:`En retard (plus de ${LATE_DAYS} j)` });
  if (filters.nq)         c.push({ k:'nq',         v:'', l:'À qualifier' });
  if (filters.danger)      c.push({ k:'danger',      v:'', l:'Danger déclaré' });
  if (filters.openNoAgent) c.push({ k:'openNoAgent', v:'', l:'En cours sans agent' });
  if (filters.unassigned) c.push({ k:'unassigned', v:'', l:'Non affectés' });
  if (filters.agent)      c.push({ k:'agent',      v:'', l:`Agent\u00a0: ${filters.agent}` });
  if (filters.q)          c.push({ k:'q',          v:'', l:`«\u00a0${filters.q}\u00a0»` });

  const html = c.length
    ? c.map(x => `<span class="chip">${esc(x.l)}
        <button type="button" data-k="${x.k}" data-v="${esc(x.v)}"
          aria-label="Retirer le filtre ${esc(x.l)}">${icon('i-x')}</button></span>`).join('')
      + `<button type="button" class="lnk js-clear">Tout effacer</button>`
    : '';

  ['#aChips', '#aChipsMap'].forEach(sel => {
    const box = $(sel);
    if (!box) return;
    box.innerHTML = html;
    $$('.chip button', box).forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.k;
      if (k === 'q'){ filters.q = ''; syncSearch(''); }
      else if (k === 'agent') filters.agent = null;
      else if (['late','nq','danger','openNoAgent','unassigned'].includes(k)) filters[k] = false;
      else filters[k].delete(b.dataset.v);
      refresh('Filtre retiré');
    }));
    const cl = $('.js-clear', box);
    if (cl) cl.addEventListener('click', clearAll);
  });
}

/* Les deux champs de recherche (liste et carte) restent alignés. */
function syncSearch(v){
  ['#aSearch', '#aSearchMap'].forEach(sel => { const el = $(sel); if (el) el.value = v; });
}
['#aSearch', '#aSearchMap'].forEach(sel => {
  const el = $(sel);
  if (!el) return;
  el.addEventListener('input', e => {
    filters.q = e.target.value;
    syncSearch(e.target.value);
    renderChips(); renderTable(); drawMarkers();
  });
});

/* ───── Indicateurs ───── */
/* Deux natures d'indicateur cohabitent et ne doivent pas être
   confondues :
     · instantanés — à qualifier, en cours, en retard, plus ancien.
       Un dossier est en retard maintenant ou il ne l'est pas ;
       « les retards du mois dernier » n'a aucun sens.
     · de flux — résolus, délais, répartition. Ceux-là se calculent
       bien sur une période.
   Seuls les seconds suivent la période choisie. */
function stats(){
  const nouveau = DATA.filter(r => r.status === 'nouveau').length;
  const cours   = DATA.filter(r => r.status === 'cours').length;
  const res     = doneInPeriod();
  const d       = res.map(r => days(r.date, r.done)).sort((a, b) => a - b);
  const avg     = d.length ? d.reduce((s, n) => s + n, 0) / d.length : 0;
  const med     = d.length ? (d.length % 2 ? d[(d.length - 1) / 2]
                             : (d[d.length / 2 - 1] + d[d.length / 2]) / 2) : 0;
  const under7  = d.length ? Math.round(d.filter(n => n <= 7).length / d.length * 100) : 0;
  const open    = DATA.filter(r => r.status !== 'resolu');
  const oldest  = open.length ? Math.max(...open.map(r => days(r.date, today()))) : 0;
  const since   = DATA.length ? DATA.map(r => r.date).sort()[0] : today();
  const late    = DATA.filter(isLate).length;
  const depose  = ofPeriod().length;
  return { nouveau, cours, resolu:res.length, avg, med, under7, oldest, since, late, depose };
}

const perLabel = () => PERIODS.find(p => p.id === period).label.toLowerCase();

function renderTiles(){
  const s = stats();
  const p = period === 'all' ? `depuis le ${fDate(s.since)}` : `sur les ${perLabel()}`;
  $('#aTiles').innerHTML = `
    <dl class="tile tile--new"><dt>À qualifier</dt><dd>${s.nouveau}</dd>
      <p class="d"><span class="now">à l'instant T</span>Nouveaux signalements en attente</p></dl>
    <dl class="tile tile--prog"><dt>En cours de traitement</dt><dd>${s.cours}</dd>
      <p class="d"><span class="now">à l'instant T</span>Affectés à un agent</p></dl>
    <dl class="tile tile--done"><dt>Résolus</dt><dd>${s.resolu}</dd>
      <p class="d">${esc(p[0].toUpperCase() + p.slice(1))}</p></dl>
    <dl class="tile tile--time"><dt>Délai moyen</dt><dd>${dec(s.avg)}<span class="u">j</span></dd>
      <p class="d">Médiane ${s.med} j · ${s.under7} % sous 7 j</p></dl>`;
  $('#stamp').textContent = `${s.depose} signalement${s.depose > 1 ? 's' : ''} déposé${s.depose > 1 ? 's' : ''} ${
    period === 'all' ? 'au total' : `sur les ${perLabel()}`} · ${s.late} en retard`;
}

/* Chaque barre est un bouton : cliquer filtre sur la catégorie
   et bascule vers la liste, pour enchaîner lecture puis action. */
function renderBars(){
  const base = ofPeriod();
  const max  = Math.max(1, ...CATS.map(c => base.filter(r => r.cat === c.id).length));
  $('#aBars').innerHTML = CATS.map(c => {
    const n = base.filter(r => r.cat === c.id).length;
    const on = filters.cats.has(c.id);
    return `<li><button type="button" data-bar="${c.id}" aria-pressed="${on}"
        aria-label="Filtrer sur la catégorie ${esc(c.label)} — ${plur(n,'signalement','signalements')}">
      <span class="bl">${icon(c.icon)}${esc(c.label)}</span>
      <span class="bt"><span class="bf bf--${c.tone}" style="width:${n / max * 100}%"></span></span>
      <span class="bn">${n}</span></button></li>`;
  }).join('');

  $('#barsSub').textContent = period === 'all'
    ? 'signalements déposés, au total'
    : `signalements déposés sur les ${perLabel()}`;

  $$('#aBars button').forEach(b => b.addEventListener('click', () => {
    toggle(filters.cats, b.dataset.bar);
    refresh(`Filtre ${cat(b.dataset.bar).label} ${filters.cats.has(b.dataset.bar) ? 'activé' : 'retiré'}`);
    if (filters.cats.has(b.dataset.bar)) gotoView('list');
  }));
}

/* Bascule de section de l'espace agent. */
function gotoView(v){
  agentView = v;
  $$('.a-side > ul > li > button').forEach(x => x.classList.toggle('is-on', x.dataset.av === v));
  $$('.aview').forEach(s => {
    const on = s.id === 'v-' + v;
    s.hidden = !on; s.classList.toggle('is-on', on);
  });
  /* La colonne de gauche change de rôle selon l'écran : commandes
     d'analyse sur le tableau de bord, filtres sur la liste et la
     carte. Plus de cases à cocher qui renverraient ailleurs. */
  $('#sideBoard').hidden   = v !== 'board';
  $('#sideFilters').hidden = v === 'board';
  if (v === 'map') initAgentMap();
}

function renderDelays(){
  const s = stats();
  $('#delaySub').textContent = period === 'all'
    ? 'dossiers résolus, au total'
    : `dossiers résolus sur les ${perLabel()}`;
  $('#aDelays').innerHTML = `
    <li><span class="dl">Délai moyen de résolution</span>
        <span class="dv">${dec(s.avg)}<small>jours</small></span></li>
    <li><span class="dl">Délai médian</span>
        <span class="dv">${s.med}<small>jours</small></span></li>
    <li><span class="dl">Résolus en moins de 7 jours</span>
        <span class="dv">${s.under7}<small>%</small></span></li>
    <li><span class="dl">Plus ancien dossier ouvert <em class="now">à l'instant T</em></span>
        <span class="dv">${s.oldest}<small>jours</small></span></li>`;
}

/* Score d'urgence de la carte « nécessitant une action ». Le tri
   d'origine ne connaissait que la priorité Haute : il a été écrit
   avant le danger déclaré et la non-qualification, et laissait hors
   de la carte le dossier le plus urgent de la base. Pondération :
     danger déclaré        8  — un risque pour les personnes
     en retard             4  — un engagement de délai dépassé
     non qualifiée         3  — aucune décision n'a encore été prise
     priorité haute        2
     ouvert sans agent     1  — personne ne s'en occupe
   À score égal, le plus ancien d'abord. */
const urgency = r =>
    (r.danger ? 8 : 0) + (isLate(r) ? 4 : 0) + (r.prio === 'nq' ? 3 : 0)
  + (r.prio === 'h' ? 2 : 0) + (!r.agent ? 1 : 0);

function renderUrgent(){
  const list = DATA
    .filter(r => r.status !== 'resolu')
    .sort((a, b) => urgency(b) - urgency(a) || a.date.localeCompare(b.date))
    .slice(0, 5);

  $('#aUrgent').innerHTML = `<table class="tbl">
    <caption class="sr-only">Signalements ouverts les plus prioritaires</caption>
    <tbody>${list.map(r => `<tr data-id="${r.id}">
      <td class="cref">${esc(r.id)}</td>
      <td>${catPill(r.cat)}${dangerTag(r)}</td>
      <td class="cloc"><b>${esc(r.address)}</b></td>
      <td class="cdate">${ago(r.date)}${lateTag(r)}</td>
      <td>${prioTag(r.prio)}</td>
      <td>${badge(r.status)}</td>
      <td class="cact">${openBtn(r.id)}</td>
    </tr>`).join('')}</tbody></table>`;
  bindOpen($('#aUrgent'));
}

/* ───── Tableau ───── */

/* Le libellé bascule sur « Ouvert » pour la ligne affichée dans
   le panneau latéral : l'état de l'interface reste lisible même
   sans percevoir le surlignage bleu. */
const openBtn = id => selected === id
  ? `<button class="btn btn--sm btn--quiet" data-open="${id}" aria-current="true"
       aria-label="Signalement ${id}, déjà ouvert dans le panneau">Ouvert</button>`
  : `<button class="btn btn--sm btn--quiet" data-open="${id}"
       aria-label="Ouvrir le détail du signalement ${id}">Ouvrir</button>`;

const lateTag = r => isLate(r)
  ? ` <span class="late" title="Ouvert depuis plus de ${LATE_DAYS} jours">retard</span>` : '';

/* Le danger déclaré par l'usager doit se repérer sans ouvrir la
   fiche, sinon la question posée au dépôt n'aura servi à rien. */
/* Un dossier sans affectataire doit se voir : le vide est une
   information, pas une absence d'information. */
const agentCell = r => r.agent
  ? `<span class="agname">${esc(r.agent)}</span>`
  : `<span class="agnone">Non affecté</span>`;

const dangerTag = r => r.danger
  ? ` <span class="dgr" title="Danger immédiat déclaré par l'usager">danger</span>` : '';

function renderTable(){
  const list = rows();
  $('#aRows').innerHTML = list.map((r, i) => `<tr data-id="${r.id}" tabindex="${i === 0 ? 0 : -1}"
        class="${selected === r.id ? 'is-sel' : ''}">
      <td class="cref">${esc(r.id)}</td>
      <td>${catPill(r.cat)}${dangerTag(r)}</td>
      <td class="cloc"><b>${esc(r.address)}</b><span>${esc(r.detail || r.desc)}</span></td>
      <td class="cdate">${fShort(r.date)}${lateTag(r)}</td>
      <td>${badge(r.status)}</td>
      <td>${prioTag(r.prio)}</td>
      <td class="cagent">${agentCell(r)}</td>
      <td class="cact">${openBtn(r.id)}</td>
    </tr>`).join('');

  $('#aEmpty').hidden = list.length > 0;
  $('#aCountTxt').textContent =
    `${list.length} signalement${list.length > 1 ? 's' : ''} affiché${list.length > 1 ? 's' : ''} sur ${DATA.length}`;
  bindOpen($('#aRows'));
}

/* Navigation au clavier dans le tableau : flèches pour parcourir,
   Entrée pour ouvrir. Un seul arrêt de tabulation pour tout le
   tableau (motif « tabindex glissant »), afin de ne pas obliger
   à traverser cent lignes pour atteindre le contenu suivant. */
$('#aRows').addEventListener('keydown', e => {
  const tr = e.target.closest('tr');
  if (!tr) return;
  const all = $$('#aRows tr');
  const i = all.indexOf(tr);
  let j = null;

  if (e.key === 'ArrowDown') j = Math.min(i + 1, all.length - 1);
  else if (e.key === 'ArrowUp') j = Math.max(i - 1, 0);
  else if (e.key === 'Home') j = 0;
  else if (e.key === 'End')  j = all.length - 1;
  else if (e.key === 'Enter' || e.key === ' '){
    e.preventDefault();
    openDetail(tr.dataset.id);
    return;
  } else return;

  e.preventDefault();
  all.forEach(x => { x.tabIndex = -1; });
  all[j].tabIndex = 0;
  all[j].focus();
});

/* Met à jour surlignage et libellé sans reconstruire le tableau,
   ce qui préserverait le focus clavier en cours. */
function markSelected(id){
  highlightPin(id);
  $$('#aRows tr, #aUrgent tr').forEach(tr => {
    const on = tr.dataset.id === id;
    tr.classList.toggle('is-sel', on);
    const b = tr.querySelector('[data-open]');
    if (!b) return;
    b.textContent = on ? 'Ouvert' : 'Ouvrir';
    if (on){
      b.setAttribute('aria-current', 'true');
      b.setAttribute('aria-label', `Signalement ${tr.dataset.id}, déjà ouvert dans le panneau`);
    } else {
      b.removeAttribute('aria-current');
      b.setAttribute('aria-label', `Ouvrir le détail du signalement ${tr.dataset.id}`);
    }
  });
}

function bindOpen(root){
  $$('[data-open]', root).forEach(b =>
    b.addEventListener('click', e => { e.stopPropagation(); openDetail(b.dataset.open); }));
  $$('tr[data-id]', root).forEach(tr =>
    tr.addEventListener('click', () => openDetail(tr.dataset.id)));
}

$$('.sortb').forEach(b => b.addEventListener('click', () => {
  const k = b.dataset.sort;
  if (sortKey === k) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
  else { sortKey = k; sortDir = 'desc'; }
  $$('.sortb').forEach(x => {
    if (x === b){ x.dataset.dir = sortDir; x.setAttribute('aria-sort', sortDir === 'asc' ? 'ascending' : 'descending'); }
    else { delete x.dataset.dir; x.removeAttribute('aria-sort'); }
  });
  renderTable();
  announce(`Tri par ${b.textContent.trim()}, ordre ${sortDir === 'asc' ? 'croissant' : 'décroissant'}`);
}));

/* ───── Panneau de détail ───── */
/* État d'affichage du journal, par dossier consulté. */
let jShowSys = true;    // interrupteur « événements automatiques »
let jExpand  = false;   // repli au-delà des trois entrées récentes
let jEditing = null;    // index de la note en cours de modification

const JOURNAL_VISIBLE = 3;

const notesOf = r => (r.journal || []).filter(e => e.kind === 'note');

function journalEntries(r){
  return (r.journal || [])
    .map((e, i) => ({ ...e, i }))
    .filter(e => jShowSys || e.kind === 'note')
    .sort((a, b) => b.at.localeCompare(a.at) || b.i - a.i);   // plus récent en haut, ordre de saisie à la minute près
}

function renderJournal(r){
  const all  = journalEntries(r);
  const sysN = (r.journal || []).filter(e => e.kind === 'sys').length;
  const show = jExpand ? all : all.slice(0, JOURNAL_VISIBLE);
  const hidden = all.length - show.length;

  const line = e => {
    const sys = e.kind === 'sys';
    const edited = e.edits && e.edits.length;
    /* Les versions antérieures ne sont ouvertes qu'au responsable. */
    /* Chaque version est datée du moment où elle a été écrite : la
       première à la création, les suivantes à la correction précédente. */
    const versions = edited && role === 'chef'
      ? `<details class="jver"><summary>${e.edits.length} version${e.edits.length > 1 ? 's' : ''} précédente${e.edits.length > 1 ? 's' : ''}</summary>
           ${e.edits.map((v, k) => {
             const by = k ? (e.edits[k - 1].editedBy || e.author) : e.author;
             const at = k ? (e.edits[k - 1].editedAt || v.at) : e.at;
             return `<p><span>${fDT(at)} · ${esc(by || '—')}</span>${esc(v.text)}</p>`;
           }).join('')}
         </details>`
      : '';
    /* La mention de correction est visible de tous : un agent doit
       savoir qu'on a modifié ce qu'il a écrit, et par qui. */
    const last = edited ? e.edits[e.edits.length - 1] : null;
    const modBy = last && (last.editedBy || e.author);
    const mod = last
      ? `<em class="jmod">modifiée${modBy ? ` par ${esc(modBy)}${
          last.editedRole === 'chef' && modBy !== e.author ? ' (responsable)' : ''}` : ''}${
          last.editedAt ? ` le ${fDT(last.editedAt)}` : ''}</em>`
      : '';

    /* Les courriels sont des pièces du dossier : on affiche l'objet,
       l'état d'envoi, et le corps intégral repliable. */
    if (e.kind === 'mail'){
      const st = { pending:'Envoi programmé', sent:'Envoyé', cancelled:'Envoi annulé' }[e.state] || 'Envoyé';
      const n  = toList(e).length;
      const who = e.aud === 'sub' ? "Courriel à l'habitant ayant confirmé"
                : n > 1           ? 'Courriel aux usagers'
                :                   "Courriel à l'usager";
      return `<li class="jentry jentry--mail jmail--${e.state || 'sent'}">
        <div class="jhead">
          <b>${icon('i-mail')}${who}</b>
          <span>${fDT(e.at)}</span>
          <em class="jstate jstate--${e.state || 'sent'}">${st}</em>
        </div>
        <p class="jsubj">${esc(e.subject || '')}</p>
        ${n > 1 ? `<p class="jto">Envoi individuel à ${n}\u00a0destinataires</p>` : ''}
        ${e.textSub
          ? `<details class="jver"><summary>Lire les messages envoyés</summary>
               <p class="jlbl">Version adressée à l'auteur</p><pre class="jbody">${esc(e.text)}</pre>
               <p class="jlbl">Version adressée aux habitants ayant confirmé</p><pre class="jbody">${esc(e.textSub)}</pre></details>`
          : `<details class="jver"><summary>Lire le message envoyé</summary>
               <pre class="jbody">${esc(e.text)}</pre></details>`}
        ${e.state === 'pending'
          ? `<div class="jrow"><span class="jcount">Annulable pendant ${MAIL_DELAY_S} s après le déclenchement</span>
               <button class="btn btn--sm btn--ghost" data-jcancelmail="${e.i}">Annuler l'envoi</button></div>` : ''}
      </li>`;
    }

    if (jEditing === e.i && !sys){
      return `<li class="jentry jentry--note">
        <div class="jhead"><b>${esc(e.author || '')}</b><span>${fDT(e.at)}</span></div>
        <textarea class="jedit" id="jEditBox" maxlength="${NOTE_MAX}"
          aria-label="Modifier la note">${esc(e.text)}</textarea>
        <div class="jrow"><span class="jcount" id="jEditCount"></span>
          <button class="btn btn--sm btn--ghost" data-jcancel="1">Annuler</button>
          <button class="btn btn--sm btn--primary" data-jsave="${e.i}">Enregistrer</button>
        </div></li>`;
    }

    return `<li class="jentry jentry--${sys ? 'sys' : 'note'}">
      <div class="jhead">
        <b>${sys ? 'Système' : esc(e.author || '—')}</b>
        <span>${fDT(e.at)}</span>
        ${mod}
      </div>
      <p class="jtext">${esc(e.text)}</p>
      ${versions}
      ${!sys && (e.author === ME || role === 'chef')
        ? `<div class="jrow"><button class="lnk" data-jedit="${e.i}"${
            e.author !== ME ? ` aria-label="Modifier la note de ${esc(e.author || '')}"` : ''}>Modifier</button></div>` : ''}
    </li>`;
  };

  return `
    <div class="jbar">
      <label class="jsw">
        <input type="checkbox" id="jSys"${jShowSys ? ' checked' : ''}>
        <span>Événements automatiques${sysN ? ` (${sysN})` : ''}</span>
      </label>
    </div>

    <ul class="jlist">${show.map(line).join('') ||
      '<li class="jempty">Aucune entrée à afficher.</li>'}</ul>

    ${hidden > 0 ? `<button class="lnk jmore" id="jMore">${hidden > 1 ? `Voir les ${hidden} entrées précédentes` : "Voir l'entrée précédente"}</button>` : ''}
    ${jExpand && all.length > JOURNAL_VISIBLE ? `<button class="lnk jmore" id="jLess">Réduire</button>` : ''}

    <div class="jadd">
      <label for="jNew" class="sr-only">Ajouter une note interne</label>
      <textarea id="jNew" maxlength="${NOTE_MAX}" rows="2"
        placeholder="Observation de terrain, matériel nécessaire, contact d'entreprise…"></textarea>
      <div class="jrow">
        <span class="jcount" id="jCount">0 / ${NOTE_MAX}</span>
        <button class="btn btn--sm btn--primary" id="jAdd" disabled>Ajouter la note</button>
      </div>
      <p class="jrgpd">${icon('i-alert')}Ces notes sont des données personnelles&nbsp;:
        l'usager peut en demander communication au titre du droit d'accès.</p>
    </div>`;
}

/* Branche les commandes du journal après chaque rendu de la fiche. */
function bindJournal(r, id){
  const sw = $('#jSys');
  if (sw) sw.addEventListener('change', () => {
    jShowSys = sw.checked;
    refreshJournal(r, id);
    announce(jShowSys ? 'Événements automatiques affichés' : 'Événements automatiques masqués');
  });

  const more = $('#jMore'), less = $('#jLess');
  if (more) more.addEventListener('click', () => { jExpand = true;  refreshJournal(r, id); });
  if (less) less.addEventListener('click', () => { jExpand = false; refreshJournal(r, id); });

  const box = $('#jNew'), add = $('#jAdd'), cnt = $('#jCount');
  if (box){
    const upd = () => {
      const n = box.value.trim().length;
      cnt.textContent = `${n} / ${NOTE_MAX}`;
      cnt.classList.toggle('is-max', n >= NOTE_MAX);
      add.disabled = n === 0;
    };
    box.addEventListener('input', upd); upd();
    add.addEventListener('click', () => {
      const t = box.value.trim();
      if (!t) return;
      r.journal.push(entry('note', nowStamp(), t, ME));
      save(); jEditing = null; refreshJournal(r, id);
      announce('Note ajoutée au journal du dossier');
    });
  }

  $$('#dBody [data-jedit]').forEach(b => b.addEventListener('click', () => {
    jEditing = Number(b.dataset.jedit);
    refreshJournal(r, id);
    const ta = $('#jEditBox');
    if (ta){ ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }));

  const ec = $('#jEditBox');
  if (ec){
    const upd = () => { $('#jEditCount').textContent = `${ec.value.trim().length} / ${NOTE_MAX}`; };
    ec.addEventListener('input', upd); upd();
  }

  const cancel = $('#dBody [data-jcancel]');
  if (cancel) cancel.addEventListener('click', () => { jEditing = null; refreshJournal(r, id); });

  $$('#dBody [data-jcancelmail]').forEach(b => b.addEventListener('click', () => {
    cancelMail(r, r.journal[Number(b.dataset.jcancelmail)]);
    refreshJournal(r, id);
    announce("Envoi du courriel annulé");
  }));

  const sv = $('#dBody [data-jsave]');
  if (sv) sv.addEventListener('click', () => {
    const i = Number(sv.dataset.jsave);
    const e = r.journal[i];
    const t = $('#jEditBox').value.trim();
    if (t && t !== e.text){
      /* Ajout seul : l'ancienne version est empilée, jamais perdue. */
      (e.edits ||= []).push({ text:e.text, at:e.at, editedAt:nowStamp(), editedBy:ME, editedRole:role });
      e.text = t;
      save();
      announce('Note modifiée, la version précédente est conservée');
    }
    jEditing = null; refreshJournal(r, id);
  });
}

/* Ne redessine que le bloc journal, pour ne pas faire sauter la
   position de défilement du panneau à chaque frappe. */
function refreshJournal(r, id){
  const host = $('#dJournal');
  if (!host){ openDetail(id); return; }
  host.innerHTML = renderJournal(r);
  bindJournal(r, id);
}

/* Change l'agent affecté et inscrit le mouvement au journal. */
function setAgent(r, to, id){
  const from = r.agent;
  if (from === to) return;
  r.agent = to;
  logSys(r,
    !to                   ? `${from} s'est retiré du dossier`
    : !from               ? `Affecté à ${to}`
    : /* reprise */         `Réaffecté de ${from} à ${to}`);
  save(); renderAgent(); openDetail(id);
  announce(to ? `Dossier ${id} affecté à ${to}` : `Affectation du dossier ${id} retirée`);
}

function openDetail(id){
  const r = DATA.find(x => x.id === id);
  if (!r) return;
  /* Changer de dossier ramène la fiche en haut ; une action sur le
     dossier déjà ouvert la redessine sans faire perdre sa place. */
  const switching = selected !== id;
  if (switching) jEditing = null;   // une note en cours d'édition appartient à l'autre dossier
  selected = id;
  markSelected(id);

  const c = cat(r.cat);
  const dups = nearDuplicates(r);

  /* L'affectation dépend du profil. Le responsable dispose d'une
     liste déroulante ; l'agent n'a que des commandes directes, mais
     il doit pouvoir se retirer ou reprendre un dossier — un collègue
     peut être absent. Chaque mouvement est inscrit au journal. */
  const assign = role === 'chef'
    ? `<div class="dfield">
         <label for="dAgent">Affecter à</label>
         <select id="dAgent">
           <option value="">Non affecté</option>
           ${AGENTS.map(a => `<option value="${esc(a)}"${r.agent === a ? ' selected' : ''}>${esc(a)}</option>`).join('')}
         </select>
       </div>`
    : `<div class="dfield">
         <label id="l-aff">Affectation</label>
         <div class="dacts" role="group" aria-labelledby="l-aff">
           ${!r.agent
             ? `<button class="btn btn--sm btn--ghost btn--block" data-aff="me">${icon('i-user')}Prendre en charge</button>`
             : r.agent === ME
               ? `<button class="btn btn--sm btn--ghost btn--block" data-aff="none">${icon('i-logout')}Me retirer du dossier</button>`
               : `<button class="btn btn--sm btn--ghost btn--block" data-aff="me">${icon('i-refresh')}Reprendre le dossier</button>`}
         </div>
       </div>`;

  /* Trace des notifications déjà parties vers l'usager. */
  const lastMail = (r.journal || []).filter(e => e.kind === 'mail' && e.state !== 'cancelled').pop();

  $('#dTitle').textContent = 'Détail du signalement';
  $('#dBody').innerHTML = `
    ${r.photo
      ? `<img class="dshot" src="${r.photo}" alt="Photo jointe au signalement ${esc(r.id)}">`
      : `<div class="dnoshot">${icon('i-camera')}Aucune photo jointe</div>`}

    <div class="dhead">
      <div><h3>${esc(c.label)}</h3><p>${esc(r.id)}</p></div>
      ${badge(r.status)}
    </div>

    <div class="dloc">
      <p class="dloc__a">${icon('i-pin')}<span>${esc(r.address)}</span></p>
      <button type="button" class="btn btn--sm btn--ghost" data-locate="1">${icon('i-map')}Localiser sur la carte</button>
    </div>

    ${dups.length ? `<div class="dup">${icon('i-alert')}<div>
        <b>${dups.length} signalement${dups.length > 1 ? 's' : ''} similaire${dups.length > 1 ? 's' : ''} à proximité</b>
        <p>Même catégorie, à moins de ${DUP_RADIUS}&nbsp;m. Il peut s'agir du même désordre.</p>
        <ul>${dups.map(d =>
          `<li><button type="button" data-dup="${esc(d.r.id)}">${esc(d.r.id)} — ${esc(d.r.address)} (${d.d}&nbsp;m)</button></li>`
        ).join('')}</ul>
      </div></div>` : ''}

    ${r.danger ? `<div class="dup dup--red">${icon('i-alert')}<div>
        <b>Danger immédiat déclaré par l'usager</b>
        <p>Déclaration de l'usager au dépôt, distincte de la priorité fixée par le service.</p>
      </div></div>` : ''}

    ${isLate(r) ? `<div class="dup">${icon('i-clock')}<div>
        <b>Dossier en retard</b>
        <p>Ouvert depuis ${days(r.date, today())} jours sans résolution.</p>
      </div></div>` : ''}

    <blockquote class="dquote">${esc(r.desc)}</blockquote>

    <dl class="dmeta">
      <div><dt>Précision</dt><dd>${esc(r.detail || '—')}</dd></div>
      <div><dt>Déposé le</dt><dd>${fDate(r.date)}</dd></div>
      ${r.done ? `<div><dt>Résolu le</dt><dd>${fDate(r.done)}</dd></div>` : ''}
      <div><dt>Service compétent</dt><dd>${esc(c.service)}</dd></div>
      <div><dt>Agent affecté</dt><dd>${esc(r.agent || 'Non affecté')}</dd></div>
      <div><dt>Contact usager</dt><dd>${r.mail ? esc(r.mail) : 'Dépôt anonyme'}</dd></div>
      ${subsOf(r).length ? `<div><dt>Autres abonnés</dt><dd>${plur(subsOf(r).length, 'habitant', 'habitants')}</dd></div>` : ''}
      <div><dt>Coordonnées</dt><dd class="mono">${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}</dd></div>
    </dl>

    <div class="dsec"><h4>Qualification</h4>
      <div class="dacts">
        <div class="dfield">
          <label for="dPrio">Priorité</label>
          <select id="dPrio">
            ${Object.entries(PRIO).map(([k, p]) =>
              `<option value="${k}"${r.prio === k ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}
          </select>
        </div>
        ${assign}
      </div>
    </div>

    <div class="dsec"><h4>Journal du dossier</h4>
      <div id="dJournal">${renderJournal(r)}</div>
    </div>

    <div class="dsec"><h4>Actions</h4><div class="dacts">
      ${r.status === 'nouveau'
        ? `<button class="btn btn--sm btn--primary btn--block" data-set="cours">${icon('i-check')}${
            role === 'chef' ? 'Valider l\'affectation' : 'Prendre en charge'}</button>` : ''}
      ${r.status === 'cours'
        ? `<button class="btn btn--sm btn--primary btn--block" data-set="resolu">${icon('i-check')}Marquer comme résolu</button>` : ''}
      ${r.status === 'resolu'
        ? `<button class="btn btn--sm btn--ghost btn--block" data-set="cours">${icon('i-refresh')}Rouvrir le dossier</button>` : ''}
      ${recipients(r).length && role === 'chef'
        ? `<button class="btn btn--sm btn--ghost btn--block" data-mail="1">${icon('i-mail')}Écrire à l'usager</button>` : ''}
      ${recipients(r).length && role !== 'chef'
        ? `<p class="dhint">L'envoi d'un message libre relève du responsable de service.</p>` : ''}
      ${lastMail ? `<p class="dhint">Dernier courriel le ${fDT(lastMail.at)}</p>` : ''}
    </div></div>`;

  $('#aDrawer').hidden = false;
  if (switching) $('#aDrawer').scrollTop = 0;

  /* Requalification de la priorité */
  $('#dPrio').addEventListener('change', e => {
    const from = PRIO[r.prio].label;
    r.prio = e.target.value;
    logSys(r, `Priorité modifiée\u00a0: ${from} → ${PRIO[r.prio].label}`);
    save(); renderAgent(); openDetail(id);
    announce(`Priorité du signalement ${id} passée à ${PRIO[r.prio].label}`);
  });

  /* Affectation par le responsable */
  const ag = $('#dAgent');
  if (ag) ag.addEventListener('change', e => {
    setAgent(r, e.target.value || null, id);
  });

  /* Affectation par l'agent lui-même */
  $$('#dBody [data-aff]').forEach(b => b.addEventListener('click', () => {
    setAgent(r, b.dataset.aff === 'me' ? ME : null, id);
  }));

  bindJournal(r, id);

  /* Accès direct à un doublon présumé */
  $$('#dBody [data-dup]').forEach(b =>
    b.addEventListener('click', () => openDetail(b.dataset.dup)));

  const sb = $('#dBody [data-set]');
  if (sb) sb.addEventListener('click', () => {
    const was = STATUS[r.status].label;
    r.status = sb.dataset.set;

    const reopen = was === STATUS.resolu.label && r.status === 'cours';

    if (r.status === 'resolu'){
      r.done = today();
      logSys(r, 'Intervention réalisée, dossier résolu');
      sendMail(r, 'done');
    } else {
      delete r.done;
      logSys(r, `Statut modifié\u00a0: ${was} → ${STATUS[r.status].label}`);
      /* Un agent s'attribue le dossier au passage ; un responsable
         conserve l'affectation choisie dans la liste déroulante. */
      if (!r.agent && role !== 'chef'){
        r.agent = ME;
        logSys(r, `Affecté à ${ME}`);
      }
      /* Une réouverture n'envoie rien : annoncer « pris en charge »
         après avoir annoncé « résolu » serait incompréhensible pour
         l'habitant. Au responsable d'expliquer par un message libre. */
      if (!reopen) sendMail(r, 'taken');
    }
    save(); renderAgent(); openDetail(id);
    announce(`Signalement ${id} passé au statut ${STATUS[r.status].label}`
      + (r.agent ? `, affecté à ${r.agent}` : ''));
  });

  const mb = $('#dBody [data-mail]');
  if (mb) mb.addEventListener('click', () => openCompose(r, id));

  const lb = $('#dBody [data-locate]');
  if (lb) lb.addEventListener('click', () => {
    gotoView('map');
    setTimeout(() => {
      if (aMap) aMap.setView([r.lat, r.lng], 18);
      beatPin(id);
    }, 280);
  });

  $('#dClose').focus({ preventScroll:true });
}

$('#dClose').addEventListener('click', () => {
  $('#aDrawer').hidden = true;
  selected = null;
  markSelected(null);
  announce('Panneau de détail fermé');
});
/* Échap ferme une seule chose à la fois, la plus au premier plan.
   Une fenêtre modale gère seule sa fermeture : sans ce garde-fou,
   la même touche refermait aussi le panneau de détail derrière, et
   l'agent perdait le dossier qu'il était en train de traiter. */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('dialog[open]')) return;
  if ($('#aSide').classList.contains('is-open')){ closeMenu(); return; }
  if (!$('#aDrawer').hidden) $('#dClose').click();
});

/* ───── Menu latéral sur petit écran ───── */
function openMenu(){
  $('#aSide').classList.add('is-open');
  $('#aScrim').hidden = false;
  $('#aMenu').setAttribute('aria-expanded', 'true');
  const first = $('#aSide button'); if (first) first.focus();
}
/* restore : rendre le focus au bouton de menu. Faux quand on ferme
   parce qu'une section a été choisie — le focus doit alors rester
   sur le titre de la nouvelle section, posé par gotoView. */
function closeMenu(restore = true){
  if (!$('#aSide').classList.contains('is-open')) return;
  $('#aSide').classList.remove('is-open');
  $('#aScrim').hidden = true;
  $('#aMenu').setAttribute('aria-expanded', 'false');
  if (restore) $('#aMenu').focus();
}
$('#aMenu').addEventListener('click', () =>
  $('#aSide').classList.contains('is-open') ? closeMenu() : openMenu());
$('#aScrim').addEventListener('click', () => closeMenu());
/* Choisir une section referme le tiroir : on y est allé pour ça. */
$$('.a-side > ul > li > button').forEach(b => b.addEventListener('click', () => closeMenu(false)));

/* ───── Carte agent ─────
   La carte est créée une seule fois ; les repères vivent dans un
   groupe de calques que l'on vide et redessine à chaque filtrage.
   La position et le niveau de zoom choisis par l'agent sont ainsi
   préservés lorsqu'il affine ses critères. */
let aMap, aLayer;
const aMarkers = new Map();   // référence → repère, pour viser sans tout redessiner

function initAgentMap(){
  if (!hasMap()){ mapOff('#aMap'); updateMapCount(); return; }
  setTimeout(() => {
    if (!aMap){
      aMap = L.map('aMap').setView(CENTER, 15);
      tiles(aMap);
      aLayer = L.layerGroup().addTo(aMap);
      drawMarkers(true);
    } else {
      aMap.invalidateSize();
      drawMarkers();
    }
  }, 80);
}

function drawMarkers(fit){
  updateMapCount();
  if (!aLayer) return;
  aLayer.clearLayers();
  aMarkers.clear();
  rows().forEach(r => {
    const sel = r.id === selected;
    const m = L.marker([r.lat, r.lng], {
      /* Redessin de la couche : jamais de battement. */
      icon: pinIcon(r.status, r.cat, sel, false),
      zIndexOffset: sel ? 1000 : 0,      // le repère choisi passe devant ses voisins
      alt : `${cat(r.cat).label} — ${r.address} — ${STATUS[r.status].label}`
          + (sel ? ' — sélectionné' : '')
    }).bindPopup(popupHtml(r)).on('click', () => openDetail(r.id));
    m.addTo(aLayer);
    aMarkers.set(r.id, { m, r });
  });
  if (fit) fitMarkers();
}

/* Change l'apparence des seuls repères concernés plutôt que de
   reconstruire la couche : la bulle ouverte par le clic survit,
   et le battement se déclenche à la pose de la nouvelle icône. */
/* Relance le battement sur un repère déjà sélectionné. Réservé
   aux actions de repérage explicites — « Localiser sur la carte » —
   où l'utilisateur demande justement qu'on lui montre où c'est. */
function beatPin(id){
  const e = aMarkers.get(id);
  if (!e) return;
  e.m.setIcon(pinIcon(e.r.status, e.r.cat, true, true));
  e.m.setZIndexOffset(1000);
}

function highlightPin(id){
  aMarkers.forEach(({ m, r }, key) => {
    const sel = key === id;
    const was = m.options.zIndexOffset === 1000;
    if (sel === was) return;          // déjà dans le bon état : on n'y touche pas
    m.setIcon(pinIcon(r.status, r.cat, sel, sel));
    m.setZIndexOffset(sel ? 1000 : 0);
  });
}

function fitMarkers(){
  if (!aMap) return;
  const list = rows();
  if (!list.length){ aMap.setView(CENTER, 15); return; }
  aMap.fitBounds(L.latLngBounds(list.map(r => [r.lat, r.lng])), {
    padding:[48, 48], maxZoom:17
  });
}

function updateMapCount(){
  const el = $('#aMapCount');
  if (!el) return;
  const n = rows().length;
  el.textContent = n === DATA.length
    ? `${n} signalements au total`
    : `${n} signalement${n > 1 ? 's' : ''} affiché${n > 1 ? 's' : ''} sur ${DATA.length} — filtres actifs`;
}

$('#aFit').addEventListener('click', () => {
  fitMarkers();
  announce('Carte recadrée sur les signalements affichés');
});

/* ═══════════════════════════════════════════════════════════
                           EXPORTS
   ═══════════════════════════════════════════════════════════ */

const dlg = $('#xDlg');
let xKind = 'csv';

/* Bornes de la période choisie, en dates locales (jamais UTC,
   qui décalerait d'un jour le premier et le dernier du mois). */
const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

function periodRange(p){
  const n = new Date(), y = n.getFullYear(), m = n.getMonth();
  switch (p){
    case 'd30':     { const a = new Date(n); a.setDate(a.getDate() - 29); return [isoOf(a), today()]; }
    case 'month':   return [isoOf(new Date(y, m, 1)),         isoOf(new Date(y, m + 1, 0))];
    case 'last':    return [isoOf(new Date(y, m - 1, 1)),     isoOf(new Date(y, m, 0))];
    case 'quarter': { const q = Math.floor(m / 3); return [isoOf(new Date(y, q * 3, 1)), isoOf(new Date(y, q * 3 + 3, 0))]; }
    case 'custom':  return [$('#xFrom').value || '', $('#xTo').value || ''];
    default:        return ['', ''];
  }
}

const periodLabel = () => ({
  all:'depuis le début', d30:'30 derniers jours', month:'mois en cours',
  last:'mois dernier', quarter:'trimestre en cours', custom:'période personnalisée'
}[$('input[name=per]:checked').value]);

/* Jeu de données de l'export, indépendant des filtres de la liste
   mais pré-rempli à partir d'eux à l'ouverture de la fenêtre. */
function exportRows(){
  const per = $('input[name=per]:checked').value;
  const ref = $('input[name=ref]:checked').value;
  const [a, b] = periodRange(per);
  const cs = $$('#xCats input:checked').map(i => i.value);
  const ss = $$('#xSts  input:checked').map(i => i.value);

  const onlyLate = $('#xLate').checked && !$('#xLate').disabled;
  const onlyDgr  = $('#xDgr').checked;

  return DATA.filter(r => {
    if (!cs.includes(r.cat))    return false;
    if (!ss.includes(r.status)) return false;
    if (onlyLate && !isLate(r)) return false;
    if (onlyDgr  && !r.danger)  return false;
    const d = ref === 'done' ? r.done : r.date;
    if (ref === 'done' && !d) return false;   // non résolu : hors périmètre
    if (a && d < a) return false;
    if (b && d > b) return false;
    return true;
  }).sort((x, y) => y.date.localeCompare(x.date));
}

function refreshDialog(){
  const per = $('input[name=per]:checked').value;
  const ref = $('input[name=ref]:checked').value;
  $('#xCustom').hidden  = per !== 'custom';
  $('#xRefNote').hidden = ref !== 'done';

  /* « En retard » et « date de résolution » s'excluent : la
     combinaison ne peut rien renvoyer. On neutralise la case
     plutôt que de laisser produire un export vide inexpliqué. */
  const clash = ref === 'done';
  $('#xLate').disabled   = clash;
  $('#xLateNote').hidden = !clash;

  const n = exportRows().length;
  $('#xCount').innerHTML = n
    ? `<b>${n}</b> signalement${n > 1 ? 's seront exportés' : ' sera exporté'}`
    : `Aucun signalement ne correspond à ces critères`;
  $('#xGo').disabled = n === 0;

  $$('#xDlg [data-all]').forEach(b => {
    const box = b.dataset.all === 'cat' ? '#xCats' : '#xSts';
    b.textContent = $$(`${box} input`).every(i => i.checked) ? 'Tout décocher' : 'Tout cocher';
  });
}

function openExport(kind){
  xKind = kind;
  $('#xTitle').textContent = kind === 'csv' ? 'Exporter au format CSV' : 'Générer le rapport PDF';
  $('#xGo').textContent    = kind === 'csv' ? 'Télécharger le CSV'     : 'Générer le rapport';

  /* Cases pré-cochées d'après les filtres actifs de la liste. */
  $('#xCats').innerHTML = CATS.map(c => {
    const on = !filters.cats.size || filters.cats.has(c.id);
    return `<label><input type="checkbox" value="${c.id}"${on ? ' checked' : ''}>${esc(c.label)}</label>`;
  }).join('');
  $('#xSts').innerHTML = Object.entries(STATUS).map(([k, s]) => {
    const on = !filters.status.size || filters.status.has(k);
    return `<label><input type="checkbox" value="${k}"${on ? ' checked' : ''}>${esc(s.label)}</label>`;
  }).join('');

  $('#xLate').checked = filters.late;
  $('#xDgr').checked  = false;

  const d = new Date(); d.setDate(d.getDate() - 29);
  if (!$('#xFrom').value) $('#xFrom').value = isoOf(d);
  if (!$('#xTo').value)   $('#xTo').value   = today();

  refreshDialog();
  dlg.returnValue = '';      // voir openCompose : pas de valeur résiduelle
  dlg.showModal();
}

$('#xCsv').addEventListener('click', () => openExport('csv'));
$('#xPdf').addEventListener('click', () => openExport('pdf'));

dlg.addEventListener('change', refreshDialog);
dlg.addEventListener('input',  refreshDialog);

$$('#xDlg [data-all]').forEach(b => b.addEventListener('click', () => {
  const box = b.dataset.all === 'cat' ? '#xCats' : '#xSts';
  const all = $$(`${box} input`);
  const to  = !all.every(i => i.checked);
  all.forEach(i => { i.checked = to; });
  refreshDialog();
}));

dlg.addEventListener('close', () => {
  if (dlg.returnValue !== 'ok') return;
  const list = exportRows();
  if (!list.length) return;
  const label = periodLabel();
  const onDone = $('input[name=ref]:checked').value === 'done';
  if (xKind === 'csv') doCsv(list, label, onDone);
  else                 doPdf(list, label, onDone);
});

/* CSV — séparateur point-virgule et BOM UTF-8,
   pour une ouverture directe dans Excel en configuration française. */
function doCsv(list, label, onDone){
  const head = ['Référence','Catégorie','Service','Adresse','Précision','Description',
                'Latitude','Longitude','Statut','Priorité','Déposé le','Résolu le',
                'Délai (jours)','En retard','Danger déclaré','Agent','Notes internes','Dernière note','Contact','Autres abonnés'];
  const cell = v => `"${String(v ?? '').replace(/"/g,'""').replace(/\r?\n/g,' ')}"`;

  const body = list.map(r => [
    r.id, cat(r.cat).label, cat(r.cat).service, r.address, r.detail, r.desc,
    r.lat.toFixed(6).replace('.', ','), r.lng.toFixed(6).replace('.', ','),
    STATUS[r.status].label, (PRIO[r.prio] || PRIO.nq).label,
    fShort(r.date), r.done ? fShort(r.done) : '',
    r.done ? days(r.date, r.done) : '', isLate(r) ? 'Oui' : 'Non', r.danger ? 'Oui' : 'Non', r.agent || '',
    notesOf(r).length, (notesOf(r).slice(-1)[0] || {}).text || '', r.mail || 'Anonyme', subsOf(r).length
  ].map(cell).join(';'));

  const csv  = '﻿' + [head.map(cell).join(';'), ...body].join('\r\n');
  const url  = URL.createObjectURL(new Blob([csv], { type:'text/csv;charset=utf-8;' }));
  const a    = document.createElement('a');
  a.href = url;
  a.download = `signalements-${SITE.slug}-${today()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  announce(`Export CSV téléchargé\u00a0: ${plur(list.length,'signalement','signalements')}`);
}

/* PDF — mise en page dédiée puis impression navigateur
   (« Enregistrer au format PDF » dans la boîte de dialogue). */
function doPdf(list, label, onDone){
  /* Les indicateurs du rapport portent sur le périmètre exporté,
     non sur la totalité de la base : un rapport mensuel doit
     afficher les chiffres du mois. */
  const d   = list.filter(r => r.status === 'resolu' && r.done)
                  .map(r => days(r.date, r.done)).sort((a, b) => a - b);
  const avg = d.length ? d.reduce((x, n) => x + n, 0) / d.length : 0;
  const s = {
    nouveau: list.filter(r => r.status === 'nouveau').length,
    cours:   list.filter(r => r.status === 'cours').length,
    resolu:  d.length, avg,
    under7:  d.length ? Math.round(d.filter(n => n <= 7).length / d.length * 100) : 0
  };

  const [a, b] = periodRange($('input[name=per]:checked').value);
  const crit = [`période\u00a0: ${label}${a || b ? ` (${a ? fShort(a) : '…'} – ${b ? fShort(b) : '…'})` : ''}`];
  crit.push(onDone ? 'filtrée sur la date de résolution' : 'filtrée sur la date de dépôt');
  const cs = $$('#xCats input:checked').map(i => cat(i.value).label);
  const ss = $$('#xSts  input:checked').map(i => STATUS[i.value].label);
  if (cs.length < CATS.length)                crit.push('catégories\u00a0: ' + cs.join(', '));
  if (ss.length < Object.keys(STATUS).length) crit.push('statuts\u00a0: ' + ss.join(', '));
  if ($('#xLate').checked && !$('#xLate').disabled)
    crit.push(`dossiers en retard uniquement (plus de ${LATE_DAYS} jours)`);
  if ($('#xDgr').checked)
    crit.push('signalements avec danger déclaré uniquement');
  const nLate = list.filter(isLate).length;

  $('#report').innerHTML = `
    <div class="rep-head">
      <img src="${esc(SITE.logo)}" alt="">
      <div>
        <h1>Signalements citoyens</h1>
        <p class="rsub">${esc(SITE.org)} — Direction des services techniques</p>
      </div>
      <div class="rdate">Édité le ${fDate(today())}<br>${list.length} enregistrement${list.length > 1 ? 's' : ''}</div>
    </div>

    <div class="rep-kpi">
      <div><b>${s.nouveau}</b>À qualifier</div>
      <div><b>${s.cours}</b>En cours</div>
      <div><b>${s.resolu}</b>Résolus</div>
      <div><b>${dec(s.avg)}\u00a0j</b>Délai moyen</div>
      <div><b>${s.under7} %</b>Résolus sous 7 jours</div>
      <div class="${nLate ? 'rep-kpi--late' : ''}"><b>${nLate}</b>dont en retard</div>
    </div>

    <p class="rep-crit"><strong>Périmètre —</strong> ${esc(crit.join('\u00a0; '))}</p>

    <table class="rep-tbl">
      <thead><tr>
        <th>Référence</th><th>Catégorie</th><th>Localisation</th>
        <th>Déposé</th><th>Statut</th><th>Prio.</th><th>Délai</th><th>Agent</th>
      </tr></thead>
      <tbody>${list.map(r => `<tr>
        <td>${esc(r.id)}</td>
        <td>${esc(cat(r.cat).label)}${r.danger ? '<span class="rep-dgr">DANGER</span>' : ''}</td>
        <td><strong>${esc(r.address)}</strong><br>${esc(r.detail || '')}</td>
        <td>${fShort(r.date)}${isLate(r) ? '<span class="rep-late">RETARD</span>' : ''}</td>
        <td>${esc(STATUS[r.status].label)}</td>
        <td>${esc((PRIO[r.prio] || PRIO.nq).label)}</td>
        <td>${r.done ? days(r.date, r.done) + ' j' : '—'}</td>
        <td>${esc(r.agent || '—')}</td>
      </tr>`).join('')}</tbody>
    </table>

    <p class="rep-foot">
      Document généré automatiquement depuis le portail de signalement citoyen.
      Données à caractère personnel traitées conformément au RGPD — conservation 24 mois.
      Contact délégué à la protection des données\u00a0: ${esc(SITE.dpo)}
    </p>`;

  $('#report').hidden = false;
  announce(`Rapport prêt (${plur(list.length,'signalement','signalements')}), ouverture de l'impression`);
  setTimeout(() => {
    window.print();
    setTimeout(() => { $('#report').hidden = true; }, 400);
  }, 120);
}

/* ───────────────────── Démarrage ───────────────────── */
/* Le rendu des données ne dépend pas de la cartographie :
   l'interface reste exploitable même si le CDN est injoignable. */
initJournals();
renderHome();
renderAgent();
gotoView('board');

/* ───── Réinitialisation de la démonstration ─────
   Avant une présentation, repartir d'un état connu : aucun test
   antérieur ne doit transparaître devant l'interlocuteur. */
$('#demoReset').addEventListener('click', () => {
  if (!confirm('Effacer toutes les modifications et recharger le jeu de démonstration d\'origine\u00a0?')) return;
  pending.forEach(({ t }) => clearTimeout(t));
  try { localStorage.removeItem(KEY); } catch(_) {}
  location.reload();
});
