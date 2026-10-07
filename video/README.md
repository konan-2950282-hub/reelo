# Reelo — modèles vidéo (Remotion)

Paquet isolé (hors workspace pnpm pour l'instant) : `pnpm install --ignore-workspace`.

| Commande | Effet |
|---|---|
| `pnpm studio` | Ouvre Remotion Studio pour voir et modifier les modèles dans le navigateur |
| `pnpm render pub out/pub.mp4` | Rend une vidéo complète |
| `pnpm still pub out/pub.png --frame=60` | Rend une image fixe |
| `pnpm test` / `pnpm typecheck` | Tests du plan de montage / types |

## Fonctionnement

Le serveur (Claude) écrit un **plan de montage** JSON validé par `montagePlanSchema` ([src/plan.ts](src/plan.ts)) :

- `template` : `pub`, `astuce`, `annonce`, `presentation` ou `temoignage` (choisit l'ambiance de couleurs)
- `brand` : couleurs (et logo pour Créateur / Pro), `watermark` : badge « Fait avec Reelo » (Mini)
- `voiceSrc` : une seule piste voix (voix clonée ou audio du client) pour toute la vidéo
- `captions` : minutage mot par mot → sous-titres animés
- `scenes` : `avatar` (clip HeyGen, **muet** : le serveur envoie au moteur d'avatar la tranche de voix correspondante), `title`, `bullets`, `product` (vraie photo du produit), `quote`, `cta`

La composition `sous-titres` prend la vidéo du client et y incruste les sous-titres (`subtitlesPlanSchema`).

Sans médias (pas d'URL), des emplacements provisoires s'affichent : pratique pour les aperçus.
