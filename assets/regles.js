// Les règles FLORE, en questions-réponses (page « Les règles FLORE » de l'espace exposant)
// Source : dossier d'inscription du 22/11/2026, mis à jour par les décisions 2027
// (pas de food truck, dégustation autorisée en Boutique, emplacement nu à 99 € HT, options payantes).
// confirmer : réponse pas encore confirmée par Ainterexpo (affichée comme « en cours de confirmation », hors quiz)
// v : 'oui', 'non', 'si' (oui, à condition) ou 'info' (question ouverte) ; esp : espaces concernés (absent = tous) ; guide : ancre du guide exposant
window.FLORE_REGLES = [
  { id: 'produits', titre: 'Vos produits', questions: [
    { q: 'Au Jardin des Saveurs, tout doit-il être sans gluten et sans lactose ?', v: 'oui', esp: ['jardin'], guide: 'construire-votre-offre',
      r: 'Tout ce qui se mange sur place est à la fois sans gluten et sans lactose, sans exception.' },
    { q: 'En Boutique, faut-il être sans gluten et sans lactose ?', v: 'si', esp: ['boutique'], guide: 'construire-votre-offre',
      r: 'L\'un des deux suffit : chaque produit est sans gluten, sans lactose, ou les deux. Un produit qui contient du gluten ou du lait reste emballé.' },
    { q: 'Le lait délactosé est-il accepté ?', v: 'si', guide: 'sans-lactose',
      r: 'Avec la mention « lait délactosé » affichée sur le stand. C\'est toujours du lait : déclarez l\'allergène Lait.' },
    { q: 'Dois-je donner mes recettes ?', v: 'non',
      r: 'Jamais. On vous demande la composition : les ingrédients avec leur marque, et les allergènes en MAJUSCULES. C\'est elle qui sert à l\'étiquette et à votre fiche sur le site.' },
    { q: 'Puis-je vendre un produit que je n\'ai pas déclaré ?', v: 'non',
      r: 'Seuls les produits et les marques déclarés dans Mes produits peuvent être vendus sur votre stand.' },
    { q: 'Faut-il une certification sans gluten ?', v: 'non', guide: 'sans-gluten',
      r: 'Elle n\'est pas obligatoire. On vous demande la photo des étiquettes de vos ingrédients à risque (farines, chocolat, levure, épices, sauces, avoine). Une analyse (moins de 20 ppm) ou une certification renforce votre dossier.' },
    { q: 'Je prépare dans un atelier qui travaille aussi le blé : c\'est possible ?', v: 'si', guide: 'contamination-croisee',
      r: 'Possible, mais sans analyse ni certification, vous ne pouvez pas présenter vos produits comme sans gluten.' },
    { q: 'Puis-je afficher le logo de l\'épi de blé barré ?', v: 'si',
      r: 'Seulement pour des produits certifiés AFDIAG. Sans certification, aucun épi barré sur votre stand.' },
    { q: 'Un format mini est-il obligatoire ?', v: 'oui', esp: ['jardin'], guide: 'bien-vendre',
      r: 'Au Jardin des Saveurs : un petit format à petit prix. Le public veut goûter plusieurs stands dans la journée : le format mini, c\'est ce qui le fait venir chez vous.' },
    { q: 'Un format mini est-il obligatoire ?', v: 'non', esp: ['boutique'], guide: 'bien-vendre',
      r: 'Pas en Boutique, mais il est conseillé : c\'est souvent lui qui déclenche le premier achat.' },
    { q: 'Puis-je vendre des boissons ?', v: 'non',
      r: 'Aucune vente de boissons sur les stands, avec ou sans alcool : les bars sont tenus par FLORE, et leurs recettes financent le festival.' }
  ] },
  { id: 'gouter', titre: 'Dégustation et froid', questions: [
    { q: 'Puis-je faire goûter mes produits en Boutique ?', v: 'si', esp: ['boutique'], guide: 'degustation',
      r: 'À trois conditions : vous servez à la pince, les produits à goûter sont sous une cloche ou un support fermé, et les produits frais restent en vitrine réfrigérée. Un produit déballé est sans gluten et sans lactose.' },
    { q: 'J\'ai des produits frais : que faut-il prévoir ?', v: 'info', guide: 'froid-et-hygiene',
      r: 'Votre frigo ou votre vitrine réfrigérée, avec un thermomètre visible. FLORE ne fournit ni chambre froide ni réfrigérateur.' },
    { q: 'Comment éviter la contamination croisée ?', v: 'info', guide: 'contamination-croisee',
      r: 'Du matériel dédié, une préparation au propre, chaque étiquette vérifiée. Au moindre doute sur un ingrédient ou une trace : prévenez-nous avant le festival, et dans le doute, vous ne servez pas.' },
    { q: 'Les allergènes doivent-ils être affichés ?', v: 'oui', guide: 'allergenes-et-affichage',
      r: 'Oui, c\'est la loi pour tout produit vendu sans emballage. Vous déclarez vos allergènes dans Mes produits, et FLORE en tire la feuille allergènes et la carte QR posées sur votre stand : vous n\'avez rien à imprimer.' }
  ] },
  { id: 'cuisson', titre: 'Cuisson et sécurité', questions: [
    { q: 'Puis-je cuire ou réchauffer en Boutique ?', v: 'non', esp: ['boutique'],
      r: 'Ni cuisson ni chauffe en Boutique : pas de plaque, de bouilloire ni de cafetière.' },
    { confirmer: true, q: 'Quels appareils de cuisson sont autorisés ?', v: 'info', esp: ['jardin'],
      r: 'L\'électrique : plancha avec hotte autonome, friteuse avec système d\'extinction et bac à huiles usagées, four électrique, plaque à induction.' },
    { confirmer: true, q: 'Le gaz est-il autorisé ?', v: 'si', esp: ['jardin'],
      r: 'Seulement avec l\'accord préalable de FLORE, au cas par cas. Parlez-en avant de vous engager.' },
    { q: 'Barbecue ou feu de bois ?', v: 'non', esp: ['jardin'],
      r: 'Interdits dans tout le festival.' },
    { confirmer: true, q: 'Un extincteur est-il obligatoire ?', v: 'oui', esp: ['jardin'],
      r: 'Dès que vous cuisez : poudre ABC 6 kg ou CO2 2 kg. Avec une friteuse, ajoutez un extincteur classe F ou une couverture anti-feu.' },
    { q: 'Que faire de mes huiles usagées ?', v: 'info', esp: ['jardin'],
      r: 'Vous les remportez. Tout déversement est interdit et refacturé.' },
    { confirmer: true, q: 'Ma décoration doit-elle être ignifugée ?', v: 'oui',
      r: 'C\'est la règle de sécurité incendie des halls recevant du public. Toiles, tissus, bâches, décors et mobilier que vous apportez : classés feu M1 ou équivalent, avec le certificat à présenter sur demande. Un élément non conforme est refusé le jour J.' },
    { q: 'Puis-je scotcher ou percer ?', v: 'non',
      r: 'Le hall et le mobilier sont loués à Ainterexpo : pâte à fixe ou suspension sans trace uniquement. Toute dégradation (sol, murs, mobilier, matériel loué) est facturée à l\'exposant responsable.' }
  ] },
  { id: 'jour-j', titre: 'Le jour J', questions: [
    { q: 'Quand puis-je m\'installer ?', v: 'info', guide: 'jour-j-et-apres',
      r: 'Le vendredi 16 avril de 14h à 18h, ou le samedi dès 7h. Tout est prêt à 9h : FLORE contrôle chaque stand entre 9h et 11h.' },
    { q: 'Puis-je partir avant la fermeture ?', v: 'non',
      r: 'Votre stand est ouvert de 11h à 22h. Aucun démontage ni retrait de marchandise avant 22h : des chariots dans les allées pleines de monde, c\'est dangereux, et le public venu le soir doit trouver tous les stands.' },
    { q: 'Quand puis-je démonter ?', v: 'info', guide: 'jour-j-et-apres',
      r: 'Le samedi soir, entre 22h et minuit, quand FLORE donne le feu vert : une fois le dernier visiteur sorti du hall. Pas de démontage le dimanche : tout doit être parti à minuit.' },
    { q: 'Et si je n\'ai plus de stock ?', v: 'info',
      r: 'Prévoyez large : le public arrive jusqu\'au soir. Si vous êtes en rupture, votre stand reste ouvert jusqu\'à 22h : présentez votre marque, donnez vos cartes, prenez des commandes. Un stand fermé en plein après-midi donne au public l\'impression que la fête est finie.' },
    { q: 'Puis-je entrer en véhicule dans le hall ?', v: 'non',
      r: 'Vous déchargez depuis le parking, au plus près de votre hall. Le plan du parking et des zones de déchargement et de rechargement est en préparation : il sera ici, dans votre espace, avant le festival. Vous déchargez en autonomie : apportez votre diable ou votre chariot, FLORE ne prête pas de matériel et ne fournit pas de porteurs. Des coordinateurs FLORE sont là pour vous orienter.' },
    { q: 'Puis-je me faire livrer des colis sur place ?', v: 'non',
      r: 'Aucune réception de colis avant le jour J : vous apportez tout vous-même, petit matériel compris.' },
    { q: 'Y a-t-il de la monnaie sur place ?', v: 'non',
      r: 'Prévoyez votre fond de caisse et votre terminal de carte bancaire.' },
    { q: 'Qui surveille mon stand ?', v: 'info',
      r: 'Vous : gardez toujours une personne sur votre stand, et votre caisse avec vous. FLORE n\'est pas responsable des vols, pertes ou casses.' },
    { q: 'Que faire de mes déchets et de mes liquides ?', v: 'info',
      r: 'Vous remportez tout : sacs, cartons, emballages, eaux de lavage, huiles, fonds de cuve. Rien ne reste dans le hall ni dans ses poubelles, et vous rendez votre stand propre, en parfait état. Un nettoyage ou une évacuation à faire derrière vous est facturé.' }
  ] },
  { id: 'respect', titre: 'Si une règle n\'est pas respectée', questions: [
    { q: 'Que se passe-t-il si mon dossier n\'est pas conforme ?', v: 'info',
      r: 'Si votre dossier ne respecte pas la charte FLORE au 31 mars (produits, documents), FLORE peut refuser votre stand : l\'emplacement vous est alors remboursé en totalité sous 30 jours.' },
    { q: 'Et le jour J ?', v: 'info',
      r: 'Lors du contrôle ou à tout moment en cas de doute, FLORE peut retirer un produit, refuser l\'ouverture du stand ou le fermer, sans remboursement.' },
    { q: 'Puis-je annuler ma participation ?', v: 'non',
      r: 'Le paiement vaut réservation ferme : l\'emplacement et les options ne sont pas remboursables, sauf annulation du festival.' }
  ] }
];
