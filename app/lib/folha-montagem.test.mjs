// Rode: node --test app/lib/folha-montagem.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { folhaDaFicha, normalizarFolha, htmlDaFicha, htmlDaFolhaA4 } from "./folha-montagem.mjs";

const fichas = [{ id: "arroz", nome_receita: "Arroz branco (base)", rendimento_unidade: "kg" }];
const burger = {
  id: "b", nome_receita: "Cheeseburger bacon", rendimento_porcoes: 1, rendimento_unidade: "porcao",
  padrao_montagem: "1. Pão tostado embaixo\n2. Carne\nPasso 3: queijo e bacon",
  fichas_ingredientes: [
    { insumo_id: "pao", quantidade: 1, unidade: "un", insumos: { nome: "Pão brioche", unidade_medida: "un" } },
    { insumo_id: "carne", quantidade: 0.15, unidade: "kg", insumos: { nome: "Blend bovino", unidade_medida: "kg" } },
    { subficha_id: "arroz", quantidade: 0.1, unidade: "kg" },
  ],
};

test("folhaDaFicha: título, itens em g e passos sem número repetido", () => {
  const f = folhaDaFicha(burger, fichas);
  assert.equal(f.titulo.texto, "Cheeseburger bacon");
  assert.equal(f.titulo.marca, "amarelo", "título com marca-texto por padrão");
  const itens = f.blocos.filter((b) => b.tipo === "item").map((b) => b.texto);
  assert.deepEqual(itens, ["1 un · Pão brioche", "150 g · Blend bovino", "100 g · Arroz branco"]);
  assert.deepEqual(f.blocos.filter((b) => b.tipo === "passo").map((b) => b.texto), ["Pão tostado embaixo", "Carne", "queijo e bacon"]);
});

test("htmlDaFicha: sem custo, escapa texto e aplica marca-texto e sublinhado", () => {
  const f = normalizarFolha({ titulo: { texto: "X <b>", marca: "verde", sublinhado: true }, blocos: [{ tipo: "item", texto: "Item & cia" }] });
  const h = htmlDaFicha(f);
  assert.match(h, /X &lt;b&gt;/);
  assert.match(h, /background:#A7F3C0/);
  assert.match(h, /text-decoration:underline/);
  assert.doesNotMatch(h, /R\$/);
});

test("htmlDaFolhaA4: duas fichas com linha de corte; uma ficha sem corte", () => {
  const um = htmlDaFolhaA4([{ folha: folhaDaFicha(burger, fichas) }]);
  const dois = htmlDaFolhaA4([{ folha: folhaDaFicha(burger, fichas) }, { folha: folhaDaFicha(burger, fichas) }]);
  assert.match(um, /size:A4 portrait/);
  assert.equal((um.match(/<div class="fm-corte"/g) || []).length, 0);
  assert.equal((dois.match(/<div class="fm-corte"/g) || []).length, 1);
});
