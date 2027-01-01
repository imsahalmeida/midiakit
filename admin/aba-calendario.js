/* Aba PLANNER: o que postar, entregar e fazer em cada dia.
   Junta sozinha: as entregas das parcerias, os conteúdos e os prazos dos trabalhos,
   os posts da aba Instagram e as tarefas que você adiciona à mão (tabela calendario). */
(function () {
  "use strict";
  const { esc, ic } = P;
  const TIPOS = [["gravar", "Gravar"], ["editar", "Editar"], ["postar", "Postar"]];
  const FILTROS = [["stories", "Stories"], ["feed", "Feed"], ["prazos", "Prazos"], ["tarefas", "Tarefas"]];
  const SITUACOES = [["falta", "Falta fazer"], ["pronto", "Já feito"]];
  const GRUPO = { stories: "stories", feed: "feed", postar: "feed", entrega: "prazos", prazo: "prazos", gravar: "tarefas", editar: "tarefas" };
  const formato = (op) => { const f = new Intl.DateTimeFormat("pt-BR", { ...op, timeZone: "UTC" }); return (iso) => f.format(P.isoParaData(iso)); };
  const nomeMes = formato({ month: "long", year: "numeric" }), soMes = formato({ month: "long" });
  const nomeDia = formato({ weekday: "long", day: "numeric", month: "long" }), diaSemana = formato({ weekday: "short" });
  const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const dia = (t) => (P.dataValida(t) ? String(t).slice(0, 10) : "");
  const segunda = (iso) => P.somarDias(iso, -((P.isoParaData(iso).getUTCDay() + 6) % 7));
  const andarMes = (m, n) => { const d = P.isoParaData(m + "-01"); d.setUTCMonth(d.getUTCMonth() + n); return P.dataParaIso(d).slice(0, 7); };

  let el, tarefas = [], campanhas = [], parcerias = [], meses = [];
  let ref = P.hoje(), visual = "semana", tudo = [], soltos = [];
  const ligados = { stories: true, feed: true, prazos: true, tarefas: true, falta: true, pronto: true };
  let mini = "", refDoMini = ""; // o mês do calendário pequeno, que pode andar sozinho
  const statusAntes = {}; // para desmarcar e voltar ao status certo
  const VISUAIS = [["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"]];
  try { const v = localStorage.getItem("plannerVisual"); if (VISUAIS.some((x) => x[0] === v)) visual = v; } catch (e) {}

  async function buscar() {
    const [a, b, c, d] = await Promise.all([P.ler("calendario", [["data", true]]), P.ler("campanhas"), P.ler("parcerias"), P.ler("parcerias_meses"), P.instagram.buscar()]);
    if (!b.erro && await P.trabalho.gerarMeses(b.dados)) b.dados = (await P.ler("campanhas")).dados;
    tarefas = a.dados; campanhas = b.dados; parcerias = c.dados; meses = d.dados;
  }
  async function carregar() { await buscar(); desenhar(); }
  // Para a Visão geral: os mesmos itens do planner, sempre olhando para o mês de hoje
  P.planner = {
    buscar: async () => { await buscar(); return { campanhas, parcerias, meses }; },
    itens: () => { const antes = ref; ref = P.hoje(); juntar(); const r = { tudo: [...tudo], soltos: [...soltos] }; ref = antes; juntar(); return r; }
  };

  /* ---------- Gravar ----------
     A tela muda na hora e o banco recebe uma gravação por vez. */
  let fila = Promise.resolve();
  function salvarMes(p, mes, mudar) {
    const novo = { ...P.parcerias.registro(meses, p, mes) };
    novo.feitos = [...(novo.feitos || [])]; novo.datas = { ...(novo.datas || {}) };
    mudar(novo);
    meses = meses.filter((x) => !(String(x.parceria_id) === String(p.id) && x.mes === mes)).concat(novo);
    desenhar();
    fila = fila.then(async () => {
      const r = await P.gravar("parcerias_meses", { parceria_id: p.id, mes, feitos: novo.feitos, datas: novo.datas }, "parceria_id,mes");
      if (r.erro) { await carregar(); P.toast(r.erro, true); }
      return r;
    });
    return fila;
  }
  function salvarConteudo(c, mud) {
    const r = P.trabalho.salvarConteudos(c, mud);
    desenhar();
    return r.then((x) => { if (x.erro) desenhar(); return x; });
  }
  async function salvarTarefa(x, mud) {
    const antes = { ...x };
    Object.assign(x, mud);
    desenhar();
    const r = await P.atualizar("calendario", x.id, mud);
    if (r.erro) { Object.assign(x, antes); desenhar(); P.toast(r.erro, true); }
    return r;
  }

  /* ---------- Juntar tudo no mesmo formato ----------
     tudo: o que tem dia. soltos: o que precisa de dia no mês que está na tela. */
  function juntar() {
    tudo = []; soltos = [];
    const T = P.trabalho, mes = ref.slice(0, 7), mesHoje = P.hoje().slice(0, 7);
    const por = (x) => { if (x.data) tudo.push(x); else if (!x.feito) soltos.push(x); };

    parcerias.forEach((p) => {
      const itens = P.parcerias.entregas(p), ativa = p.situacao === "ativa";
      const regs = meses.filter((r) => String(r.parceria_id) === String(p.id));
      if (!regs.some((r) => r.mes === mes)) regs.push(P.parcerias.registro(meses, p, mes));
      regs.forEach((r) => itens.forEach((item) => {
        const data = dia((r.datas || {})[item.chave]), feito = (r.feitos || []).includes(item.chave);
        if (!feito && !ativa) return;
        if (!data && (r.mes !== mes || mes < mesHoje || !P.parcerias.vale(p, mes))) return;
        const marcar = (v) => salvarMes(p, r.mes, (n) => { n.feitos = n.feitos.filter((k) => k !== item.chave); if (v) n.feitos.push(item.chave); });
        const mover = (d) => salvarMes(p, r.mes, (n) => { if (d) n.datas[item.chave] = d; else delete n.datas[item.chave]; });
        por({
          k: `p|${p.id}|${r.mes}|${item.chave}`, tipo: item.stories ? "stories" : "feed", marca: p.marca, texto: item.texto, data, feito, marcar, mover,
          p, chave: item.chave, mes: r.mes, cupom: p.cupom, link: /^https?:\/\//i.test(p.link || "") ? p.link : "",
          // Entrega de parceria recomeça todo mês: só cobra a deste mês ou a da última semana
          cobra: r.mes >= mesHoje || data >= P.somarDias(P.hoje(), -7),
          abrir: () => P.janelaEntrega({ p, item, data, feito, mudar: (m) => ("feito" in m ? marcar(m.feito) : mover(m.data)) })
        });
      }));
    });

    campanhas.forEach((c) => {
      const et = T.etapa(c);
      if (et === "Cancelado" || et === "Negociação") return;
      const marca = T.marca(c);
      T.conteudos(c).forEach((x) => {
        const data = x.data;
        if (!data && (x.vai === "entrega" || !T.emProducao(c) || mes < mesHoje || (c.serie_mes && c.serie_mes > mes))) return;
        if (!x.pronto && et === "Entregue") return;
        const k = `c|${c.id}|${x.id}`;
        por({
          k, tipo: x.vai, marca, texto: `${x.nome}${x.collab ? " em collab" : ""}${x.titulo ? ": " + x.titulo : ""}`, data, feito: x.pronto, fixa: x.fixa, cobra: true,
          nota: x.pronto || x.status === "fazer" ? "" : T.nomeStatus(c, x.status, x.vai),
          marcar: (v) => { if (v) statusAntes[k] = x.status; return salvarConteudo(c, { [x.id]: { status: v ? "pronto" : statusAntes[k] || "aprovado" } }); },
          mover: (d) => salvarConteudo(c, { [x.id]: { data: d } }),
          abrir: () => P.abrirConteudos(c, { depois: desenhar, recarregar: carregar, lista: campanhas })
        });
      });
      const prazo = dia(c.prazo);
      if (prazo) por({ k: "z|" + c.id, tipo: "prazo", marca, texto: T.presenca(c) ? [T.categoria(c), (c.presenca || {}).chegada && "chegar às " + c.presenca.chegada, (c.presenca || {}).local].filter(Boolean).join(" · ") : "Prazo do trabalho", data: prazo, feito: et === "Entregue", abrir: () => P.editarCampanha(c, carregar) });
    });

    // Posts da aba Instagram. Sem dia, só aparece o que já está pronto: as ideias ficam lá.
    P.instagram.posts.forEach((i) => {
      const data = dia(i.dia), feito = i.etapa === "Postado";
      if (!data && i.etapa !== "Pronto") return;
      const salvar = (r) => { desenhar(); return r.then((y) => { if (y.erro) { desenhar(); P.toast(y.erro, true); } return y; }); };
      por({
        k: "i|" + i.id, tipo: i.formato === "Stories" ? "stories" : "feed", marca: i.titulo, texto: [i.formato || "Post", i.hora].filter(Boolean).join(" · "), data, feito, cobra: true,
        nota: feito ? "" : i.etapa === "Pronto" ? "Pronto para postar" : i.etapa,
        marcar: (v) => salvar(P.instagram.marcar(i, v)), mover: (d) => salvar(P.instagram.salvar(i, { dia: d })), abrir: () => P.instagram.abrir(i, { depois: desenhar })
      });
    });

    tarefas.forEach((t) => {
      if (!dia(t.data)) return;
      por({
        k: "t|" + t.id, tipo: t.tipo, marca: t.titulo || "Sem título", texto: [(TIPOS.find((x) => x[0] === t.tipo) || ["", t.tipo])[1], t.marca, t.exemplo && "exemplo"].filter(Boolean).join(" · "),
        data: dia(t.data), feito: t.status === "feito", cobra: true,
        marcar: (v) => salvarTarefa(t, { status: v ? "feito" : "a fazer" }), mover: (d) => salvarTarefa(t, { data: d }), abrir: () => formTarefa(t)
      });
    });

    const ordem = ["stories", "feed", "postar", "entrega", "prazo", "gravar", "editar"];
    const comparar = (a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo) || a.marca.localeCompare(b.marca, "pt-BR");
    tudo.sort(comparar); soltos.sort(comparar);
  }
  const achar = (k) => tudo.find((x) => x.k === k) || soltos.find((x) => x.k === k);
  const aparece = (x) => ligados[GRUPO[x.tipo]] && ligados[x.feito ? "pronto" : "falta"];
  const doDia = (iso) => tudo.filter((x) => x.data === iso && aparece(x));
  const pontos = (l) => [...new Set(l.map((x) => GRUPO[x.tipo]))].map((g) => `<i class="c-${g}"></i>`).join("");

  /* ---------- Pedaços ---------- */
  const item = (x) => `<div class="pl-item i-${x.tipo} ${x.feito ? "feito" : ""}" data-k="${esc(x.k)}" ${x.mover ? 'draggable="true"' : ""}>
      ${x.marcar ? `<button type="button" class="pl-ok" data-ok aria-pressed="${x.feito}" aria-label="${x.feito ? "Desmarcar" : "Marcar como feito"}: ${esc(x.marca)}, ${esc(x.texto)}">${ic("certo")}</button>` : ""}
      <button type="button" class="pl-texto" data-abrir title="${esc(x.marca)}: ${esc(x.texto)}"><b>${esc(x.marca)}</b><small>${esc(x.texto)}${x.nota ? ` · ${esc(x.nota)}` : ""}${x.fixa ? " · data da marca" : ""}</small></button>
    </div>`;
  const itemMes = (x) => `<button type="button" class="item i-${x.tipo} ${x.feito ? "feito" : ""}" data-k="${esc(x.k)}" data-abrir ${x.mover ? 'draggable="true"' : ""} title="${esc(x.marca)}: ${esc(x.texto)}">${esc(x.marca)}</button>`;
  const botoesCopiar = (x) => (x.cupom ? `<button type="button" class="btn" data-copiar="${esc(x.cupom)}" aria-label="Copiar cupom ${esc(x.cupom)}">${ic("copiar")}${esc(x.cupom)}</button>` : "") + (x.link ? `<button type="button" class="btn" data-copiar="${esc(x.link)}" aria-label="Copiar link de ${esc(x.marca)}">${ic("copiar")}Link</button>` : "");

  // O quadro de um dia inteiro: serve para o "Hoje" do topo e para a visão de Dia
  function quadroDia(iso, l, arrasta) {
    const hoje = P.hoje(), conta = l.filter((x) => x.marcar), feitos = conta.filter((x) => x.feito).length;
    const partes = [["Stories", l.filter((x) => x.tipo === "stories")], ["Feed", l.filter((x) => GRUPO[x.tipo] === "feed")], ["Entregar e fazer", l.filter((x) => ["prazos", "tarefas"].includes(GRUPO[x.tipo]))]].filter((x) => x[1].length);
    const prox = iso >= hoje && tudo.filter((x) => x.data > iso && !x.feito && (!arrasta || aparece(x))).sort((a, b) => a.data.localeCompare(b.data))[0];
    return `<div class="pl-hoje-topo"><h2>${iso === hoje ? `Hoje, ${nomeDia(iso)}` : maiuscula(nomeDia(iso))}</h2>${conta.length ? `<span class="nota">${feitos === conta.length ? "tudo feito" : `${feitos} de ${conta.length}`}</span>` : ""}${arrasta ? `<button type="button" class="btn" data-add>${ic("mais")}Colocar neste dia</button>` : ""}</div>
      ${partes.length ? `<div class="pl-partes">${partes.map(([nome, xs]) => `<section><h3>${nome}</h3>${xs.map((x) => `<div class="pl-linha">${item(arrasta ? x : { ...x, mover: null })}${x.feito ? "" : botoesCopiar(x)}</div>`).join("")}</section>`).join("")}</div>`
        : `<p class="nota pl-nada">${iso === hoje ? "Nada marcado para hoje." : "Nada marcado para este dia."}${prox ? ` O próximo é ${esc(prox.marca)}, em ${P.dataCurta(prox.data)}.` : ""}</p>`}`;
  }
  function desenharHoje() {
    const caixa = el.querySelector("#pl-hoje");
    caixa.hidden = visual === "dia"; // na visão de Dia, o quadro grande já mostra
    caixa.innerHTML = caixa.hidden ? "" : quadroDia(P.hoje(), tudo.filter((x) => x.data === P.hoje()));
  }

  /* ---------- Do lado: o mês pequeno e o que mostrar ---------- */
  function desenharLado() {
    if (ref !== refDoMini) { refDoMini = ref; mini = ref.slice(0, 7); }
    const hoje = P.hoje(), um = mini + "-01", vazios = P.diasEntre(segunda(um), um), total = P.diasEntre(um, andarMes(mini, 1) + "-01");
    const doMes = tudo.filter((x) => x.data.slice(0, 7) === mini), tudoLigado = Object.values(ligados).every(Boolean);
    const dias = Array.from({ length: total }, (_, i) => {
      const iso = P.somarDias(um, i), l = doDia(iso);
      return `<button type="button" class="${iso === hoje ? "hoje" : ""} ${visual === "semana" && segunda(iso) === segunda(ref) ? "na-semana" : ""}" data-dia="${iso}" data-ir="${iso}" ${visual === "dia" && iso === ref ? 'aria-current="date"' : ""} aria-label="${esc(nomeDia(iso))}, ${P.plural(l.length, "item", "itens")}"><b>${i + 1}</b><span class="pl-pontos">${pontos(l)}</span></button>`;
    }).join("");
    const linha = ([v, nome], n) => `<button type="button" class="pl-filtro" data-filtro="${v}" aria-pressed="${ligados[v]}"><i class="c-${v}"></i><span>${nome}</span><b>${n}</b></button>`;
    el.querySelector("#pl-lado-dentro").innerHTML = `
      <div class="pl-mini-topo"><h2>${maiuscula(nomeMes(um))}</h2><button type="button" class="icone" data-mini="-1" aria-label="Mês anterior">${ic("esq")}</button><button type="button" class="icone" data-mini="1" aria-label="Próximo mês">${ic("dir")}</button></div>
      <div class="pl-mini">${["S", "T", "Q", "Q", "S", "S", "D"].map((d) => `<span class="sem" aria-hidden="true">${d}</span>`).join("")}${"<span></span>".repeat(vazios)}${dias}</div>
      <div class="pl-filtros" role="group" aria-label="O que mostrar"><h3>Mostrar</h3>${FILTROS.map((f) => linha(f, doMes.filter((x) => GRUPO[x.tipo] === f[0]).length)).join("")}
        <h3>Situação</h3>${SITUACOES.map((f) => linha(f, doMes.filter((x) => !!x.feito === (f[0] === "pronto")).length)).join("")}
        ${tudoLigado ? "" : '<button type="button" class="tb-dica" data-tudo>Mostrar tudo</button>'}</div>`;
    el.querySelector("#pl-lado summary span").textContent = tudoLigado ? "Calendário e filtros" : "Calendário e filtros (tem coisa escondida)";
  }

  function desenharSoltos() {
    const l = soltos.filter((x) => ligados[GRUPO[x.tipo]]), stories = l.filter((x) => x.tipo === "stories").length;
    const caixa = el.querySelector("#pl-soltos");
    caixa.hidden = !l.length;
    if (!l.length) return;
    // Muitos iguais da mesma marca viram um só, com a quantidade
    const juntos = [];
    l.forEach((x) => { const g = juntos.find((y) => y.x.tipo === x.tipo && y.x.p && y.x.p === x.p && y.x.mes === x.mes && x.tipo === "stories"); if (g) g.n++; else juntos.push({ x, n: 1 }); });
    caixa.innerHTML = `<div class="pl-soltos-topo"><h2>Sem dia em ${soMes(ref)} <span class="nota">${l.length}</span></h2>${stories ? `<button type="button" class="btn" data-distribuir>${ic("cal")}Distribuir ${P.plural(stories, "story", "stories")}</button>` : ""}</div>
      <div class="pl-chips">${juntos.map(({ x, n }) => `<button type="button" class="pl-solto i-${x.tipo}" data-k="${esc(x.k)}" data-abrir draggable="true" title="Arraste para um dia ou clique"><b>${esc(x.marca)}</b> ${n > 1 ? `${n} stories` : esc(x.texto)}</button>`).join("")}</div>`;
  }

  function desenharSemana() {
    const ini = segunda(ref), hoje = P.hoje();
    el.querySelector("#pl-grade").innerHTML = `<div class="pl-semana">${[0, 1, 2, 3, 4, 5, 6].map((i) => {
      const iso = P.somarDias(ini, i), l = doDia(iso);
      return `<section class="pl-dia ${iso === hoje ? "hoje" : iso < hoje ? "passou" : ""}" data-dia="${iso}"><header><span>${diaSemana(iso).replace(".", "")}</span><b>${P.isoParaData(iso).getUTCDate()}</b><button type="button" class="pl-mais" data-add aria-label="Adicionar em ${P.dataBR(iso)}">${ic("mais")}</button></header><div class="pl-itens">${l.map(item).join("")}</div></section>`;
    }).join("")}</div>`;
  }

  // Um dia grande, com os 7 dias da semana em cima para trocar de dia ou soltar um item
  function desenharDia() {
    const ini = segunda(ref), hoje = P.hoje();
    el.querySelector("#pl-grade").innerHTML = `<div class="pl-faixa">${[0, 1, 2, 3, 4, 5, 6].map((i) => {
      const iso = P.somarDias(ini, i), l = doDia(iso);
      return `<button type="button" class="${iso === hoje ? "hoje" : ""}" data-dia="${iso}" data-ir="${iso}" aria-pressed="${iso === ref}" aria-label="${esc(nomeDia(iso))}, ${P.plural(l.length, "item", "itens")}"><span>${diaSemana(iso).replace(".", "")}</span><b>${P.isoParaData(iso).getUTCDate()}</b><span class="pl-pontos">${pontos(l)}</span></button>`;
    }).join("")}</div><div class="bloco pl-hoje pl-umdia" data-dia="${ref}">${quadroDia(ref, doDia(ref), true)}</div>`;
  }

  function desenharMes() {
    const hoje = P.hoje(), mes = ref.slice(0, 7), ini = segunda(mes + "-01"), fim = P.somarDias(andarMes(mes, 1) + "-01", -1);
    const total = Math.ceil((P.diasEntre(ini, fim) + 1) / 7) * 7;
    let html = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((s) => `<div class="sem">${s}</div>`).join("");
    for (let i = 0; i < total; i++) {
      const iso = P.somarDias(ini, i), l = doDia(iso);
      html += `<div class="dia-c ${iso.slice(0, 7) !== mes ? "fora" : ""} ${iso === hoje ? "hoje" : ""}" data-dia="${iso}">
        <span class="n">${P.isoParaData(iso).getUTCDate()}</span>
        <button type="button" class="mais-add" data-add aria-label="Abrir ${P.dataBR(iso)}">${ic("mais")}</button>
        ${l.slice(0, 4).map(itemMes).join("")}
        ${l.length > 4 ? `<button type="button" class="ver-mais" data-add>+${l.length - 4} mais</button>` : ""}
        ${l.length ? `<span class="tem-itens">${pontos(l)}</span>` : ""}
      </div>`;
    }
    el.querySelector("#pl-grade").innerHTML = `<div class="mes">${html}</div>`;
  }

  function desenharAtrasados() {
    const hoje = P.hoje();
    const l = tudo.filter((x) => x.marcar && x.cobra && !x.feito && x.data < hoje).sort((a, b) => !!b.fixa - !!a.fixa || a.data.localeCompare(b.data));
    const caixa = el.querySelector("#pl-atras");
    caixa.hidden = !l.length;
    caixa.innerHTML = l.length ? `<h2>Ficou para trás <span class="nota">${l.length}</span></h2><ul class="atrasados">${l.map((x) => `<li data-k="${esc(x.k)}">
        <button type="button" class="pl-texto" data-abrir><b>${esc(x.marca)}</b><small>${esc(x.texto)} · era ${P.dataCurta(x.data)}</small></button>
        ${x.fixa ? '<span class="alerta vermelho">data da marca</span>' : ""}
        <span class="pl-acoes"><button type="button" class="btn" data-ok>${ic("certo")}Feito</button><button type="button" class="btn" data-hoje>Passar para hoje</button></span></li>`).join("")}</ul>` : "";
  }

  function desenhar() {
    if (!el) return;
    juntar();
    const ini = segunda(ref), fim = P.somarDias(ini, 6);
    el.querySelector("#pl-titulo").textContent = visual === "dia" ? `${Number(ref.slice(8))} de ${nomeMes(ref)}` : visual === "mes" ? maiuscula(nomeMes(ref)) : ini.slice(0, 7) === fim.slice(0, 7) ? `${Number(ini.slice(8))} a ${Number(fim.slice(8))} de ${soMes(fim)}` : `${P.dataCurta(ini)} a ${P.dataCurta(fim)}`;
    el.querySelector("#pl-agora").hidden = visual === "dia" ? ref === P.hoje() : visual === "mes" ? ref.slice(0, 7) === P.hoje().slice(0, 7) : ini === segunda(P.hoje());
    el.querySelectorAll("[data-visual]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.visual === visual));
    desenharLado();
    // Na visão de Dia, o dia vem primeiro e o "Sem dia" fica embaixo
    const grade = el.querySelector("#pl-grade"), caixaSoltos = el.querySelector("#pl-soltos");
    if (visual === "dia") grade.after(caixaSoltos); else grade.before(caixaSoltos);
    desenharHoje();
    desenharSoltos();
    ({ dia: desenharDia, semana: desenharSemana, mes: desenharMes })[visual]();
    desenharAtrasados();
  }

  /* ---------- Mudar de dia ---------- */
  function mover(x, iso) {
    if (!x || !x.mover || x.data === iso) return;
    // O que falta fazer só vai de hoje para a frente. O que já foi feito pode ir para o dia em que saiu.
    if (!x.feito && iso < P.hoje()) return P.toast("Esse dia já passou. Escolha de hoje para a frente.", true);
    if (x.fixa && x.data && !confirm(`A data de ${x.marca} foi definida pela marca. Mudar para ${P.dataBR(iso)} mesmo assim?`)) return;
    return x.mover(iso).then((r) => { if (!r.erro) P.toast(`${x.marca}: ${P.dataCurta(iso)}`); });
  }
  function marcar(x) { if (x && x.marcar) return x.marcar(!x.feito); }

  /* ---------- Distribuir os stories no mês ----------
     Espalha cada marca pelo mês, evita juntar muitos no mesmo dia e respeita os dias preferidos. */
  // escolhidas: as datas que você mudou à mão. Elas ficam, e o resto se ajeita em volta.
  function planejar(comFeed, aPartir, escolhidas) {
    const mes = ref.slice(0, 7), hoje = P.hoje(), fimMes = P.somarDias(andarMes(mes, 1) + "-01", -1);
    const inicio = aPartir > hoje ? aPartir : hoje, carga = {}, daMarca = {}, plano = [];
    tudo.forEach((x) => { if (x.tipo === "stories" || x.tipo === "feed") { carga[x.data] = (carga[x.data] || 0) + 1; daMarca[x.marca + x.data] = true; } });
    const grupos = {}, entram = soltos.filter((x) => x.tipo === "stories" || (comFeed && x.tipo === "feed"));
    entram.filter((x) => escolhidas[x.k]).forEach((x) => { const d = escolhidas[x.k]; carga[d] = (carga[d] || 0) + 1; daMarca[x.marca + d] = true; plano.push({ x, data: d }); });
    entram.filter((x) => !escolhidas[x.k]).forEach((x) => { const g = x.marca + "|" + x.tipo; (grupos[g] = grupos[g] || []).push(x); });
    // Quem tem mais entregas escolhe primeiro
    Object.values(grupos).sort((a, b) => b.length - a.length).forEach((xs) => {
      const p = xs[0].p, dias = [];
      const de = p && dia(p.inicio) > inicio ? dia(p.inicio) : inicio, ate = p && dia(p.ate) && dia(p.ate) < fimMes ? dia(p.ate) : fimMes;
      for (let d = de; d <= ate; d = P.somarDias(d, 1)) dias.push(d);
      const pref = xs[0].tipo === "stories" && p && Array.isArray(p.dias) ? p.dias : [];
      const certos = dias.filter((d) => pref.includes(P.isoParaData(d).getUTCDay())), usar = certos.length ? certos : dias;
      // Não cabe mais neste mês: fica sem data, para você escolher
      if (!usar.length) return xs.forEach((x) => plano.push({ x, data: "" }));
      xs.forEach((x, i) => {
        const ideal = (i + 0.5) * usar.length / xs.length - 0.5;
        const nota = (d, n) => Math.abs(n - ideal) * (certos.length ? 2 : 1) + (carga[d] || 0) * 2 + (daMarca[x.marca + d] ? 50 : 0);
        const data = usar.map((d, n) => [nota(d, n), d]).sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]))[0][1];
        carga[data] = (carga[data] || 0) + 1; daMarca[x.marca + data] = true;
        plano.push({ x, data });
      });
    });
    return plano.sort((a, b) => (a.data || "9999").localeCompare(b.data || "9999"));
  }

  function janelaDistribuir() {
    const temFeed = soltos.some((x) => x.tipo === "feed");
    if (!soltos.some((x) => x.tipo === "stories" || x.tipo === "feed")) return P.toast("Está tudo com dia marcado.");
    const hoje = P.hoje(), primeiro = ref.slice(0, 7) + "-01", escolhidas = {}, fora = new Set();
    let plano = [];
    const j = P.janela({
      titulo: `Distribuir em ${soMes(ref)}`,
      corpo: `<p class="nota" style="margin-top:0">Estas datas são só uma sugestão. Mude as que quiser e desmarque o que preferir deixar sem dia.</p>
        <div class="cn-espalhar"><label for="pl-inicio">📅 Sugerir a partir de</label><input type="date" id="pl-inicio" min="${hoje}" value="${primeiro > hoje ? primeiro : hoje}">${temFeed ? '<label class="pl-comfeed"><input type="checkbox" id="pl-feed">Incluir os posts do feed</label>' : ""}</div><div id="pl-plano"></div>`,
      pe: '<span style="flex:1"></span><button type="button" class="btn" data-cancelar>Cancelar</button><button type="button" class="btn principal" data-salvar>Colocar no planner</button>'
    });
    const caixa = j.el.querySelector("#pl-feed"), ok = j.el.querySelector("[data-salvar]"), lista = j.el.querySelector("#pl-plano"), inicio = j.el.querySelector("#pl-inicio");
    const entra = (y) => !fora.has(y.x.k);
    // Ao lado de cada data: o dia da semana e quantos já caem nele
    const avisar = () => {
      const l = plano.filter(entra);
      lista.querySelectorAll("[data-n]").forEach((li) => {
        const y = plano[li.dataset.n], aviso = li.querySelector("em"), passou = y.data && y.data < hoje;
        const juntos = y.data ? l.filter((z) => z.data === y.data).length + tudo.filter((z) => z.data === y.data && (z.tipo === "stories" || GRUPO[z.tipo] === "feed")).length : 0;
        li.classList.toggle("fora", !entra(y));
        aviso.textContent = !entra(y) ? "sem dia" : !y.data ? "escolha o dia" : passou ? "esse dia já passou" : diaSemana(y.data).replace(".", "") + (juntos > 1 ? `, ${juntos} no dia` : "");
        aviso.className = entra(y) && (!y.data || passou) ? "ruim" : "";
      });
      ok.disabled = !l.length;
      ok.textContent = l.length ? `Colocar ${l.length} no planner` : "Colocar no planner";
    };
    const pintar = () => {
      plano = planejar(caixa && caixa.checked, inicio.value || hoje, escolhidas);
      lista.innerHTML = plano.length ? `<ul class="pl-plano">${plano.map((y, n) => `<li data-n="${n}"><label><input type="checkbox" data-entra ${entra(y) ? "checked" : ""}><span><i class="pilula i-${y.x.tipo}">${esc(y.x.marca)}</i><small>${esc(y.x.texto)}</small></span></label><input type="date" data-quando min="${hoje}" value="${y.data}" aria-label="Dia de ${esc(y.x.marca)}, ${esc(y.x.texto)}"><em></em></li>`).join("")}</ul>` : '<p class="vazio">Nenhum story sem dia. Marque a opção acima para distribuir os posts do feed.</p>';
      avisar();
    };
    lista.addEventListener("change", (e) => {
      const li = e.target.closest("[data-n]"), y = li && plano[li.dataset.n];
      if (!y) return;
      if (e.target.matches("[data-entra]")) { if (e.target.checked) fora.delete(y.x.k); else fora.add(y.x.k); }
      else {
        // A linha fica no lugar, para você não se perder
        y.data = e.target.value;
        if (y.data >= hoje) escolhidas[y.x.k] = y.data; else delete escolhidas[y.x.k];
        if (y.data) { fora.delete(y.x.k); li.querySelector("[data-entra]").checked = true; }
      }
      avisar();
    });
    inicio.onchange = () => { if (inicio.value && inicio.value < hoje) { inicio.value = hoje; P.toast("Só dá para distribuir de hoje para a frente."); } pintar(); };
    if (caixa) caixa.onchange = pintar;
    j.el.querySelector("[data-cancelar]").onclick = j.fechar;
    ok.onclick = async () => {
      const ruim = plano.findIndex((y) => entra(y) && (!y.data || y.data < hoje));
      if (ruim >= 0) { lista.querySelector(`[data-n="${ruim}"] [data-quando]`).focus(); return P.toast("Escolha um dia de hoje para a frente, ou desmarque esse item.", true); }
      const vai = plano.filter(entra);
      ok.disabled = true;
      // Uma gravação por marca, com todos os dias dela
      const porParceria = {}, outros = [];
      vai.forEach(({ x, data }) => { if (x.p) { const g = porParceria[x.p.id + x.mes] = porParceria[x.p.id + x.mes] || { p: x.p, mes: x.mes, datas: {} }; g.datas[x.chave] = data; } else outros.push([x, data]); });
      const r = [];
      Object.values(porParceria).forEach((g) => r.push(salvarMes(g.p, g.mes, (n) => Object.assign(n.datas, g.datas))));
      outros.forEach(([x, data]) => { const atual = achar(x.k); if (atual) r.push(atual.mover(data)); });
      j.fechar();
      if (!(await Promise.all(r)).some((y) => y.erro)) P.toast(`Pronto. ${P.plural(vai.length, "item entrou", "itens entraram")} no planner.`);
    };
    pintar();
  }

  /* ---------- Um dia: o que tem, o que pode entrar e tarefa nova ---------- */
  function verDia(iso) {
    const l = doDia(iso), livres = soltos.filter((x) => ligados[GRUPO[x.tipo]]);
    if (!l.length && !livres.length) return formTarefa(null, iso);
    const j = P.janela({
      titulo: maiuscula(nomeDia(iso)),
      corpo: `<div class="dia-lista">${l.map((x) => item({ ...x, mover: null })).join("") || '<p class="nota">Nada neste dia ainda.</p>'}</div>${livres.length ? `<h4 class="tb-parte">Colocar neste dia</h4><div class="pl-chips">${livres.map((x) => `<button type="button" class="pl-solto i-${x.tipo}" data-por="${esc(x.k)}"><b>${esc(x.marca)}</b> ${esc(x.texto)}</button>`).join("")}</div>` : ""}`,
      pe: `<span style="flex:1"></span><button type="button" class="btn principal" data-nova>${ic("mais")}Nova tarefa</button>`
    });
    j.el.querySelector("[data-nova]").onclick = () => { j.fechar(); formTarefa(null, iso); };
    j.el.querySelector(".janela-corpo").addEventListener("click", (e) => {
      const b = e.target.closest("[data-por]"), k = e.target.closest("[data-k]");
      if (b) { j.fechar(); mover(achar(b.dataset.por), iso); }
      else if (k) { j.fechar(); clicar(e); }
    });
  }

  function formTarefa(x, dataInicial) {
    const sugestoes = [...new Set([...tarefas.map((i) => i.marca), ...campanhas.map(P.trabalho.marca), ...parcerias.map((p) => p.marca)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    P.formulario({
      titulo: x ? "Editar tarefa" : "Nova tarefa",
      valores: x ? { ...x, data: dia(x.data) } : { data: dataInicial || P.hoje(), tipo: "gravar", status: "a fazer" },
      campos: [
        { nome: "titulo", rotulo: "O que é", obrigatorio: true, inteiro: true, dica: "Ex.: gravar unboxing" },
        { nome: "marca", rotulo: "Marca", sugestoes },
        { nome: "tipo", rotulo: "Tipo", tipo: "lista", opcoes: TIPOS },
        { nome: "data", rotulo: "Data", tipo: "data", obrigatorio: true },
        { nome: "status", rotulo: "Status", tipo: "lista", opcoes: [["a fazer", "A fazer"], ["feito", "Feito"]] }
      ],
      aoSalvar: async (d) => {
        const r = x ? await P.atualizar("calendario", x.id, d) : await P.inserir("calendario", d);
        if (r.erro) return r.erro;
        if (x) Object.assign(x, r.dados || d); else tarefas.push(r.dados);
        desenhar();
      },
      aoApagar: x ? async () => {
        const r = await P.apagar("calendario", x.id);
        if (r.erro) return r.erro;
        tarefas = tarefas.filter((i) => i !== x);
        desenhar();
      } : null
    });
  }

  // Cliques que valem em qualquer lugar do planner. Devolve true se resolveu.
  function clicar(e) {
    const cp = e.target.closest("[data-copiar]");
    if (cp) { P.copiar(cp.dataset.copiar); return true; }
    if (e.target.closest("[data-distribuir]")) { janelaDistribuir(); return true; }
    const b = e.target.closest("[data-k]"), x = b && achar(b.dataset.k);
    if (!x) return false;
    if (e.target.closest("[data-ok]")) {
      const lugar = b.closest("#pl-hoje, #pl-grade, #pl-atras"), onde = lugar && "#" + lugar.id;
      marcar(x);
      const volta = onde && [...el.querySelectorAll(onde + " [data-k]")].find((y) => y.dataset.k === x.k);
      if (volta && volta.querySelector("[data-ok]")) volta.querySelector("[data-ok]").focus({ preventScroll: true });
    } else if (e.target.closest("[data-hoje]")) mover(x, P.hoje());
    else if (e.target.closest("[data-abrir]")) x.abrir();
    return true;
  }

  P.registrar("calendario", {
    titulo: "Planner",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `<div class="pl-tela">
        <details class="bloco pl-lado" id="pl-lado"><summary>${ic("cal")}<span></span></summary><div id="pl-lado-dentro"></div></details>
        <div class="pl-principal">
        <div class="bloco pl-hoje" id="pl-hoje"></div>
        <div class="cal-topo">
          <button type="button" class="icone" id="pl-ant" aria-label="Anterior">${ic("esq")}</button>
          <h2 id="pl-titulo"></h2>
          <button type="button" class="icone" id="pl-prox" aria-label="Próximo">${ic("dir")}</button>
          <button type="button" class="btn" id="pl-agora">Hoje</button>
          <div class="segmento" role="group" aria-label="Jeito de ver">${VISUAIS.map(([v, r]) => `<button type="button" data-visual="${v}">${r}</button>`).join("")}</div>
          <button type="button" class="btn" id="pl-celular">${ic("celular")}Levar para o celular</button>
          <button type="button" class="btn principal" id="pl-nova">${ic("mais")}Tarefa</button>
        </div>
        <div class="bloco pl-soltos" id="pl-soltos" hidden></div>
        <div id="pl-grade"></div>
        <div class="bloco pl-atras" id="pl-atras" hidden></div>
        </div></div>`;
      // No celular o calendário do lado vira uma linha que abre e fecha
      const estreito = matchMedia("(max-width: 700px)"), ajustar = () => { el.querySelector("#pl-lado").open = !estreito.matches; };
      ajustar();
      estreito.addEventListener("change", ajustar);
      const andar = (n) => { ref = visual === "dia" ? P.somarDias(ref, n) : visual === "mes" ? andarMes(ref.slice(0, 7), n) + "-01" : P.somarDias(segunda(ref), 7 * n); desenhar(); };
      el.querySelector("#pl-ant").onclick = () => andar(-1);
      el.querySelector("#pl-prox").onclick = () => andar(1);
      el.querySelector("#pl-agora").onclick = () => { ref = P.hoje(); desenhar(); };
      el.querySelector("#pl-celular").onclick = () => P.levarParaCelular();
      el.querySelector("#pl-nova").onclick = () => formTarefa(null, visual === "dia" ? ref : "");
      el.querySelectorAll("[data-visual]").forEach((b) => { b.onclick = () => {
        const antes = visual;
        visual = b.dataset.visual;
        // Saiu do mês atual para semana ou dia: mostra hoje
        if (antes === "mes" && visual !== "mes" && ref.slice(0, 7) === P.hoje().slice(0, 7)) ref = P.hoje();
        try { localStorage.setItem("plannerVisual", visual); } catch (e) {}
        desenhar();
      }; });
      el.addEventListener("click", (e) => {
        if (clicar(e)) return;
        const focar = (s) => { const b = el.querySelector(s); if (b) b.focus({ preventScroll: true }); };
        const f = e.target.closest("[data-filtro]"), m = e.target.closest("[data-mini]"), ir = e.target.closest("[data-ir]");
        if (f) { const k = f.dataset.filtro; ligados[k] = !ligados[k]; desenhar(); return focar(`[data-filtro="${k}"]`); }
        if (e.target.closest("[data-tudo]")) { Object.keys(ligados).forEach((k) => { ligados[k] = true; }); desenhar(); return focar("[data-filtro]"); }
        if (m) { mini = andarMes(mini, Number(m.dataset.mini)); desenharLado(); return focar(`[data-mini="${m.dataset.mini}"]`); }
        if (ir) {
          const onde = ir.closest("#pl-lado") ? "#pl-lado" : "#pl-grade";
          ref = ir.dataset.ir; desenhar(); focar(`${onde} [data-ir="${ref}"]`);
          if (visual === "mes") verDia(ref); // no mês, o dia clicado abre numa janelinha
          return;
        }
        const d = e.target.closest("[data-dia]");
        if (d && (visual === "mes" || e.target.closest("[data-add]"))) verDia(d.dataset.dia);
      });
      // Arrastar para outro dia
      let levando = null;
      const alvo = (d) => el.querySelectorAll("[data-dia]").forEach((x) => x.classList.toggle("alvo", x === d));
      el.addEventListener("dragstart", (e) => {
        const b = e.target.closest && e.target.closest("[data-k][draggable]");
        if (!b) return;
        levando = b.dataset.k;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "");
        b.classList.add("levando");
      });
      el.addEventListener("dragover", (e) => { const d = levando && e.target.closest("[data-dia]"); if (d) e.preventDefault(); if (levando) alvo(d); });
      el.addEventListener("drop", (e) => { const d = levando && e.target.closest("[data-dia]"); if (!d) return; e.preventDefault(); mover(achar(levando), d.dataset.dia); });
      el.addEventListener("dragend", (e) => { levando = null; alvo(null); const b = e.target.closest && e.target.closest("[data-k]"); if (b) b.classList.remove("levando"); });
      desenhar();
      await carregar();
    },
    mostrar: carregar,
    // Endereço #calendario/distribuir-2026-12, usado pelo botão das Parcerias
    abrirItem: (x) => {
      history.replaceState(null, "", "#calendario");
      if (x === "tarefa") return formTarefa(null);
      if (x.startsWith("tarefa-")) { const t = tarefas.find((y) => "tarefa-" + y.id === x); return t ? formTarefa(t) : P.toast("Essa tarefa não existe mais.", true); }
      const d = x.match(/^dia-(\d{4}-\d{2}-\d{2})$/);
      if (d) { ref = d[1]; visual = "dia"; return desenhar(); }
      const m = x.match(/^distribuir-(\d{4}-(?:0[1-9]|1[0-2]))$/);
      if (!m) return;
      ref = m[1] === P.hoje().slice(0, 7) ? P.hoje() : m[1] + "-01";
      desenhar();
      janelaDistribuir();
    }
  });
})();
