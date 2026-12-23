/* ATALHOS do topo, em qualquer aba: o botão + (criar) e a lupa (buscar em tudo). */
(function () {
  "use strict";
  const { esc, ic } = P;
  const CRIAR = [["campanhas/novo", "camp", "Trabalho"], ["marcas/nova", "contato", "Marca"], ["instagram/novo", "insta", "Post"], ["roteiros/novo", "roteiro", "Roteiro"],
    ["calendario/tarefa", "cal", "Tarefa"], ["parcerias/nova", "parceria", "Parceria"], ["financeiro/entrada", "dinheiro", "Entrada"], ["financeiro/gasto", "dinheiro", "Gasto"]];
  const ABAS = [["inicio", "Visão geral"], ["calendario", "Planner"], ["campanhas", "Trabalhos"], ["roteiros", "Roteiros"], ["contratos", "Contratos"], ["financeiro", "Financeiro"], ["instagram", "Instagram, Agenda"], ["ideias", "Ideias"], ["marcas", "Contatos"], ["mensagens", "Mensagens"], ["parcerias", "Parcerias"], ["portfolio", "Portfólio"], ["checklist", "Checklist"]];
  // Vai para a aba e já abre o item. O endereço fica só com a aba, para o mesmo atalho valer de novo.
  const ir = (destino) => { history.pushState(null, "", "#" + destino.split("/")[0]); return P.irPara(destino); };
  const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  function criar() {
    const j = P.janela({
      titulo: "Criar", classe: "at-janela",
      corpo: `<form class="at-ideia"><input name="ideia" maxlength="300" autocomplete="off" placeholder="Anotar uma ideia rápida" aria-label="Anotar uma ideia rápida"><button class="btn principal">Guardar</button></form>
        <div class="at-grade">${CRIAR.map(([d, i, r]) => `<button type="button" data-ir="${d}">${ic(i)}<span>${r}</span></button>`).join("")}</div>`
    });
    j.el.querySelector(".at-grade").onclick = (e) => { const b = e.target.closest("[data-ir]"); if (b) { j.fechar(); ir(b.dataset.ir); } };
    j.el.querySelector("form").onsubmit = async (e) => {
      e.preventDefault();
      const c = e.target.elements.ideia, titulo = c.value.trim(), b = e.target.querySelector("button");
      if (!titulo || b.disabled) return c.focus();
      b.disabled = true;
      const r = await P.inserir("instagram_posts", { titulo, etapa: "Ideia", quem: "eu" });
      b.disabled = false;
      if (r.erro) return P.toast(r.erro, true);
      j.fechar();
      P.toast("Guardada em Ideias");
      if (["instagram", "ideias"].includes(document.body.dataset.aba)) P.irPara(document.body.dataset.aba);
    };
  }

  /* ---------- Buscar em tudo ---------- */
  async function juntar() {
    const nomes = ["marcas", "campanhas", "parcerias", "roteiros", "instagram_posts", "contratos", "calendario", "financeiro"], T = P.trabalho;
    const [msgs, ...r] = await Promise.all([P.mensagens.ler(), ...nomes.map((t) => P.ler(t))]), d = Object.fromEntries(nomes.map((t, i) => [t, r[i].dados]));
    const partes = (l) => (Array.isArray(l) ? l : []).map((p) => [p.nome, p.fala, p.aparece].join(" ")).join(" "), data = (x) => (P.dataValida(x) ? P.dataBR(x) : "");
    return [
      ["Trabalhos", d.campanhas.map((c) => [T.marca(c), [T.titulo(c) || T.entregas(c), T.etapa(c), data(c.prazo)], "campanhas/" + c.id, [c.entregas, c.nicho, c.origem, c.obs, ...T.conteudos(c).map((x) => x.titulo)]])],
      ["Contatos", d.marcas.map((m) => [m.nome || "Sem nome", [m.instagram], "marcas/" + m.id, [m.email, m.telefone, m.obs, m.retomar_obs]])],
      ["Roteiros", d.roteiros.map((x) => [x.titulo || "Roteiro", [x.marca], "roteiros/" + x.id, [partes(x.partes)]])],
      ["Instagram", d.instagram_posts.map((x) => [x.titulo, [x.formato, x.etapa, data(x.dia)], (x.etapa === "Ideia" && !x.dia ? "ideias/" : "instagram/") + x.id, [x.legenda, x.obs, partes(x.roteiro)]])],
      ["Contratos", d.contratos.map((x) => [x.marca || "Contrato", [data(x.criado_em)], "contratos/" + x.id, []])],
      ["Parcerias", d.parcerias.map((p) => [p.marca, [p.cupom], "parcerias/" + p.id, [p.ganho, p.entregas, p.obs]])],
      ["Tarefas", d.calendario.map((x) => [x.titulo || "Sem título", [x.marca, data(x.data)], "calendario/tarefa-" + x.id, []])],
      ["Financeiro", d.financeiro.map((x) => [x.descricao, [P.moeda(x.valor), data(x.data)], "financeiro/" + x.id, [x.categoria, x.obs]])],
      ["Mensagens", msgs.map((x) => [x.nome, [P.mensagens.momento(x.momento)], "mensagens/" + x.id, [x.texto]])],
      ["Abas", ABAS.map(([k, r]) => [r, [], k, []])]
    ].map(([nome, l]) => [nome, l.map(([titulo, sub, destino, resto]) => { sub = sub.filter(Boolean).join(" · "); return { titulo, sub, destino, t: semAcento(titulo), tudo: semAcento([titulo, sub, ...resto].join(" ")) }; })]);
  }
  let aberta = false;
  function buscar() {
    if (aberta) return;
    aberta = true;
    const j = P.janela({
      titulo: "Buscar em tudo", classe: "at-janela at-busca", podeFechar: () => { aberta = false; return true; },
      corpo: '<input type="search" class="at-campo" placeholder="Marca, ideia, roteiro, valor" aria-label="Buscar em tudo" autocomplete="off"><div class="at-lista" aria-live="polite"><p class="nota">Carregando...</p></div>'
    });
    const campo = j.el.querySelector("input"), lista = j.el.querySelector(".at-lista"), fechar = () => { aberta = false; j.fechar(); };
    let grupos = null;
    const pintar = () => {
      if (!grupos) return;
      const palavras = semAcento(campo.value).split(/\s+/).filter(Boolean);
      if (!palavras.length) { lista.innerHTML = '<p class="nota">Procura em trabalhos, marcas, roteiros, posts, ideias, contratos, parcerias, mensagens, tarefas e financeiro.</p>'; return; }
      // Primeiro o que tem exatamente o que você escreveu no nome
      const frase = palavras.join(" "), pontos = (x) => (x.t === frase ? 4 : x.t.startsWith(frase) ? 3 : x.t.includes(frase) ? 2 : palavras.every((p) => x.t.includes(p)) ? 1 : 0);
      const achou = grupos.map(([nome, l]) => [nome, l.filter((x) => palavras.every((p) => x.tudo.includes(p))).sort((a, b) => pontos(b) - pontos(a))]).filter((g) => g[1].length);
      lista.innerHTML = achou.map(([nome, l]) => `<section><h4>${nome} <span class="nota">${l.length}</span></h4>${l.slice(0, 5).map((x) => `<button type="button" data-ir="${esc(x.destino)}"><b>${esc(x.titulo)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</button>`).join("")}${l.length > 5 ? `<p class="nota">e mais ${l.length - 5}. Escreva mais uma palavra para achar.</p>` : ""}</section>`).join("") || '<p class="nota">Nada encontrado.</p>';
    };
    campo.oninput = pintar;
    campo.onkeydown = (e) => { const b = lista.querySelector("[data-ir]"); if (b && (e.key === "Enter" || e.key === "ArrowDown")) { e.preventDefault(); if (e.key === "Enter") b.click(); else b.focus(); } };
    lista.onkeydown = (e) => { const l = [...lista.querySelectorAll("[data-ir]")], i = l.indexOf(document.activeElement), n = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (n) { e.preventDefault(); (l[i + n] || (n < 0 ? campo : l[i])).focus(); } };
    lista.onclick = (e) => { const b = e.target.closest("[data-ir]"); if (b) { fechar(); ir(b.dataset.ir); } };
    juntar().then((g) => { grupos = g; pintar(); });
  }

  document.getElementById("criar").onclick = criar;
  document.getElementById("buscar").onclick = buscar;
  // Ctrl K (ou Cmd K no Mac) abre a busca, menos quando já tem uma janela aberta
  document.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k" && !document.querySelector(".janela-fundo")) { e.preventDefault(); buscar(); } });
})();
