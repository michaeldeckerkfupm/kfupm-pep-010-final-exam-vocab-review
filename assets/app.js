"use strict";

const { books, decks } = window.VOCABULARY;
const dom = Object.fromEntries(
  [...document.querySelectorAll("[id]")].map(element => [element.id, element])
);
const unitOrder = books.flatMap(book => book.units.map(unit => unit.id));
const sessionStorageFallback = new Map();
const storagePrefix = "vocabulary-review:v1:";
const savedSelection = readStorage("selection", []);
let selection = new Set(Array.isArray(savedSelection) ? savedSelection.filter(id => unitOrder.includes(id)) : []);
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
  const total = units.reduce((sum, id) => sum + decks[id].length, 0);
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
  dom["selection-count"].replaceChildren(element("strong", "", countLabel(total, "card")),
    document.createTextNode(" · " + countLabel(units.length, "unit")));
  dom["selection-list"].replaceChildren(...describeUnits(units).map(label => element("div", "", label)));
  const saved = total > 0 ? readStorage("deck:" + units.join(","), null) : null;
  const action = saved?.first && Object.keys(saved.first).length ? "Resume review" : "Start review";
  dom.start.textContent = action;
  dom.start.disabled = !total;
  dom.clear.hidden = !total;
  dom["word-list"].hidden = !total;
  if (dom["word-list"].open) renderWordList(units);
  if (save) writeStorage("selection", units);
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

function freshState() {
  return {
    queue: shuffled([...deck.cards.keys()], Math.floor(Math.random() * 4294967296)),
    known: [], first: {}, misses: {}, feedback: null
  };
}

function restoreState(raw) {
  if (!raw || !Array.isArray(raw.known) || !Array.isArray(raw.queue)) return freshState();
  const known = new Set(raw.known.filter(id => deck.cards.has(id)));
  const queue = new Set(raw.queue.filter(id => deck.cards.has(id) && !known.has(id)));
  for (const id of deck.cards.keys()) {
    if (!known.has(id)) queue.add(id);
  }
  const first = {};
  const misses = {};
  for (const [id, question] of deck.cards) {
    if (question.choices.some(option => option.id === raw.first?.[id])) first[id] = raw.first[id];
    if (Number.isSafeInteger(raw.misses?.[id]) && raw.misses[id] > 0) misses[id] = raw.misses[id];
  }
  const response = raw.feedback;
  const feedbackQuestion = deck.cards.get(response?.id);
  const validFeedback = feedbackQuestion?.choices.some(option => option.id === response.answer)
    && known.has(response.id) === (response.answer === feedbackQuestion.key);
  return { queue: [...queue], known: [...known], first, misses, feedback: validFeedback ? response : null };
}

function saveState() {
  writeStorage(deck.storageKey, state);
}

function currentRoute() {
  const hash = location.hash;
  if (!hash.startsWith("#deck=")) return [];
  const requested = new Set(hash.slice(6).split(","));
  return unitOrder.filter(id => requested.has(id));
}

function updateRoute(moveFocus = false) {
  const ids = currentRoute();
  if (!ids.length) {
    deck = null;
    dom.builder.hidden = false;
    dom.practice.hidden = true;
    updateSelection(false);
    if (moveFocus) {
      window.scrollTo(0, 0);
      dom["builder-title"].focus({ preventScroll: true });
    }
    return;
  }
  selection = new Set(ids);
  updateSelection();
  const cards = ids.flatMap(id => decks[id]);
  deck = {
    cards: new Map(cards.map(question => [question.id, question])),
    storageKey: "deck:" + ids.join(",")
  };
  state = restoreState(readStorage(deck.storageKey, null));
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

function renderPractice(moveFocus) {
  const total = deck.cards.size;
  const known = state.known.length;
  dom.remaining.textContent = countLabel(state.queue.length, "card") + " remaining";
  dom["known-count"].textContent = `${known} / ${total} cleared`;
  dom.progress.max = total;
  dom.progress.value = known;
  dom.restart.disabled = !Object.keys(state.first).length;
  dom.card.hidden = true;
  dom.result.hidden = true;
  dom.finished.hidden = true;
  displayedChoices = [];

  if (state.feedback) {
    const question = deck.cards.get(state.feedback.id);
    const right = question.choices.find(option => option.id === question.key);
    const picked = question.choices.find(option => option.id === state.feedback.answer);
    const isRight = right.id === picked.id;
    dom.result.dataset.outcome = isRight ? "correct" : "missed";
    dom["result-source"].textContent = sourceLabel(question);
    dom["result-title"].textContent = isRight ? "Correct" : "Incorrect";
    fillSentence(dom["completed-sentence"], question.stem, right.text);
    dom["result-detail"].hidden = isRight;
    dom["result-detail"].textContent = isRight ? "" : `You chose “${picked.text}”.`;
    const pageLabel = /[,–]/.test(question.page) ? "pp." : "p.";
    const readingRef = `${pageLabel} ${question.page}`;
    dom.reference.textContent = question.connection
      ? `${question.connection} See ${readingRef}.`
      : `Textbook: ${question.term} · ${readingRef}`;
    dom.next.textContent = state.queue.length ? "Next card" : "See results";
    dom.result.hidden = false;
    if (moveFocus) dom["result-title"].focus();
    return;
  }

  const question = deck.cards.get(state.queue[0]);
  if (!question) {
    const firstCorrect = [...deck.cards.values()].filter(item => state.first[item.id] === item.key).length;
    dom["first-try"].textContent = `${firstCorrect} of ${total} correct on the first try.`;
    dom.finished.hidden = false;
    if (moveFocus) dom["finished-title"].focus();
    return;
  }

  const misses = state.misses[question.id] || 0;
  const right = question.choices.find(option => option.id === question.key);
  displayedChoices = shuffled(question.choices.filter(option => option.id !== question.key), question.seed + misses);
  displayedChoices.splice((question.slot + misses) % 4, 0, right);
  dom["card-source"].textContent = sourceLabel(question);
  fillSentence(dom.question, question.stem);
  dom.options.replaceChildren(...displayedChoices.map((option, index) => {
    const button = element("button", "option");
    button.type = "button";
    button.append(element("span", "option-label", "ABCD"[index]), element("span", "", option.text));
    button.addEventListener("click", () => answer(option.id));
    return button;
  }));
  dom.card.hidden = false;
  if (moveFocus) dom.question.focus();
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
  }
  state.feedback = { id, answer: optionId };
  saveState();
  renderPractice(true);
}

function restartDeck() {
  state = freshState();
  saveState();
  renderPractice(true);
}

dom["word-list"].addEventListener("toggle", () => {
  if (dom["word-list"].open) renderWordList(selectedUnits());
});
dom.start.addEventListener("click", () => {
  if (selection.size) window.location.hash = "deck=" + selectedUnits().join(",");
});
dom.clear.addEventListener("click", () => {
  selection.clear();
  updateSelection();
  dom["builder-title"].focus();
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
