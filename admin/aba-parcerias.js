/* Aba PARCERIAS: as marcas fixas, como influ ou afiliada.
   Todo mês a lista de entregas começa do zero, então nada fica atrasado para sempre. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const FORMATOS = [["influ", "Influ"], ["afiliada", "Afiliada"], ["ambas", "Influ e afiliada"]];
  const EXPLICA = { influ: "Produto em troca de conteúdo, sem comissão", afiliada: "Só comissão pelo link ou cupom", ambas: "Produto em troca de conteúdo, mais comissão pelo link ou cupom" };
  const SITUACOES = [["ativa", "Ativa"], ["pausada", "Pausada"], ["encerrada", "Encerrada"]];
  const nomeDe = (lista, v) => (lista.find((x) => x[0] === v) || lista[0])[1];
  let el, parcerias = [], meses = [], marcas = [], mes = P.hoje().slice(0, 7), formato = "", ver = "atuais", visual = "colunas";
  try { if (localStorage.getItem("parceriasVisual") === "grade") visual = "grade"; } catch (e) {}

  const dia = (t) => (P.dataValida(t) ? String(t).slice(0, 10) : "");
  const nomeMes = (m) => { const t = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(P.isoParaData(m + "-01")); return t[0].toUpperCase() + t.slice(1); };
  const andarMes = (m, n) => { const d = P.isoParaData(m + "-01"); d.setUTCMonth(d.getUTCMonth() + n); return P.dataParaIso(d).slice(0, 7); };

  // Uma entrega por linha. "4 combos de stories" vira 4 marcações, cada uma com o seu dia.
  const UM = [[/^combos\b/i, "combo"], [/^posts\b/i, "post"], [/^fotos\b/i, "foto"], [/^v[íi]deos\b/i, "vídeo"], [/^carross[ée]is\b/i, "carrossel"], [/^sequ[êe]ncias\b/i, "sequência"]];
  const entregasDe = (p) => {
    const vistas = {}, lista = [];
    String(p.entregas || "").split("\n").map((t) => t.trim()).filter(Boolean).forEach((linha) => {
      const m = linha.match(/^(\d{1,2})\s*x?\s+(?!dias?\b|m[êe]s|horas?\b|seg|min)(.+)$/i), n = m ? Math.min(Math.max(Number(m[1]), 1), 31) : 1;
      let nome = m ? m[2] : linha;
      if (n > 1) UM.forEach(([de, para]) => { nome = nome.replace(de, para); });
      for (let i = 1; i <= n; i++) {
        vistas[linha] = (vistas[linha] || 0) + 1;
        lista.push({ texto: n > 1 ? `${nome} (${i} de ${n})` : linha, nome, chave: linha + (vistas[linha] > 1 ? " #" + vistas[linha] : ""), stories: /stor(y|ies)/i.test(linha) });
      }
    });
    return lista;
  };
  const registroDe = (lista, p, m) => lista.find((x) => String(x.parceria_id) === String(p.id) && x.mes === m) || { parceria_id: p.id, mes: m, feitos: [], comissao: 0, datas: {} };
  // A parceria valia nesse mês?
  const valeNoMes = (p, m) => (!dia(p.inicio) || dia(p.inicio).slice(0, 7) <= m) && (!dia(p.ate) || dia(p.ate).slice(0, 7) >= m);
  const faltam = (lista, p, m) => {
    if (p.situacao !== "ativa" || !valeNoMes(p, m)) return 0;
    const feitos = registroDe(lista, p, m).feitos || [];
    return entregasDe(p).filter((x) => !feitos.includes(x.chave)).length;
  };
  // O Planner usa as mesmas contas
  P.parcerias = { entregas: entregasDe, registro: registroDe, vale: valeNoMes };
  // A aba Trabalhos também mostra estes números
  P.resumoParcerias = (lista, reg, m) => {
    const reais = lista.filter((p) => !p.exemplo);
    return {
      ativas: reais.filter((p) => p.situacao === "ativa").length,
      pendentes: reais.filter((p) => faltam(reg, p, m)).length,
      comissao: reais.reduce((s, p) => s + P.num(registroDe(reg, p, m).comissao), 0)
    };
  };

  async function carregar() {
    const [a, b, c] = await Promise.all([P.ler("parcerias", [["marca", true]]), P.ler("parcerias_meses"), P.ler("marcas")]);
    parcerias = a.dados; meses = b.dados; marcas = c.dados;
    desenhar();
  }

  function avisoFim(p) {
    const d = dia(p.ate);
    if (!d || p.situacao === "encerrada") return "";
    const n = P.diasEntre(P.hoje(), d);
    if (n < 0) return `<span class="alerta vermelho">acabou em ${P.dataCurta(d)}</span>`;
    if (n <= 30) return `<span class="alerta amarelo">${n === 0 ? "acaba hoje" : `acaba em ${P.plural(n, "dia", "dias")}`}</span>`;
    return "";
  }

  function resumo() {
    const r = P.resumoParcerias(parcerias, meses, mes);
    const acabando = parcerias.filter((p) => !p.exemplo && p.situacao === "ativa" && dia(p.ate) && P.diasEntre(P.hoje(), dia(p.ate)) <= 30).length;
    el.querySelector("#pc-faixa").innerHTML = `
      <div><small>Parcerias ativas</small><strong>${r.ativas}</strong></div>
      <div><small>Com pendência no mês</small><strong>${r.pendentes}</strong></div>
      <div><small>Entrou no mês</small><strong>${P.moeda(r.comissao)}</strong></div>
      <div><small>Para renovar</small><strong>${acabando}</strong><em>acabam em até 30 dias</em></div>`;
  }

  // Cupom para copiar, e link que abre direto
  const cupomELink = (p, classe) => {
    const link = /^https?:\/\//i.test(p.link || "") ? p.link : "";
    return p.cupom || link ? `<div class="${classe}pc-links">${p.cupom ? `<button type="button" class="btn" data-copiar="${esc(p.cupom)}" title="Copiar cupom"><span aria-hidden="true">🎟️</span><b>${esc(p.cupom)}</b>${ic("copiar")}</button>` : ""}${link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">🔗</span>Abrir link</a><button type="button" class="btn" data-copiar="${esc(link)}">${ic("copiar")}Copiar link</button>` : ""}</div>` : "";
  };
  const pct = (p) => (P.num(p.comissao_pct) > 0 ? P.num(p.comissao_pct).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%" : "");
  function cartao(p) {
    const r = registroDe(meses, p, mes), feitos = r.feitos || [], lista = entregasDe(p), vale = valeNoMes(p, mes);
    const prontas = lista.filter((x) => feitos.includes(x.chave)).length;
    return `<article class="bloco pc-cartao ${p.situacao !== "ativa" ? "parada" : ""}" data-id="${esc(p.id)}">
      <div class="pc-topo"><h2>${esc(p.marca)}</h2>${p.exemplo ? '<span class="tag-exemplo">exemplo</span>' : ""}<button type="button" class="icone" data-editar aria-label="Editar ${esc(p.marca)}" title="Editar">${ic("lapis")}</button></div>
      <div class="pc-etiquetas"><span class="pilula ${p.formato === "afiliada" ? "t-conteudo" : "t-publicidade"}">${nomeDe(FORMATOS, p.formato)}</span>${p.situacao !== "ativa" ? `<span class="pilula">${nomeDe(SITUACOES, p.situacao)}</span>` : ""}${avisoFim(p)}</div>
      <p class="pc-explica">${EXPLICA[p.formato] || ""}</p>
      ${p.formato === "influ" ? "" : pct(p) ? `<p class="pc-pct"><strong>${pct(p)}</strong> de comissão 💸</p>` : p.situacao === "encerrada" ? "" : '<p class="pc-pct"><button type="button" class="tb-dica" data-editar>colocar a porcentagem da comissão</button></p>'}
      ${p.ganho ? `<p class="pc-ganho"><small>🎁 Eu ganho</small>${esc(p.ganho)}</p>` : ""}
      ${cupomELink(p, "")}
      ${p.situacao === "encerrada" ? "" : !vale ? '<p class="nota">Fora do período desta parceria neste mês.</p>' : `
        ${lista.length ? `<div class="pc-mes"><small>${prontas === lista.length ? "Tudo feito neste mês" : `${prontas} de ${lista.length} neste mês`}</small><div class="progresso"><i style="width:${Math.round(prontas / lista.length * 100)}%"></i></div></div>
        ${lista.map((x) => { const d = dia((r.datas || {})[x.chave]), feito = feitos.includes(x.chave); return `<div class="pc-item"><label class="check"><input type="checkbox" data-feito="${esc(x.chave)}" ${feito ? "checked" : ""}><span><span class="t">${esc(x.texto)}</span></span></label>${feito && !d ? "" : `<button type="button" class="tb-dica" data-dia="${esc(x.chave)}" aria-label="Dia de ${esc(x.texto)}">${d ? P.dataCurta(d) : "escolher dia"}</button>`}</div>`; }).join("")}
        ${p.situacao === "ativa" && mes >= P.hoje().slice(0, 7) && lista.some((x) => x.stories && !feitos.includes(x.chave) && !(r.datas || {})[x.chave]) ? `<a class="tb-dica pc-planner" href="#calendario/distribuir-${mes}">${ic("cal")}Distribuir os stories no planner</a>` : ""}` : p.formato === "afiliada" ? "" : '<p class="nota">Sem entrega fixa por mês.</p>'}`}
      ${(p.situacao === "encerrada" || p.formato === "influ") && !P.num(r.comissao) ? "" : `<label class="pc-comissao"><span>💰 Entrou no mês (R$)</span><input type="number" min="0" step="0.01" inputmode="decimal" data-comissao value="${P.num(r.comissao) || ""}" placeholder="0,00"></label>`}
      ${p.obs ? `<p class="nota pc-obs">📝 ${esc(p.obs)}</p>` : ""}
    </article>`;
  }

  const emColunas = (l) => [FORMATOS[0], FORMATOS[2], FORMATOS[1]].map(([v, r]) => {
    const itens = l.filter((p) => p.formato === v);
    return `<section class="pc-coluna" data-coluna="${v}"><header><h2>${r}</h2><span class="nota">${itens.length}</span><p class="nota">${EXPLICA[v]}</p></header>${itens.length ? `<div class="tb-rolar" aria-label="${r}">${itens.map(cartao).join("")}</div>` : '<p class="vazio">Nenhuma marca aqui.</p>'}</section>`;
  }).join("");

  // Grade sem buracos: cada cartão ocupa só a própria altura, e o de baixo sobe para encaixar
  function encaixar() {
    const l = el.querySelectorAll(".pc-grade > .pc-cartao");
    l.forEach((c) => { const alto = c.getBoundingClientRect().height; if (alto) c.style.gridRowEnd = "span " + Math.ceil(alto + 14); });
  }

  function desenhar() {
    if (!el) return;
    resumo();
    el.querySelector("#pc-mes").textContent = nomeMes(mes);
    el.querySelector("#pc-hoje").hidden = mes === P.hoje().slice(0, 7);
    el.querySelectorAll("[data-ver]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.ver === ver));
    el.querySelectorAll("[data-formato]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.formato === formato));
    const l = parcerias.filter((p) => (ver === "encerradas") === (p.situacao === "encerrada") && (visual === "colunas" || !formato || p.formato === formato || p.formato === "ambas"))
      // Primeiro quem tem pendência; pausadas no fim
      .sort((a, b) => (a.situacao === "pausada") - (b.situacao === "pausada") || !!faltam(meses, b, mes) - !!faltam(meses, a, mes) || a.marca.localeCompare(b.marca, "pt-BR"));
    const area = el.querySelector("#pc-lista"), colunas = visual === "colunas" && l.length > 0, alturas = P.rolagemDasColunas(area);
    el.querySelectorAll("[data-visual]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.visual === visual));
    // Nas colunas cada tipo já tem a sua, então o filtro de tipo não faz falta
    el.querySelector("#pc-tipos").hidden = visual === "colunas";
    area.className = colunas ? "pc-colunas" : "pc-grade";
    area.innerHTML = l.length ? (colunas ? emColunas(l) : l.map(cartao).join("")) :
      `<div class="bloco pc-vazio"><p class="vazio">${parcerias.length ? "Nenhuma parceria com esse filtro." : "Nenhuma parceria ainda. Clique em \"Nova parceria\" para cadastrar a primeira marca."}</p></div>`;
    if (colunas) P.limitarColunas(area, alturas); else encaixar();
  }

  /* ---------- Gravar o mês ----------
     Uma gravação por vez: marcar várias caixinhas rápido não perde nenhuma. */
  let fila = Promise.resolve();
  function gravarMes(p, mud) {
    const antes = registroDe(meses, p, mes), novo = { ...antes, ...mud };
    meses = meses.filter((x) => !(String(x.parceria_id) === String(p.id) && x.mes === novo.mes)).concat(novo);
    fila = fila.then(async () => {
      const r = await P.gravar("parcerias_meses", { parceria_id: novo.parceria_id, mes: novo.mes, feitos: novo.feitos, comissao: novo.comissao, datas: novo.datas || {} }, "parceria_id,mes");
      if (!r.erro) return;
      P.toast(r.erro, true);
      await carregar();
    });
    return fila;
  }

  // Troca só o cartão mexido, para a tela não pular
  function redesenharCartao(p) {
    resumo();
    const velho = el.querySelector(`[data-id="${CSS.escape(String(p.id))}"]`);
    if (velho) velho.outerHTML = cartao(p);
    const area = el.querySelector("#pc-lista");
    if (visual === "grade") encaixar(); else P.limitarColunas(area, P.rolagemDasColunas(area));
  }

  /* ---------- Uma entrega: dia, cupom e link à mão. O Planner abre a mesma janela. ---------- */
  P.janelaEntrega = ({ p, item, data, feito, mudar }) => {
    const j = P.janela({
      titulo: p.marca,
      corpo: `<form class="campos"><p class="inteiro pl-oque"><b>${esc(item.texto)}</b>${feito ? ' <span class="pilula pago">Feito</span>' : ""}</p>
        ${cupomELink(p, "inteiro ")}
        <div class="inteiro"><label for="en-data">📅 Dia</label><input type="date" id="en-data" value="${data}"></div>${p.obs ? `<p class="inteiro nota pc-obs">${esc(p.obs)}</p>` : ""}</form>`,
      pe: `${data ? '<button type="button" class="btn" data-tirar>Tirar do dia</button>' : ""}<span style="flex:1"></span><button type="button" class="btn" data-feito>${feito ? "Desmarcar" : `${ic("check")}Feito`}</button><button type="button" class="btn principal" data-salvar>Salvar dia</button>`
    });
    const q = (s) => j.el.querySelector(s), ir = (m) => { j.fechar(); mudar(m); };
    q("form").onsubmit = (e) => { e.preventDefault(); q("[data-salvar]").click(); };
    q("[data-salvar]").onclick = () => ir({ data: q("#en-data").value });
    q("[data-feito]").onclick = () => ir({ feito: !feito });
    if (data) q("[data-tirar]").onclick = () => ir({ data: "" });
    j.el.querySelectorAll("[data-copiar]").forEach((b) => { b.onclick = () => P.copiar(b.dataset.copiar); });
  };
  P.copiar = async (t) => {
    try { await navigator.clipboard.writeText(t); P.toast("Copiado"); }
    catch (x) { P.toast("Não consegui copiar. O texto é: " + t, true); }
  };
  const SEMANA = [[1, "seg"], [2, "ter"], [3, "qua"], [4, "qui"], [5, "sex"], [6, "sáb"], [0, "dom"]];

  function formParceria(p) {
    const j = P.formulario({
      titulo: p ? "Editar parceria" : "Nova parceria",
      valores: p ? { ...p, comissao_pct: P.num(p.comissao_pct) || "", inicio: dia(p.inicio), ate: dia(p.ate) } : { formato: formato || "influ", situacao: "ativa" },
      campos: [
        { nome: "marca", rotulo: "🏷️ Marca", obrigatorio: true, sugestoes: [...new Set(marcas.map((m) => m.nome).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")) },
        { nome: "formato", rotulo: "✨ Como você atua", tipo: "lista", opcoes: FORMATOS },
        { nome: "comissao_pct", rotulo: "💸 Minha comissão (%)", tipo: "dinheiro", dica: "Ex.: 10", inteiro: true },
        { nome: "ganho", rotulo: "🎁 O que eu ganho", inteiro: true, dica: "Ex.: 10% por venda + produtos todo mês" },
        { nome: "cupom", rotulo: "🎟️ Nome do cupom", dica: "Ex.: SARAH10" },
        { nome: "link", rotulo: "🔗 Link do cupom", tipo: "link", dica: "Cole aqui o link que já vai com o cupom" },
        { nome: "entregas", rotulo: "🎬 O que entrego todo mês (uma coisa por linha)", tipo: "area" },
        { nome: "inicio", rotulo: "📅 Começou em", tipo: "data" },
        { nome: "ate", rotulo: "⏳ Vale até", tipo: "data" },
        { nome: "situacao", rotulo: "💛 Situação", tipo: "lista", opcoes: SITUACOES, inteiro: true },
        { nome: "obs", rotulo: "📝 Observação", tipo: "area" }
      ],
      aoSalvar: async (d) => {
        if (d.link && !/^https?:\/\//i.test(d.link)) {
          if (/^[a-z][a-z0-9+.-]*:/i.test(d.link) || /\s/.test(d.link) || !d.link.includes(".")) return "O link precisa começar com http:// ou https://.";
          d.link = "https://" + d.link;
        }
        if (d.inicio && d.ate && d.ate < d.inicio) return "A data \"Vale até\" está antes do começo.";
        if (d.comissao_pct > 100) return "A comissão vai de 0 a 100%.";
        // Permuta não tem comissão. E sem a coluna no banco, o resto continua salvando.
        if (d.formato === "influ") d.comissao_pct = 0;
        if (!d.comissao_pct && !(p && "comissao_pct" in p)) delete d.comissao_pct;
        d.dias = [...j.el.querySelectorAll("#pc-dias [aria-pressed=true]")].map((b) => Number(b.dataset.d));
        const r = p ? await P.atualizar("parcerias", p.id, d) : await P.inserir("parcerias", d);
        if (r.erro) return r.erro;
        if (p) Object.assign(p, r.dados || d); else parcerias.push(r.dados);
        desenhar();
      },
      aoApagar: p ? async () => {
        const r = await P.apagar("parcerias", p.id);
        if (r.erro) return r.erro;
        parcerias = parcerias.filter((x) => x !== p);
        meses = meses.filter((x) => String(x.parceria_id) !== String(p.id));
        desenhar();
      } : null
    });
    const campo = (n) => j.el.querySelector("#f-" + n);
    campo("entregas").placeholder = "1 Reels em collab\n4 combos de stories";
    // Mostra como o texto vai virar marcações, e os dias preferidos quando tem stories
    const marcados = p && Array.isArray(p.dias) ? p.dias : [];
    campo("entregas").insertAdjacentHTML("afterend", `<p class="pc-explica" id="pc-conta" aria-live="polite"></p><div id="pc-dias"><label>📲 Melhores dias para os stories (se a marca preferir)</label><div class="tb-pacotes">${SEMANA.map(([d, n]) => `<button type="button" class="chip" data-d="${d}" aria-pressed="${marcados.includes(d)}">${n}</button>`).join("")}</div></div>`);
    j.el.querySelector("#pc-dias").onclick = (e) => { const b = e.target.closest("[data-d]"); if (b) b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); };
    const contar = () => {
      const l = entregasDe({ entregas: campo("entregas").value }), s = l.filter((x) => x.stories).length, f = l.length - s;
      j.el.querySelector("#pc-conta").textContent = l.length ? `Por mês: ${[s && P.plural(s, "marcação de stories", "marcações de stories"), f && P.plural(f, "outra entrega", "outras entregas")].filter(Boolean).join(" e ")}.` : "Pode escrever a quantidade na frente, como no exemplo.";
      j.el.querySelector("#pc-dias").hidden = !s;
    };
    campo("entregas").addEventListener("input", contar);
    contar();
    // Explica o tipo escolhido e mostra só o que faz sentido. O que já tem algo escrito nunca some.
    campo("formato").insertAdjacentHTML("afterend", '<p class="pc-explica" id="pc-tipo" aria-live="polite"></p>');
    const ajustar = () => {
      const f = campo("formato").value;
      j.el.querySelector("#pc-tipo").textContent = EXPLICA[f];
      campo("ganho").placeholder = { influ: "Ex.: produtos todo mês", afiliada: "Ex.: 10% por venda", ambas: "Ex.: produtos todo mês + 10% por venda" }[f];
      campo("comissao_pct").closest("div").hidden = f === "influ";
      campo("entregas").closest("div").hidden = f === "afiliada" && !campo("entregas").value.trim();
    };
    campo("formato").addEventListener("change", ajustar);
    ajustar();
  }

  P.registrar("parcerias", {
    titulo: "Parcerias",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `
        <div class="faixa" id="pc-faixa"></div>
        <div class="bloco-topo">
          <div class="pc-navega"><button type="button" class="icone" data-mes="-1" aria-label="Mês anterior">${ic("esq")}</button><b id="pc-mes"></b><button type="button" class="icone" data-mes="1" aria-label="Próximo mês">${ic("dir")}</button><button type="button" class="btn" id="pc-hoje">Este mês</button></div>
          <div class="segmento" role="group" aria-label="Jeito de ver"><button type="button" data-visual="colunas">Colunas</button><button type="button" data-visual="grade">Grade</button></div>
          <div class="segmento" role="group" aria-label="Tipo de parceria" id="pc-tipos"><button type="button" data-formato="">Todas</button><button type="button" data-formato="influ">Influ</button><button type="button" data-formato="afiliada">Afiliada</button></div>
          <div class="segmento" role="group" aria-label="Mostrar"><button type="button" data-ver="atuais">Atuais</button><button type="button" data-ver="encerradas">Encerradas</button></div>
          <span style="flex:1"></span>
          <button type="button" class="btn principal" id="pc-novo">${ic("mais")}Nova parceria</button>
        </div>
        <div class="pc-grade" id="pc-lista"><p class="vazio">Carregando...</p></div>`;
      el.querySelectorAll("[data-mes]").forEach((b) => { b.onclick = () => { mes = andarMes(mes, Number(b.dataset.mes)); desenhar(); }; });
      el.querySelector("#pc-hoje").onclick = () => { mes = P.hoje().slice(0, 7); desenhar(); };
      el.querySelectorAll("[data-formato]").forEach((b) => { b.onclick = () => { formato = b.dataset.formato; desenhar(); }; });
      el.querySelectorAll("[data-ver]").forEach((b) => { b.onclick = () => { ver = b.dataset.ver; desenhar(); }; });
      el.querySelectorAll("[data-visual]").forEach((b) => { b.onclick = () => { visual = b.dataset.visual; try { localStorage.setItem("parceriasVisual", visual); } catch (e) {} desenhar(); }; });
      // A janela mudou de tamanho ou as letras chegaram: encaixa de novo
      new ResizeObserver(() => { if (visual === "grade") encaixar(); }).observe(el.querySelector("#pc-lista"));
      if (document.fonts) document.fonts.ready.then(() => { if (visual === "grade") encaixar(); });
      el.querySelector("#pc-novo").onclick = () => formParceria(null);
      const lista = el.querySelector("#pc-lista");
      const doEvento = (e) => { const c = e.target.closest("[data-id]"); return c && parcerias.find((x) => String(x.id) === c.dataset.id); };
      lista.addEventListener("click", (e) => {
        const p = doEvento(e);
        if (!p) return;
        if (e.target.closest("[data-editar]")) return formParceria(p);
        const bd = e.target.closest("[data-dia]");
        if (bd) {
          const chave = bd.dataset.dia, item = entregasDe(p).find((x) => x.chave === chave), r = registroDe(meses, p, mes);
          return P.janelaEntrega({ p, item, data: dia((r.datas || {})[chave]), feito: (r.feitos || []).includes(chave), mudar: (m) => {
            const a = registroDe(meses, p, mes), datas = { ...(a.datas || {}) }, feitos = (a.feitos || []).filter((x) => x !== chave);
            if ("data" in m) { if (m.data) datas[chave] = m.data; else delete datas[chave]; }
            if ("feito" in m ? m.feito : (a.feitos || []).includes(chave)) feitos.push(chave);
            gravarMes(p, { datas, feitos });
            redesenharCartao(p);
          } });
        }
        const b = e.target.closest("[data-copiar]");
        if (b) P.copiar(b.dataset.copiar);
      });
      lista.addEventListener("change", (e) => {
        const p = doEvento(e);
        if (!p) return;
        if (e.target.matches("[data-feito]")) {
          const chave = e.target.dataset.feito, feitos = (registroDe(meses, p, mes).feitos || []).filter((x) => x !== chave);
          if (e.target.checked) feitos.push(chave);
          gravarMes(p, { feitos });
          redesenharCartao(p);
          const volta = [...el.querySelectorAll(`[data-id="${CSS.escape(String(p.id))}"] [data-feito]`)].find((x) => x.dataset.feito === chave);
          if (volta) volta.focus({ preventScroll: true });
        } else if (e.target.matches("[data-comissao]")) {
          gravarMes(p, { comissao: Math.max(0, Math.round(P.num(e.target.value) * 100) / 100) }).then(() => P.toast("Salvo"));
          resumo();
        }
      });
      await carregar();
    },
    mostrar: carregar,
    abrirItem: (id) => {
      if (id === "nova") return formParceria(null);
      const p = parcerias.find((x) => String(x.id) === id);
      if (p) formParceria(p); else P.toast("Essa parceria não existe mais.", true);
    }
  });
})();
