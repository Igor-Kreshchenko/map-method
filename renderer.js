const SVG_NS = "http://www.w3.org/2000/svg";
const MIN_SCALE = 0.6;
const MAX_SCALE = 4.5;
const TAP_TOLERANCE = 6;
const TAP_DURATION = 400;
const LONG_PRESS_DELAY = 550;

function svgElement(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, String(value));
  }
  return element;
}

function createGeometry(cell, shape, size) {
  if (shape === "square") {
    const x = cell.x * size;
    const y = cell.y * size;
    return {
      vertices: [
        { x, y },
        { x: x + size, y },
        { x: x + size, y: y + size },
        { x, y: y + size },
      ],
    };
  }

  const center = {
    x: Math.sqrt(3) * (cell.q + cell.r / 2) * size,
    y: 1.5 * cell.r * size,
  };
  const vertices = Array.from({ length: 6 }, (_, index) => {
    const angle = (30 + index * 60) * Math.PI / 180;
    return {
      x: center.x + Math.cos(angle) * size,
      y: center.y + Math.sin(angle) * size,
    };
  });
  return { vertices };
}

function coordinateKey(point) {
  const normalize = (value) =>
    Math.abs(value) < 0.0005 ? 0 : Number(value.toFixed(3));
  return `${normalize(point.x)},${normalize(point.y)}`;
}

function createBoundaryPath(map, geometries, paintedOnly) {
  const edges = new Map();
  map.cells.forEach((cell, index) => {
    if (paintedOnly && !cell.painted) return;
    const vertices = geometries[index].vertices;
    vertices.forEach((start, vertexIndex) => {
      const end = vertices[(vertexIndex + 1) % vertices.length];
      const key = [coordinateKey(start), coordinateKey(end)].sort().join("|");
      if (edges.has(key)) edges.delete(key);
      else edges.set(key, { start, end });
    });
  });
  return Array.from(edges.values(), ({ start, end }) =>
    `M${start.x},${start.y}L${end.x},${end.y}`
  ).join("");
}

function createPaintedAreaPath(map, geometries) {
  return map.cells.flatMap((cell, index) => {
    if (!cell.painted) return [];
    const vertices = geometries[index].vertices;
    return [`M${vertices.map((point) => `${point.x},${point.y}`).join("L")}Z`];
  }).join("");
}

function createScene(map, size) {
  const shape = map.shape || map.cells[0]?.geometry || "square";
  const geometries = map.cells.map((cell) => createGeometry(cell, shape, size));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { vertices } of geometries) {
    for (const { x, y } of vertices) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  const margin = size * (shape === "hex" ? 0.5 : 0.1);
  minX -= margin;
  minY -= margin;
  maxX += margin;
  maxY += margin;
  return {
    shape,
    geometries,
    viewBox: `${minX} ${minY} ${maxX - minX} ${maxY - minY}`,
    coastline: createBoundaryPath(map, geometries, false),
    boundary: createBoundaryPath(map, geometries, true),
  };
}

function createCellShape(cell, geometry, shape, index, interactive) {
  const node = svgElement(shape === "hex" ? "polygon" : "rect");
  if (shape === "hex") {
    node.setAttribute(
      "points",
      geometry.vertices.map(({ x, y }) => `${x},${y}`).join(" "),
    );
  } else {
    node.setAttribute("x", geometry.vertices[0].x);
    node.setAttribute("y", geometry.vertices[0].y);
    node.setAttribute("width", geometry.vertices[1].x - geometry.vertices[0].x);
    node.setAttribute("height", geometry.vertices[2].y - geometry.vertices[1].y);
  }
  node.classList.add("territory-cell", cell.painted ? "painted" : "unpainted");
  if (interactive) {
    node.dataset.cellIndex = String(index);
    node.setAttribute("tabindex", "0");
    node.setAttribute("role", "button");
    node.setAttribute(
      "aria-label",
      `Cell ${index + 1}${cell.painted ? ", captured. " + describeCell(cell) : ""}`,
    );
  }
  return node;
}

function appendCells(group, map, scene, interactive) {
  map.cells.forEach((cell, index) => {
    if (cell.painted) return;
    group.append(createCellShape(cell, scene.geometries[index], scene.shape, index, interactive));
  });

  if (scene.coastline) {
    group.append(svgElement("path", {
      d: scene.coastline,
      class: "map-coastline",
    }));
  }

  const paintedArea = createPaintedAreaPath(map, scene.geometries);
  if (paintedArea) {
    group.append(svgElement("path", {
      d: paintedArea,
      fill: map.color,
      "fill-rule": "nonzero",
      class: "territory-fill",
      "pointer-events": "none",
    }));
  }

  if (interactive) {
    map.cells.forEach((cell, index) => {
      if (!cell.painted) return;
      const node = createCellShape(cell, scene.geometries[index], scene.shape, index, true);
      node.setAttribute("fill", "transparent");
      node.setAttribute("stroke", "none");
      node.setAttribute("pointer-events", "all");
      group.append(node);
    });
  }

  if (scene.boundary) {
    group.append(svgElement("path", {
      d: scene.boundary,
      class: "territory-boundary",
    }));
  }
}

export function createMapThumbnail(map) {
  const scene = createScene(map, map.shape === "hex" ? 7 : 12);
  const svg = svgElement("svg", {
    viewBox: scene.viewBox,
    role: "img",
    "aria-label": `Map preview: ${map.title}`,
    class: "map-preview-svg",
  });
  appendCells(svg, map, scene, false);
  return svg;
}

function describeCell(cell) {
  if (!cell.paintedAt) return "This cell has not been captured yet.";
  const timestamp = Date.parse(cell.paintedAt);
  const date = Number.isNaN(timestamp)
    ? cell.paintedAt
    : new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(timestamp);
  return `Captured: ${date}`;
}

function distance(first, second) {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

export function mountMapRenderer(container, initialMap, { onChange, onError = console.error } = {}) {
  if (!container || typeof onChange !== "function") {
    throw new TypeError("A map container and change handler are required.");
  }

  let map = initialMap;
  let scale = 1;
  let translateX = 0;
  let translateY = 0;
  let gesture = null;
  let tapAction = null;
  let viewBounds;
  const pointers = new Map();

  const stats = document.createElement("p");
  stats.className = "renderer-stats";
  stats.setAttribute("aria-live", "polite");

  const hint = document.createElement("p");
  hint.className = "renderer-hint";
  hint.textContent =
    "Click cells to mark them · Drag empty space to pan · Scroll to zoom";

  const viewport = document.createElement("div");
  viewport.className = "renderer-viewport";
  const svg = svgElement("svg", {
    class: "map-renderer-svg",
    role: "group",
    "aria-label": `Map: ${map.title}`,
    preserveAspectRatio: "xMidYMid meet",
  });
  const tooltip = document.createElement("div");
  tooltip.className = "renderer-tooltip";
  tooltip.setAttribute("role", "status");
  tooltip.hidden = true;
  viewport.append(svg, tooltip);
  container.replaceChildren(stats, hint, viewport);

  let transformGroup;
  let tooltipTimer;
  let tooltipPersistent = false;

  function updateStats() {
    const painted = map.cells.filter((cell) => cell.painted).length;
    const percent = map.cells.length
      ? Math.round((painted / map.cells.length) * 100)
      : 0;
    stats.textContent =
      `${painted} of ${map.cells.length} cells (${percent}%) · ` +
      `${map.cells.length - painted} remaining`;
  }

  function updateTransform() {
    if (transformGroup) {
      transformGroup.setAttribute(
        "transform",
        `translate(${translateX} ${translateY}) scale(${scale})`,
      );
    }
  }

  function clampTranslation() {
    if (!viewBounds) return;
    const minVisibleX = viewBounds.width * 0.18;
    const minVisibleY = viewBounds.height * 0.18;
    translateX = Math.min(
      viewBounds.maxX - minVisibleX - scale * viewBounds.minX,
      Math.max(viewBounds.minX + minVisibleX - scale * viewBounds.maxX, translateX),
    );
    translateY = Math.min(
      viewBounds.maxY - minVisibleY - scale * viewBounds.minY,
      Math.max(viewBounds.minY + minVisibleY - scale * viewBounds.maxY, translateY),
    );
  }

  function draw() {
    const scene = createScene(map, map.shape === "hex" ? 28 : 48);
    svg.setAttribute("viewBox", scene.viewBox);
    const [minX, minY, width, height] =
      scene.viewBox.split(/\s+/).map(Number);
    viewBounds = {
      minX,
      minY,
      maxX: minX + width,
      maxY: minY + height,
      width,
      height,
    };
    svg.setAttribute("aria-label", `Map: ${map.title}`);
    transformGroup = svgElement("g", { class: "map-transform" });
    appendCells(transformGroup, map, scene, true);
    svg.replaceChildren(transformGroup);
    updateTransform();
    updateStats();
  }

  function svgPoint(clientX, clientY) {
    const matrix = svg.getScreenCTM();
    if (matrix) {
      const point = svg.createSVGPoint();
      point.x = clientX;
      point.y = clientY;
      return point.matrixTransform(matrix.inverse());
    }
    const bounds = svg.getBoundingClientRect();
    const [x, y, width, height] =
      svg.getAttribute("viewBox").split(/\s+/).map(Number);
    return {
      x: x + ((clientX - bounds.left) / bounds.width) * width,
      y: y + ((clientY - bounds.top) / bounds.height) * height,
    };
  }

  function pointerCenter(points) {
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
    };
  }

  function beginGesture() {
    const points = Array.from(pointers.values(), (pointer) => pointer.point);
    if (points.length === 1) {
      gesture = {
        type: "pan",
        startPoint: points[0],
        startX: translateX,
        startY: translateY,
      };
    } else if (points.length >= 2) {
      const pair = points.slice(0, 2);
      const center = pointerCenter(pair);
      gesture = {
        type: "pinch",
        startDistance: Math.max(distance(pair[0], pair[1]), 1),
        startScale: scale,
        anchorX: (center.x - translateX) / scale,
        anchorY: (center.y - translateY) / scale,
      };
    }
  }

  function hideTooltip() {
    clearTimeout(tooltipTimer);
    tooltip.hidden = true;
    tooltipPersistent = false;
  }

  function showTooltip(index, clientX, clientY, persistent = false) {
    const cell = map.cells[index];
    if (!cell) return;
    clearTimeout(tooltipTimer);
    tooltip.textContent = describeCell(cell);
    tooltip.hidden = false;
    const bounds = viewport.getBoundingClientRect();
    tooltip.style.left =
      `${Math.max(8, Math.min(clientX - bounds.left + 12, bounds.width - 190))}px`;
    tooltip.style.top =
      `${Math.max(8, Math.min(clientY - bounds.top + 12, bounds.height - 48))}px`;
    tooltipPersistent = persistent;
    if (persistent) tooltipTimer = window.setTimeout(hideTooltip, 2200);
  }

  function cellIndexFromTarget(target) {
    const cell =
      target instanceof Element ? target.closest("[data-cell-index]") : null;
    return cell ? Number(cell.dataset.cellIndex) : -1;
  }

  function toggleCell(index) {
    const cell = map.cells[index];
    if (!cell) return;
    const nextCell = {
      ...cell,
      painted: !cell.painted,
      paintedAt: cell.painted ? null : new Date().toISOString(),
    };
    const nextMap = {
      ...map,
      updatedAt: new Date().toISOString(),
      cells: map.cells.map((item, cellIndex) =>
        cellIndex === index ? nextCell : item
      ),
    };
    try {
      onChange(nextMap);
      map = nextMap;
      hideTooltip();
      draw();
    } catch (error) {
      onError(error);
    }
  }

  function onPointerDown(event) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const index = cellIndexFromTarget(event.target);
    const point = svgPoint(event.clientX, event.clientY);
    event.preventDefault();
    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture can be unavailable if the browser canceled it.
    }
    pointers.set(event.pointerId, { point });

    if (pointers.size > 1) {
      if (tapAction) clearTimeout(tapAction.timer);
      tapAction = null;
      beginGesture();
      return;
    }
    if (index < 0) {
      beginGesture();
      return;
    }

    const start = { x: event.clientX, y: event.clientY };
    tapAction = {
      pointerId: event.pointerId,
      index,
      start,
      last: start,
      startedAt: performance.now(),
      moved: false,
      longPressed: false,
    };
    tapAction.timer = window.setTimeout(() => {
      tapAction.longPressed = true;
      showTooltip(index, tapAction.last.x, tapAction.last.y, true);
    }, LONG_PRESS_DELAY);
  }

  function onPointerMove(event) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    pointer.point = svgPoint(event.clientX, event.clientY);

    const points = Array.from(pointers.values(), (item) => item.point);
    if (gesture?.type === "pan" && points.length === 1) {
      translateX =
        gesture.startX + points[0].x - gesture.startPoint.x;
      translateY =
        gesture.startY + points[0].y - gesture.startPoint.y;
      clampTranslation();
      viewport.classList.add("is-panning");
    } else if (gesture?.type === "pinch" && points.length >= 2) {
      const pair = points.slice(0, 2);
      const center = pointerCenter(pair);
      scale = Math.min(
        MAX_SCALE,
        Math.max(
          MIN_SCALE,
          gesture.startScale *
            distance(pair[0], pair[1]) /
            gesture.startDistance,
        ),
      );
      translateX = center.x - gesture.anchorX * scale;
      translateY = center.y - gesture.anchorY * scale;
      clampTranslation();
    } else if (tapAction?.pointerId === event.pointerId) {
      tapAction.last = { x: event.clientX, y: event.clientY };
      if (distance(tapAction.start, tapAction.last) > TAP_TOLERANCE) {
        tapAction.moved = true;
        clearTimeout(tapAction.timer);
      }
    }
    updateTransform();
  }

  function onPointerUp(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (gesture) {
      viewport.classList.remove("is-panning");
      if (pointers.size > 0) beginGesture();
      else gesture = null;
      return;
    }

    const action = tapAction;
    if (!action || action.pointerId !== event.pointerId) return;
    clearTimeout(action.timer);
    tapAction = null;
    const end = { x: event.clientX, y: event.clientY };
    const movement = Math.max(
      distance(action.start, action.last),
      distance(action.start, end),
    );
    const duration = performance.now() - action.startedAt;
    if (
      !action.longPressed &&
      !action.moved &&
      movement <= TAP_TOLERANCE &&
      duration <= TAP_DURATION
    ) {
      toggleCell(action.index);
    }
  }

  function onPointerCancel(event) {
    pointers.delete(event.pointerId);
    if (tapAction?.pointerId === event.pointerId) {
      clearTimeout(tapAction.timer);
      tapAction = null;
    }
    if (gesture) {
      viewport.classList.remove("is-panning");
      if (pointers.size > 0) beginGesture();
      else gesture = null;
    }
  }

  function onWheel(event) {
    event.preventDefault();
    const point = svgPoint(event.clientX, event.clientY);
    const nextScale = Math.min(
      MAX_SCALE,
      Math.max(MIN_SCALE, scale * Math.exp(-event.deltaY * 0.001)),
    );
    const ratio = nextScale / scale;
    translateX = point.x - (point.x - translateX) * ratio;
    translateY = point.y - (point.y - translateY) * ratio;
    scale = nextScale;
    clampTranslation();
    updateTransform();
  }

  function onPointerOver(event) {
    if (event.pointerType !== "mouse") return;
    const index = cellIndexFromTarget(event.target);
    if (index >= 0) showTooltip(index, event.clientX, event.clientY);
  }

  function onPointerOut(event) {
    if (event.pointerType !== "mouse") return;
    const currentIndex = cellIndexFromTarget(event.target);
    const nextIndex = cellIndexFromTarget(event.relatedTarget);
    if (
      currentIndex >= 0 &&
      currentIndex !== nextIndex &&
      !tooltipPersistent
    ) {
      hideTooltip();
    }
  }

  function onFocusIn(event) {
    const index = cellIndexFromTarget(event.target);
    if (index < 0) return;
    const bounds = event.target.getBoundingClientRect();
    showTooltip(
      index,
      bounds.left + bounds.width / 2,
      bounds.top + bounds.height / 2,
      true,
    );
  }

  function onKeyDown(event) {
    if (event.key !== "Enter" && event.key !== " ") return;
    const index = cellIndexFromTarget(event.target);
    if (index < 0) return;
    event.preventDefault();
    toggleCell(index);
  }

  svg.addEventListener("pointerdown", onPointerDown);
  svg.addEventListener("pointermove", onPointerMove);
  svg.addEventListener("pointerup", onPointerUp);
  svg.addEventListener("pointercancel", onPointerCancel);
  svg.addEventListener("pointerover", onPointerOver);
  svg.addEventListener("pointerout", onPointerOut);
  svg.addEventListener("focusin", onFocusIn);
  svg.addEventListener("keydown", onKeyDown);
  viewport.addEventListener("wheel", onWheel, { passive: false });

  draw();

  return {
    destroy() {
      clearTimeout(tooltipTimer);
      if (tapAction) clearTimeout(tapAction.timer);
      pointers.clear();
      container.replaceChildren();
    },
  };
}
