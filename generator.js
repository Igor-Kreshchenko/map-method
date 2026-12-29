const MIN_CELLS = 9;
const MAX_CELLS = 1000;
const MAX_SEED = 0xffffffff;

const DIRECTIONS = {
  square: [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ],
  hex: [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ],
};

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function coordinateKey(x, y) {
  return `${x},${y}`;
}

function createCell(id, x, y, shape) {
  const coordinates = shape === "hex" ? { q: x, r: y } : { x, y };
  return {
    id,
    ...coordinates,
    geometry: shape,
    painted: false,
    paintedAt: null,
  };
}

function generateGrid(count, seed, shape) {
  const columns = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / columns);
  const transpose = createRandom(seed)() >= 0.5 && columns !== rows;

  return Array.from({ length: count }, (_, id) => {
    const column = id % columns;
    const row = Math.floor(id / columns);
    let x = transpose ? row : column;
    let y = transpose ? column : row;

    if (shape === "hex") {
      x -= Math.floor(y / 2);
    }

    return createCell(id, x, y, shape);
  });
}

function generateIsland(count, seed, shape) {
  const random = createRandom(seed);
  const directions = DIRECTIONS[shape];
  const occupied = [[0, 0]];
  const occupiedKeys = new Set([coordinateKey(0, 0)]);
  const frontier = [];
  const frontierIndexes = new Map();

  function addFrontier(x, y) {
    const key = coordinateKey(x, y);
    if (occupiedKeys.has(key) || frontierIndexes.has(key)) return;
    frontierIndexes.set(key, frontier.length);
    frontier.push([x, y]);
  }

  for (const [dx, dy] of directions) addFrontier(dx, dy);

  while (occupied.length < count) {
    const selectedIndex = Math.floor(random() * frontier.length);
    const [x, y] = frontier[selectedIndex];
    const selectedKey = coordinateKey(x, y);
    const last = frontier.pop();
    frontierIndexes.delete(selectedKey);
    if (selectedIndex < frontier.length) {
      frontier[selectedIndex] = last;
      frontierIndexes.set(coordinateKey(last[0], last[1]), selectedIndex);
    }
    occupiedKeys.add(selectedKey);
    occupied.push([x, y]);

    for (const [dx, dy] of directions) addFrontier(x + dx, y + dy);
  }

  return occupied.map(([x, y], id) => createCell(id, x, y, shape));
}

export function generateCells({ count, mode = "grid", seed = 0, shape = "square" } = {}) {
  if (!Number.isInteger(count) || count < MIN_CELLS || count > MAX_CELLS) {
    throw new RangeError(`Cell count must be an integer between ${MIN_CELLS} and ${MAX_CELLS}.`);
  }
  if (mode !== "grid" && mode !== "island") {
    throw new TypeError('Generation mode must be "grid" or "island".');
  }
  if (shape !== "square" && shape !== "hex") {
    throw new TypeError('Cell shape must be "square" or "hex".');
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) {
    throw new RangeError(`Seed must be an integer between 0 and ${MAX_SEED}.`);
  }

  return mode === "island"
    ? generateIsland(count, seed, shape)
    : generateGrid(count, seed, shape);
}