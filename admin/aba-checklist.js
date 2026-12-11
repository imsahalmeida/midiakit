/* Aba CHECKLIST PORTFÓLIO: usa o conteúdo de js/biblioteca.js exatamente como está.
   O que você marca fica salvo na tabela marcados. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const B = window.Biblioteca || null;
  const SUBS = [["checklist", "Checklist do portfólio"], ["referencias", "Referências de vídeo"], ["roteiros", "Roteiros"], ["nichos", "Ideias por nicho"], ["revisar", "Revisar meu roteiro"]];
  let el, sub = "checklist", marcados = {}, salvaNoBanco = true;
  // Os textos de roteiro da biblioteca já vêm com <b> e <em>: mostramos só essas duas marcações
  const comNegrito = (t) => esc(t).replace(/&lt;(\/?)(b|em)&gt;/g, "<$1$2>");

  async function carregarMarcados() {
    const r = await P.ler("marcados");
    salvaNoBanco = !r.erro;
    marcados = {};
    r.dados.forEach((m) => { if (m.marcado) marcados[m.chave] = true; });
  }

  async function marcar(chave, valor) {
    if (valor) marcados[chave] = true; else delete marcados[chave];
    if (!salvaNoBanco) return P.toast("Marcado só nesta tela: a tabela marcados não está disponível.", true);
    const r = await P.gravar("marcados", { chave, marcado: valor, atualizado_em: new Date().toISOString() }, "chave");
    if (r.erro) P.toast(r.erro, true);
  }

  const barra = (feitos, total) => `<span class="progresso" aria-hidden="true"><i style="width:${total > 0 ? Math.round((feitos / total) * 100) : 0}%"></i></span>`;
  const itemCheck = (chave, t, d) => `<label class="check"><input type="checkbox" data-chave="${esc(chave)}" ${marcados[chave] ? "checked" : ""}><span><span class="t">${esc(t)}</span>${d ? `<span class="d">${esc(d)}</span>` : ""}</span></label>`;

  /* ---- 1. Checklist do portfólio ---- */
  function telaChecklist() {
    const secoes = B.CHECKLIST || [];
    const total = secoes.reduce((s, x) => s + (x.itens || []).length, 0);
    const feitos = secoes.reduce((s, x) => s + (x.itens || []).filter((_, i) => marcados[`checklist:${x.id}:${i}`]).length, 0);
    const pct = total > 0 ? Math.round((feitos / total) * 100) : 0;
    return `
      <div class="geral"><b>${pct}% pronto</b>${barra(feitos, total)}<span class="nota">${feitos} de ${total}</span></div>
      ${secoes.map((s) => {
        const itens = s.itens || [];
        const f = itens.filter((_, i) => marcados[`checklist:${s.id}:${i}`]).length;
        return `<details class="secao" data-secao="${esc(s.id)}">
          <summary><span class="emoji" aria-hidden="true">${esc(s.emoji)}</span><span class="nome">${esc(s.nome)}</span><span class="conta">${f} de ${itens.length}</span><span class="resumo">${esc(s.resumo)}</span>${barra(f, itens.length)}</summary>
          <div class="secao-corpo">
            <p class="porque"><b>Por que importa:</b> ${esc(s.porque)}</p>
            ${itens.map((it, i) => itemCheck(`checklist:${s.id}:${i}`, it.t, it.d)).join("")}
          </div>
        </details>`;
      }).join("")}`;
  }

  /* ---- 2. Referências de vídeo ---- */
  function telaReferencias() {
    return `<div class="refs">${(B.REFERENCIAS || []).map((r, i) => `
      <button type="button" class="ref" data-ref="${i}">
        <span class="capa cor-${esc(r.cor)}"><span class="est">${esc(r.estilo)}</span><span aria-hidden="true">${esc(r.emoji)}</span><span class="dur">${esc(r.duracao)}</span></span>
        <b>${esc(r.titulo)}</b><small>${esc(r.marca)}</small>
      </button>`).join("")}</div>`;
  }
  function abrirFicha(r) {
    const j = P.janela({
      titulo: r.titulo,
      larga: true,
      corpo: `<div class="ficha">
        <p class="nota">${esc(r.estilo)} · ${esc(r.audiencia)} · ${esc(r.duracao)} · ${esc(r.marca)}</p>
        <h4>Gancho</h4><p>${esc(r.gancho)}</p>
        <h4>Por que funciona</h4><p>${esc(r.porque)}</p>
        <h4>O diferencial</h4><p>${esc(r.diferencial)}</p>
        <h4>Erro comum</h4><p>${esc(r.erro)}</p>
        <h4>Roteiro</h4>
        <ul class="blocos-tempo">${(r.roteiro || []).map((b) => `<li><span class="tempo">${esc(b.t)}</span><span>${comNegrito(b.o)}</span></li>`).join("")}</ul>
      </div>`,
      pe: r.youtube ? `<span style="flex:1"></span><a class="btn principal" href="${esc(r.youtube)}" target="_blank" rel="noopener">${ic("play")}Assistir</a>` : ""
    });
    return j;
  }

  /* ---- 3. Roteiros ---- */
  function telaRoteiros() {
    return (B.TIPOS || []).map((t) => `
      <details class="secao">
        <summary><span class="emoji" aria-hidden="true">${esc(t.emoji)}</span><span class="nome">${esc(t.nome)}</span><span class="conta">${esc(t.duracao)}</span></summary>
        <div class="secao-corpo">
          <p class="porque"><b>Quando usar:</b> ${esc(t.porque)}</p>
          <ul class="blocos-tempo">${(t.beats || []).map((b) => `<li><span class="tempo">${esc(b.t)}</span><span>${comNegrito(b.o)}</span></li>`).join("")}</ul>
          ${(t.erros || []).length ? `<h4 class="nota" style="margin:14px 0 6px;font-weight:400">Erros comuns</h4><ul class="lista-erros">${t.erros.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
        </div>
      </details>`).join("");
  }

  /* ---- 4. Ideias por nicho ---- */
  function telaNichos() {
    const como = B.COMO_USAR || [];
    return `${como.length ? `<div class="bloco"><h2>Como usar os ganchos</h2><ul class="como-usar">${como.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></div>` : ""}
      ${(B.NICHOS || []).map((n) => `
      <details class="secao">
        <summary><span class="emoji" aria-hidden="true">${esc(n.emoji)}</span><span class="nome">${esc(n.nome)}</span><span class="conta">${P.plural((n.ideias || []).length, "ideia", "ideias")}</span></summary>
        <div class="secao-corpo">${(n.ideias || []).map((i) => `<div class="ideia"><b>${esc(i.t)}</b><q>${esc(i.gancho)}</q></div>`).join("")}</div>
      </details>`).join("")}`;
  }

  /* ---- 5. Revisar meu roteiro ---- */
  function telaRevisar() {
    const blocos = B.REVISAO || [];
    const total = blocos.reduce((s, b) => s + (b.itens || []).length, 0);
    const feitos = blocos.reduce((s, b, bi) => s + (b.itens || []).filter((_, i) => marcados[`revisao:${bi}:${i}`]).length, 0);
    let rascunho = "";
    try { rascunho = localStorage.getItem("roteiroEmRevisao") || ""; } catch (e) {}
    return `<div class="revisar">
      <div>
        <textarea id="ck-roteiro" placeholder="Cole aqui o seu roteiro para conferir item por item" aria-label="Seu roteiro">${esc(rascunho)}</textarea>
        <p class="nota" style="margin:6px 2px 0">O texto fica guardado só neste navegador.</p>
      </div>
      <div>
        <div class="geral"><b>${feitos} de ${total}</b>${barra(feitos, total)}<button type="button" class="btn" id="ck-limpar">Começar outro roteiro</button></div>
        ${blocos.map((b, bi) => `<details class="secao" open>
          <summary><span class="emoji" aria-hidden="true">${esc(b.emoji)}</span><span class="nome">${esc(b.bloco)}</span><span class="conta">${(b.itens || []).filter((_, i) => marcados[`revisao:${bi}:${i}`]).length} de ${(b.itens || []).length}</span></summary>
          <div class="secao-corpo">${(b.itens || []).map((it, i) => itemCheck(`revisao:${bi}:${i}`, it.t, it.d)).join("")}</div>
        </details>`).join("")}
      </div>
    </div>`;
  }

  const telas = { checklist: telaChecklist, referencias: telaReferencias, roteiros: telaRoteiros, nichos: telaNichos, revisar: telaRevisar };

  function desenhar() {
    el.querySelectorAll("[data-sub]").forEach((b) => b.setAttribute("aria-selected", b.dataset.sub === sub ? "true" : "false"));
    const caixa = el.querySelector("#ck-tela");
    if (!B) { caixa.innerHTML = `<div class="aviso erro">Não encontrei o arquivo js/biblioteca.js. O resto do painel continua funcionando.</div>`; return; }
    // guarda quais seções estavam abertas para não fechar tudo ao marcar
    const abertas = new Set([...caixa.querySelectorAll("details[open] .nome")].map((n) => n.textContent));
    caixa.innerHTML = telas[sub]();
    caixa.querySelectorAll("details").forEach((d) => { const n = d.querySelector(".nome"); if (n && abertas.has(n.textContent)) d.open = true; });
  }

  P.registrar("checklist", {
    titulo: "Checklist do portfólio",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `
        <div class="sub-abas" role="tablist">${SUBS.map(([v, r]) => `<button type="button" role="tab" data-sub="${v}">${r}</button>`).join("")}</div>
        <div id="ck-tela"><p class="vazio">Carregando...</p></div>`;
      el.querySelector(".sub-abas").addEventListener("click", (e) => {
        const b = e.target.closest("[data-sub]");
        if (b) { sub = b.dataset.sub; el.querySelector("#ck-tela").innerHTML = ""; desenhar(); }
      });
      const tela = el.querySelector("#ck-tela");
      tela.addEventListener("change", async (e) => {
        const c = e.target.closest("[data-chave]");
        if (!c) return;
        await marcar(c.dataset.chave, c.checked);
        desenhar();
      });
      tela.addEventListener("click", async (e) => {
        const r = e.target.closest("[data-ref]");
        if (r) return abrirFicha(B.REFERENCIAS[Number(r.dataset.ref)]);
        if (e.target.closest("#ck-limpar")) {
          if (!confirm("Desmarcar todos os itens da revisão e apagar o roteiro colado?")) return;
          const chaves = Object.keys(marcados).filter((k) => k.startsWith("revisao:"));
          for (const k of chaves) await marcar(k, false);
          try { localStorage.removeItem("roteiroEmRevisao"); } catch (err) {}
          desenhar();
        }
      });
      tela.addEventListener("input", (e) => {
        if (e.target.id === "ck-roteiro") { try { localStorage.setItem("roteiroEmRevisao", e.target.value); } catch (err) {} }
      });
      await carregarMarcados();
      desenhar();
    },
    mostrar: async () => { await carregarMarcados(); desenhar(); }
  });
})();
