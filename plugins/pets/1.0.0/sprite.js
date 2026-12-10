import { h } from '/ui.js';
import { colors } from './options.js';

// Original 40 × 40 pixel artwork drawn from row spans, including two distinct frames per pose.
function frame(pet, mood, second) {
  const canvas = h('canvas', { width: 40, height: 40, 'aria-hidden': 'true' });
  const g = canvas.getContext('2d');
  const c = colors[pet.color] || colors.apricot,
    ink = '#493d38',
    pink = '#dd9a87';
  const rect = (x, y, w, ht, color) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, ht);
  };
  const rows = (y, spans, color) => spans.forEach(([x, w], dy) => rect(x, y + dy, w, 1, color));
  const tile = (x, y, matrix, palette) =>
    matrix.forEach((row, dy) =>
      [...row].forEach((ch, dx) => {
        if (palette[ch]) rect(x + dx, y + dy, 1, 1, palette[ch]);
      }),
    );
  const palette = { '#': ink, b: c.body, s: c.shadow, l: c.light, p: pink, w: '#fff2c9' };
  const lifted = second && mood !== 'nap' ? 1 : 0;
  g.translate(0, -lifted);
  // Tail sits behind the body.
  if (pet.species === 'fox' || pet.species === 'cat') {
    tile(
      25,
      20 - (second ? 1 : 0),
      [
        '       ###',
        '      #ll#',
        '     #lll#',
        '    #llbb#',
        '   #llbbb#',
        '  #bbbbb# ',
        ' #bbbbb#  ',
        '#bbbbb#   ',
        '#bbss#    ',
        ' ###      ',
      ],
      palette,
    );
  }
  rows(
    24,
    [
      [13, 13],
      [12, 15],
      [12, 15],
      [11, 17],
      [11, 17],
      [11, 17],
      [11, 17],
      [12, 16],
      [12, 15],
      [13, 14],
    ],
    ink,
  );
  rows(
    25,
    [
      [14, 11],
      [13, 13],
      [13, 13],
      [12, 15],
      [12, 15],
      [12, 15],
      [13, 14],
      [13, 13],
    ],
    c.body,
  );
  rect(16, 27, 7, 5, c.light);
  rect(12, 32, 5, 2, ink);
  rect(22, 32, 5, 2, ink);
  rect(13, 32, 4, 1, c.shadow);
  rect(22, 32, 4, 1, c.shadow);
  if (pet.species === 'rabbit') {
    tile(10, 1, [' ##  ', '#bb# ', '#lp# ', '#lp# ', ' #lp#', ' #lp#', '  #b#', '  ###'], palette);
    tile(22, 1, ['  ## ', ' #bb#', ' #pl#', ' #pl#', '#pl# ', '#pl# ', '#b#  ', '###  '], palette);
  } else if (pet.species === 'bear') {
    for (const x of [8, 23]) tile(x, 7, [' ### ', '#bbb#', '#bpb#', '#bbb#', ' ### '], palette);
  } else {
    const ears =
      pet.species === 'cat'
        ? ['#      ', '##     ', '#b#    ', '#bb#   ', '#lpb#  ', '#lppb# ', '#llbbb#']
        : ['##     ', '#b#    ', '#bb#   ', '#lpb#  ', '#lppb# ', '#llbbb#', ' #bbbb#'];
    tile(8, 5, ears, palette);
    tile(
      22,
      5,
      ears.map((row) => [...row].reverse().join('')),
      palette,
    );
  }
  rows(
    9,
    [
      [14, 10],
      [12, 14],
      [10, 18],
      [9, 20],
      [8, 22],
      [7, 24],
      [7, 24],
      [7, 24],
      [8, 22],
      [8, 22],
      [9, 20],
      [10, 18],
      [11, 16],
      [13, 12],
      [15, 8],
    ],
    ink,
  );
  rows(
    10,
    [
      [14, 10],
      [12, 14],
      [11, 16],
      [10, 18],
      [9, 20],
      [8, 22],
      [8, 22],
      [8, 22],
      [9, 20],
      [10, 18],
      [11, 16],
      [12, 14],
      [15, 8],
    ],
    c.body,
  );
  rows(
    17,
    [
      [9, 4],
      [10, 5],
      [11, 6],
      [12, 7],
      [14, 8],
      [16, 6],
    ],
    c.light,
  );
  rows(
    17,
    [
      [25, 4],
      [23, 5],
      [21, 6],
      [19, 7],
      [17, 7],
      [16, 6],
    ],
    c.light,
  );
  if (mood === 'nap' || (mood === 'idle' && second)) {
    rect(12, 16, 3, 1, ink);
    rect(23, 16, 3, 1, ink);
  } else {
    rect(13, 15, 2, 3, ink);
    rect(23, 15, 2, 3, ink);
    rect(13, 15, 1, 1, '#fff5d8');
    rect(23, 15, 1, 1, '#fff5d8');
  }
  rect(18, 18, 3, 1, ink);
  rect(19, 19, 1, 1, ink);
  rect(10, 18, 2, 1, pink);
  rect(26, 18, 2, 1, pink);
  if (pet.seed % 2) {
    rect(17, 12, 1, 2, c.shadow);
    rect(20, 11, 1, 2, c.shadow);
  }
  if (pet.style === 'patch') {
    rect(12, 23, 15, 2, '#526f57');
    rect(13, 25, 3, 4, '#77905b');
    rect(13, 26, 3, 1, '#edcf8d');
  }
  if (pet.style === 'dotted')
    for (const [x, y] of [
      [14, 26],
      [22, 27],
      [13, 29],
      [23, 30],
    ])
      rect(x, y, 2, 1, c.shadow);
  if (mood === 'wave') {
    tile(7, second ? 21 : 23, [' ## ', '#ll#', '#bb#', ' #bb', '  #b'], palette);
  } else {
    rect(12, 27, 2, 3, c.shadow);
    rect(25, 27, 2, 3, c.shadow);
  }
  return canvas;
}
export function actor(pet, mood = 'idle') {
  if (pet.imageUrl)
    return h(
      'span',
      { class: 'pet-actor illustrated mood-' + mood, role: 'img', 'aria-label': pet.name },
      h('img', { src: pet.imageUrl, alt: '' }),
    );
  return h(
    'span',
    { class: 'pet-actor mood-' + mood, role: 'img', 'aria-label': pet.name },
    frame(pet, mood, false),
    frame(pet, mood, true),
  );
}
