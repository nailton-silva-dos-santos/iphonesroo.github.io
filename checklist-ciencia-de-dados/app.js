"use strict";

const byId = id => document.getElementById(id);
const items = new Map(trilhas.flatMap(track => track.items.map(item => [item.id, item])));
const normalize = value => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const formatDate = new Intl.DateTimeFormat("pt-BR", {dateStyle: "short", timeStyle: "short"});
let state = {concluidos: {}, historico: []};
let connected = false;
const saving = new Set();
let historyLimit = 10;
const STORAGE_KEY = "checklist-ciencia-dados-v1";

function render() {
  const completed = [...items.keys()].filter(id => state.concluidos[id]).length;
  const progress = byId("progress");
  progress.max = items.size;
  progress.value = completed;
  byId("total").textContent = `${completed} de ${items.size} concluídos · ${Math.round(100 * completed / items.size)}%`;
  const list = byId("tracks");
  const expanded = new Set([...list.querySelectorAll("details[open]")].map(el => el.id));
  const focusId = document.activeElement?.dataset.item;
  list.replaceChildren();
  const query = normalize(byId("search").value.trim());
  const kind = byId("type").value;
  const filter = byId("filter").value;
  for (const track of trilhas) {
    const matches = track.items.filter(item => {
      const done = Boolean(state.concluidos[item.id]);
      const text = normalize(`${track.title} ${item.title} ${item.detail || ""}`);
      return text.includes(query) && (!kind || item.kind === kind)
        && (!filter || done === (filter === "done"));
    });
    if (!matches.length) continue;
    const section = document.createElement("details");
    section.id = track.slug;
    section.open = expanded.has(track.slug) || Boolean(query || kind || filter);
    const summary = document.createElement("summary");
    summary.textContent = track.title;
    const counter = document.createElement("span");
    counter.className = "count";
    counter.textContent = `${track.items.filter(item => state.concluidos[item.id]).length}/${track.items.length}`;
    summary.append(counter);
    section.append(summary);
    for (const type of ["Vídeos", "Leituras"]) {
      const groupItems = matches.filter(item => item.kind === type);
      if (!groupItems.length) continue;
      const group = document.createElement("div");
      group.className = "group";
      const heading = document.createElement("h2");
      heading.textContent = type;
      group.append(heading);
      for (const item of groupItems) group.append(createRow(item));
      section.append(group);
    }
    list.append(section);
  }
  if (!list.childElementCount) list.textContent = "Nenhum conteúdo corresponde aos filtros.";
  if (focusId) {
    [...list.querySelectorAll("input")].find(input => input.dataset.item === focusId)?.focus();
  }
  renderHistory();
}

function createRow(item) {
  const row = document.createElement("div");
  const done = Boolean(state.concluidos[item.id]);
  row.className = done ? "row done" : "row";
  const label = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = done;
  box.disabled = !connected || saving.has(item.id);
  box.dataset.item = item.id;
  box.addEventListener("change", () => save(item.id, box));
  const copy = document.createElement("span");
  const title = document.createElement("span");
  title.className = "item-title";
  title.textContent = item.title;
  copy.append(title);
  if (item.detail) {
    const detail = document.createElement("small");
    detail.textContent = item.detail;
    copy.append(detail);
  }
  label.append(box, copy);
  const link = document.createElement("a");
  link.href = item.url;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = item.kind === "Vídeos" ? "Assistir ↗" : "Ler ↗";
  link.setAttribute("aria-label", `${link.textContent} ${item.title}`);
  row.append(label, link);
  return row;
}

function renderHistory() {
  const list = byId("history");
  list.start = state.historico.length;
  list.replaceChildren();
  for (const event of state.historico.slice(-historyLimit).reverse()) {
    const row = document.createElement("li");
    row.textContent = `${formatDate.format(new Date(event.data))} · ${event.concluido ? "Concluído" : "Desmarcado"} · ${items.get(event.id)?.title || event.id}`;
    list.append(row);
  }
  byId("empty-history").textContent = state.historico.length ? "" : "Nenhuma marcação registrada.";
  byId("more").hidden = state.historico.length <= historyLimit;
}

async function save(id, box) {
  const checked = box.checked;
  saving.add(id);
  box.disabled = true;
  try {
    if ((id in state.concluidos) !== checked) {
      const now = new Date().toISOString();
      if (checked) state.concluidos[id] = now;
      else delete state.concluidos[id];
      state.historico.push({id, concluido: checked, data: now});
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    byId("status").textContent = "Progresso salvo neste navegador.";
  } catch {
    byId("status").textContent = "Não foi possível salvar neste navegador. Verifique o espaço disponível.";
  } finally {
    saving.delete(id);
    render();
  }
}

function exportProgress() {
  const blob = new Blob([JSON.stringify(state, null, 2) + "\n"], {type: "application/json"});
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "progresso-checklist-ciencia-de-dados.json";
  link.click();
  URL.revokeObjectURL(link.href);
  byId("status").textContent = "Arquivo de progresso baixado.";
}

async function importProgress(file) {
  try {
    const imported = JSON.parse(await file.text());
    if (!imported || typeof imported !== "object" || !imported.concluidos || !Array.isArray(imported.historico)) throw new Error();
    const valid = Object.fromEntries(Object.entries(imported.concluidos).filter(([id, date]) => items.has(id) && typeof date === "string"));
    const history = imported.historico.filter(event => event && items.has(event.id) && typeof event.concluido === "boolean" && typeof event.data === "string");
    state = {concluidos: valid, historico: history};
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    byId("status").textContent = "Progresso importado e salvo neste navegador.";
    render();
  } catch {
    byId("status").textContent = "Não foi possível importar. Selecione um JSON exportado por este checklist.";
  }
}

for (const id of ["search", "type", "filter"]) byId(id).addEventListener("input", render);
byId("more").addEventListener("click", () => {
  historyLimit += 20;
  renderHistory();
});
byId("export").addEventListener("click", exportProgress);
byId("import-file").addEventListener("change", event => {
  const file = event.target.files?.[0];
  if (file) importProgress(file);
  event.target.value = "";
});

async function load() {
  try {
    if (location.protocol === "file:") throw new Error();
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) state = JSON.parse(saved);
    else {
      const response = await fetch("index.json", {cache: "no-store"});
      if (!response.ok) throw new Error();
      state = await response.json();
    }
    connected = true;
    byId("status").textContent = "As marcações ficam salvas neste navegador. Use exportar/importar para transferir entre aparelhos.";
  } catch {
    byId("status").textContent = "Não foi possível carregar o progresso deste navegador.";
  }
  byId("tracks").append(Object.assign(document.createElement("details"), {id: trilhas[0].slug, open: true}));
  render();
}

load();
