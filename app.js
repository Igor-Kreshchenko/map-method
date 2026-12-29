import { generateCells } from "./generator.js";
import { getRoute, navigate, subscribeToRoute } from "./router.js";
import { createMapThumbnail, mountMapRenderer } from "./renderer.js";
import { exportState, importState, loadState, saveState } from "./storage.js";

const app = document.querySelector("#app");
const notice = document.querySelector("#notice");
const createDialog = document.querySelector("#create-dialog");
const deleteDialog = document.querySelector("#delete-dialog");
const deleteTitle = document.querySelector("#delete-title");
const deleteDescription = document.querySelector("#delete-description");
const cancelDeleteButton = document.querySelector("#cancel-delete");
const confirmDeleteButton = document.querySelector("#confirm-delete");
const importFile = document.querySelector("#import-file");
const themeButton = document.querySelector("#theme-toggle");
const installButton = document.querySelector("#install-app");
const formatDate = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
let state;
let activeRenderer;
let deferredInstallPrompt;
let pendingDeleteMapId;
let deleteConfirmationStep = 0;

function showNotice(message, isError = false) {
  notice.textContent = message;
  notice.classList.toggle("error", isError);
  notice.hidden = false;
}

function reportError(error) {
  showNotice(error.message || "An unexpected error occurred.", true);
}

function persist(nextState) {
  state = saveState(nextState);
  render();
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function updateThemeButton() {
  const isDark = state.theme === "dark";
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = isDark
    ? '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"></path>'
    : '<path d="M20.2 15.4A8.5 8.5 0 0 1 8.6 3.8 8.5 8.5 0 1 0 20.2 15.4Z"></path>';
  const label = isDark ? "Switch to light theme" : "Switch to dark theme";
  themeButton.replaceChildren(icon);
  themeButton.setAttribute("aria-label", label);
  themeButton.title = label;
}

function openDeleteDialog(map) {
  pendingDeleteMapId = map.id;
  deleteConfirmationStep = 1;
  updateDeleteDialog(map);
  deleteDialog.showModal();
}

function updateDeleteDialog(map) {
  const finalStep = deleteConfirmationStep === 2;
  deleteTitle.textContent = finalStep
    ? "Permanently delete this map?"
    : `Delete "${map.title}"?`;
  deleteDescription.textContent = finalStep
    ? "This permanently removes the map and all of its progress from this browser."
    : "Continue to the final confirmation before deleting this map.";
  cancelDeleteButton.textContent = finalStep ? "Keep map" : "Cancel";
  confirmDeleteButton.textContent = finalStep ? "Delete map" : "Continue";
  confirmDeleteButton.className = finalStep ? "danger" : "primary";
}

function confirmDeleteMap() {
  const map = state.maps.find((item) => item.id === pendingDeleteMapId);
  if (!map) return showNotice("This map is no longer available.", true);
  if (deleteConfirmationStep === 1) {
    deleteConfirmationStep = 2;
    updateDeleteDialog(map);
    return;
  }

  deleteDialog.close();
  try {
    persist({ ...state, maps: state.maps.filter((item) => item.id !== map.id) });
    showNotice(`"${map.title}" was deleted.`);
  } catch (error) {
    reportError(error);
  }
}

function renderDashboard() {
  const heading = element("div", "", "page-heading");
  const title = element("div", "", "page-title-group");
  title.append(element("h2", "Your maps"));
  title.append(element("p", "Small steps, beautifully mapped.", "page-subtitle"));
  heading.append(title);
  app.append(heading);

  if (state.maps.length === 0) {
    const empty = element("div", "", "empty-state");
    empty.append(element("h2", "No maps yet"));
    empty.append(element("p", "Create a map to start tracking your progress."));
    const createButton = element("button", "Create your first map", "primary");
    createButton.type = "button";
    createButton.addEventListener("click", () => createDialog.showModal());
    empty.append(createButton);
    app.append(empty);
    return;
  }

  const grid = element("div", "", "map-grid");
  state.maps.forEach((map) => {
    const card = element("article", "", "map-card");
    const mapLink = element("a", "", "map-card-link");
    mapLink.href = `#/map/${encodeURIComponent(map.id)}`;
    const preview = element("div", "", "map-preview");
    preview.append(createMapThumbnail(map));
    const captured = map.cells.filter((cell) => cell.painted).length;
    const info = element("div", "", "map-card-info");
    info.append(element("h3", map.title));
    info.append(element("div", `${captured} of ${map.cells.length} cells · ${Math.round((captured / map.cells.length) * 100)}%`, "map-progress"));
    if (map.cellNote) info.append(element("div", map.cellNote, "map-meta"));
    info.append(element("div", `Updated ${formatDate.format(new Date(map.updatedAt))}`, "map-meta"));
    mapLink.append(preview, info);
    const deleteButton = element("button", "", "danger delete-map icon-button");
    deleteButton.type = "button";
    deleteButton.setAttribute("aria-label", `Delete ${map.title}`);
    deleteButton.title = "Delete map";
    const trashIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    trashIcon.setAttribute("viewBox", "0 0 24 24");
    trashIcon.setAttribute("aria-hidden", "true");
    trashIcon.innerHTML = '<path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"></path>';
    deleteButton.append(trashIcon);
    deleteButton.addEventListener("click", () => openDeleteDialog(map));
    card.append(mapLink, deleteButton);
    grid.append(card);
  });
  app.append(grid);
}

function renderMap(map) {
  const container = element("article", "", "map-detail");
  const heading = element("div", "", "detail-header");
  const title = element("h2", map.title);
  const back = element("a", "← All maps");
  back.href = "#/";
  heading.append(title, back);
  container.append(heading);
  if (map.cellNote) container.append(element("p", map.cellNote, "muted"));

  const canvas = element("div", "", "map-renderer");
  activeRenderer = mountMapRenderer(canvas, map, {
    onChange(nextMap) {
      state = saveState({
        ...state,
        maps: state.maps.map((item) => item.id === nextMap.id ? nextMap : item),
      });
    },
    onError: reportError,
  });
  container.append(canvas);
  app.append(container);
}

let lastHash;

function render() {
  if (lastHash !== location.hash) notice.hidden = true;
  lastHash = location.hash;
  activeRenderer?.destroy();
  activeRenderer = undefined;
  app.replaceChildren();
  document.documentElement.dataset.theme = state.theme;
  updateThemeButton();

  const route = getRoute();
  if (route.name === "dashboard") {
    renderDashboard();
    return;
  }
  if (route.name === "map") {
    const map = state.maps.find((item) => item.id === route.id);
    if (map) {
      renderMap(map);
      return;
    }
  }

  const missing = element("div", "", "empty-state");
  missing.append(element("h2", "Page not found"));
  const back = element("a", "Back to your maps");
  back.href = "#/";
  missing.append(back);
  app.append(missing);
}

function makeMap(formData) {
  const title = String(formData.get("title") || "").trim();
  const count = Number(formData.get("count"));
  const mode = "island";
  const shape = "hex";
  const seed = Math.floor(Math.random() * 0x100000000);
  if (!title || !Number.isInteger(count) || count < 9 || count > 1000) {
    throw new Error("Enter a map name and a cell count between 9 and 1000.");
  }

  const now = new Date().toISOString();
  return {
    id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    title,
    cellNote: String(formData.get("cellNote") || "").trim(),
    mode,
    shape,
    seed,
    color: String(formData.get("color") || "#4f8cff"),
    createdAt: now,
    updatedAt: now,
    cells: generateCells({ count, mode, seed, shape }),
  };
}

function downloadBackup() {
  const blob = new Blob([state ? exportState(state) : localStorage.getItem("territory-map-tracker") ?? ""], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `territory-map-tracker-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.querySelector("#create-map").addEventListener("click", () => createDialog.showModal());
document.querySelector("#cancel-create").addEventListener("click", () => createDialog.close());
cancelDeleteButton.addEventListener("click", () => deleteDialog.close());
confirmDeleteButton.addEventListener("click", confirmDeleteMap);
deleteDialog.addEventListener("close", () => {
  pendingDeleteMapId = undefined;
  deleteConfirmationStep = 0;
});
document.querySelector("#create-form").addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    const map = makeMap(new FormData(event.currentTarget));
    state = saveState({ ...state, maps: [...state.maps, map] });
    event.currentTarget.reset();
    createDialog.close();
    navigate(`/map/${encodeURIComponent(map.id)}`);
    showNotice("Map created.");
  } catch (error) {
    reportError(error);
  }
});

themeButton.addEventListener("click", () => {
  try {
    state = saveState({ ...state, theme: state.theme === "dark" ? "light" : "dark" });
    document.documentElement.dataset.theme = state.theme;
    updateThemeButton();
  } catch (error) {
    reportError(error);
  }
});

document.querySelector("#export-data").addEventListener("click", () => {
  try {
    downloadBackup();
    showNotice("Backup file is ready.");
  } catch (error) {
    reportError(error);
  }
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  installButton.hidden = false;
});

installButton.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  try {
    const prompt = deferredInstallPrompt;
    deferredInstallPrompt = undefined;
    installButton.hidden = true;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") showNotice("Territory Map Tracker was installed.");
  } catch (error) {
    reportError(error);
  }
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = undefined;
  installButton.hidden = true;
  showNotice("Territory Map Tracker was installed.");
});

importFile.addEventListener("change", async () => {
  const file = importFile.files?.[0];
  if (!file) return;
  try {
    const result = importState(await file.text(), state);
    state = result.state;
    render();
    showNotice(`Import complete: ${result.added} added, ${result.skipped} skipped because their IDs already exist.`);
  } catch (error) {
    reportError(error);
  } finally {
    importFile.value = "";
  }
});

try {
  const systemTheme = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  state = loadState(systemTheme);
  render();
  subscribeToRoute(render);
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register(new URL("./service-worker.js", import.meta.url), { scope: "./" })
      .catch(reportError);
  }
} catch (error) {
  reportError(error);
  for (const node of [themeButton, importFile, document.querySelector("#create-map")]) node.disabled = true;
  app.append(element("div", "Your data was not changed. Fix the stored data or export a backup, then reload the page.", "empty-state"));
}
