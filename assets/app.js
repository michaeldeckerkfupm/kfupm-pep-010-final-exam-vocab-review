"use strict";

const { books, decks } = window.VOCABULARY;
const extraItems = window.VOCABULARY_EXTRAS ?? {};
const dom = Object.fromEntries(
  [...document.querySelectorAll("[id]")].map(element => [element.id, element])
);
const unitOrder = books.flatMap(book => book.units.map(unit => unit.id));
const sessionStorageFallback = new Map();
const storagePrefix = "vocabulary-review:v1:";
const savedSelection = readStorage("selection", []);
let selection = new Set(Array.isArray(savedSelection) ? savedSelection.filter(id => unitOrder.includes(id)) : []);
let cardLimit = null;
const extraQuestionsControl = dom["extra-questions"];
extraQuestionsControl.checked = readStorage("extra-questions", true) === true;
let deck;
let state;
let displayedChoices = [];
const bookControls = new Map();

function readStorage(key, fallback) {
  if (sessionStorageFallback.has(key)) return sessionStorageFallback.get(key);
  try {
    const value = localStorage.getItem(storagePrefix + key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  sessionStorageFallback.set(key, value);
  try {
    localStorage.setItem(storagePrefix + key, JSON.stringify(value));
  } catch {
    dom["storage-note"].textContent = "Progress couldn’t be saved. Keep this page open.";
    dom["storage-note"].hidden = false;
  }
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function countLabel(amount, singular, plural = singular + "s") {
  return amount + " " + (amount === 1 ? singular : plural);
}

function selectedUnits() {
  return unitOrder.filter(id => selection.has(id));
}

function reviewSelection(units) {
  const total = units.reduce((sum, id) => sum + decks[id].length, 0);
  const count = Math.min(cardLimit ?? total, total);
  const key = units.join(",") + (count < total ? "&cards=" + count : "")
    + (extraQuestionsControl.checked ? "&extras=1" : "");
  return { total, count, key };
}

function buildSelectors() {
  for (const book of books) {
    const details = element("details", "panel book");
    details.open = true;
    const summary = element("summary");
    const chevron = element("span", "book-chevron", "›");
    chevron.setAttribute("aria-hidden", "true");
    summary.append(element("strong", "book-name", book.name), chevron);

    const body = element("div", "book-body");
    const tools = element("div", "book-tools");
    const all = element("button", "button quiet", "Select all");
    const none = element("button", "button quiet", "Clear");
    all.type = none.type = "button";
    all.setAttribute("aria-label", `Select all units in ${book.name}`);
    none.setAttribute("aria-label", `Clear all units in ${book.name}`);
    const count = element("span", "book-selection");
    tools.append(all, none, count);

    const grid = element("div", "units");
    const inputs = new Map();
    for (const unit of book.units) {
      const item = element("label", "unit");
      const input = element("input");
      input.type = "checkbox";
      input.value = unit.id;
      input.setAttribute("aria-label", `${book.name} Unit ${unit.number}, ${unit.title}`);
      const unitLabel = element("span");
      unitLabel.append(element("small", "", "Unit " + unit.number), element("strong", "", unit.title));
      item.append(input, unitLabel);
      grid.append(item);
      inputs.set(unit.id, input);
      input.addEventListener("change", () => {
        if (input.checked) selection.add(unit.id);
        else selection.delete(unit.id);
        updateSelection();
      });
    }
    all.addEventListener("click", () => {
      for (const unit of book.units) selection.add(unit.id);
      updateSelection();
    });
    none.addEventListener("click", () => {
      for (const unit of book.units) selection.delete(unit.id);
      updateSelection();
    });
    body.append(tools, grid);
    details.append(summary, body);
    dom["book-list"].append(details);
    bookControls.set(book.id, { inputs, count, all, none });
  }
}

function updateSelection(save = true) {
  const units = selectedUnits();
  if (!units.length) cardLimit = null;
  for (const { inputs, count, all, none } of bookControls.values()) {
    let selected = 0;
    for (const [id, input] of inputs) {
      input.checked = selection.has(id);
      selected += Number(input.checked);
    }
    count.textContent = `${selected} selected`;
    all.disabled = selected === inputs.size;
    none.disabled = selected === 0;
  }
  dom["selection-list"].replaceChildren(...describeUnits(units).map(label => element("div", "", label)));
  dom.clear.hidden = !units.length;
  dom["word-list"].hidden = !units.length;
  if (dom["word-list"].open) renderWordList(units);
  updateDeckSize(units);
  if (save) writeStorage("selection", units);
}

function updateDeckSize(units) {
  const { total, count, key } = reviewSelection(units);
  dom["selection-count"].replaceChildren(element("strong", "", countLabel(total, "card") + " available"),
    document.createTextNode(" · " + countLabel(units.length, "unit")));
  dom["deck-size"].hidden = total < 2;
  for (const input of [dom["card-range"], dom["card-count"]]) {
    input.max = Math.max(total, 1);
    input.value = count || 1;
  }
  const saved = total ? readStorage("deck:" + key, null) : null;
  dom.start.textContent = saved?.first && Object.keys(saved.first).length ? "Resume review" : "Start review";
  dom.start.disabled = !total;
}

function changeCardLimit(event) {
  const units = selectedUnits();
  const { total } = reviewSelection(units);
  const value = event.currentTarget.valueAsNumber;
  if (Number.isFinite(value)) {
    const count = Math.max(1, Math.round(value));
    cardLimit = count < total ? count : null;
  }
  updateDeckSize(units);
}

function renderWordList(ids) {
  const groups = ids.map(id => {
    const questions = decks[id];
    const group = element("section", "word-group");
    group.append(element("h3", "", sourceLabel(questions[0], false)));
    const list = element("ul");
    for (const question of questions) list.append(element("li", "", question.term));
    group.append(list);
    return group;
  });
  dom["selected-words"].replaceChildren(...groups);
}

function describeUnits(ids) {
  return books.flatMap(book => {
    const numbers = book.units.filter(unit => ids.includes(unit.id)).map(unit => unit.number);
    if (!numbers.length) return [];
    if (numbers.length === book.units.length) return [book.name + " · All units"];
    const unitLabel = numbers.length === 1 ? "Unit " : "Units ";
    return [book.name + " · " + unitLabel + numbers.join(", ")];
  });
}

function shuffled(list, seed) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const j = Math.floor(seed / 4294967296 * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function randomSeed() {
  return Math.floor(Math.random() * 4294967296);
}

function sampleCardIds(cards, count, savedSample) {
  const sample = Array.isArray(savedSample)
    ? [...new Set(savedSample.filter(id => cards.has(id)))].slice(0, count)
    : [];
  if (sample.length < count) {
    const retained = new Set(sample);
    const available = [...cards.keys()].filter(id => !retained.has(id));
    sample.push(...shuffled(available, randomSeed()).slice(0, count - sample.length));
  }
  return sample;
}

function freshState() {
  return {
    queue: shuffled([...deck.cards.keys()], randomSeed()),
    known: [], first: {}, misses: {}, feedback: null
  };
}

function addExtraCard(original) {
  const item = extraItems[original.id];
  if (!item) return null;
  const id = original.id + "-extra";
  deck.cards.set(id, { ...original, ...item, id, slot: (original.slot + 2) % 4, seed: original.seed ^ 0x5bd1e995 });
  return id;
}

function restoreState(raw) {
  if (!raw || !Array.isArray(raw.known) || !Array.isArray(raw.queue)) return freshState();
  if (deck.extras) {
    for (const original of deck.originals.values()) {
      const misses = raw.misses?.[original.id];
      if (Number.isSafeInteger(misses) && misses > 0) addExtraCard(original);
    }
  }
  const known = new Set(raw.known.filter(id => deck.cards.has(id)));
  const queue = new Set(raw.queue.filter(id => deck.cards.has(id) && !known.has(id)));
  for (const id of deck.cards.keys()) {
    if (!known.has(id)) queue.add(id);
  }
  const first = {};
  const misses = {};
  for (const id of deck.cards.keys()) {
    // Earlier incorrect answers still count if their distractors have been replaced.
    const firstAnswer = raw.first?.[id];
    if (typeof firstAnswer === "string" && firstAnswer) first[id] = firstAnswer;
    if (Number.isSafeInteger(raw.misses?.[id]) && raw.misses[id] > 0) misses[id] = raw.misses[id];
  }
  const response = raw.feedback;
  const feedbackQuestion = deck.cards.get(response?.id);
  const validFeedback = feedbackQuestion?.choices.some(option => option.id === response.answer)
    && known.has(response.id) === (response.answer === feedbackQuestion.key);
  return { queue: [...queue], known: [...known], first, misses, feedback: validFeedback ? response : null };
}

function saveState() {
  const saved = deck.sample ? { ...state, sample: deck.sample } : state;
  writeStorage(deck.storageKey, saved);
}

function currentRoute() {
  const hash = location.hash;
  if (!hash.startsWith("#deck=")) return { ids: [], limit: null };
  const params = new URLSearchParams(hash.slice(1));
  const requested = new Set(params.get("deck").split(","));
  const count = Number(params.get("cards"));
  return {
    ids: unitOrder.filter(id => requested.has(id)),
    limit: Number.isSafeInteger(count) && count > 0 ? count : null,
    extras: params.get("extras") === "1"
  };
}

function updateRoute(moveFocus = false) {
  const { ids, limit, extras } = currentRoute();
  if (!ids.length) {
    deck = null;
    dom.builder.hidden = false;
    dom.practice.hidden = true;
    updateSelection(false);
    if (moveFocus) {
      window.scrollTo(0, 0);
      dom.builder.focus({ preventScroll: true });
    }
    return;
  }
  selection = new Set(ids);
  cardLimit = limit;
  extraQuestionsControl.checked = extras;
  updateSelection();
  const { total, count, key } = reviewSelection(ids);
  const storageKey = "deck:" + key;
  const saved = readStorage(storageKey, null);
  const available = new Map(ids.flatMap(id => decks[id].map(question => [question.id, question])));
  const sample = count < total ? sampleCardIds(available, count, saved?.sample) : null;
  const originals = sample ? new Map(sample.map(id => [id, available.get(id)])) : available;
  deck = {
    originals,
    cards: new Map(originals),
    extras,
    storageKey,
    sample
  };
  state = restoreState(saved);
  if (sample && JSON.stringify(sample) !== JSON.stringify(saved?.sample)) saveState();
  dom.builder.hidden = true;
  dom.practice.hidden = false;
  dom["deck-description"].textContent = describeUnits(ids).join(" / ");
  window.scrollTo(0, 0);
  renderPractice(moveFocus);
}

function sourceLabel(question, showReading = true) {
  const book = books.find(item => item.id === question.book);
  const unit = book.units[question.unit - 1];
  const reading = showReading && question.reading ? ` · Reading ${question.reading}` : "";
  return `${book.name} · Unit ${unit.number}${reading}`;
}

function fillSentence(node, stem, answer = "") {
  const placeholder = "_____";
  const [before, after] = stem.split(placeholder);
  const gap = answer ? element("strong", "", answer) : element("span", "blank");
  if (!answer) {
    const underscores = element("span", "", placeholder);
    underscores.setAttribute("aria-hidden", "true");
    gap.append(underscores, element("span", "visually-hidden", "blank"));
  }
  node.replaceChildren(document.createTextNode(before), gap, document.createTextNode(after));
}

let cardFlip;

function renderPractice(moveFocus, reviewAnswer = false) {
  cardFlip?.cancel();
  const total = deck.cards.size;
  const known = state.known.length;
  dom.remaining.textContent = countLabel(state.queue.length, "card") + " remaining";
  dom["known-count"].textContent = `${known} / ${total} cleared`;
  dom.progress.max = total;
  dom.progress.value = known;
  dom.restart.disabled = !Object.keys(state.first).length;
  const panel = dom["question-panel"];
  panel.hidden = true;
  delete panel.dataset.outcome;
  dom.card.hidden = true;
  dom.result.hidden = true;
  dom["answer-actions"].hidden = true;
  dom.finished.hidden = true;
  displayedChoices = [];

  const question = deck.cards.get(state.feedback?.id ?? state.queue[0]);
  if (!question) {
    const firstCorrect = [...deck.originals.values()].filter(item => state.first[item.id] === item.key).length;
    const startingCount = deck.extras ? countLabel(deck.originals.size, "original card") : deck.originals.size;
    dom["first-try"].textContent = `${firstCorrect} of ${startingCount} correct on the first try.`;
    dom.finished.hidden = false;
    if (moveFocus) dom["finished-title"].focus();
    return;
  }

  panel.hidden = false;
  const right = question.choices.find(option => option.id === question.key);
  const source = sourceLabel(question) + (deck.originals.has(question.id) ? "" : " · Extra practice");
  if (state.feedback) {
    dom["review-question"].textContent = reviewAnswer ? "Show feedback" : "Go back";
    dom.next.textContent = state.queue.length ? "Next card" : "See results";
    dom["answer-actions"].hidden = false;
  }

  const pickedId = state.feedback?.answer;
  const reviewing = Boolean(state.feedback);
  const showResult = reviewing && !reviewAnswer;
  const isRight = pickedId === right.id;
  if (showResult) panel.dataset.outcome = isRight ? "correct" : "missed";
  // Lay out both faces so the same card and its controls keep their positions as it turns.
  dom["result-source"].textContent = source;
  dom["result-title"].textContent = isRight ? "Correct" : "Incorrect";
  fillSentence(dom["completed-sentence"], question.stem, right.text);
  dom["result-detail"].replaceChildren(...question.choices.filter(option => option.id !== right.id).map(option => {
    const detail = element("span", "result-choice-detail", `You chose “${option.text}”.`);
    detail.hidden = option.id !== pickedId;
    return detail;
  }));
  const pageLabel = /[,–]/.test(question.page) ? "pp." : "p.";
  const readingRef = `${pageLabel} ${question.page}`;
  dom.reference.textContent = question.connection
    ? `${question.connection} See ${readingRef}.`
    : `Textbook: ${question.term} · ${readingRef}`;

  // A missed answer already advanced the shuffle counter for the next attempt.
  const justMissed = reviewing && pickedId !== question.key;
  const misses = (state.misses[question.id] ?? 0) - Number(justMissed);
  const choices = shuffled(question.choices.filter(option => option.id !== question.key), question.seed + misses);
  choices.splice((question.slot + misses) % 4, 0, right);
  if (!reviewing) displayedChoices = choices;
  dom["card-source"].textContent = source;
  dom["card-instruction"].textContent = reviewing ? "Answer recorded." : "Complete the sentence.";
  dom["answer-tip"].toggleAttribute("data-review", reviewing);
  fillSentence(dom.question, question.stem);
  dom.options.replaceChildren(...choices.map((option, index) => {
    const button = element("button", "option");
    button.type = "button";
    button.disabled = reviewing;
    const content = element("span", "option-content");
    const feedback = element("span", "option-feedback");
    content.append(element("span", "", option.text), feedback);
    if (reviewing) {
      const isCorrect = option.id === question.key;
      const isPicked = option.id === pickedId;
      const labels = [];
      if (isCorrect) labels.push("Correct answer");
      if (isPicked) labels.push("Your answer");
      if (labels.length) {
        button.dataset.review = isCorrect ? "correct" : "missed";
        feedback.append(element("span", "", labels.join(" · ")));
      }
    } else {
      button.addEventListener("click", () => answer(option.id));
    }
    button.append(element("span", "option-label", "ABCD"[index]), content);
    return button;
  }));
  dom.card.hidden = showResult;
  dom.result.hidden = !showResult;
  if (moveFocus) (showResult ? dom["result-title"] : dom.question).focus();
}

function flipCard(showQuestion = false) {
  renderPractice(true, showQuestion);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const angle = showQuestion ? -11 : 11;
  cardFlip = dom["card-faces"].animate?.([
    { transform: `perspective(1600px) rotateY(${angle}deg)` },
    { transform: "perspective(1600px) rotateY(0deg)" }
  ], { duration: 150, easing: "ease-out" });
}

function answer(optionId) {
  if (!deck || state.feedback || !displayedChoices.some(option => option.id === optionId)) return;
  const id = state.queue.shift();
  const question = deck.cards.get(id);
  if (!Object.hasOwn(state.first, id)) state.first[id] = optionId;
  if (optionId === question.key) {
    state.known.push(id);
  } else {
    state.misses[id] = (state.misses[id] || 0) + 1;
    state.queue.push(id);
    if (deck.extras && state.misses[id] === 1 && deck.originals.has(id)) {
      const extraId = addExtraCard(question);
      if (extraId) state.queue.push(extraId);
    }
  }
  state.feedback = { id, answer: optionId };
  saveState();
  flipCard();
}

function restartDeck() {
  deck.cards = new Map(deck.originals);
  state = freshState();
  saveState();
  renderPractice(true);
}

dom["word-list"].addEventListener("toggle", () => {
  if (dom["word-list"].open) renderWordList(selectedUnits());
});
dom["card-range"].addEventListener("input", changeCardLimit);
dom["card-count"].addEventListener("change", changeCardLimit);
extraQuestionsControl.addEventListener("change", () => {
  writeStorage("extra-questions", extraQuestionsControl.checked);
  updateDeckSize(selectedUnits());
});
dom.start.addEventListener("click", () => {
  if (selection.size) window.location.hash = "deck=" + reviewSelection(selectedUnits()).key;
});
dom.clear.addEventListener("click", () => {
  selection.clear();
  updateSelection();
  dom.builder.focus();
});
dom["review-question"].addEventListener("click", () => {
  if (state?.feedback) flipCard(dom.card.hidden);
});
dom.next.addEventListener("click", () => {
  state.feedback = null;
  saveState();
  renderPractice(true);
});
dom.restart.addEventListener("click", () => {
  dom["reset-dialog"].returnValue = "cancel";
  dom["reset-dialog"].showModal();
});
dom["reset-dialog"].addEventListener("close", () => {
  if (dom["reset-dialog"].returnValue === "restart" && deck) restartDeck();
});
dom["review-all"].addEventListener("click", restartDeck);
document.querySelector(".skip").addEventListener("click", event => {
  event.preventDefault();
  dom.main.focus();
});
document.addEventListener("keydown", event => {
  if (!deck || dom["reset-dialog"].open || event.repeat || event.altKey || event.ctrlKey
      || event.metaKey || event.shiftKey || !/^[1-4]$/.test(event.key)) return;
  const option = displayedChoices[Number(event.key) - 1];
  if (option) {
    event.preventDefault();
    answer(option.id);
  }
});
window.addEventListener("hashchange", () => updateRoute(true));
buildSelectors();
updateRoute();
