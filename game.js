(function () {
  "use strict";

  const WIN_SCORE = 10000;
  const DICE_COUNT = 6;

  const state = {
    players: [],
    playerTypes: [],
    currentPlayerIndex: 0,
    totalScores: [],
    roundScore: 0,
    dice: [],
    selectedDice: new Set(),
    frozenDice: new Set(),
    hasRolled: false,
    canBank: false,
    gameOver: false,
    isRolling: false,
    isMacke: false,
    computerThinking: false,
    hasFrozen: false,
    turnEnding: false,
  };

  const $setup = document.getElementById("setup");
  const $game = document.getElementById("game");
  const $winner = document.getElementById("winner");
  const $playersSetup = document.getElementById("players-setup");
  const $addPlayer = document.getElementById("add-player");
  const $addComputer = document.getElementById("add-computer");
  const $startGame = document.getElementById("start-game");
  const $setupError = document.getElementById("setup-error");
  const $activePlayer = document.getElementById("active-player");
  const $playersList = document.getElementById("players-list");
  const $diceContainer = document.getElementById("dice-container");
  const $roundScore = document.getElementById("round-score");
  const $selectionScore = document.getElementById("selection-score");
  const $diceArea = document.getElementById("dice-area");
  const $tray = document.getElementById("tray");
  const $hero = document.getElementById("hero");
  const $winnerStage = document.getElementById("winner-stage");
  const $rules = document.getElementById("rules");
  const $message = document.getElementById("message");
  const $rollBtn = document.getElementById("roll-btn");
  const $bankBtn = document.getElementById("bank-btn");
  const $winnerName = document.getElementById("winner-name");
  const $winnerScore = document.getElementById("winner-score");
  const $newGame = document.getElementById("new-game");

  function rand(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  // Stil (skin.js) und Würfel-Engine (dice3d.js). Ohne WebGL2 bleibt eine
  // schlichte 2D-Ansicht der Würfel, das Spiel funktioniert weiter.
  const skin = window.MackeSkin || {};
  const stil = window.MackeStil || {};
  let engine = null;
  try {
    engine = window.Dice3D.create(skin, document.getElementById("gl"), document.getElementById("fx"));
  } catch (e) {
    console.error("3D-Würfel nicht verfügbar:", e);
  }
  if (!engine) document.body.classList.add("no-gl");

  const hook = (name, ...args) => {
    if (engine && skin[name]) return skin[name](engine, ...args);
  };
  const fmt = (n) => n.toLocaleString("de-DE");

  function showMessage(text, type = "info") {
    $message.textContent = text;
    $message.className = type;
  }

  function clearMessage() {
    $message.textContent = "";
    $message.className = "";
  }

  // Handy-Tastatur: Chrome schiebt ein verdecktes Eingabefeld selbst ins Bild, Firefox nicht.
  // Dann rückt hier die ganze Seite hoch, möglichst so weit, dass auch „Spiel starten“ zu sehen ist.
  let lift = 0;
  function setLift(px) {
    if (px === lift) return;
    lift = px;
    document.body.classList.toggle("lifted", px > 0);
    document.body.style.setProperty("--lift", `${-px}px`);
  }
  function liftForKeyboard() {
    const view = window.visualViewport;
    const input = document.activeElement;
    if (!view || view.scale > 1.01 || !input || !input.matches(".player-name")) return setLift(0);
    // Lage ohne die eigene Verschiebung
    const box = input.getBoundingClientRect();
    const top = box.top + lift;
    const bottom = box.bottom + lift;
    const viewBottom = view.offsetTop + view.height;
    if (bottom <= viewBottom) return setLift(0);
    const all = $startGame.getBoundingClientRect().bottom + lift + 14 - viewBottom;
    const most = top - 12 - view.offsetTop;
    setLift(Math.round(Math.max(bottom + 8 - viewBottom, Math.min(all, most))));
  }

  function switchScreen(name) {
    // Tastatur zu und Seite zurück nach oben: Das iPad lässt sie sonst verschoben stehen
    if (document.activeElement && document.activeElement.matches("input")) document.activeElement.blur();
    window.scrollTo(0, 0);
    setLift(0);
    [$setup, $game, $winner].forEach((s) => s.classList.remove("active"));
    if (name === "setup") $setup.classList.add("active");
    if (name === "game") $game.classList.add("active");
    if (name === "winner") $winner.classList.add("active");
    document.body.dataset.screen = name;
    layoutStage();
  }

  // Score calculation for a set of dice values
  function scoreDice(values) {
    const counts = {};
    values.forEach((v) => (counts[v] = (counts[v] || 0) + 1));

    let score = 0;
    let used = 0;

    for (let v = 1; v <= 6; v++) {
      const c = counts[v] || 0;
      if (c >= 3) {
        used += 3;
        score += v === 1 ? 1000 : v * 100;
      }
    }

    const ones = counts[1] || 0;
    const fives = counts[5] || 0;
    const tripleOnes = Math.min(ones, 3) >= 3 ? 1 : 0;
    const tripleFives = Math.min(fives, 3) >= 3 ? 1 : 0;

    const singleOnes = ones - tripleOnes * 3;
    const singleFives = fives - tripleFives * 3;

    used += singleOnes + singleFives;
    score += singleOnes * 100 + singleFives * 50;

    return { score, used };
  }

  function canScore(values) {
    return scoreDice(values).score > 0;
  }

  function selectedScore() {
    const values = Array.from(state.selectedDice).map(
      (i) => state.dice[i].value
    );
    return scoreDice(values).score;
  }

  function isValidSelection() {
    const values = Array.from(state.selectedDice).map(
      (i) => state.dice[i].value
    );
    const { score, used } = scoreDice(values);
    return score > 0 && used === values.length;
  }

  function countByValue(values) {
    const counts = {};
    values.forEach((v) => (counts[v] = (counts[v] || 0) + 1));
    return counts;
  }

  // ========== DARSTELLUNG ==========

  // Unsichtbare Tippflächen über den 3D-Würfeln (zugleich 2D-Ersatz ohne WebGL)
  const dieEls = [];
  for (let i = 0; i < DICE_COUNT; i++) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "die-wrapper";
    el.dataset.index = i;
    el.addEventListener("click", () => onDieClick(i));
    $diceContainer.appendChild(el);
    dieEls.push(el);
  }

  function currentScreen() {
    return document.body.dataset.screen || "setup";
  }

  // Lage auf der Leinwand statt im Fenster, damit eine verschobene Seite nicht stört
  const $gl = document.getElementById("gl");
  function boxOnCanvas(el) {
    const box = el.getBoundingClientRect();
    const canvas = $gl.getBoundingClientRect();
    return new DOMRect(box.x - canvas.x, box.y - canvas.y, box.width, box.height);
  }

  function stageBoxes() {
    const screen = currentScreen();
    if (screen === "game") return { arena: boxOnCanvas($diceContainer), tray: boxOnCanvas($tray) };
    return { arena: boxOnCanvas(screen === "setup" ? $hero : $winnerStage), maxDie: 66 };
  }
  const stageKey = (boxes) => JSON.stringify([currentScreen(), $gl.clientWidth, $gl.clientHeight, window.devicePixelRatio, boxes]);
  let shownStage = "";

  function layoutStage() {
    if (!engine) return;
    const screen = currentScreen();
    const boxes = stageBoxes();
    shownStage = stageKey(boxes);
    engine.setStage(boxes);
    if (screen === "game") renderDice();
    else throwFree(screen === "winner" ? [1, 1, 1, 1, 1, 1] : null);
  }

  // Freier Wurf ohne Spielbedeutung (Startbild, Siegerbild)
  function throwFree(values) {
    if (!engine) return;
    engine.moodT = 0;
    engine.roll(
      { mode: "free", values: values || dieEls.map(() => rand(1, 6)), frozen: new Set(), selected: new Set() },
      { instant: true }
    );
  }

  function diceView() {
    const fresh = state.dice.length === 0;
    return {
      mode: fresh ? "pile" : "slots",
      values: fresh ? [1, 2, 3, 4, 5, 6] : state.dice.map((d) => d.value),
      frozen: new Set(state.frozenDice),
      selected: new Set(state.selectedDice),
    };
  }

  function renderDice() {
    const view = diceView();
    const isComputer = state.playerTypes[state.currentPlayerIndex] === "computer";
    dieEls.forEach((el, i) => {
      const frozen = state.frozenDice.has(i);
      const selected = state.selectedDice.has(i);
      el.classList.toggle("frozen", frozen);
      el.classList.toggle("selected", selected);
      el.classList.toggle("fresh", view.mode === "pile");
      el.classList.toggle("rolling", state.isRolling && !frozen);
      el.disabled = frozen || isComputer;
      el.setAttribute("aria-pressed", String(selected));
      el.setAttribute("aria-label", view.mode === "pile" ? "Würfeln" : `Würfel ${i + 1}: ${view.values[i]}${frozen ? ", rausgelegt" : ""}`);
      if (!engine) el.dataset.value = view.values[i];
    });
    if (engine && currentScreen() === "game" && !state.isRolling) engine.sync(view);
  }

  if (engine) {
    engine.onLayout = (i, x, y, size) => {
      const box = boxOnCanvas($diceContainer);
      const s = Math.max(size * 1.25, 40);
      dieEls[i].style.width = dieEls[i].style.height = `${s}px`;
      dieEls[i].style.transform = `translate(${x - box.left - s / 2}px, ${y - box.top - s / 2}px)`;
    };
  }

  // Zahl hochzählen statt springen
  const counters = new WeakMap();
  function countTo(el, value, prefix = "", wait = 0) {
    const c = counters.get(el) || { shown: 0 };
    counters.set(el, c);
    cancelAnimationFrame(c.raf);
    const from = c.shown;
    const start = performance.now() + wait;
    const dur = Math.min(450, 160 + Math.abs(value - from) * 0.25);
    const calm = engine ? engine.calmMotion : true;
    const step = (now) => {
      const k = calm ? 1 : Math.min(1, Math.max(0, (now - start) / dur));
      c.shown = Math.round(from + (value - from) * (1 - Math.pow(1 - k, 3)));
      el.textContent = prefix + fmt(c.shown);
      if (k < 1) c.raf = requestAnimationFrame(step);
    };
    if (from === value) el.textContent = prefix + fmt(value);
    else step(start);
  }

  $activePlayer.innerHTML = `<div id="gauge" aria-hidden="true">${skin.gauge || ""}</div><span class="name"></span><span class="score"></span>`;
  const $activeName = $activePlayer.querySelector(".name");
  const $activeScore = $activePlayer.querySelector(".score");
  let shownPlayer = -1;

  function updateScoreboard() {
    const activeIndex = state.currentPlayerIndex;
    const activeScore = state.totalScores[activeIndex];
    const icon = (i) => (state.playerTypes[i] === "computer" ? '<span class="bot" title="Computer"></span>' : "");

    $activeName.innerHTML = icon(activeIndex) + escapeHtml(state.players[activeIndex]);
    const swap = shownPlayer !== activeIndex;
    if (swap) {
      shownPlayer = activeIndex;
      counters.set($activeScore, { shown: activeScore });
      $activePlayer.classList.remove("swap");
      void $activePlayer.offsetWidth;
      $activePlayer.classList.add("swap");
    }
    // Beim Aufschreiben darf ein Stil die Zahl warten lassen, bis seine Chips ankommen
    countTo($activeScore, activeScore, "", state.turnEnding ? skin.bankDelay || 0 : 0);
    updateProgress();

    // In Zugreihenfolge: Wer als Nächstes dran ist, steht vorn
    const scrolled = swap ? 0 : $playersList.scrollLeft;
    $playersList.innerHTML = "";
    for (let n = 1; n < state.players.length; n++) {
      const i = (activeIndex + n) % state.players.length;
      const name = state.players[i];
      const chip = document.createElement("div");
      chip.className = "player-chip";
      chip.style.setProperty("--p", Math.min(1, state.totalScores[i] / WIN_SCORE));
      chip.innerHTML = `<span class="chip-name">${icon(i)}${escapeHtml(name)}</span><span class="chip-score">${fmt(state.totalScores[i])}</span>`;
      $playersList.appendChild(chip);
    }
    $playersList.scrollLeft = scrolled;
    updateListFade();
  }

  // Blendet die Leiste an der Seite aus, an der noch jemand steht
  function updateListFade() {
    const rest = $playersList.scrollWidth - $playersList.clientWidth - $playersList.scrollLeft;
    $playersList.classList.toggle("more-left", $playersList.scrollLeft > 2);
    $playersList.classList.toggle("more-right", rest > 2);
  }

  function updateProgress() {
    const total = state.totalScores[state.currentPlayerIndex] || 0;
    const open = state.turnEnding ? 0 : state.roundScore + (isValidSelection() ? selectedScore() : 0);
    $activePlayer.style.setProperty("--p", Math.min(1, total / WIN_SCORE));
    $activePlayer.style.setProperty("--q", Math.min(1, (total + open) / WIN_SCORE));
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  function updateStats() {
    countTo($roundScore, state.roundScore);
    countTo($selectionScore, selectedScore());
    if (!state.isMacke) hook("onPoints", state.roundScore, isValidSelection() ? selectedScore() : 0);
    updateProgress();
  }

  function setControls() {
    const isComputer = state.playerTypes[state.currentPlayerIndex] === "computer";
    $bankBtn.disabled =
      (!state.canBank && !state.isMacke) ||
      state.isRolling ||
      isComputer ||
      state.turnEnding;
    $rollBtn.disabled =
      state.isRolling || isComputer || state.isMacke || state.turnEnding;
    const open = state.roundScore + (state.selectedDice.size && state.canBank ? selectedScore() : 0);
    $bankBtn.classList.toggle("macke", state.isMacke);
    $bankBtn.innerHTML = state.isMacke
      ? "Weitergeben"
      : `Aufschreiben${state.canBank && open ? `<b>+${fmt(open)}</b>` : ""}`;
  }

  function onDieClick(index) {
    if (state.playerTypes[state.currentPlayerIndex] === "computer") return;
    if (state.isRolling || state.frozenDice.has(index)) return;
    if (!state.hasRolled) {
      rollDice();
      return;
    }
    if (state.isMacke || state.turnEnding) return;

    if (state.selectedDice.has(index)) {
      state.selectedDice.delete(index);
    } else {
      state.selectedDice.add(index);
    }
    window.Dice3D.Snd.unlock();
    hook("onSelect", state.selectedDice.has(index), index);

    renderDice();
    updateStats();
    validateSelection();
    setControls();
    saveGame();
  }

  function validateSelection() {
    if (state.selectedDice.size === 0) {
      clearMessage();
      state.canBank = false;
      return;
    }
    if (isValidSelection()) {
      state.canBank = true;
      showMessage("Gilt! Weiterwürfeln oder aufschreiben?", "success");
    } else {
      state.canBank = false;
      showMessage("So zählt das nicht.", "danger");
    }
  }

  let nextRoll = null; // nur für Tests, siehe MackeGame.nextRoll

  function rollDice(dir) {
    if (state.isRolling || state.gameOver || state.turnEnding) return;

    // Prevent rolling again before selecting at least one scoring die
    if (state.hasRolled && state.selectedDice.size === 0 && !state.hasFrozen) {
      showMessage("Leg erst einen wertbaren Würfel raus.", "warning");
      return;
    }

    if (state.selectedDice.size > 0) {
      if (!isValidSelection()) {
        showMessage("Wähle nur wertbare Würfel aus.", "danger");
        return;
      }
      freezeSelection();
    }

    let allSix = false;
    const available = DICE_COUNT - state.frozenDice.size;
    if (available === 0) {
      state.frozenDice.clear();
      allSix = true;
    }

    state.isRolling = true;
    state.selectedDice.clear();
    state.hasRolled = true;
    state.canBank = false;
    state.isMacke = false;
    state.hasFrozen = false;
    clearMessage();
    setControls();

    state.dice = new Array(DICE_COUNT).fill(null).map((_, i) => {
      if (state.frozenDice.has(i)) {
        return { value: state.dice[i].value, rolling: false };
      }
      return { value: nextRoll ? nextRoll[i] : rand(1, 6), rolling: true };
    });

    nextRoll = null;
    saveGame();
    renderDice();
    if (allSix) {
      showMessage("Alle sechs! Du würfelst mit 6 neuen weiter.", "success");
      hook("onAllSix");
    }
    window.Dice3D.Snd.unlock();
    hook("onRoll");

    const turn = turnId;
    const landed = engine
      ? engine.roll(diceView(), { dir: typeof dir === "number" ? dir : 0 })
      : new Promise((r) => setTimeout(r, 600));
    landed.then(() => {
      if (turn !== turnId) return;
      state.dice.forEach((d) => {
        d.rolling = false;
      });
      state.isRolling = false;
      renderDice();
      setControls();
      evaluateRoll();
    });
  }

  let turnId = 0; // verwirft Würfe, die ein neues Spiel überholt hat

  function evaluateRoll() {
    const activeValues = state.dice
      .map((d, i) => (state.frozenDice.has(i) ? null : d.value))
      .filter((v) => v !== null);

    if (!canScore(activeValues)) {
      state.isMacke = true;
      state.canBank = false;
      showMessage(`Macke! ${state.roundScore ? fmt(state.roundScore) + " Punkte futsch." : "Nichts dabei."}`, "danger");
      $game.classList.add("is-macke");
      hook("onMacke", diceView());
      updateStats();
      setControls();
      scheduleComputerAction();
      return;
    }

    state.isMacke = false;
    state.canBank = false;
    showMessage("Tipp an, was du rauslegen willst.", "info");
    scheduleComputerAction();
  }

  function freezeSelection() {
    const selected = Array.from(state.selectedDice);
    const values = selected.map((i) => state.dice[i].value);
    const { score } = scoreDice(values);

    state.roundScore += score;
    state.canBank = true;
    state.hasFrozen = true;
    selected.forEach((i) => state.frozenDice.add(i));
    state.selectedDice.clear();
    updateStats();
  }

  function bankScore() {
    if (state.isRolling || state.gameOver || state.turnEnding) return;

    // Macke end: allow banking with 0 points
    if (state.isMacke) {
      endMackeTurn();
      return;
    }

    if (!state.canBank) return;

    if (state.selectedDice.size > 0) {
      if (!isValidSelection()) {
        showMessage("Wähle nur wertbare Würfel aus.", "danger");
        return;
      }
      freezeSelection();
    }

    state.turnEnding = true;
    setControls();
    state.totalScores[state.currentPlayerIndex] += state.roundScore;
    saveGame();
    showMessage(`${state.players[state.currentPlayerIndex]} schreibt ${fmt(state.roundScore)} Punkte auf.`, "success");
    renderDice();
    updateScoreboard();
    hook("onBank", state.roundScore);

    if (state.totalScores[state.currentPlayerIndex] >= WIN_SCORE) {
      later(endGame, 1100);
      return;
    }

    later(nextTurn, 1200);
  }

  function endMackeTurn() {
    state.turnEnding = true;
    saveGame();
    setControls();
    showMessage(`${state.players[state.currentPlayerIndex]} geht leer aus.`, "danger");
    later(nextTurn, 600);
  }

  function startHint() {
    const computer = state.playerTypes[state.currentPlayerIndex] === "computer";
    showMessage(computer ? `${state.players[state.currentPlayerIndex]} ist dran.` : "Wisch nach oben oder tipp auf Würfeln.", "info");
  }

  function nextTurn() {
    turnId++;
    $game.classList.remove("is-macke");
    hook("onTurn");
    state.currentPlayerIndex =
      (state.currentPlayerIndex + 1) % state.players.length;
    state.roundScore = 0;
    state.dice = [];
    state.selectedDice.clear();
    state.frozenDice.clear();
    state.hasRolled = false;
    state.canBank = false;
    state.isRolling = false;
    state.isMacke = false;
    state.hasFrozen = false;
    state.turnEnding = false;
    saveGame();
    clearMessage();

    renderDice();
    updateScoreboard();
    updateStats();
    setControls();
    startHint();
    scheduleComputerAction();
  }

  function endGame() {
    state.gameOver = true;
    const winner = state.players[state.currentPlayerIndex];
    const score = state.totalScores[state.currentPlayerIndex];
    $winnerName.textContent = winner;
    $winnerScore.textContent = `${fmt(score)} Punkte`;
    switchScreen("winner");
    hook("onWin");
  }

  // Läuft nur ab, wenn derselbe Zug dann noch aktuell ist (nicht nach „Spiel beenden“)
  function later(fn, ms) {
    const turn = turnId;
    setTimeout(() => {
      if (turn === turnId) fn();
    }, ms);
  }

  // ========== SPIELSTAND ==========
  // Liegt im Browser und überlebt Neuladen und Schließen. Gespeichert wird nach jedem Schritt,
  // ein Wurf schon beim Loswürfeln: Neuladen macht so keine Macke ungeschehen.
  const GAME_KEY = "macke-spiel";
  const SETUP_KEY = "macke-setup";

  function saveGame() {
    try {
      localStorage.setItem(GAME_KEY, JSON.stringify({
        v: 1,
        players: state.players,
        playerTypes: state.playerTypes,
        current: state.currentPlayerIndex,
        totalScores: state.totalScores,
        roundScore: state.roundScore,
        dice: state.dice.map((d) => d.value),
        selected: Array.from(state.selectedDice),
        frozen: Array.from(state.frozenDice),
        hasFrozen: state.hasFrozen,
        turnEnding: state.turnEnding,
      }));
    } catch (e) { /* privat: ohne Merken */ }
  }

  function dropGame() {
    try { localStorage.removeItem(GAME_KEY); } catch (e) { /* war auch nichts gespeichert */ }
  }

  // Nur ein vollständig stimmiger Spielstand zählt, sonst null
  function loadGame() {
    try {
      const g = JSON.parse(localStorage.getItem(GAME_KEY));
      const n = g.players.length;
      const points = (x) => Number.isInteger(x) && x >= 0;
      const places = (list) => Array.isArray(list) && list.every((i) => points(i) && i < g.dice.length);
      const ok = g.v === 1 &&
        n >= 2 && n <= 8 && g.players.every((p) => typeof p === "string") &&
        g.playerTypes.length === n && g.playerTypes.every((t) => t === "human" || t === "computer") &&
        points(g.current) && g.current < n &&
        g.totalScores.length === n && g.totalScores.every(points) && points(g.roundScore) &&
        (g.dice.length === 0 || g.dice.length === DICE_COUNT) && g.dice.every((d) => points(d) && d >= 1 && d <= 6) &&
        places(g.selected) && places(g.frozen) && !g.selected.some((i) => g.frozen.includes(i));
      return ok ? g : null;
    } catch (e) {
      return null;
    }
  }

  // Macht dort weiter, wo die Seite verlassen wurde. false: Es gibt nichts fortzusetzen.
  function resumeGame() {
    const g = loadGame();
    if (!g) return false;
    const computer = g.playerTypes[g.current] === "computer";
    state.players = g.players;
    state.playerTypes = g.playerTypes;
    state.currentPlayerIndex = g.current;
    state.totalScores = g.totalScores;
    state.roundScore = g.roundScore;
    state.dice = g.dice.map((value) => ({ value, rolling: false }));
    state.frozenDice = new Set(g.frozen);
    state.hasRolled = g.dice.length > 0;
    state.hasFrozen = !!g.hasFrozen;
    state.canBank = state.hasFrozen;
    state.turnEnding = !!g.turnEnding;

    switchScreen("game");
    // Schon aufgeschrieben oder weitergegeben: gleich zum nächsten Zug oder zum Sieg
    if (state.turnEnding) {
      if (state.totalScores[state.currentPlayerIndex] >= WIN_SCORE) endGame();
      else nextTurn();
      return true;
    }
    updateScoreboard();
    updateStats();
    setControls();
    if (!state.hasRolled) startHint();
    if (!state.hasRolled || state.hasFrozen) {
      scheduleComputerAction();
      return true;
    }
    evaluateRoll();
    if (!computer && !state.isMacke && g.selected.length) {
      state.selectedDice = new Set(g.selected);
      renderDice();
      updateStats();
      validateSelection();
      setControls();
    }
    return true;
  }

  // Zurück zum Startbildschirm, mit denselben Mitspielenden
  function quitGame() {
    turnId++;
    dropGame();
    state.isRolling = false;
    $game.classList.remove("is-macke");
    hook("onNewGame");
    fillSetup(state.players.map((name, i) => ({ name, type: state.playerTypes[i] })));
    saveSetup();
    switchScreen("setup");
  }

  // ========== COMPUTER AI ==========

  function isComputerTurn() {
    return state.playerTypes[state.currentPlayerIndex] === "computer";
  }

  function scheduleComputerAction() {
    if (!isComputerTurn() || state.gameOver || state.isRolling || state.computerThinking) return;
    state.computerThinking = true;
    later(() => {
      computerTurnStep();
      state.computerThinking = false;
    }, 1100);
  }

  function computerTurnStep() {
    if (!isComputerTurn() || state.gameOver || state.isRolling || state.turnEnding) return;

    // Handle Macke: press bank to end turn
    if (state.isMacke) {
      bankScore();
      return;
    }

    // First action of turn: roll
    if (!state.hasRolled) {
      rollDice();
      return;
    }

    // Fortgesetztes Spiel: rausgelegt war schon, nur die Entscheidung fehlt noch
    if (state.hasFrozen) {
      bankOrRoll();
      return;
    }

    // After a roll: decide what to do
    const choice = chooseBestComputerMove();
    if (!choice || choice.score === 0) {
      // Should not happen (Macke handled above), but safety fallback
      rollDice();
      return;
    }

    // Select dice visually
    state.selectedDice = new Set(choice.indices);
    renderDice();
    updateStats();

    showMessage(`${state.players[state.currentPlayerIndex]} nimmt ${fmt(choice.score)}.`, "info");

    later(() => {
      if (!isComputerTurn() || state.gameOver) return;
      freezeSelection();
      saveGame();
      setControls();
      bankOrRoll();
    }, 900);
  }

  function bankOrRoll() {
    if (shouldBank()) {
      showMessage(`${state.players[state.currentPlayerIndex]} hört bei ${fmt(state.roundScore)} auf.`, "success");
      later(() => bankScore(), 800);
    } else {
      showMessage(`${state.players[state.currentPlayerIndex]} würfelt weiter.`, "info");
      later(() => rollDice(), 800);
    }
  }

  // Returns the best subset of currently available dice indices for the computer.
  // Prefers subsets that use more dice when scores tie.
  function chooseBestComputerMove() {
    const availableIndices = [];
    state.dice.forEach((d, i) => {
      if (!state.frozenDice.has(i)) availableIndices.push(i);
    });
    const n = availableIndices.length;
    if (n === 0) return null;

    let best = null;

    for (let mask = 1; mask < (1 << n); mask++) {
      const indices = [];
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i)) indices.push(availableIndices[i]);
      }
      const values = indices.map((i) => state.dice[i].value);
      const { score, used } = scoreDice(values);
      if (score > 0 && used === values.length) {
        if (
          !best ||
          score > best.score ||
          (score === best.score && indices.length > best.indices.length)
        ) {
          best = { indices, score };
        }
      }
    }
    return best;
  }

  function shouldBank() {
    const remainingDice = DICE_COUNT - state.frozenDice.size;
    const potentialTotal = state.totalScores[state.currentPlayerIndex] + state.roundScore;
    const computerTotal = state.totalScores[state.currentPlayerIndex];
    const maxOpponent = Math.max(...state.totalScores);
    const behind = maxOpponent - computerTotal;

    // Win if possible
    if (potentialTotal >= WIN_SCORE) return true;

    // All dice frozen -> fresh 6 dice, always roll again
    if (remainingDice === 0) return false;

    // With plenty of dice left, be bold
    if (remainingDice >= 3) {
      if (behind > 1500 && state.roundScore < 500) return false;
      if (state.roundScore >= 800) return true;
      return false;
    }

    // With 1-2 dice left, bank a reasonable amount
    const target = computerTotal >= 7000 ? 400 : 250;
    if (state.roundScore >= target) return true;

    // Far behind: try to catch up even with few dice
    if (behind > 2000 && state.roundScore < 400) return false;

    return false;
  }

  // ========== SETUP ==========

  const COMPUTER_NAMES = [
    "Robo", "Kalle", "Doro", "Hanni", "Fritz", "Greta", "Otto", "Berta",
    "Klara", "Hugo", "Emil", "Luise", "Walter", "Erika", "Paul", "Anna"
  ];

  function getRandomComputerName() {
    const existing = new Set(state.players);
    // Also avoid names already present in setup rows
    Array.from($playersSetup.querySelectorAll(".player-name")).forEach((input) => {
      if (input.value.trim()) existing.add(input.value.trim());
    });
    const available = COMPUTER_NAMES.filter((n) => !existing.has(n));
    if (available.length === 0) return `Computer ${existing.size + 1}`;
    return available[rand(0, available.length - 1)];
  }

  function addPlayerRow(type = "human") {
    if ($playersSetup.children.length >= 8) return;
    const row = document.createElement("div");
    row.className = "player-input-row";
    row.dataset.type = type;

    const remove = '<button type="button" class="remove-player" aria-label="Entfernen">×</button>';
    if (type === "computer") {
      const name = getRandomComputerName();
      row.innerHTML = `
        <span class="bot" title="Computer"></span>
        <input type="text" class="player-name" aria-label="Name des Computers" maxlength="20" value="${escapeHtml(name)}" />
        ${remove}
      `;
    } else {
      row.innerHTML = `
        <input type="text" class="player-name" aria-label="Spielername" maxlength="20" autocomplete="off" />
        ${$playersSetup.children.length ? remove : ""}
      `;
    }
    const $remove = row.querySelector(".remove-player");
    if ($remove) {
      $remove.addEventListener("click", () => {
        row.remove();
        updatePlaceholders();
        saveSetup();
      });
    }
    $playersSetup.appendChild(row);
    $setupError.textContent = "";
    updatePlaceholders();
    $playersSetup.scrollTop = $playersSetup.scrollHeight;
  }

  function updatePlaceholders() {
    $addPlayer.disabled = $addComputer.disabled = $playersSetup.children.length >= 8;
    let humanCount = 0;
    let computerCount = 0;
    Array.from($playersSetup.children).forEach((row) => {
      const input = row.querySelector(".player-name");
      if (row.dataset.type === "computer") {
        computerCount++;
      } else {
        humanCount++;
        input.placeholder = `Spieler ${humanCount}`;
      }
    });
  }

  // Die Besetzung auf dem Startbildschirm übersteht Neuladen und Stilwechsel, solange der Tab offen ist
  function saveSetup() {
    const rows = Array.from($playersSetup.children).map((row) => ({ type: row.dataset.type, name: row.querySelector(".player-name").value }));
    try { sessionStorage.setItem(SETUP_KEY, JSON.stringify(rows)); } catch (e) { /* privat: ohne Merken */ }
  }

  function fillSetup(rows) {
    $playersSetup.innerHTML = "";
    rows.forEach((r) => {
      addPlayerRow(r.type === "computer" ? "computer" : "human");
      const input = $playersSetup.lastElementChild.querySelector(".player-name");
      const name = String(r.name || "").slice(0, 20);
      input.value = name === input.placeholder ? "" : name; // „Spieler 1“ bleibt Platzhalter
    });
  }

  function restoreSetup() {
    try {
      const rows = JSON.parse(sessionStorage.getItem(SETUP_KEY));
      if (Array.isArray(rows) && rows.length) fillSetup(rows);
    } catch (e) { /* dann eben die Standardbesetzung */ }
  }

  function setupGame() {
    const rows = Array.from($playersSetup.querySelectorAll(".player-input-row"));
    const entries = rows
      .map((row) => ({
        name: row.querySelector(".player-name").value.trim() || row.querySelector(".player-name").placeholder,
        type: row.dataset.type || "human",
      }))
      .filter((e) => e.name !== "");

    if (entries.length < 2) {
      $setupError.textContent = "Zu zweit macht’s mehr Spaß: Füg noch jemanden hinzu.";
      return;
    }

    const names = entries.map((e) => e.name);
    const unique = new Set(names);
    if (unique.size !== names.length) {
      $setupError.textContent = "Jeder Name darf nur einmal vorkommen.";
      return;
    }

    turnId++;
    shownPlayer = -1;
    $game.classList.remove("is-macke");
    hook("onNewGame");
    state.players = names;
    state.playerTypes = entries.map((e) => e.type);
    state.totalScores = new Array(entries.length).fill(0);
    state.currentPlayerIndex = 0;
    state.roundScore = 0;
    state.dice = [];
    state.selectedDice.clear();
    state.frozenDice.clear();
    state.hasRolled = false;
    state.canBank = false;
    state.gameOver = false;
    state.isMacke = false;
    state.computerThinking = false;
    state.hasFrozen = false;
    state.turnEnding = false;

    state.isRolling = false;
    saveGame();
    switchScreen("game");
    updateScoreboard();
    updateStats();
    layoutStage();
    setControls();
    clearMessage();
    startHint();
    scheduleComputerAction();
  }

  // ========== INIT ==========

  // Initial single human player row
  addPlayerRow("human");

  $addPlayer.addEventListener("click", () => { addPlayerRow("human"); saveSetup(); });
  $addComputer.addEventListener("click", () => { addPlayerRow("computer"); saveSetup(); });
  $startGame.addEventListener("click", setupGame);
  $rollBtn.addEventListener("click", () => rollDice());
  $bankBtn.addEventListener("click", bankScore);
  $newGame.addEventListener("click", () => {
    dropGame();
    // Reset setup screen to single empty human player
    $playersSetup.innerHTML = "";
    addPlayerRow("human");
    saveSetup();
    $setupError.textContent = "";
    switchScreen("setup");
  });

  $playersSetup.addEventListener("input", saveSetup);
  $playersSetup.addEventListener("keydown", (e) => {
    if (e.key === "Enter") setupGame();
  });

  // Kurz warten: Erst darf der Browser selbst scrollen, und ein Tipp auf einen Knopf
  // soll noch treffen, bevor die Seite nach dem Verlassen des Felds zurückrutscht
  let liftTimer = 0;
  const liftSoon = () => {
    clearTimeout(liftTimer);
    liftTimer = setTimeout(liftForKeyboard, 120);
  };
  $playersSetup.addEventListener("focusin", liftSoon);
  $playersSetup.addEventListener("focusout", liftSoon);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", liftSoon);
    window.visualViewport.addEventListener("scroll", liftSoon);
  }

  // Wischen nach oben wirft, Tippen während des Wurfs spult vor
  let swipe = null;
  $diceArea.addEventListener("pointerdown", (e) => {
    if (state.isRolling && engine) engine.fast = true;
    swipe = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener("pointerup", (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (dy < -45 && !$rollBtn.disabled) rollDice(Math.max(-1, Math.min(1, dx / -dy)));
  });
  window.addEventListener("pointercancel", () => (swipe = null));
  $hero.addEventListener("click", () => {
    window.Dice3D.Snd.unlock();
    throwFree();
  });

  $playersList.addEventListener("scroll", updateListFade, { passive: true });
  new ResizeObserver(updateListFade).observe($playersList);
  // Am Rechner: Mausrad scrollt seitlich, Ziehen mit der Maus auch
  $playersList.addEventListener("wheel", (e) => {
    if (!e.deltaX) $playersList.scrollLeft += e.deltaY;
  }, { passive: true });
  $playersList.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" && e.buttons === 1) $playersList.scrollLeft -= e.movementX;
  });

  document.getElementById("rules-btn").addEventListener("click", () => $rules.showModal());
  $rules.addEventListener("click", (e) => {
    if (e.target === $rules || e.target.closest("[data-close]")) $rules.close();
  });
  // Beenden löscht den Spielstand, deshalb zweimal tippen
  const $quit = document.getElementById("quit-btn");
  const armQuit = (on) => {
    $quit.classList.toggle("armed", on);
    $quit.textContent = on ? "Wirklich? Der Spielstand ist dann weg." : "Spiel beenden";
  };
  $quit.addEventListener("click", () => {
    if (!$quit.classList.contains("armed")) return armQuit(true);
    $rules.close();
    quitGame();
  });
  $rules.addEventListener("close", () => armQuit(false));

  // Neu ausrichten, sobald sich Größe oder Lage wirklich geändert haben. Auf resize allein ist kein Verlass:
  // Beim Schließen der Tastatur kommt es auf dem iPad zu früh oder gar nicht.
  let resizeTimer = 0;
  const relayout = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (engine && stageKey(stageBoxes()) !== shownStage) layoutStage();
    }, 80);
  };
  window.addEventListener("resize", relayout);
  window.addEventListener("scroll", relayout);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", relayout);
  const stageObserver = new ResizeObserver(relayout);
  [$gl, $hero, $diceContainer, $winnerStage].forEach((el) => stageObserver.observe(el));

  // ---------- Stil wählen ----------
  // Ein Stil bringt eigene Dateien mit, deshalb lädt die Seite neu. Die Mitspielenden bleiben dabei erhalten.
  const $styles = document.getElementById("styles");
  $styles.querySelectorAll("button").forEach(($b) => {
    $b.setAttribute("aria-pressed", String($b.dataset.stil === stil.name));
    $b.addEventListener("click", () => {
      if ($b.dataset.stil === stil.name) return;
      saveSetup();
      try {
        localStorage.setItem("macke-stil", $b.dataset.stil);
      } catch (e) { /* ohne Speicher reicht die Adresse */ }
      location.replace(`${location.pathname}?stil=${$b.dataset.stil}`);
    });
  });
  restoreSetup();
  if (window.Dice3D && stil.name) window.Dice3D.Snd.load(`stile/${stil.name}/klang.wav?v=2`, skin.klang);

  // Sofort fortsetzen, damit der Startbildschirm nicht aufblitzt
  let resumed = false;
  try {
    resumed = resumeGame();
  } catch (e) {
    console.error("Spielstand nicht fortsetzbar:", e);
    dropGame();
  }
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => (resumed ? layoutStage() : switchScreen("setup")));

  // Debug API for testing
  window.MackeGame = {
    engine,
    nextRoll: (values) => {
      nextRoll = values;
    },
    setScores: (scores) => {
      state.totalScores = scores;
      updateScoreboard();
    },
    getState: () => ({
      players: state.players,
      playerTypes: state.playerTypes,
      currentPlayer: state.currentPlayerIndex,
      totalScores: state.totalScores,
      roundScore: state.roundScore,
      dice: state.dice.map((d) => d.value),
      selected: Array.from(state.selectedDice),
      frozen: Array.from(state.frozenDice),
      canBank: state.canBank,
      hasRolled: state.hasRolled,
    }),
    forceRoll: (values) => {
      state.dice = values.map((v) => ({ value: v, rolling: false }));
      state.selectedDice.clear();
      state.frozenDice.clear();
      state.hasRolled = true;
      state.isRolling = false;
      state.canBank = false;
      renderDice();
      updateStats();
      validateSelection();
      setControls();
      evaluateRoll();
    },
    setCurrentPlayer: (index) => {
      state.currentPlayerIndex = index;
      state.roundScore = 0;
      state.dice = [];
      state.selectedDice.clear();
      state.frozenDice.clear();
      state.hasRolled = false;
      state.canBank = false;
      state.isMacke = false;
      renderDice();
      updateScoreboard();
      updateStats();
      setControls();
      clearMessage();
      scheduleComputerAction();
    },
  };
})();
