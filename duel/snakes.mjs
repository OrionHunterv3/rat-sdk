// Some snakes in Solana assembly. r1 points at what the snake sees; the answer goes in r0: 0 is left, 1 straight on, 2 right.
const ways = (score, start = "") => [1, 0, 2].map(t => `
  ldxb r2, [r1 + ${t}]        ; is that way free?
  jeq r2, 0, no${t}
${score(t)}
  jle r3, r4, no${t}
  mov64 r4, r3
  mov64 r0, ${t}
no${t}:`).join("").replace(/^/, `  mov64 r0, 1\n  mov64 r4, 0           ; the best score so far${start}`) + "\n  exit";
export const SNAKES = {
  Noodle: `  mov64 r0, 1           ; straight on, whatever happens\n  exit`,
  Shy: ways(t => `  mov64 r3, 1`),
  Glutton: ways(t => `  mov64 r3, 300\n  ldxb r5, [r1 + ${3 + t}]        ; steps to the cheese\n  sub64 r3, r5`),
  // Room around it first, then the cheese.
  Miser: ways(t => `  ldxb r3, [r1 + ${6 + t}]        ; how many ways out there are\n  lsh64 r3, 2\n  add64 r3, 300\n  ldxb r5, [r1 + ${3 + t}]        ; steps to the cheese\n  sub64 r3, r5`),
};
