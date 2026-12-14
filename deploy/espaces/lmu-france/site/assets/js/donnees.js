/* LMU France : contenu du site.
   Les valeurs ci-dessous sont celles de départ. Le panel admin (admin/) les modifie ;
   pour la présentation, les modifications sont gardées dans ce navigateur (localStorage). */
window.LMUF = (() => {
  'use strict';
  const CLE = 'lmuf-donnees-v1';
  const CLE_CANDIDATURES = 'lmuf-candidatures-v1';

  const DEFAUT = {
    infos: {
      nom: 'LMU France',
      slogan: "L'endurance,|à la française.",
      intro: "Écurie d'endurance sur Le Mans Ultimate. Trois catégories, six voitures et un encadrement complet : préparation sérieuse, relais propres et une communauté qui roule ensemble chaque semaine.",
      annonce: 'Recrutement LMGT3 ouvert pour la saison 2027',
      discord: 'https://discord.gg/',
      twitch: 'https://twitch.tv/',
      youtube: 'https://youtube.com/',
      mail: 'contact@lmufrance.fr',
      fondation: 2024,
      recrutement: true
    },
    classes: [
      { id: 'hyp', nom: 'Hypercar', couleur: '#D8463C', voitures: '#7 · #8', texte: "Nos équipages de pointe. Gestion des pneus, trafic et stratégie carburant sur des relais de 50 minutes." },
      { id: 'lmp2', nom: 'LMP2', couleur: '#3C7FD8', voitures: '#22 · #23', texte: "La catégorie école de l'endurance : régularité, rythme constant et dépassements propres sur les GT." },
      { id: 'gt3', nom: 'LMGT3', couleur: '#3FA66B', voitures: '#85 · #86', texte: "Course au contact, gestion des freins et de l'usure. Là où beaucoup de nos pilotes ont fait leurs débuts." }
    ],
    pilotes: [
      { id: 'p1', nom: 'Hugo Ferrand', pseudo: 'h.ferrand', num: '7', classe: 'hyp', role: 'Capitaine', pays: 'FR', depuis: 2024, courses: 41, victoires: 9, podiums: 21, poles: 7, bio: "Fondateur de l'équipage #7. Spécialiste des relais de nuit et des départs lancés." },
      { id: 'p2', nom: 'Théo Marchal', pseudo: 'theomarchal', num: '7', classe: 'hyp', role: 'Titulaire', pays: 'FR', depuis: 2024, courses: 38, victoires: 7, podiums: 18, poles: 4, bio: "Le plus rapide sur un tour. Travaille les setups avec l'ingénieur de l'équipe." },
      { id: 'p3', nom: 'Lucas Vidal', pseudo: 'lvidal', num: '7', classe: 'hyp', role: 'Titulaire', pays: 'BE', depuis: 2025, courses: 22, victoires: 3, podiums: 10, poles: 1, bio: "Arrivé de LMP2 en 2025. Très constant sous la pluie." },
      { id: 'p4', nom: 'Maxime Roy', pseudo: 'maxroy', num: '8', classe: 'hyp', role: 'Titulaire', pays: 'FR', depuis: 2024, courses: 36, victoires: 5, podiums: 15, poles: 3, bio: "Pilote de relais long. Économise le carburant mieux que personne." },
      { id: 'p5', nom: 'Antoine Leclerc', pseudo: 'a.leclerc', num: '8', classe: 'hyp', role: 'Titulaire', pays: 'FR', depuis: 2024, courses: 33, victoires: 4, podiums: 12, poles: 2, bio: "Ancien karting. Fait les départs de l'équipage #8." },
      { id: 'p6', nom: 'Nathan Girard', pseudo: 'ngirard', num: '8', classe: 'hyp', role: 'Réserviste', pays: 'CH', depuis: 2025, courses: 14, victoires: 1, podiums: 5, poles: 0, bio: "Réserviste Hypercar, titulaire en LMP2 sur certaines manches." },
      { id: 'p7', nom: 'Julien Morel', pseudo: 'jmorel', num: '22', classe: 'lmp2', role: 'Capitaine', pays: 'FR', depuis: 2024, courses: 40, victoires: 8, podiums: 19, poles: 5, bio: "Capitaine LMP2 et coach des nouveaux pilotes." },
      { id: 'p8', nom: 'Romain Dubois', pseudo: 'rdubois', num: '22', classe: 'lmp2', role: 'Titulaire', pays: 'FR', depuis: 2024, courses: 31, victoires: 5, podiums: 13, poles: 3, bio: "Régulier au dixième. Spécialiste de Spa et de Fuji." },
      { id: 'p9', nom: 'Kevin Lambert', pseudo: 'klambert', num: '22', classe: 'lmp2', role: 'Titulaire', pays: 'FR', depuis: 2025, courses: 19, victoires: 2, podiums: 8, poles: 1, bio: "Arrivé par le recrutement 2025. A progressé de deux secondes au tour en un an." },
      { id: 'p10', nom: 'Bastien Caron', pseudo: 'bcaron', num: '23', classe: 'lmp2', role: 'Titulaire', pays: 'FR', depuis: 2024, courses: 28, victoires: 3, podiums: 11, poles: 2, bio: "Stratège en piste : c'est lui qui appelle les arrêts sous neutralisation." },
      { id: 'p11', nom: 'Simon Perrin', pseudo: 'sperrin', num: '23', classe: 'lmp2', role: 'Titulaire', pays: 'BE', depuis: 2025, courses: 17, victoires: 1, podiums: 6, poles: 0, bio: "Très à l'aise dans le trafic GT. Relais de fin de course." },
      { id: 'p12', nom: 'Alexis Fontaine', pseudo: 'afontaine', num: '23', classe: 'lmp2', role: 'Réserviste', pays: 'FR', depuis: 2026, courses: 6, victoires: 0, podiums: 2, poles: 0, bio: "Dernier arrivé en LMP2, déjà deux podiums." },
      { id: 'p13', nom: 'Clément Bernard', pseudo: 'cbernard', num: '85', classe: 'gt3', role: 'Capitaine', pays: 'FR', depuis: 2024, courses: 44, victoires: 6, podiums: 17, poles: 4, bio: "Le pilier GT de l'équipe. Toujours là au départ, quel que soit le format." },
      { id: 'p14', nom: 'Louis Mercier', pseudo: 'lmercier', num: '85', classe: 'gt3', role: 'Titulaire', pays: 'FR', depuis: 2024, courses: 30, victoires: 4, podiums: 12, poles: 2, bio: "Freinages tardifs, pneus préservés : le style idéal en GT3." },
      { id: 'p15', nom: 'Adrien Guérin', pseudo: 'aguerin', num: '85', classe: 'gt3', role: 'Titulaire', pays: 'FR', depuis: 2025, courses: 20, victoires: 2, podiums: 7, poles: 1, bio: "Pilote et monteur vidéo des résumés de course." },
      { id: 'p16', nom: 'Quentin Faure', pseudo: 'qfaure', num: '86', classe: 'gt3', role: 'Titulaire', pays: 'FR', depuis: 2025, courses: 18, victoires: 1, podiums: 5, poles: 1, bio: "Spécialiste des circuits urbains et des pistes techniques." },
      { id: 'p17', nom: 'Dylan Rousseau', pseudo: 'drousseau', num: '86', classe: 'gt3', role: 'Titulaire', pays: 'CH', depuis: 2025, courses: 16, victoires: 1, podiums: 4, poles: 0, bio: "Régulier sur les formats 6 heures. Fait les relais de nuit en GT." },
      { id: 'p18', nom: 'Mathis Blanc', pseudo: 'mblanc', num: '86', classe: 'gt3', role: 'Réserviste', pays: 'FR', depuis: 2026, courses: 5, victoires: 0, podiums: 1, poles: 0, bio: "Issu de la session de recrutement de printemps 2026." }
    ],
    staff: [
      { nom: 'Hugo Ferrand', role: "Fondateur & team principal", detail: "Direction de l'équipe et relations avec les ligues." },
      { nom: 'Claire Nouvel', role: 'Directrice sportive', detail: "Engagements, compositions d'équipages, briefings." },
      { nom: 'Paul Lemaire', role: 'Ingénieur setups', detail: 'Réglages par circuit, données de télémétrie.' },
      { nom: 'Bastien Caron', role: 'Stratégie', detail: "Plans d'arrêts, carburant, neutralisations." },
      { nom: 'Inès Marot', role: 'Communication', detail: 'Réseaux sociaux, visuels, annonces.' },
      { nom: 'Yanis Chabert', role: 'Diffusion & commentaires', detail: 'Lives Twitch des courses officielles.' },
      { nom: 'Julien Morel', role: 'Coach pilotes', detail: 'Sessions de travail et suivi des nouveaux.' },
      { nom: 'Sarah Benoît', role: 'Modération Discord', detail: 'Accueil des membres et organisation des entraînements.' }
    ],
    calendrier: [
      { id: 'c1', date: '2026-11-15T20:00', nom: '4 Heures de Portimão', circuit: 'Portimão', duree: 4, classes: ['hyp', 'lmp2', 'gt3'], live: true },
      { id: 'c2', date: '2026-11-29T20:00', nom: '6 Heures de Fuji', circuit: 'Fuji Speedway', duree: 6, classes: ['hyp', 'lmp2', 'gt3'], live: true },
      { id: 'c3', date: '2026-12-20T20:30', nom: '6 Heures de Spa-Francorchamps', circuit: 'Spa-Francorchamps', duree: 6, classes: ['hyp', 'lmp2', 'gt3'], live: true },
      { id: 'c4', date: '2027-01-10T20:00', nom: '1 000 Milles de Sebring', circuit: 'Sebring', duree: 8, classes: ['hyp', 'lmp2', 'gt3'], live: true },
      { id: 'c5', date: '2027-01-24T20:30', nom: 'Sprint GT de Monza', circuit: 'Monza', duree: 2, classes: ['gt3'], live: false },
      { id: 'c6', date: '2027-02-14T20:00', nom: '6 Heures de Bahreïn', circuit: 'Bahreïn', duree: 6, classes: ['hyp', 'lmp2'], live: true },
      { id: 'c7', date: '2027-03-13T14:00', nom: '24 Heures du Mans', circuit: 'Circuit de la Sarthe', duree: 24, classes: ['hyp', 'lmp2', 'gt3'], live: true }
    ],
    resultats: [
      { id: 'r1', date: '2026-11-29', course: '6 Heures de Fuji', classe: 'hyp', voiture: '#7', position: 1, note: 'Pole et victoire, 4 relais sans faute.' },
      { id: 'r2', date: '2026-11-29', course: '6 Heures de Fuji', classe: 'lmp2', voiture: '#22', position: 3, note: 'Remontée de la 9e place.' },
      { id: 'r3', date: '2026-11-29', course: '6 Heures de Fuji', classe: 'gt3', voiture: '#85', position: 2, note: '' },
      { id: 'r4', date: '2026-11-15', course: '4 Heures de Portimão', classe: 'hyp', voiture: '#8', position: 2, note: '' },
      { id: 'r5', date: '2026-11-15', course: '4 Heures de Portimão', classe: 'lmp2', voiture: '#23', position: 1, note: 'Premier succès de la #23.' },
      { id: 'r6', date: '2026-11-15', course: '4 Heures de Portimão', classe: 'gt3', voiture: '#86', position: 5, note: 'Pénalité au premier arrêt.' }
    ],
    saison: { annee: 2026, victoires: 14, podiums: 37, poles: 11, departs: 63 },
    actus: [
      { id: 'a1', date: '2026-12-02', tag: 'Course', titre: 'Doublé de podiums à Fuji', texte: "La #7 s'impose en Hypercar après une course parfaite, la #85 termine deuxième en LMGT3. Retour sur six heures sous tension." },
      { id: 'a2', date: '2026-11-20', tag: 'Équipe', titre: 'Saison 2027 : les équipages dévoilés', texte: "Six voitures, trois catégories. Les compositions pour la première partie de saison sont connues." },
      { id: 'a3', date: '2026-11-05', tag: 'Recrutement', titre: 'Nous cherchons deux pilotes LMGT3', texte: "Tu roules régulièrement, tu sais tenir un relais d'une heure et tu as envie de progresser en équipe ? Les candidatures sont ouvertes." }
    ],
    partenaires: ['Emplacement partenaire', 'Emplacement partenaire', 'Emplacement partenaire', 'Emplacement partenaire']
  };

  const copie = o => JSON.parse(JSON.stringify(o));
  const lire = (cle, defaut) => { try { const t = localStorage.getItem(cle); return t ? JSON.parse(t) : defaut; } catch { return defaut; } };
  const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); return true; } catch { return false; } };

  function charger() {
    const d = copie(DEFAUT);
    const perso = lire(CLE, null);
    if (perso && typeof perso === 'object') for (const k of Object.keys(d)) if (perso[k] !== undefined) d[k] = perso[k];
    return d;
  }

  return {
    DEFAUT,
    charger,
    sauver: d => ecrire(CLE, d),
    reinitialiser: () => { try { localStorage.removeItem(CLE); localStorage.removeItem(CLE_CANDIDATURES); } catch { } },
    candidatures: {
      lire: () => lire(CLE_CANDIDATURES, []),
      ajouter: c => { const l = lire(CLE_CANDIDATURES, []); l.unshift(c); return ecrire(CLE_CANDIDATURES, l.slice(0, 200)); },
      ecrire: l => ecrire(CLE_CANDIDATURES, l)
    },
    classe: (d, id) => d.classes.find(c => c.id === id) || { id, nom: id, couleur: '#8D9AB0' },
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  };
})();
