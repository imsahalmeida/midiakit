/* Aba FINANCEIRO: quanto entrou, quanto falta e de onde vem.
   Os valores vêm sozinhos de Trabalhos e Parcerias. Aqui você só anota o que não passou por lá:
   outras entradas e gastos (tabela financeiro). */
(function () {
  "use strict";
  const { esc, ic } = P;
  // Cada categoria tem sempre a mesma cor: [nome, classe]
  const CATS = [["UGC", "ugc"], ["Influ", "influ"], ["Figuração", "figura"], ["Parcerias", "parc"], ["Modelo", "modelo"], ["Outros", "outros"]];
  const DE_ENTRADA = ["Outros", "Modelo", "Figuração", "UGC", "Influ"], DE_GASTO = ["Equipamento", "Produção", "Transporte", "Assinaturas", "Impostos", "Outros"];
  const VERES = [["recebido", "Recebido"], ["receber", "A receber"], ["gastos", "Gastos"]];
  const JEITOS = [["cat", "Categoria"], ["marca", "Marca"], ["origem", "Origem"]];
  const dia = (t) => (P.dataValida(t) ? String(t).slice(0, 10) : "");
  const classe = (cat) => (CATS.find((c) => c[0] === cat) || CATS[CATS.length - 1])[1];
  const formato = (op) => { const f = new Intl.DateTimeFormat("pt-BR", { ...op, timeZone: "UTC" }); return (m) => f.format(P.isoParaData(m + "-01")); };
  const nomeMes = formato({ month: "long" }), mesCurto = (m) => formato({ month: "short" })(m).replace(".", "");
  const curto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
  const soma = (l) => Math.round(l.reduce((s, x) => s + x.valor, 0) * 100) / 100;

  let el, avulsos = [], base = { campanhas: [], parcerias: [], meses: [] };
  let ano = P.hoje().slice(0, 4), mes = "", cat = "", ver = "recebido", jeito = "cat", todos = false;

  async function carregar() {
    const [b, f] = await Promise.all([P.planner.buscar(), P.ler("financeiro", [["data", false]])]);
    base = b; avulsos = f.dados;
    desenhar();
  }

  /* ---------- Junta tudo numa lista só ----------
     Permuta, exemplo e trabalho sem valor não entram na conta. */
  function juntar() {
    const T = P.trabalho, hoje = P.hoje(), recebido = [], receber = [], gastos = [];
    base.campanhas.filter((c) => !c.exemplo && !c.permuta && P.num(c.valor) > 0).forEach((c) => {
      const x = { k: "t|" + c.id, quem: T.marca(c), detalhe: T.titulo(c) || T.entregas(c), cat: T.categoria(c), origem: c.origem || "Não marcado", valor: P.num(c.valor) };
      if (T.pago(c)) recebido.push({ ...x, data: dia(c.pago_em) });
      else if (T.faltaReceber(c) || T.emProducao(c)) {
        const data = dia(c.pagamento_previsto), entregue = T.faltaReceber(c);
        receber.push({ ...x, data, entregue, estado: !entregue ? "producao" : data && data < hoje ? "atrasado" : "entregue" });
      }
    });
    base.meses.filter((m) => P.num(m.comissao) > 0).forEach((m) => {
      const p = base.parcerias.find((y) => String(y.id) === String(m.parceria_id));
      // Só o mês é conhecido, não o dia
      if (p && !p.exemplo) recebido.push({ k: `p|${p.id}|${m.mes}`, quem: p.marca, detalhe: "Total do mês na parceria", cat: "Parcerias", origem: "Parcerias", valor: P.num(m.comissao), data: m.mes + "-01", soMes: true });
    });
    avulsos.forEach((a) => {
      const x = { k: "a|" + a.id, quem: a.descricao, detalhe: a.obs || "", cat: a.categoria || "Outros", origem: "Anotado aqui", valor: P.num(a.valor), data: dia(a.data) };
      (a.tipo === "gasto" ? gastos : recebido).push(x);
    });
    return { recebido, receber, gastos };
  }
  // A Visão geral soma também as entradas anotadas aqui
  P.financeiro = { entradasDoMes: (lista, m) => lista.filter((a) => a.tipo === "entrada" && dia(a.data).startsWith(m)).reduce((s, a) => s + P.num(a.valor), 0) };

  /* ---------- Desenho ---------- */
  const pilula = (c) => `<span class="fn-cat"><i class="fn-${classe(c)}"></i>${esc(c)}</span>`;
  function desenhar() {
    if (!el) return;
    const tudo = juntar(), hoje = P.hoje(), daCat = (l) => l.filter((x) => !cat || x.cat === cat);
    const noAno = (x) => x.data.startsWith(ano), noTempo = (x) => x.data.startsWith(mes || ano);
    const recebido = daCat(tudo.recebido), receber = daCat(tudo.receber), gastos = tudo.gastos;
    const entrou = recebido.filter(noTempo), saiu = gastos.filter(noTempo), entregues = receber.filter((x) => x.entregue), atrasados = entregues.filter((x) => x.estado === "atrasado"), producao = receber.filter((x) => !x.entregue);
    const quando = mes ? nomeMes(mes) : ano, sobrou = soma(entrou) - soma(saiu);

    // Só categorias que têm algum valor viram botão
    const usadas = CATS.filter(([c]) => c === cat || [...tudo.recebido, ...tudo.receber].some((x) => x.cat === c));
    el.querySelector("#fn-ano").textContent = ano;
    const anos = [...tudo.recebido, ...tudo.gastos, ...tudo.receber].map((x) => x.data.slice(0, 4)).filter(Boolean), esteAno = hoje.slice(0, 4);
    el.querySelector('[data-ano="-1"]').disabled = ![...anos, esteAno].some((a) => a < ano);
    el.querySelector('[data-ano="1"]').disabled = ![...anos, esteAno].some((a) => a > ano);
    el.querySelector("#fn-cats").innerHTML = [["", "Tudo"], ...usadas.map(([c]) => [c, c])].map(([v, r]) => `<button type="button" data-cat="${v}" aria-pressed="${cat === v}">${r}</button>`).join("");

    el.querySelector("#fn-faixa").innerHTML = `
      <div><small>Recebido em ${quando}</small><strong>${P.moeda(soma(entrou))}</strong><em>${P.plural(entrou.length, "entrada", "entradas")}</em></div>
      <div><small>Entregue, falta receber</small><strong>${P.moeda(soma(entregues))}</strong><em>${atrasados.length ? `${P.moeda(soma(atrasados))} atrasado` : entregues.length ? "nada atrasado" : "tudo recebido"}</em></div>
      <div><small>Ainda em produção</small><strong>${P.moeda(soma(producao))}</strong><em>${P.plural(producao.length, "trabalho", "trabalhos")}</em></div>
      <div><small>Gastos em ${quando}</small><strong>${P.moeda(soma(saiu))}</strong><em>${cat ? "de todas as categorias" : `${sobrou < 0 ? "faltou" : "sobrou"} ${P.moeda(Math.abs(sobrou))}`}</em></div>`;

    /* Gráfico: o ano inteiro. O previsto é o que tem data para cair de hoje em diante. */
    const previsto = receber.filter((x) => noAno(x) && x.data >= hoje);
    const colunas = Array.from({ length: 12 }, (_, i) => {
      const m = `${ano}-${String(i + 1).padStart(2, "0")}`, l = recebido.filter((x) => x.data.startsWith(m));
      return { m, total: soma(l), prev: soma(previsto.filter((x) => x.data.startsWith(m))), partes: CATS.map(([c, cl]) => [c, cl, soma(l.filter((x) => x.cat === c))]).filter((p) => p[2]) };
    });
    const maior = Math.max(...colunas.map((c) => c.total + c.prev)), alt = (v) => (maior ? (v / maior) * 100 : 0).toFixed(2);
    const doAno = recebido.filter(noAno), comValor = colunas.filter((c) => c.total).length;
    el.querySelector("#fn-resumo").textContent = comValor ? `média de ${P.moeda(soma(doAno) / comValor)} nos meses em que entrou dinheiro` : "";
    el.querySelector("#fn-grafico").innerHTML = maior ? `<div class="fn-barras">${colunas.map((c, i) => `<button type="button" class="fn-col ${c.m === hoje.slice(0, 7) ? "hoje" : ""}" data-mes="${c.m}" aria-pressed="${mes === c.m}" aria-label="${nomeMes(c.m)}: recebido ${P.moeda(c.total)}${c.prev ? `, previsto ${P.moeda(c.prev)}` : ""}">
        <span class="fn-area"><span class="fn-valor">${c.total ? curto.format(c.total < 1000 ? Math.round(c.total) : c.total) : ""}</span><span class="fn-pilha" style="height:${alt(c.total + c.prev)}%">${c.prev ? `<i class="fn-prev" style="flex:${c.prev}"></i>` : ""}${[...c.partes].reverse().map(([, cl, v]) => `<i class="fn-${cl}" style="flex:${v}"></i>`).join("")}</span></span>
        <span class="fn-mes">${mesCurto(c.m)}</span>
        ${c.total || c.prev ? `<span class="fn-dica ${i > 8 ? "fim" : i < 3 ? "ini" : ""}" aria-hidden="true"><b>${nomeMes(c.m)}</b>${c.partes.map(([n, cl, v]) => `<span><i class="fn-${cl}"></i>${n}<em>${P.moeda(v)}</em></span>`).join("")}${c.prev ? `<span><i class="fn-prev"></i>Previsto<em>${P.moeda(c.prev)}</em></span>` : ""}</span>` : ""}</button>`).join("")}</div>
      <div class="fn-legenda">${CATS.filter(([c]) => doAno.some((x) => x.cat === c)).map(([c]) => pilula(c)).join("")}${previsto.length ? '<span class="fn-cat"><i class="fn-prev"></i>Previsto</span>' : ""}<span class="nota">Clique num mês para ver só ele.</span></div>`
      : `<p class="vazio">Nada recebido em ${ano}${cat ? ` em ${esc(cat)}` : ""}.</p>`;

    /* De onde vem */
    const chave = { cat: "cat", marca: "quem", origem: "origem" }[jeito], mapa = new Map();
    entrou.forEach((x) => { const k = String(x[chave]).trim(), id = k.toLowerCase(), g = mapa.get(id) || { nome: k, l: [] }; g.l.push(x); mapa.set(id, g); });
    const grupos = [...mapa.values()].map((g) => ({ ...g, total: soma(g.l) })).sort((a, b) => b.total - a.total), total = soma(entrou);
    el.querySelectorAll("[data-jeito]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.jeito === jeito));
    el.querySelector("#fn-onde").innerHTML = grupos.length ? `<ul class="fn-grupos">${grupos.slice(0, 8).map((g) => `<li><div><b>${esc(g.nome)}</b><strong>${P.moeda(g.total)}</strong></div><div class="fn-trilho"><i class="${jeito === "cat" ? "fn-" + classe(g.nome) : "fn-neutro"}" style="width:${total ? (g.total / total) * 100 : 0}%"></i></div><small class="nota">${total ? Math.round((g.total / total) * 100) : 0}% · ${P.plural(g.l.length, "entrada", "entradas")}${g.l.length > 1 ? `, média de ${P.moeda(g.total / g.l.length)}` : ""}</small></li>`).join("")}</ul>${grupos.length > 8 ? `<p class="nota" style="margin:10px 0 0">e mais ${grupos.length - 8}, que somam ${P.moeda(soma(grupos.slice(8).map((g) => ({ valor: g.total }))))}</p>` : ""}`
      : `<p class="nota" style="margin:0">Nada recebido em ${quando}.</p>`;

    desenharLista({ entrou, receber, saiu, semData: recebido.filter((x) => !x.data), quando });
  }

  /* ---------- Histórico ---------- */
  function linha(x, modo) {
    const atraso = x.estado === "atrasado" ? `<span class="alerta vermelho">${P.plural(P.diasEntre(x.data, P.hoje()), "dia", "dias")} de atraso</span>` : "";
    return `<li class="fn-linha" data-k="${esc(x.k)}"><span class="fn-data">${x.soMes ? "no mês" : x.data ? P.dataCurta(x.data) : "sem data"}</span>
      <button type="button" class="fn-quem" data-abrir><b>${esc(x.quem)}</b>${x.detalhe ? `<small>${esc(x.detalhe)}</small>` : ""}</button>
      <span class="fn-tipo">${modo === "gastos" ? `<span class="pilula">${esc(x.cat)}</span>` : pilula(x.cat)}${atraso}${modo === "receber" && x.entregue ? '<button type="button" class="tb-dica" data-cobrar>Escrever cobrança</button>' : ""}</span>
      <strong>${modo === "gastos" ? "- " : ""}${P.moeda(x.valor)}</strong>
      ${modo === "receber" ? (x.entregue ? `<button type="button" class="btn tb-acao" data-recebi>${ic("check")}Recebi</button>` : "<span></span>") : ""}</li>`;
  }
  function desenharLista(d) {
    el.querySelectorAll("[data-ver]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.ver === ver));
    const recente = (a, b) => b.data.localeCompare(a.data), antes = (a, b) => (a.data || "9999").localeCompare(b.data || "9999");
    let grupos = [];
    if (ver === "receber") {
      const l = [...d.receber].sort(antes), fimMes = P.hoje().slice(0, 7) + "-31", e = (f) => l.filter((x) => x.entregue && f(x));
      grupos = [["Atrasado, hora de cobrar", e((x) => x.estado === "atrasado")], ["Para cair este mês", e((x) => x.estado !== "atrasado" && x.data && x.data <= fimMes)], ["Para cair depois", e((x) => x.data > fimMes)], ["Entregue, sem data para cair", e((x) => !x.data)], ["Ainda em produção", l.filter((x) => !x.entregue)]];
    } else {
      const l = [...(ver === "gastos" ? d.saiu : d.entrou)].sort(recente), meses = [...new Set(l.map((x) => x.data.slice(0, 7)))];
      grupos = [...(ver === "recebido" ? [["Pagos sem data, abra e preencha o dia", d.semData]] : []), ...meses.map((m) => [nomeMes(m).replace(/^./, (c) => c.toUpperCase()), l.filter((x) => x.data.startsWith(m))])];
    }
    grupos = grupos.filter((g) => g[1].length);
    const mostra = todos || ver === "receber" ? grupos : grupos.slice(0, 4);
    el.querySelector("#fn-filtro").innerHTML = mes && ver !== "receber" ? `<button type="button" class="chip" data-tirar-mes>${esc(d.quando)}<span aria-hidden="true">×</span></button>` : "";
    const vazio = { recebido: `Nada recebido em ${d.quando}. Quando você marcar um trabalho como recebido, ele aparece aqui sozinho.`, receber: "Nada para receber agora.", gastos: `Nenhum gasto anotado em ${d.quando}.` }[ver];
    el.querySelector("#fn-lista").innerHTML = (ver === "receber" && grupos.length ? '<p class="nota" style="margin:0 0 6px">Mostra tudo o que está em aberto, de qualquer mês.</p>' : "") + (mostra.map(([t, l]) => `<section class="fn-grupo"><header><h3>${t}</h3><span>${P.moeda(soma(l))}</span></header><ul>${l.map((x) => linha(x, ver)).join("")}</ul></section>`).join("") || `<p class="vazio">${vazio}</p>`)
      + (grupos.length > mostra.length ? `<button type="button" class="btn" data-todos style="margin-top:12px">Mostrar ${P.plural(grupos.length - mostra.length, "mês anterior", "meses anteriores")}</button>` : "");
  }

  /* ---------- Entradas e gastos anotados aqui ---------- */
  function formAvulso(a, tipo) {
    const gasto = tipo === "gasto", op = gasto ? DE_GASTO : DE_ENTRADA;
    P.formulario({
      titulo: `${a ? "Editar" : "Anotar"} ${gasto ? "gasto" : "entrada"}`,
      valores: a ? { ...a, data: dia(a.data) } : { data: P.hoje(), categoria: !gasto && DE_ENTRADA.includes(cat) ? cat : gasto ? "Equipamento" : "Outros" },
      campos: [
        { nome: "descricao", rotulo: gasto ? "Com o quê" : "De quem ou de onde veio", obrigatorio: true, inteiro: true },
        { nome: "valor", rotulo: "Valor (R$)", tipo: "dinheiro" },
        { nome: "data", rotulo: "Dia", tipo: "data", obrigatorio: true },
        { nome: "categoria", rotulo: "Categoria", tipo: "lista", inteiro: true, opcoes: op.map((x) => [x, x]) },
        { nome: "obs", rotulo: "Observação", tipo: "area" }
      ],
      aoSalvar: async (d) => {
        if (!d.valor) return "Coloque o valor.";
        if (d.valor > 9999999) return "Esse valor está alto demais. Confira os números.";
        if (d.descricao.length > 200) return "A descrição pode ter até 200 letras.";
        if (d.data < "2000-01-01" || d.data > P.hoje()) return "Escolha um dia que já aconteceu, até hoje.";
        const l = { ...d, tipo }, r = a ? await P.atualizar("financeiro", a.id, l) : await P.inserir("financeiro", l);
        if (r.erro) return r.erro;
        if (a) Object.assign(a, r.dados || l); else avulsos.unshift(r.dados);
        // Mostra o que acabou de entrar
        ano = d.data.slice(0, 4); ver = gasto ? "gastos" : "recebido";
        if (mes && !d.data.startsWith(mes)) mes = "";
        if (!gasto && cat && cat !== d.categoria) cat = "";
        desenhar();
      },
      aoApagar: a ? async () => {
        const r = await P.apagar("financeiro", a.id);
        if (r.erro) return r.erro;
        avulsos = avulsos.filter((x) => x !== a);
        desenhar();
      } : null
    });
  }
  function abrir(k) {
    const [tipo, id] = k.split("|");
    if (tipo === "p") { location.hash = "#parcerias"; return; }
    if (tipo === "a") { const a = avulsos.find((x) => String(x.id) === id); return a && formAvulso(a, a.tipo); }
    const c = base.campanhas.find((x) => String(x.id) === id);
    if (c) P.editarCampanha(c, carregar);
  }
  async function recebi(k, botao) {
    const c = base.campanhas.find((x) => "t|" + x.id === k);
    if (!c) return;
    botao.disabled = true;
    const r = await P.atualizar("campanhas", c.id, { pagamento: "pago", pago_em: P.hoje() });
    if (r.erro) { botao.disabled = false; return P.toast(r.erro, true); }
    Object.assign(c, r.dados || { pagamento: "pago", pago_em: P.hoje() });
    desenhar();
    P.toast(`Recebido! ${P.moeda(c.valor)} de ${P.trabalho.marca(c)}`);
  }
  function baixar() {
    const t = juntar(), daCat = (x) => !cat || x.cat === cat, noTempo = (x) => !x.data || x.data.startsWith(mes || ano);
    const l = [...t.recebido.filter((x) => daCat(x) && noTempo(x)).map((x) => ["Recebido", x]), ...t.receber.filter(daCat).map((x) => [{ atrasado: "Atrasado", entregue: "A receber", producao: "Em produção" }[x.estado], x]), ...t.gastos.filter(noTempo).map((x) => ["Gasto", x])];
    if (!l.length) return P.toast("Não tem nada para baixar.", true);
    P.baixarCsv("financeiro-" + (mes || ano), ["Situação", "Data", "De quem", "Detalhe", "Categoria", "Origem", "Valor"],
      l.map(([s, x]) => [s, x.soMes ? `${x.data.slice(5, 7)}/${x.data.slice(0, 4)}` : P.dataBR(x.data), x.quem, x.detalhe, x.cat, s === "Gasto" ? "" : x.origem, (s === "Gasto" ? -x.valor : x.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })]));
  }

  P.registrar("financeiro", {
    titulo: "Financeiro",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `<div class="fn-topo"><div class="fn-anos"><button type="button" class="icone" data-ano="-1" aria-label="Ano anterior">${ic("esq")}</button><h2 id="fn-ano"></h2><button type="button" class="icone" data-ano="1" aria-label="Próximo ano">${ic("dir")}</button></div>
          <div class="segmento" id="fn-cats" role="group" aria-label="Categoria"></div><span class="fn-vao"></span>
          <button type="button" class="btn" data-baixar>${ic("baixar")}Baixar CSV</button><button type="button" class="btn" data-novo="gasto">${ic("mais")}Gasto</button><button type="button" class="btn principal" data-novo="entrada">${ic("mais")}Entrada</button></div>
        <div class="faixa" id="fn-faixa"></div>
        <div class="fn-grade"><section class="bloco"><div class="bloco-topo"><h2>Recebido <i>mês a mês</i></h2><span class="nota" id="fn-resumo"></span></div><div id="fn-grafico"></div></section>
          <section class="bloco"><div class="bloco-topo"><h2>De onde <i>vem</i></h2><div class="segmento" role="group" aria-label="Separar por">${JEITOS.map(([v, r]) => `<button type="button" data-jeito="${v}">${r}</button>`).join("")}</div></div><div id="fn-onde"></div></section></div>
        <section class="bloco"><div class="bloco-topo"><h2>Histórico</h2><span id="fn-filtro"></span><div class="segmento" role="group" aria-label="O que mostrar">${VERES.map(([v, r]) => `<button type="button" data-ver="${v}">${r}</button>`).join("")}</div></div><div id="fn-lista"></div></section>`;
      el.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        const d = b.dataset, k = b.closest("[data-k]"), focar = (s) => { const x = el.querySelector(s); if (x) x.focus({ preventScroll: true }); };
        if (d.novo) return formAvulso(null, d.novo);
        if ("baixar" in d) return baixar();
        if ("abrir" in d) return abrir(k.dataset.k);
        if ("cobrar" in d) { const c = base.campanhas.find((x) => "t|" + x.id === k.dataset.k); return c && P.mensagem({ marca: { nome: P.trabalho.marca(c) }, trabalho: c, tipo: "cobranca" }); }
        if ("recebi" in d) return recebi(k.dataset.k, b);
        if (d.ano) { ano = String(Number(ano) + Number(d.ano)); mes = ""; todos = false; return desenhar(); }
        if ("cat" in d) { cat = d.cat; desenhar(); return focar(`[data-cat="${cat}"]`); }
        if (d.mes) { mes = mes === d.mes ? "" : d.mes; desenhar(); return focar(`[data-mes="${d.mes}"]`); }
        if (d.jeito) { jeito = d.jeito; return desenhar(); }
        if (d.ver) { ver = d.ver; todos = false; return desenhar(); }
        if ("tirarMes" in d) { mes = ""; return desenhar(); }
        if ("todos" in d) { todos = true; desenhar(); }
      });
      desenhar();
      await carregar();
    },
    mostrar: carregar,
    abrirItem: (id) => {
      if (id === "entrada" || id === "gasto") return formAvulso(null, id);
      const a = avulsos.find((x) => String(x.id) === id);
      if (a) formAvulso(a, a.tipo); else P.toast("Essa anotação não existe mais.", true);
    }
  });
})();
