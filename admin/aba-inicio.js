/* Aba VISÃO GERAL: o seu dia em uma tela só, e a meta de marcas.
   Não guarda quase nada: junta o que já está nas outras abas. Só a meta fica em painel_config. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const PERIODOS = [["dia", "Por dia"], ["semana", "Por semana"], ["mes", "Por mês"]];
  const NESTE = { dia: "hoje", semana: "nesta semana", mes: "neste mês" };
  const formato = (op) => new Intl.DateTimeFormat("pt-BR", { ...op, timeZone: "UTC" });
  const dataLonga = formato({ weekday: "long", day: "numeric", month: "long" }), semanaCurta = formato({ weekday: "short" }), nomeMes = formato({ month: "long" });
  const emBrasilia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
  const horaAgora = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const juntarFrase = (l) => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " e " + l[l.length - 1];
  const dia = (t) => (P.dataValida(t) ? String(t).slice(0, 10) : "");

  let el, marcas = [], config = {}, avulsos = [], base = { campanhas: [], parcerias: [], meses: [] }, acendeu = -1;

  async function carregar() {
    const [b, m, c, f] = await Promise.all([P.planner.buscar(), P.ler("marcas", [["criado_em", false]]), P.ler("painel_config"), P.ler("financeiro")]);
    avulsos = f.dados; base = b; marcas = m.dados; config = (c.dados[0] && c.dados[0].dados) || {};
    desenhar();
  }

  /* ---------- Meta de marcas ----------
     Conta cada marca nova que você cadastrou. As que chegaram pelo site não entram, porque foram elas que te procuraram. */
  function prospectadas() {
    const hoje = P.hoje(), periodo = config.periodo || "semana";
    const inicio = periodo === "dia" ? hoje : periodo === "mes" ? hoje.slice(0, 7) + "-01" : P.somarDias(hoje, -((P.isoParaData(hoje).getUTCDay() + 6) % 7));
    return marcas.filter((m) => !m.exemplo && m.origem !== "site" && m.criado_em && emBrasilia.format(new Date(m.criado_em)) >= inicio).length;
  }
  function metaHtml() {
    const meta = P.num(config.meta_marcas), n = prospectadas(), periodo = config.periodo || "semana", falta = meta - n;
    const ceu = meta && meta <= 40 ? `<div class="vg-ceu" aria-hidden="true">${Array.from({ length: Math.min(40, Math.max(meta, n)) }, (_, i) => `<i class="${i < n ? "acesa" : ""} ${i === acendeu ? "nova" : ""}"></i>`).join("")}</div>`
      : meta ? `<div class="progresso" style="margin:12px 0"><i style="width:${Math.min(100, n / meta * 100)}%"></i></div>` : "";
    return `<section class="bloco vg-meta"><div class="vg-cab"><h2>Marcas para <i>conquistar</i></h2><button type="button" class="tb-dica" data-meta>${meta ? "Mudar meta" : "Definir meta"}</button></div>
      <p class="vg-placar"><b>${n}</b><span>${meta ? `de ${P.plural(meta, "marca", "marcas")} ${NESTE[periodo]}` : `${n === 1 ? "marca nova" : "marcas novas"} ${NESTE[periodo]}`}</span></p>${ceu}
      <p class="nota" style="margin:0">${!meta ? "Escolha quantas marcas você quer chamar. Cada uma acende uma estrela." : falta > 0 ? `${falta === 1 ? "Falta" : "Faltam"} ${falta} para bater a meta.` : "Meta batida! Daqui para a frente é bônus."}</p>
      <form class="vg-nova"><input name="marca" maxlength="200" autocomplete="off" placeholder="Nome da marca que você chamou" aria-label="Nome da marca que você chamou"><button class="btn principal">${ic("mais")}Marcar</button>
        <label class="vg-lembrar">Me lembrar de retomar <select name="retorno">${[[0, "não precisa"], ...P.retomar.DIAS.map((n) => [n, `em ${n} dias`])].map(([v, r]) => `<option value="${v}" ${v === diasRetorno() ? "selected" : ""}>${r}</option>`).join("")}</select></label></form></section>`;
  }
  const diasRetorno = () => (config.retorno_dias == null ? 5 : P.num(config.retorno_dias));
  async function novaMarca(form) {
    const campo = form.elements.marca, nome = campo.value.trim();
    if (!nome) return campo.focus();
    const ja = marcas.find((m) => String(m.nome || "").trim().toLowerCase() === nome.toLowerCase());
    if (ja) return P.toast(`${ja.nome} já está nas suas marcas.`, true);
    const b = form.querySelector("button");
    b.disabled = true;
    const r = await P.inserir("marcas", { nome, situacao: "lead", ultimo_contato: P.hoje(), ...(diasRetorno() ? { retomar_em: P.retomar.daquiA(diasRetorno()) } : {}) });
    b.disabled = false;
    if (r.erro) return P.toast(r.erro, true);
    acendeu = prospectadas();
    marcas.unshift(r.dados);
    desenhar();
    acendeu = -1;
    el.querySelector(".vg-nova input").focus();
    P.toast(prospectadas() === P.num(config.meta_marcas) ? "Meta batida!" : `${nome} foi para as suas marcas`);
  }
  // Só aparece quando chegou a hora de voltar a falar com alguém
  function retomarHtml() {
    const l = P.retomar.devidas(marcas), hoje = P.hoje();
    return !l.length ? "" : `<section class="bloco"><div class="vg-cab"><h2>Para <i>retomar</i> <span class="nota">${l.length}</span></h2><a href="#marcas/retomar">Contatos</a></div>
      <ul class="vg-retomar">${l.slice(0, 5).map((m) => { const n = P.diasEntre(P.retomar.retomarEm(m), hoje); return `<li data-marca="${esc(m.id)}"><a class="oque" href="#marcas/${esc(m.id)}"><b>${esc(m.nome) || "sem nome"}</b><small>${esc(m.retomar_obs) || (dia(m.ultimo_contato) ? `último contato ${P.dataCurta(m.ultimo_contato)}` : "voltar a falar")}${n ? ` · era há ${P.plural(n, "dia", "dias")}` : ""}</small></a>${P.retomar.botoesContato(m)}<button type="button" class="btn" data-retomar>${ic("certo")}Falei</button></li>`; }).join("")}</ul>${l.length > 5 ? `<p class="nota" style="margin:10px 0 0">e mais ${l.length - 5} em Marcas</p>` : ""}</section>`;
  }
  // Prazo de uso em anúncios acabando: hora de cobrar a renovação
  function usoHtml() {
    const T = P.trabalho, l = T.usoVencendo(base.campanhas);
    return !l.length ? "" : `<section class="bloco"><div class="vg-cab"><h2>Uso em <i>anúncios</i> <span class="nota">${l.length}</span></h2></div>
      <ul class="vg-retomar">${l.slice(0, 5).map((c) => `<li data-uso="${esc(c.id)}"><button type="button" class="oque" data-resolver><b>${esc(T.marca(c))}</b><small>${esc([T.titulo(c) || T.entregas(c), T.uso(c).texto].filter(Boolean).join(" · "))}</small></button><button type="button" class="btn" data-resolver>Resolver</button></li>`).join("")}</ul>${l.length > 5 ? `<p class="nota" style="margin:10px 0 0">e mais ${l.length - 5} em Trabalhos</p>` : ""}</section>`;
  }
  function formMeta() {
    P.formulario({
      titulo: "Meta de marcas", valores: { meta_marcas: config.meta_marcas || "", periodo: config.periodo || "semana" },
      campos: [{ nome: "meta_marcas", rotulo: "Quantas marcas", tipo: "numero", obrigatorio: true }, { nome: "periodo", rotulo: "Contar", tipo: "lista", opcoes: PERIODOS }],
      aoSalvar: async (d) => {
        if (!d.meta_marcas || d.meta_marcas > 1000) return "Escolha um número de 1 a 1000.";
        const r = await P.guardarConfig(d);
        if (r.erro) return r.erro;
        config = r.dados;
        desenhar();
      }
    });
  }

  /* ---------- Desenho ---------- */
  function desenhar() {
    if (!el) return;
    const T = P.trabalho, hoje = P.hoje(), h = horaAgora(), { tudo, soltos } = P.planner.itens();
    const deHoje = tudo.filter((x) => x.data === hoje), fazer = deHoje.filter((x) => !x.feito);
    const trabalhos = base.campanhas.filter((c) => !c.exemplo), soma = (l) => l.reduce((s, c) => s + P.num(c.valor), 0);
    const conta = (...tipos) => fazer.filter((x) => tipos.includes(x.tipo)).length;

    const s = conta("stories"), f = conta("feed", "postar"), e = conta("entrega", "prazo"), t = conta("gravar", "editar");
    const frase = [s && P.plural(s, "story", "stories"), f && P.plural(f, "post no feed", "posts no feed"), e && P.plural(e, "entrega", "entregas"), t && P.plural(t, "tarefa", "tarefas")].filter(Boolean);
    const resumo = frase.length ? `Hoje tem <b>${juntarFrase(frase)}</b>.` : deHoje.length ? "Tudo feito por hoje, <b>arrasou!</b>" : "Dia livre. <b>Bora chamar uma marca nova?</b>";

    // O que pede atenção, do mais urgente para o menos
    const passou = (d) => !!dia(d) && dia(d) < hoje;
    const avisos = [
      [trabalhos.filter((c) => T.emProducao(c) && passou(c.prazo)).length, "trabalho com prazo vencido", "trabalhos com prazo vencido", "campanhas"],
      [tudo.filter((x) => x.marcar && x.cobra && !x.feito && x.data < hoje).length, "item do planner ficou para trás", "itens do planner ficaram para trás", "calendario"],
      [trabalhos.filter((c) => T.faltaReceber(c) && passou(c.pagamento_previsto)).length, "pagamento atrasado para cobrar", "pagamentos atrasados para cobrar", "campanhas"],
      [marcas.filter((m) => !m.exemplo && ["lead", "conversando"].includes(m.situacao) && !P.retomar.retomarEm(m) && dia(m.ultimo_contato) && dia(m.ultimo_contato) <= P.somarDias(hoje, -7)).length, "marca parada há 7 dias, sem lembrete", "marcas paradas há 7 dias, sem lembrete", "marcas"],
      [soltos.length, `conteúdo sem dia em ${nomeMes.format(P.isoParaData(hoje))}`, `conteúdos sem dia em ${nomeMes.format(P.isoParaData(hoje))}`, "calendario"],
      [dia(config.copia_em) && P.diasEntre(config.copia_em, hoje) > 30 ? P.diasEntre(config.copia_em, hoje) : 0, "dia", "dias desde a última cópia dos seus dados", "copia"]
    ].filter((x) => x[0]);

    const proximos = tudo.filter((x) => !x.feito && x.data > hoje && x.data <= P.somarDias(hoje, 7)).sort((a, b) => a.data.localeCompare(b.data)), mostra = proximos.slice(0, 5);
    const mes = hoje.slice(0, 7), comissao = P.resumoParcerias(base.parcerias, base.meses, mes).comissao;
    const entrou = soma(trabalhos.filter((c) => !c.permuta && T.pago(c) && dia(c.pago_em).startsWith(mes))) + comissao + P.financeiro.entradasDoMes(avulsos, mes);
    const producao = trabalhos.filter(T.emProducao);

    el.innerHTML = `
      <section class="vg-capa"><div class="vg-foto" aria-hidden="true"></div>
        <div class="vg-ola"><small>${dataLonga.format(P.isoParaData(hoje))}</small>
          <h2>${h >= 5 && h < 12 ? "Bom dia" : h >= 12 && h < 18 ? "Boa tarde" : "Boa noite"},<br>Sarah</h2></div>
        <div class="vg-resumo"><p>${resumo}</p><a href="#calendario/dia-${hoje}">${ic("cal")}Abrir meu dia</a></div>
      </section>
      <div class="vg-grade"><div>
        <section class="bloco"><div class="vg-cab"><h2>Para <i>hoje</i> ${deHoje.some((x) => x.marcar) ? `<span class="nota">${deHoje.filter((x) => x.marcar && x.feito).length} de ${deHoje.filter((x) => x.marcar).length}</span>` : ""}</h2><a href="#calendario">Planner</a></div>
          ${deHoje.length ? `<div class="vg-itens">${deHoje.map((x) => `<div class="pl-item i-${x.tipo} ${x.feito ? "feito" : ""}" data-k="${esc(x.k)}">
            ${x.marcar ? `<button type="button" class="pl-ok" data-ok aria-pressed="${!!x.feito}" aria-label="${x.feito ? "Desmarcar" : "Marcar como feito"}: ${esc(x.marca)}, ${esc(x.texto)}">${ic("certo")}</button>` : ""}
            <a class="pl-texto" href="#calendario/dia-${hoje}"><b>${esc(x.marca)}</b><small>${esc(x.texto)}</small></a></div>`).join("")}</div>` : '<p class="nota" style="margin:0">Nada marcado para hoje.</p>'}</section>
        <section class="bloco"><div class="vg-cab"><h2>Próximos <i>7 dias</i></h2></div>
          ${mostra.length ? `<ul class="vg-lista">${mostra.map((x) => `<li><a href="#calendario/dia-${x.data}"><span class="quando">${x.data === P.somarDias(hoje, 1) ? "amanhã" : `${semanaCurta.format(P.isoParaData(x.data)).replace(".", "")}, ${Number(x.data.slice(8))}`}</span><span class="oque"><b>${esc(x.marca)}</b> ${esc(x.texto)}</span></a></li>`).join("")}</ul>${proximos.length > 5 ? `<p class="nota" style="margin:10px 0 0">e mais ${proximos.length - 5} no planner</p>` : ""}` : '<p class="nota" style="margin:0">Nada marcado para os próximos dias.</p>'}</section>
        <section class="bloco"><div class="vg-cab"><h2>Dinheiro de <i>${nomeMes.format(P.isoParaData(hoje))}</i></h2><a href="#financeiro">Financeiro</a></div>
          <dl class="vg-grana"><div><dt>Entrou</dt><dd>${P.moeda(entrou)}</dd></div><div><dt>Falta receber do que já entregou</dt><dd>${P.moeda(soma(trabalhos.filter(T.faltaReceber)))}</dd></div><div><dt>${P.plural(producao.length, "trabalho em produção", "trabalhos em produção")}</dt><dd>${P.moeda(soma(producao.filter((c) => !c.permuta && !T.pago(c))))}</dd></div></dl></section>
      </div><div>
        ${retomarHtml()}
        ${usoHtml()}
        ${metaHtml()}
        <section class="bloco vg-urgente"><div class="vg-cab"><h2>Precisa <i>de você</i></h2></div>
          ${avisos.length ? `<ul class="vg-lista">${avisos.map(([n, um, varios, aba]) => `<li><a href="#${aba === "copia" ? "inicio" : aba}" ${aba === "copia" ? "data-copia" : ""}><b class="n">${n}</b><span class="oque">${n === 1 ? um : varios}</span></a></li>`).join("")}</ul>` : '<p class="nota" style="margin:0">Nada pendente, pode respirar.</p>'}</section>
      </div></div>`;
  }

  P.registrar("inicio", {
    titulo: "Visão geral",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = '<p class="vazio">Carregando...</p>';
      el.addEventListener("submit", (e) => { if (e.target.matches(".vg-nova")) { e.preventDefault(); novaMarca(e.target); } });
      el.addEventListener("click", async (e) => {
        if (e.target.closest("[data-meta]")) return formMeta();
        if (e.target.closest("[data-copia]")) { e.preventDefault(); return P.$("#copia").click(); }
        const us = e.target.closest("[data-resolver]"), c = us && base.campanhas.find((x) => String(x.id) === us.closest("[data-uso]").dataset.uso);
        if (c) return P.trabalho.abrirUso(c, desenhar);
        const ms = e.target.closest("[data-mensagem]"), dela = ms && marcas.find((x) => String(x.id) === ms.closest("[data-marca]").dataset.marca);
        if (dela) return P.mensagem({ marca: dela, tipo: "followup" });
        const rt = e.target.closest("[data-retomar]"), m = rt && marcas.find((x) => String(x.id) === rt.closest("[data-marca]").dataset.marca);
        if (m) return P.retomar.abrir(m, desenhar);
        const b = e.target.closest("[data-ok]"), k = b && b.closest("[data-k]").dataset.k, x = k && P.planner.itens().tudo.find((y) => y.k === k);
        if (!x) return;
        const salvando = x.marcar(!x.feito);
        desenhar();
        const volta = [...el.querySelectorAll("[data-k]")].find((y) => y.dataset.k === k);
        if (volta && volta.querySelector("[data-ok]")) volta.querySelector("[data-ok]").focus({ preventScroll: true });
        await salvando;
        // Se o banco recusou, o item volta ao que era
        const agora = P.planner.itens().tudo.find((y) => y.k === k);
        if (agora && !!agora.feito === !!x.feito) desenhar();
      });
      el.addEventListener("change", async (e) => {
        if (e.target.name !== "retorno") return;
        config.retorno_dias = Number(e.target.value);
        const r = await P.guardarConfig({ retorno_dias: config.retorno_dias });
        if (r.erro) P.toast(r.erro, true);
      });
      await carregar();
    },
    mostrar: carregar
  });
})();
