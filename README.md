# Finger Skate

Mini jeu de skate **PWA** en **three.js**, vu du dessus. Le joueur pilote la planche
avec deux doigts posés sur une planche virtuelle (pied avant / pied arrière).

## Jouer en local

Aucune étape de build : il suffit de servir le dossier en HTTP.

```bash
python3 -m http.server 8000
# puis ouvrir http://localhost:8000 (ou http://<ip-du-pc>:8000 depuis le téléphone)
```

> Le service worker (mode hors ligne / installation) n'est actif qu'en `https` ou sur `localhost`.
> Pour l'installer sur un téléphone, héberger le dossier en HTTPS (GitHub Pages, Netlify…).

## Contrôles tactiles

| Action | Geste |
| --- | --- |
| Départ | en haut du half-pipe : une poussée suffit pour plonger dedans (⟲ pour y revenir) |
| Caméra | fixe (seule la planche tourne) ; bouton 🔍 : vue proche / moyenne / d'ensemble du park |
| Rouler | 2 doigts sur la planche en bas de l'écran (haut = pied avant, bas = pied arrière) |
| Tourner | faire pivoter l'axe des deux doigts, ou les décaler à gauche / droite |
| Pousser | lever le doigt arrière et glisser un doigt vers le bas **hors** de la planche |
| Pomper | dans une courbe, glisser vers le bas pendant la descente |
| Ollie | lever le doigt arrière puis, très vite, le doigt avant |
| Nollie | lever le doigt avant puis le doigt arrière |
| Kickflip / Heelflip | en levant le doigt avant, le faire glisser vers la gauche / droite |
| Pop shove-it (360 si fort) | en levant le doigt arrière, le faire glisser sur le côté |
| Varial, 360 flip, hardflip… | combiner les deux |
| Late flip | refaire le geste en l'air (ex. en sortie de half-pipe) |
| 180 / 360 | en l'air, faire pivoter les doigts |
| Grind / slide | retomber sur un rail, un ledge ou le coping, doigts posés ; garder l'équilibre en inclinant |
| Freiner | retirer les deux doigts |

Il faut **reposer les deux doigts avant d'atterrir** (un seul = réception « sketchy », aucun = chute),
et le flip doit être terminé.

Clavier (test sur ordinateur) : ← → tourner · ↑ pousser · Espace ollie · Q kickflip · E heelflip · W shove-it · R 360 flip · Z zoom.

## Score

Chaque trick s'ajoute au combo ; le combo est encaissé (somme × nombre de tricks) peu après une
réception propre, et perdu en cas de chute. Le record est gardé dans le navigateur.

## Structure

```
index.html            page + HUD + planche de contrôle
css/style.css
js/main.js            rendu, caméra, boucle
js/world.js           skatepark : champ de hauteur (physique) + maillages + rails
js/skater.js          physique (sol / air / grind / chute) et modèle du skateur
js/input.js           gestes tactiles (pieds, poussée, flicks) + clavier
js/tricks.js          détermination des tricks
js/score.js           combos et affichage
sw.js, manifest.webmanifest, icons/   PWA
vendor/three.module.js, three.core.js three.js r187 (MIT) embarqué pour le hors ligne
```

Pour ajouter des modules, voir `World.buildPark()` : `addQuarter`, `addBox`, `addLedge`, `addRail`.
