# Finger Skate

Mini jeu de tricks de skate **PWA** en **three.js**, vu du dessus. Une grande planche
reste au centre de l'écran, le sol défile dessous ; on pose deux doigts directement
sur la planche (pied avant / pied arrière) et on enchaîne les tricks.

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
| Pieds | 2 doigts sur la planche (nose blanc en haut = pied avant) |
| Pousser | lever le doigt arrière et glisser un doigt vers le bas sur le côté de la planche |
| Ollie | lever le doigt arrière puis, très vite, le doigt avant |
| Nollie | lever le doigt avant puis le doigt arrière |
| Kickflip / Heelflip | en levant le doigt avant, le faire glisser vers la gauche / droite |
| Pop shove-it (360 si fort) | en levant le doigt arrière, le faire glisser sur le côté |
| Varial, 360 flip, hardflip… | combiner les deux |
| Late flip | refaire le geste en l'air |
| 180 / 360 | en l'air, reposer les doigts et les faire pivoter |

Il faut **reposer les deux doigts avant d'atterrir** (un seul = réception « sketchy », aucun = chute),
et le flip doit être terminé.

Clavier (test sur ordinateur) : ← → rotation en l'air · ↑ pousser · Espace ollie · Q kickflip · E heelflip · W shove-it · R 360 flip.

## Score

Chaque trick s'ajoute au combo ; le combo est encaissé (somme × nombre de tricks) peu après une
réception propre, et perdu en cas de chute. Le record est gardé dans le navigateur.

## Structure

```
index.html            page + HUD + zone tactile calée sur la planche
css/style.css
js/main.js            rendu (caméra orthographique), sol qui défile, boucle
js/board.js           la planche : vitesse, saut, tricks, réception, chute
js/input.js           gestes tactiles (pieds, poussée, flicks) + clavier
js/tricks.js          détermination des tricks
js/score.js           combos et affichage
sw.js, manifest.webmanifest, icons/   PWA
vendor/three.module.js, three.core.js three.js r187 (MIT) embarqué pour le hors ligne
```

