const defaults = {
  pageSize: "a4",
  difficulty: "medium",
  perPage: 1,
  orientation: "portrait",
  pageMarginMm: 14,
  exportDpi: 300,
  seed: "",
  hideFooter: false,
};

const pageSizes = {
  a5: { label: "A5", widthMm: 148, heightMm: 210, printName: "A5" },
  a4: { label: "A4", widthMm: 210, heightMm: 297, printName: "A4" },
  letter: { label: "Letter", widthMm: 215.9, heightMm: 279.4, printName: "Letter" },
};

// Columns x rows of puzzles for each orientation, plus the orientation
// suggested when the puzzle count changes (the user can still override it).
const pageArrangements = {
  1: { suggested: "portrait", portrait: { columns: 1, rows: 1 }, landscape: { columns: 1, rows: 1 } },
  2: { suggested: "landscape", portrait: { columns: 1, rows: 2 }, landscape: { columns: 2, rows: 1 } },
  4: { suggested: "landscape", portrait: { columns: 2, rows: 2 }, landscape: { columns: 2, rows: 2 } },
  6: { suggested: "portrait", portrait: { columns: 2, rows: 3 }, landscape: { columns: 3, rows: 2 } },
};

const orientations = { portrait: "Portrait", landscape: "Landscape" };

const ink = "#1c1813";
const solutionInk = "#b42318";
const { difficultyProfiles, generatePuzzle } = window.Sudoku;

const form = document.querySelector("#controls");
const puzzleContainer = document.querySelector("#puzzleContainer");
const downloadButton = document.querySelector("#downloadPng");
const toggleSolutionButton = document.querySelector("#toggleSolution");
const printButton = document.querySelector("#printPuzzle");
const puzzleMeta = document.querySelector("#puzzleMeta");
const layoutHint = document.querySelector("#layoutHint");
const printStyle = document.querySelector("#printStyle");

let currentParams = null;
let currentDerived = null;
let currentPuzzles = [];
let currentShowSolution = false;
let currentCanvas = null;

function mmToPixels(mm, dpi) {
  return (mm / 25.4) * dpi;
}

function createBaseSeed(seed) {
  return seed || String(Math.floor(Math.random() * 1000000000));
}

function normalize(value, allowed, fallback) {
  return Object.prototype.hasOwnProperty.call(allowed, value) ? value : fallback;
}

function readParams() {
  return {
    ...defaults,
    pageSize: normalize(form.elements.pageSize.value, pageSizes, defaults.pageSize),
    difficulty: normalize(form.elements.difficulty.value, difficultyProfiles, defaults.difficulty),
    perPage: Number(normalize(form.elements.perPage.value, pageArrangements, String(defaults.perPage))),
    orientation: normalize(form.elements.orientation.value, orientations, defaults.orientation),
    seed: form.elements.seed.value.trim(),
    hideFooter: form.elements.hideFooter.checked,
  };
}

function applyConfigFromUrl() {
  const search = new URLSearchParams(window.location.search);
  for (const name of ["pageSize", "difficulty", "perPage", "orientation", "seed"]) {
    const value = search.get(name);
    if (value !== null && form.elements[name]) {
      form.elements[name].value = value;
    }
  }
  if (!form.elements.pageSize.value) form.elements.pageSize.value = defaults.pageSize;
  if (!form.elements.difficulty.value) form.elements.difficulty.value = defaults.difficulty;
  if (!form.elements.perPage.value) form.elements.perPage.value = String(defaults.perPage);
  if (!search.has("orientation")) {
    form.elements.orientation.value = pageArrangements[form.elements.perPage.value]?.suggested ?? defaults.orientation;
  }
  if (!form.elements.orientation.value) form.elements.orientation.value = defaults.orientation;
}

function buildConfigUrl(params) {
  const url = new URL(window.location.href);
  url.search = "";
  url.searchParams.set("pageSize", params.pageSize);
  url.searchParams.set("difficulty", params.difficulty);
  url.searchParams.set("perPage", String(params.perPage));
  url.searchParams.set("orientation", params.orientation);
  if (params.userProvidedSeed) {
    url.searchParams.set("seed", params.baseSeed);
  }
  return url.toString();
}

function deriveLayout(params) {
  const orientation = params.orientation;
  const arrangement = pageArrangements[params.perPage][orientation];
  const baseSize = pageSizes[params.pageSize];
  const page = orientation === "landscape"
    ? { ...baseSize, widthMm: baseSize.heightMm, heightMm: baseSize.widthMm }
    : baseSize;
  const dpi = params.exportDpi;
  const px = (mm) => mmToPixels(mm, dpi);

  const marginMm = params.pageMarginMm;
  const captionMm = params.perPage === 1 ? 9 : 7;
  const gapMm = params.perPage === 1 ? 0 : 12;
  const availableWidthMm = page.widthMm - marginMm * 2;
  const availableHeightMm = page.heightMm - marginMm * 2;
  const slotWidthMm = (availableWidthMm - gapMm * (arrangement.columns - 1)) / arrangement.columns;
  const slotHeightMm = (availableHeightMm - gapMm * (arrangement.rows - 1)) / arrangement.rows;
  const gridMm = Math.min(slotWidthMm, slotHeightMm - captionMm, 165);

  const blockWidthMm = gridMm * arrangement.columns + gapMm * (arrangement.columns - 1);
  const blockHeightMm = (gridMm + captionMm) * arrangement.rows + gapMm * (arrangement.rows - 1);
  const originXMm = (page.widthMm - blockWidthMm) / 2;
  const originYMm = (page.heightMm - blockHeightMm) / 2;

  const slots = [];
  for (let row = 0; row < arrangement.rows; row += 1) {
    for (let column = 0; column < arrangement.columns; column += 1) {
      const xMm = originXMm + column * (gridMm + gapMm);
      const yMm = originYMm + row * (gridMm + captionMm + gapMm);
      slots.push({ captionY: px(yMm), x: px(xMm), y: px(yMm + captionMm) });
    }
  }

  return {
    label: page.label,
    targetDetails: orientations[orientation].toLowerCase() + ", " + page.widthMm + " × " + page.heightMm + " mm",
    printName: page.printName,
    orientation,
    pageWidthMm: page.widthMm,
    pageHeightMm: page.heightMm,
    canvasWidth: Math.round(px(page.widthMm)),
    canvasHeight: Math.round(px(page.heightMm)),
    gridSize: px(gridMm),
    gridMm,
    captionHeight: px(captionMm),
    thinStroke: Math.max(px(0.3), 1),
    thickStroke: Math.max(px(gridMm > 90 ? 1 : 0.8), 2),
    footerHeight: px(Math.min(marginMm, originYMm)),
    slots,
    sheetStyle: "width: min(100%, " + page.widthMm + "mm); aspect-ratio: " + page.widthMm + " / " + page.heightMm + ";",
  };
}

function drawGrid(context, slot, derived, entry, index, options) {
  const { x, y } = slot;
  const size = derived.gridSize;
  const cell = size / 9;

  // Caption above the grid.
  const captionSize = Math.round(derived.captionHeight * 0.5);
  context.save();
  context.fillStyle = "rgba(28, 24, 19, 0.62)";
  context.textBaseline = "alphabetic";
  const captionBaseline = y - derived.captionHeight * 0.32;
  context.font = "700 " + captionSize + 'px "Alegreya", Georgia, serif';
  context.textAlign = "left";
  context.fillText("No. " + (index + 1), x, captionBaseline);
  context.font = "500 " + Math.round(captionSize * 0.82) + 'px "Work Sans", "Helvetica Neue", sans-serif';
  context.textAlign = "right";
  context.fillText(difficultyProfiles[entry.difficulty].label + " · " + entry.clues + " clues", x + size, captionBaseline);
  context.restore();

  // Thin lines first, then thick box lines on top.
  context.save();
  context.strokeStyle = ink;
  context.lineCap = "square";
  context.lineWidth = derived.thinStroke;
  context.beginPath();
  for (let k = 1; k < 9; k += 1) {
    if (k % 3 === 0) continue;
    context.moveTo(x + k * cell, y);
    context.lineTo(x + k * cell, y + size);
    context.moveTo(x, y + k * cell);
    context.lineTo(x + size, y + k * cell);
  }
  context.stroke();

  context.lineWidth = derived.thickStroke;
  context.beginPath();
  for (let k = 0; k <= 9; k += 3) {
    context.moveTo(x + k * cell, y);
    context.lineTo(x + k * cell, y + size);
    context.moveTo(x, y + k * cell);
    context.lineTo(x + size, y + k * cell);
  }
  context.stroke();
  context.restore();

  // Digits.
  context.save();
  context.textAlign = "center";
  context.textBaseline = "middle";
  const fontSize = Math.round(cell * 0.6);
  for (let i = 0; i < 81; i += 1) {
    const given = entry.puzzle[i];
    if (!given && !options.showSolution) continue;
    const cx = x + (i % 9 + 0.5) * cell;
    const cy = y + (Math.floor(i / 9) + 0.54) * cell;
    if (given) {
      context.fillStyle = ink;
      context.font = "500 " + fontSize + 'px "Work Sans", "Helvetica Neue", sans-serif';
      context.fillText(String(given), cx, cy);
    } else {
      context.fillStyle = solutionInk;
      context.font = "400 " + fontSize + 'px "Work Sans", "Helvetica Neue", sans-serif';
      context.fillText(String(entry.solution[i]), cx, cy);
    }
  }
  context.restore();
}

function renderPuzzleCanvas(puzzles, derived, options = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = derived.canvasWidth;
  canvas.height = derived.canvasHeight;

  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);

  puzzles.forEach((entry, index) => {
    drawGrid(context, derived.slots[index], derived, entry, index, options);
  });

  return canvas;
}

function decoratePuzzleCanvas(canvas, params, derived) {
  if (!params?.baseSeed || params.hideFooter || !derived.footerHeight) {
    return canvas;
  }

  const context = canvas.getContext("2d");
  const footerH = derived.footerHeight;
  const fontSize = Math.max(9, Math.round(footerH * 0.28));
  const pad = Math.round(footerH * 0.35);
  const baselineY = canvas.height - pad;

  context.save();
  context.fillStyle = "rgba(0, 0, 0, 0.3)";
  context.textBaseline = "bottom";
  context.font = fontSize + 'px "Georgia", "Times New Roman", serif';
  context.textAlign = "left";
  context.fillText("pen-and-paper sudoku studio", pad, baselineY);
  context.font = fontSize + 'px ui-monospace, "Courier New", monospace';
  context.textAlign = "right";
  context.fillText("seed: " + params.baseSeed, canvas.width - pad, baselineY);
  context.restore();
  return canvas;
}

function renderExportCanvas(showSolution = currentShowSolution) {
  if (!currentPuzzles.length || !currentDerived) {
    return null;
  }
  const canvas = renderPuzzleCanvas(currentPuzzles, currentDerived, { showSolution });
  return decoratePuzzleCanvas(canvas, currentParams, currentDerived);
}

function buildPuzzleSheet(canvas, derived) {
  const sheet = document.createElement("div");
  sheet.className = "puzzle-sheet page-sheet";
  sheet.style.cssText = derived.sheetStyle;
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.setAttribute("role", "img");
  canvas.setAttribute(
    "aria-label",
    currentPuzzles.length + " " + difficultyProfiles[currentParams.difficulty].label.toLowerCase() +
      " sudoku puzzle" + (currentPuzzles.length > 1 ? "s" : "") +
      (currentShowSolution ? " with solutions" : ""),
  );
  sheet.append(canvas);
  return sheet;
}

function refreshDisplay() {
  const canvas = renderExportCanvas();
  if (!canvas) {
    return;
  }
  puzzleContainer.innerHTML = "";
  puzzleContainer.append(buildPuzzleSheet(canvas, currentDerived));
  currentCanvas = canvas;
  toggleSolutionButton.textContent = currentShowSolution ? "Hide solution" : "Show solution";
}

function updateMeta(params, derived, puzzles) {
  const clues = puzzles.map((p) => p.clues);
  const low = Math.min(...clues);
  const high = Math.max(...clues);
  const profile = difficultyProfiles[params.difficulty];

  puzzleMeta.innerHTML = [
    ["Target", derived.label + " · " + derived.targetDetails],
    ["Puzzles", params.perPage + " per page"],
    ["Clues", low === high ? String(low) : low + "–" + high],
    ["Difficulty", profile.label],
  ]
    .map(([term, value]) => "<div><dt>" + term + "</dt><dd>" + value + "</dd></div>")
    .join("");

  const hints = {
    veryEasy: "Very easy puzzles have plenty of clues and every step is a cell with only one possible digit.",
    easy: "Easy puzzles can be finished by spotting cells with only one possible digit.",
    medium: "Medium puzzles need scanning rows, columns, and boxes for the one place a digit fits.",
    hard: "Hard puzzles need pencil marks: pairs, pointing, or X-wing. No guessing required.",
  };
  layoutHint.textContent =
    "Grids are sized to fill the printable area of " + derived.label + " (" +
    Math.round(derived.gridMm) + " mm each). " + hints[params.difficulty];
}

function updatePrintStyle(derived) {
  // Sizing of the printed sheet lives in style.css: it is fitted to whatever
  // printable area the browser provides, so browsers that ignore the margin
  // here (Safari) still print a single page.
  printStyle.textContent =
    "@media print { @page { size: " + derived.printName + " " + derived.orientation + "; margin: 0; } }";
}

function render(params) {
  const baseSeed = createBaseSeed(params.seed);
  const derived = deriveLayout(params);
  const puzzles = Array.from({ length: params.perPage }, (_, index) =>
    generatePuzzle(baseSeed + "::" + index, params.difficulty),
  );

  currentParams = { ...params, baseSeed, userProvidedSeed: Boolean(params.seed) };
  currentDerived = derived;
  currentPuzzles = puzzles;
  currentShowSolution = false;
  window.history.replaceState(null, "", buildConfigUrl(currentParams));

  refreshDisplay();
  updateMeta(params, derived, puzzles);
  updatePrintStyle(derived);
}

function downloadPng() {
  const canvas = renderExportCanvas();
  if (!canvas) {
    return;
  }

  canvas.toBlob((blob) => {
    if (!blob) {
      return;
    }
    const solutionLabel = currentShowSolution ? "-solution" : "";
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download =
      "sudoku-" + currentParams.difficulty + "-" + currentParams.perPage + "up-" +
      currentParams.pageSize + "-" + currentParams.orientation + "-" + currentParams.baseSeed + solutionLabel + ".png";
    anchor.click();
    URL.revokeObjectURL(url);
  }, "image/png");
}

form.elements.perPage.addEventListener("change", () => {
  form.elements.orientation.value = pageArrangements[form.elements.perPage.value].suggested;
});

for (const name of ["pageSize", "difficulty", "perPage", "orientation"]) {
  form.elements[name].addEventListener("change", () => render(readParams()));
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  render(readParams());
});

toggleSolutionButton.addEventListener("click", () => {
  if (!currentPuzzles.length) {
    return;
  }
  currentShowSolution = !currentShowSolution;
  refreshDisplay();
});

form.elements.hideFooter.addEventListener("change", () => {
  if (currentParams) {
    currentParams.hideFooter = form.elements.hideFooter.checked;
    refreshDisplay();
  }
});

downloadButton.addEventListener("click", downloadPng);
printButton.addEventListener("click", () => window.print());

applyConfigFromUrl();
render(readParams());

// Canvas text uses the web fonts; redraw once they are ready.
if (document.fonts?.load) {
  Promise.all([
    document.fonts.load('500 48px "Work Sans"'),
    document.fonts.load('700 48px "Alegreya"'),
    document.fonts.load('400 48px "Alegreya"'),
  ]).then(refreshDisplay, () => {});
}
