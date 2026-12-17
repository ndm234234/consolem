// QR-код своими силами: ключ не уходит из консоли, новой библиотеки нет. Байтовый режим, уровень коррекции M,
// версии 1–20 (до 666 байт): код крупнее телефон с экрана уже не разберёт. Устройство — ISO/IEC 18004

/** Байт коррекции в одном блоке и число блоков, уровень M, версии 1–20 */
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const bit = (value: number, i: number) => ((value >>> i) & 1) === 1;

/** Сколько байт, данных и коррекции, помещается в код этой версии. */
function capacity(version: number): number {
  const aligned = version < 2 ? 0 : Math.floor(version / 7) + 2;
  const marks = aligned ? (25 * aligned - 10) * aligned - 55 : 0;
  return Math.floor(((16 * version + 128) * version + 64 - marks - (version < 7 ? 0 : 36)) / 8);
}

/** Произведение в поле GF(256) по многочлену 0x11D */
function times(a: number, b: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) z = (z << 1) ^ ((z >>> 7) * 0x11d) ^ (bit(b, i) ? a : 0);
  return z;
}
/** Байты коррекции Рида — Соломона. */
export function correction(data: readonly number[], count: number): number[] {
  let divisor = [...Array<number>(count - 1).fill(0), 1];
  let root = 1;
  for (let i = 0; i < count; i++) {
    divisor = divisor.map((x, j) => times(x, root) ^ (divisor[j + 1] ?? 0));
    root = times(root, 2);
  }
  let rest = Array<number>(count).fill(0);
  for (const byte of data) {
    const factor = byte ^ (rest[0] ?? 0);
    rest = divisor.map((x, j) => times(x, factor) ^ (rest[j + 1] ?? 0));
  }
  return rest;
}

/** Байты кода: текст, заполнение и коррекция, блоки вперемежку. */
function codewords(text: Uint8Array, version: number): number[] {
  const ecc = ECC[version - 1] ?? 0;
  const count = BLOCKS[version - 1] ?? 1;
  const total = capacity(version);
  const room = total - ecc * count;
  const bits: boolean[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push(bit(value, i));
  };
  put(4, 4);
  put(text.length, version < 10 ? 8 : 16);
  for (const byte of text) put(byte, 8);
  put(0, Math.min(4, room * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < room * 8; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = range(room).map((i) => bits.slice(i * 8, i * 8 + 8).reduce((n, b) => n * 2 + Number(b), 0));

  // Первые блоки на байт короче остальных
  const short = count - (total % count);
  const length = Math.floor(total / count) - ecc;
  let at = 0;
  const blocks = range(count).map((i) => data.slice(at, (at += length + (i < short ? 0 : 1))));
  const tails = blocks.map((b) => correction(b, ecc));
  const mixed = (list: readonly number[][], size: number) =>
    range(size).flatMap((i) => list.flatMap((b) => b[i] ?? []));
  return [...mixed(blocks, length + 1), ...mixed(tails, ecc)];
}

/** Остаток кода БЧХ: коррекция служебных полей. */
const withCheck = (value: number, length: number, divisor: number) => {
  let rest = value;
  for (let i = 0; i < length; i++) rest = (rest << 1) ^ ((rest >>> (length - 1)) * divisor);
  return (value << length) | rest;
};

type Grid = boolean[][];
const empty = (size: number): Grid => range(size).map(() => Array<boolean>(size).fill(false));

/** Метки, разметка и служебные поля. used — занятые ими клетки. */
function frame(version: number) {
  const size = 17 + 4 * version;
  const dark = empty(size);
  const used = empty(size);
  const put = (x: number, y: number, on: boolean) => {
    const [row, taken] = [dark[y], used[y]];
    if (!row || !taken || x < 0 || x >= size) return;
    row[x] = on;
    taken[x] = true;
  };
  for (const i of range(size)) {
    put(6, i, i % 2 === 0);
    put(i, 6, i % 2 === 0);
  }
  const square = (cx: number, cy: number, radius: number, light: readonly number[]) => {
    for (let dy = -radius; dy <= radius; dy++)
      for (let dx = -radius; dx <= radius; dx++)
        put(cx + dx, cy + dy, !light.includes(Math.max(Math.abs(dx), Math.abs(dy))));
  };
  for (const [x, y] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ] as const)
    square(x, y, 4, [2, 4]);
  if (version > 1) {
    const n = Math.floor(version / 7) + 2;
    const step = Math.floor((version * 8 + n * 3 + 5) / (n * 4 - 4)) * 2;
    const places = [6, ...range(n - 1).map((i) => size - 7 - (n - 2 - i) * step)];
    const last = size - 7;
    for (const x of places)
      for (const y of places)
        if (!((x === 6 && (y === 6 || y === last)) || (x === last && y === 6))) square(x, y, 2, [1]);
  }
  if (version >= 7) {
    const info = withCheck(version, 12, 0x1f25);
    for (const i of range(18)) {
      const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)];
      put(a, b, bit(info, i));
      put(b, a, bit(info, i));
    }
  }
  /** Уровень M (00) и номер маски */
  const format = (mask: number) => {
    const info = withCheck(mask, 10, 0x537) ^ 0x5412;
    for (const i of range(15)) {
      const on = bit(info, i);
      if (i < 6) put(8, i, on);
      else if (i < 8) put(8, i + 1, on);
      else if (i === 8) put(7, 8, on);
      else put(14 - i, 8, on);
      if (i < 8) put(size - 1 - i, 8, on);
      else put(8, size - 15 + i, on);
    }
    put(8, size - 8, true);
  };
  format(0);
  return { size, dark, used, format };
}

/** Штраф маски: длинные полосы, квадраты 2×2, ложные метки, перевес одного цвета. */
function penalty(dark: Grid): number {
  const size = dark.length;
  const text = (line: readonly boolean[]) => line.map((on) => (on ? "1" : "0")).join("");
  const rows = dark.map(text);
  const columns = range(size).map((x) => text(dark.map((row) => row[x] ?? false)));
  let sum = 0;
  for (const line of [...rows, ...columns]) {
    for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) sum += run.length - 2;
    // За краем кода — светлое поле
    const wide = `0000${line}0000`;
    for (const i of range(size)) if (wide.startsWith("10111010000", i) || wide.startsWith("00001011101", i)) sum += 40;
  }
  for (const [y, row] of rows.entries()) {
    const next = rows[y + 1];
    if (next === undefined) break;
    for (let x = 0; x + 1 < size; x++) if (/^(0000|1111)$/.test(row.slice(x, x + 2) + next.slice(x, x + 2))) sum += 3;
  }
  const on = rows.join("").replaceAll("0", "").length;
  const steps = Math.ceil(Math.abs(on * 20 - size * size * 10) / (size * size)) - 1;
  return sum + Math.max(0, steps) * 10;
}

/** Клетки QR-кода строками, true — тёмная. null — текст не помещается. mask — своя маска вместо лучшей. */
export function qrCode(text: string, mask?: number): readonly (readonly boolean[])[] | null {
  const bytes = new TextEncoder().encode(text);
  const version = range(ECC.length)
    .map((i) => i + 1)
    .find((v) => {
      const room = capacity(v) - (ECC[v - 1] ?? 0) * (BLOCKS[v - 1] ?? 0);
      return (v < 10 ? 2 : 3) + bytes.length <= room;
    });
  if (version === undefined) return null;
  const { size, dark, used, format } = frame(version);
  const data = codewords(bytes, version);

  // Данные идут змейкой снизу вверх, столбцами по две клетки; столбец разметки пропускается
  let n = 0;
  for (let right = size - 1; right > 0; right -= right === 8 ? 3 : 2) {
    const up = (right > 6 ? size - 1 - right : size - 2 - right) % 4 === 0;
    for (const i of range(size)) {
      const y = up ? size - 1 - i : i;
      for (const x of [right, right - 1]) {
        const row = dark[y];
        if (!row || used[y]?.[x]) continue;
        row[x] = bit(data[n >>> 3] ?? 0, 7 - (n % 8));
        n++;
      }
    }
  }
  const masked = (number: number) => {
    format(number);
    const test = MASKS[number];
    return dark.map((row, y) => row.map((on, x) => (used[y]?.[x] ? on : on !== test?.(x, y))));
  };
  if (mask !== undefined) return masked(mask);
  const all = MASKS.map((_, i) => masked(i));
  const price = all.map(penalty);
  return all[price.indexOf(Math.min(...price))] ?? null;
}
