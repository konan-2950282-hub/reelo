# Reelo — Offres, crédits et coûts (validé le 2026-10-07)

PRD source : https://claude.ai/artifact/U1Dpa9UjuhPwvRbBcHfBBY

## Décisions produit

- Cible V1 : **grand public uniquement** (créateurs + particuliers). Pas d'offre entreprise pour l'instant.
- **Pas d'offre gratuite** : 3 offres payantes + recharge. Seule exception : un essai de 4 s du double avant le paiement (voir « Essai gratuit »).
- On code directement (pas de phase de validation manuelle avant le code).
- Base de données : **Neon** (pas Supabase). Fichiers : Cloudinary.
- Inscription : **e-mail** uniquement en V1 (téléphone plus tard).
- Montage / rendu vidéo : **Remotion**, pas HyperFrames. Claude écrit le plan de montage, Remotion l'exécute. Rendu sur **Vercel Sandbox** (`@remotion/vercel`, pas de compte AWS) ; passage à Remotion Lambda seulement si le volume l'exige.
- Avatar (validé après test le 2026-10-08) : **HeyGen Avatar IV** pour le double qui parle, **Nano Banana Pro → Kling Avatar v2 Pro** pour le produit en main. Moteurs interchangeables en une ligne (secours : OmniHuman 1.5).

## Règle des crédits

- **1 crédit = 1 vidéo avec le double.**
- Une offre = un paiement mensuel qui donne des crédits valables 30 jours.
- Mobile money = pas de prélèvement automatique : rappel avant échéance, le client repaie en un clic.
- Recharge : **2 000 FCFA le crédit**, ou **pack de 3 à 5 300 FCFA** (promo voulue pour pousser à recharger plus, décidée le 2026-10-07 en sachant qu'il revient moins cher que le Mini et n'expire pas). Les crédits rechargés n'expirent pas.
- Ordre de consommation : d'abord les crédits de l'offre (ceux qui expirent), puis les crédits rechargés.
- Points de recharge : fenêtre « plus de crédits » au moment de générer (recharger ou passer à l'offre supérieure), bouton sur le tableau de bord, onglet Crédits et offre.
- Marge recharge : ≈ 80 % (vidéo classique, 1 crédit) ; ≈ 72 % (vidéo produit, 2 crédits).

## Implémentation des crédits (étape 3, livrée)

- Tables : `Subscription` (offre + période de 30 j), `CreditBalance` (3 compteurs : offre, reportés, rechargés), `CreditTransaction` (historique, ajout seulement).
- Code : règles pures dans `frontend/src/lib/server/credits/rules.ts`, service dans `credits/service.ts` (transaction Serializable + verrou par utilisateur, attente 15 s, 4 essais en cas de conflit).
- Ordre de dépense : reportés → offre → rechargés. Remboursement idempotent vers le compteur d'origine.
- Sans offre active : les crédits rechargés restent utilisables avec les **règles du Mini**.
- Report Pro : seulement au renouvellement Pro → Pro pendant que l'offre est active, **12 max**, valables jusqu'à la fin de la nouvelle période. Un renouvellement anticipé Mini/Créateur fait perdre les crédits d'offre restants.
- Expirations appliquées à la lecture et avant chaque dépense (pas de tâche planifiée nécessaire).
- Routes : `GET /api/credits` ; `GET|POST /api/admin/users/[id]/credits` (ajout de crédits ou d'offre, raison obligatoire, journal d'audit).
- Vérification réelle : `frontend/scripts/verify-credits.ts` (10 dépenses simultanées → jamais de double dépense).

## Paiement (étape 4) : Chariow

- Prestataire : **Chariow** (page de paiement hébergée : Wave, Orange Money, MTN, Moov, carte), un seul compte plateforme. Bictorys abandonné (code du kit laissé inactif).
- Chariow débite le prix de **son** produit : 5 produits à créer, au prix exact (Mini 5 500, Créateur 10 000, Pro 18 000, Recharge 1 = 2 000, Recharge 3 = 5 300). Si un prix diffère, le paiement est refusé avant de partir chez Chariow.
- Commandes dans la table `Order` (provider `chariow`). Crédit uniquement après relecture de la vente chez Chariow (`GET /sales/{id}`) : par la page `/paiement/retour` (toutes les 3 s), le webhook et le cron `order-expiration` (5 min, relit aussi les échecs pendant 14 jours). Montant différent de plus de 5 % → statut `REVIEW`, rien n'est crédité.
- Doc complète : skill `.claude/skills/chariow-integration`.

## Grille

| | Mini | Créateur (mis en avant) | Pro |
|---|---|---|---|
| Prix / mois | 5 500 FCFA | 10 000 FCFA | 18 000 FCFA |
| Crédits (vidéos avec le double) | 3 | 6 | 12 |
| Prix d'une vidéo | 1 833 | 1 667 | 1 500 |
| Script écrit par l'IA | oui | oui | oui |
| Utiliser son propre audio | oui | oui | oui |
| Durée max d'une vidéo | 30 s | 60 s | 90 s |
| Modèles de vidéo | 2 (pub, annonce) | 5 | 5 |
| Sous-titres auto sur ses propres vidéos | non | 10 / mois | illimité (plafond caché 100 / mois) |
| Petit logo « Fait avec Reelo » | oui | non | non |
| Logo et couleurs du client | non | oui | oui |
| Corrections gratuites | 0 | 1 par vidéo | 1 par vidéo |
| Crédits non utilisés | perdus | perdus | reportés 1 mois |
| Génération prioritaire | non | non | oui |

Les 5 modèles : pub produit, astuce, annonce, présentation, témoignage.
L'avatar n'apparaît que sur ~10 s par vidéo (début + fin), le reste en textes et visuels animés.

## Deux types de vidéo

| | Vidéo classique | Vidéo produit |
|---|---|---|
| Usage | Le double parle seul | Le double tient son produit et le présente |
| Entrées | Texte (ou script IA) ou audio du client | Idem + photo du produit |
| Moteur | HeyGen Avatar IV (photo du client) | Nano Banana Pro (compose personne + produit en main) → Kling Avatar v2 Pro (fait parler l'image), tous deux via fal.ai |
| Coût estimé | ≈ 350 FCFA | ≈ 900 à 1 000 FCFA |
| Prix client | 1 crédit | 2 crédits |

- Voix : clonée (ElevenLabs) ou audio du client, dans les deux cas. Montage final : Remotion.
- La vraie photo du produit est aussi montrée en plan fixe (Remotion) : le logo/texte peut être déformé sur l'image générée.
- Test du 2026-10-08 (selfies du fondateur + un sac, voix de test) :
  - HeyGen : lèvres les plus justes, ≈ 75 à 95 s pour 11 s de vidéo, 0,0385 $/s confirmé. Mais avec des gestes demandés (`motion_prompt`), il invente des défauts (3e main, lettres sur un vêtement) → **HeyGen sans gestes de mains** : `expressiveness: high` + mouvements de tête et sourire seulement.
  - Kling : gestes naturels sans défaut vu, mais ≈ 6 min 20 pour 12 s et 0,115 $/s → garder **3 à 4 s de Kling** par vidéo produit, **découpées en morceaux générés en parallèle**, le reste en HeyGen + scènes Remotion.
  - Nano Banana Pro : sac reproduit fidèlement, ≈ 30 s, 0,15 $. L'image et le `motion_prompt` doivent être écrits ensemble (ne jamais demander un geste avec une main qui tient déjà le produit).
  - Le selfie doit être de face et bien éclairé : l'appli refuse une photo trop sombre.
- Code pensé pour changer de moteur sans tout recoder.
- Secours : OmniHuman 1.5 (via fal.ai).
- Traduction de la vidéo : hors V1.

## Essai gratuit (moment waouh avant le paiement)

Le client voit **son double parler avec sa vraie voix** avant de payer.

1. Selfie (consignes : de face, bien éclairé ; refus si trop sombre).
2. Case d'accord « J'accepte que Reelo crée mon double ».
3. Il enregistre une **phrase fixe** d'environ 4 s : « Salut ! C'est moi, version Reelo ! »
4. E-mail + code, juste avant de lancer la génération (aucun coût avant un e-mail vérifié).
5. Écran d'attente animé (≈ 1 min 30), puis la vidéo avec filigrane Reelo et le bouton « Fais ta vraie pub → » vers les offres.

- Moteur : **HeyGen Avatar IV** (la meilleure qualité, choix du fondateur), audio du client (pas de clonage).
- Coût : ≈ **90 FCFA par essai**. 2 000 essais ≈ 180 000 FCFA, soit ≈ 2 600 FCFA par client gagné à 3,5 % de conversion.
- Garde-fous : **1 essai par e-mail vérifié**, **plafond de 50 essais par jour** (≈ 4 500 FCFA / jour au maximum), filigrane.
- Le selfie et l'accord sont réutilisés comme double du client après paiement (modèle `Double`) : rien à refaire.
- Valeurs par défaut (plafond, phrase, place de l'e-mail) modifiables sans recoder.

## Fonctions audio / sous-titres

- **Ta vraie voix** : le client s'enregistre ; son audio remplace la voix clonée (pas de coût ElevenLabs).
- **Sous-titres auto** : le client envoie sa propre vidéo → transcription → sous-titres animés incrustés par Remotion. Pas d'avatar, coût quasi nul.

## Coûts (tarifs relevés le 2026-10-07, 1 $ ≈ 583 FCFA)

| Poste | Coût par vidéo de 30 s |
|---|---|
| HeyGen Avatar IV (0,0385 $/s, avatar sur 10 s) | ≈ 224 FCFA |
| ElevenLabs (Multilingual v2, ~450 caractères) | ≈ 21 FCFA |
| Claude (script) | ≈ 4 FCFA |
| Rendu Remotion (Vercel Sandbox, estimation non mesurée) | ≈ 10 à 20 FCFA |
| **Total** | **≈ 265 FCFA** |

- Coût réaliste retenu (corrections incluses) : **≈ 350 FCFA / vidéo**. Pire cas : ≈ 600 FCFA.
- Frais de paiement : à confirmer auprès de Chariow (estimation ≈ 2,5 à 4 %).
- Marge réaliste : ≈ 75 à 80 % sur chaque offre.
- Charges fixes de départ : ≈ 25 000 à 27 500 FCFA / mois (ElevenLabs Creator ≈ 12 800, Vercel Pro ≈ 11 700 ; Neon, Cloudinary, Remotion gratuits au départ — Remotion gratuit jusqu'à 3 personnes).

## Budget de lancement (≈ 1 000 000 FCFA, 3 mois)

| Poste | FCFA |
|---|---|
| Publicité TikTok / Facebook | 400 000 |
| Charges fixes × 3 mois | 82 500 |
| Avance de crédits API | 50 000 |
| Tests des modèles d'avatar | 10 000 |
| Nom de domaine | 10 000 |
| Relecture CGU par un juriste (estimation) | 150 000 |
| Réserve | ≈ 300 000 |

## À vérifier

- Frais réels Chariow par opérateur, et conditions d'ouverture du compte (KYC).
- Coût du dépôt de marque OAPI.
- Prix de transcription (sous-titres auto).
- Qualité des avatars sur d'autres visages africains (femmes, peaux et âges variés) et avec la vraie voix clonée : premier test fait le 2026-10-08 sur un seul visage.
- Temps et coût réels du rendu Vercel Sandbox, et gain du découpage Kling en parallèle.
- Clés HeyGen et fal.ai collées dans une conversation : à régénérer avant le lancement public.

## Hors V1

Offres entreprise / agence, génération en série, traduction, marque blanche, montage complet des vidéos du client (type CapCut), inscription par téléphone.
