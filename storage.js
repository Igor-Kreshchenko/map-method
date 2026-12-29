const STORAGE_KEY = "territory-map-tracker";
const CURRENT_VERSION = 1;
const THEMES = new Set(["dark", "light"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isTimestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function validateCell(cell, shape) {
  const hasCoordinates =
    shape === "hex"
      ? Number.isFinite(cell?.q) && Number.isFinite(cell?.r)
      : Number.isFinite(cell?.x) && Number.isFinite(cell?.y);
  return (
    isRecord(cell) &&
    (typeof cell.id === "number" || typeof cell.id === "string") &&
    hasCoordinates &&
    (cell.geometry === undefined || cell.geometry === shape) &&
    typeof cell.painted === "boolean" &&
    (cell.paintedAt === null || isTimestamp(cell.paintedAt)) &&
    (cell.milestone === undefined || typeof cell.milestone === "boolean")
  );
}

function validateMap(map) {
  return (
    isRecord(map) &&
    typeof map.id === "string" &&
    typeof map.title === "string" &&
    typeof map.cellNote === "string" &&
    (map.mode === "island" || map.mode === "grid") &&
    (map.shape === "hex" || map.shape === "square") &&
    typeof map.color === "string" &&
    /^#[\da-f]{6}$/i.test(map.color) &&
    typeof map.seed === "number" &&
    Number.isFinite(map.seed) &&
    isTimestamp(map.createdAt) &&
    isTimestamp(map.updatedAt) &&
    Array.isArray(map.cells) &&
    map.cells.length >= 9 &&
    map.cells.length <= 1000 &&
    map.cells.every((cell) => validateCell(cell, map.shape))
  );
}

function validateState(state) {
  if (
    !isRecord(state) ||
    state.version !== CURRENT_VERSION ||
    !THEMES.has(state.theme) ||
    !Array.isArray(state.maps) ||
    !state.maps.every(validateMap)
  ) {
    throw new Error("This file does not match the supported Territory Map Tracker schema (version 1).");
  }
  return state;
}

function storageError(action, error) {
  const message =
    error?.name === "QuotaExceededError"
      ? "There is not enough space in the browser's local storage."
      : `Could not ${action}: ${error?.message || "unknown error"}`;
  return new Error(message, { cause: error });
}

export function createEmptyState(theme = "dark") {
  return { version: CURRENT_VERSION, theme: THEMES.has(theme) ? theme : "dark", maps: [] };
}

export function loadState(defaultTheme = "dark") {
  let serialized;
  try {
    serialized = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    throw storageError("read data", error);
  }

  if (serialized === null) return createEmptyState(defaultTheme);

  try {
    return validateState(JSON.parse(serialized));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("App data is corrupted. Export a backup or clear this site's data.", { cause: error });
    }
    throw error;
  }
}

export function saveState(state) {
  try {
    const validated = validateState(state);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(validated));
    return validated;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("This file does not match")) throw error;
    throw storageError("save data", error);
  }
}

export function exportState(state) {
  return JSON.stringify(validateState(state), null, 2);
}

export function importState(serialized, currentState) {
  let imported;
  try {
    imported = validateState(JSON.parse(serialized));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("Import failed: the file contains invalid JSON.", { cause: error });
    }
    throw error;
  }

  const existingIds = new Set(currentState.maps.map((map) => map.id));
  const addedMaps = imported.maps.filter((map) => !existingIds.has(map.id));
  const nextState = {
    version: CURRENT_VERSION,
    theme: imported.theme,
    maps: [...currentState.maps, ...addedMaps],
  };
  return { state: saveState(nextState), added: addedMaps.length, skipped: imported.maps.length - addedMaps.length };
}