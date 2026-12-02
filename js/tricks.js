// Détermination du trick à partir du pied levé en premier et des "flicks" des doigts.
// Pied avant flické latéralement -> flip ; pied arrière flické latéralement -> shove-it.

const STRONG = 1700; // px/s : flick fort = rotation double / 360

export function resolveTrick(first, flicks, inAir = false) {
  const fr = flicks.front || { x: 0, y: 0 };
  const bk = flicks.back || { x: 0, y: 0 };
  const nollie = first === 'front';

  let flips = 0;
  let flipName = '';
  if (fr.x !== 0) {
    const strong = Math.abs(fr.x) > STRONG;
    flips = (fr.x < 0 ? 1 : -1) * (strong ? 2 : 1);
    flipName = fr.x < 0 ? 'kick' : 'heel';
  }
  let shove = 0;
  if (bk.x !== 0) {
    const strong = Math.abs(bk.x) > STRONG;
    shove = (bk.x < 0 ? 1 : -1) * (strong ? 2 : 1); // en demi-tours
  }

  let name;
  let points;
  if (flips === 0 && shove === 0) {
    name = 'Ollie'; points = 100;
  } else if (shove === 0) {
    const dbl = Math.abs(flips) === 2;
    name = (dbl ? 'Double ' : '') + (flipName === 'kick' ? 'Kickflip' : 'Heelflip');
    points = dbl ? 650 : 300;
  } else if (flips === 0) {
    const big = Math.abs(shove) === 2;
    name = (shove > 0 ? 'BS ' : 'FS ') + (big ? '360 Shove-it' : 'Pop Shove-it');
    points = big ? 450 : 250;
  } else {
    const big = Math.abs(shove) === 2;
    if (flipName === 'kick' && shove > 0) name = big ? '360 Flip' : 'Varial Kickflip';
    else if (flipName === 'heel' && shove < 0) name = big ? 'Laser Flip' : 'Varial Heelflip';
    else if (flipName === 'kick') name = 'Hardflip';
    else name = 'Inward Heelflip';
    if (Math.abs(flips) === 2) name = 'Double ' + name;
    points = (big ? 800 : 500) + (Math.abs(flips) === 2 ? 300 : 0);
  }

  if (inAir) {
    if (name === 'Ollie') return null; // pas de "ollie" en l'air
    name = 'Late ' + name;
    points = Math.round(points * 1.3);
  } else if (nollie) {
    name = name === 'Ollie' ? 'Nollie' : 'Nollie ' + name;
    points = Math.round(points * 1.2);
  }

  const amount = Math.abs(flips) + Math.abs(shove) * 0.5;
  return { name, points, flips, shove, dur: 0.32 + amount * 0.12, t: 0 };
}

export function spinName(deg, sign) {
  if (deg < 140) return null;
  const n = Math.round(deg / 180) * 180;
  return { name: (sign > 0 ? 'FS ' : 'BS ') + n, points: Math.round(n * 1.5) };
}
