/* Aba PORTFÓLIO: números das visitas, gráfico de 14 dias, de onde vêm e a tabela de vídeos. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const nichos = window.NICHOS || [];
  const nomeNicho = (id) => (nichos.find((n) => n.id === id) || {}).nome || id || "";
  const diaBR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
  let el, videos = [], visitas = [], resumo = null;

  async function carregarVisitas() {
    const r = await P.rpc("visitas_resumo", { dias: 14 });
    if (!r.erro) return (r.dados || []).map((x) => ({ dia: String(x.dia).slice(0, 10), origem: x.origem || "Direto", total: P.num(x.total) }));
    // Sem a função do banco: lê a tabela visitas direto e conta aqui
    const t = await P.ler("visitas");
    if (!t.erro) P.avisar("rpc-visitas", "Falta a função visitas_resumo no banco. As contas funcionam assim mesmo, mas rode o banco.sql de novo quando puder.");
    const desde = P.somarDias(P.hoje(), -13);
    const mapa = {};
    t.dados.forEach((v) => {
      if (!v.data || (v.tipo && v.tipo !== "visita")) return;
      const dia = diaBR.format(new Date(v.data));
      if (dia < desde) return;
      const k = dia + "|" + (v.origem || "Direto");
      mapa[k] = (mapa[k] || 0) + 1;
    });
    return Object.entries(mapa).map(([k, total]) => { const [dia, origem] = k.split("|"); return { dia, origem, total }; });
  }

  // Cliques, rolagem e mensagens. Sem os campos novos no banco, devolve null e o resto segue normal.
  async function carregarResumo() {
    const r = await P.rpc("portfolio_resumo");
    if (!r.erro) { P.limparAviso("metricas"); return r.dados || []; }
    P.avisar("metricas", "Não consegui ler os vídeos mais clicados e a rolagem. Se você ainda não rodou o arquivo metricas.sql no Supabase, é isso que falta. O resto do painel funciona normal.");
    return null;
  }

  async function carregar() {
    const [v, s, m] = await Promise.all([P.ler("videos", [["ordem", true]]), carregarVisitas(), carregarResumo()]);
    resumo = m;
    videos = v.dados;
    visitas = s;
    P.conferirCampos("videos", videos, ["titulo", "link", "nicho", "formato", "marca", "destaque", "ordem", "visivel", "exemplo"]);
    desenhar();
  }

  function desenhar() {
    const hoje = P.hoje();
    const dias = Array.from({ length: 14 }, (_, i) => P.somarDias(hoje, i - 13));
    const porDia = Object.fromEntries(dias.map((d) => [d, 0]));
    const porOrigem = {};
    visitas.forEach((x) => {
      if (x.dia in porDia) {
        porDia[x.dia] += x.total;
        porOrigem[x.origem] = (porOrigem[x.origem] || 0) + x.total;
      }
    });
    const total14 = dias.reduce((s, d) => s + porDia[d], 0);
    const noAr = videos.filter((v) => v.visivel !== false && !v.exemplo);
    const contaNicho = {};
    noAr.forEach((v) => { if (v.nicho) contaNicho[v.nicho] = (contaNicho[v.nicho] || 0) + 1; });
    const topNicho = Object.entries(contaNicho).sort((a, b) => b[1] - a[1])[0];
    const origens = Object.entries(porOrigem).sort((a, b) => b[1] - a[1]);
    const maior = Math.max(0, ...dias.map((d) => porDia[d]));

    el.querySelector("#pf-faixa").innerHTML = `
      <div><small>Visitas em 14 dias</small><strong>${total14}</strong></div>
      <div><small>Visitas hoje</small><strong>${porDia[hoje] || 0}</strong></div>
      <div><small>Vídeos no ar</small><strong>${noAr.length}</strong></div>
      <div><small>Nicho mais forte</small><strong title="${esc(topNicho ? nomeNicho(topNicho[0]) : "")}">${topNicho ? esc(nomeNicho(topNicho[0])) : "Nenhum ainda"}</strong>${topNicho ? `<em>${P.plural(topNicho[1], "vídeo", "vídeos")}</em>` : ""}</div>
      <div><small>De onde mais vêm</small><strong>${origens.length ? esc(origens[0][0]) : "Ninguém ainda"}</strong></div>`;

    el.querySelector("#pf-grafico").innerHTML = total14 === 0
      ? `<p class="vazio">Quando as pessoas começarem a visitar o seu portfólio, aqui aparece uma barrinha por dia, mostrando quantas visitas chegaram em cada um dos últimos 14 dias.</p>`
      : `<div class="barras" role="img" aria-label="Visitas por dia nos últimos 14 dias">${dias.map((d) => {
          const n = porDia[d];
          const h = maior > 0 ? Math.round((n / maior) * 100) : 0;
          return `<div class="col ${d === hoje ? "hoje" : ""}" title="${P.dataBR(d)}: ${P.plural(n, "visita", "visitas")}"><span class="valor">${n || ""}</span><span class="barra" style="height:${Math.max(h, 1)}%"></span><span class="dia">${P.isoParaData(d).getUTCDate()}</span></div>`;
        }).join("")}</div>`;

    el.querySelector("#pf-origens").innerHTML = origens.length
      ? listaBarras(origens.map(([nome, n]) => ({ nome, n })))
      : `<p class="vazio">Aqui aparece de onde as pessoas chegam no seu site: Instagram, TikTok, Google, link direto...</p>`;

    desenharResumo();
    desenharVideos();
  }

  // Linhas com nome, barrinha e número. A barra compara com o maior da lista.
  function listaBarras(itens) {
    const maior = Math.max(0, ...itens.map((x) => x.n));
    return `<ul class="linhas-barra">${itens.map((x) => `<li><span class="nome" title="${esc(x.nome)}">${esc(x.nome)}</span><span class="trilho-o"><i style="width:${maior > 0 ? Math.round((x.n / maior) * 100) : 0}%"></i></span><b>${x.n}</b></li>`).join("")}</ul>`;
  }

  function nomeDoClicado(x) {
    const v = videos.find((y) => (y.link || "").trim() === x.detalhe);
    if (v) return [v.marca, v.titulo].filter(Boolean).join(" · ") || x.detalhe;
    return x.rotulo || x.detalhe || "Vídeo sem nome";
  }

  function desenharResumo() {
    const linhas = resumo || [];
    const soma = (tipo) => linhas.filter((x) => x.tipo === tipo).reduce((s, x) => s + P.num(x.total), 0);
    const cliques = linhas.filter((x) => x.tipo === "clique").map((x) => ({ nome: nomeDoClicado(x), n: P.num(x.total) }))
      .sort((a, b) => b.n - a.n).slice(0, 10).map((x, i) => ({ nome: `${i + 1}. ${x.nome}`, n: x.n }));
    const falta = `<p class="vazio">Falta rodar o arquivo metricas.sql no Supabase para estes números aparecerem.</p>`;
    el.querySelector("#pf-cliques").innerHTML = resumo === null ? falta
      : cliques.length ? listaBarras(cliques)
      : `<p class="vazio">Quando alguém der play num vídeo do seu portfólio, aqui aparecem os 10 mais clicados.</p>`;

    // Sem detalhe = mídia kit. Com detalhe "orcamento" = página de orçamento.
    const conta = (tipo, detalhe) => linhas.filter((x) => x.tipo === tipo && (x.detalhe || "") === detalhe).reduce((s, x) => s + P.num(x.total), 0);
    const abriram = soma("visita"), rolaram = conta("formulario", ""), mandaram = conta("mensagem", "");
    // A linha sem detalhe conta a visita uma vez; as com detalhe dizem qual botão
    const whats = linhas.filter((x) => x.tipo === "whatsapp");
    const clicaram = whats.filter((x) => !x.detalhe).reduce((s, x) => s + P.num(x.total), 0);
    const botoes = whats.filter((x) => x.detalhe).map((x) => ({ nome: x.detalhe, n: P.num(x.total) })).sort((a, b) => b.n - a.n).slice(0, 10);
    const pct = (n) => (abriram > 0 ? Math.min(100, Math.round((n / abriram) * 100)) : 0) + "% de quem visitou";
    el.querySelector("#pf-funil").innerHTML = resumo === null ? falta : `<div class="funil">
      <div><strong>${abriram}</strong><span>Abriram o portfólio</span><small>todas as visitas registradas</small></div>
      <div><strong>${rolaram}</strong><span>Rolaram até o formulário</span><small>${pct(rolaram)}</small></div>
      <div><strong>${clicaram}</strong><span>Clicaram no WhatsApp</span><small>${pct(clicaram)}</small></div>
      <div><strong>${mandaram}</strong><span>Mandaram o formulário</span><small>${pct(mandaram)}</small></div></div>`;
    const abriuOrc = conta("formulario", "orcamento"), fora = conta("mensagem", "orcamento-fora"), pediu = conta("mensagem", "orcamento") + fora;
    el.querySelector("#pf-orcamento").innerHTML = resumo === null ? falta : `<div class="funil tres">
      <div><strong>${abriuOrc}</strong><span>Abriram a página</span><small>visitas que chegaram nela</small></div>
      <div><strong>${pediu}</strong><span>Mandaram o pedido</span><small>${abriuOrc > 0 ? Math.min(100, Math.round((pediu / abriuOrc) * 100)) : 0}% de quem abriu</small></div>
      <div><strong>${fora}</strong><span>Pediram fora da tabela</span><small>${pediu > 0 ? Math.round((fora / pediu) * 100) : 0}% dos pedidos</small></div></div>`;
    el.querySelector("#pf-whats").innerHTML = resumo === null ? falta
      : botoes.length ? listaBarras(botoes)
      : `<p class="vazio">Quando alguém clicar num botão do WhatsApp no seu site, aqui aparece qual foi. Clicar não garante que a pessoa mandou a mensagem.</p>`;
  }

  function desenharVideos() {
    const corpo = el.querySelector("#pf-videos");
    el.querySelector("#pf-qtd").textContent = videos.length ? P.plural(videos.filter((v) => !v.exemplo).length, "vídeo", "vídeos") : "";
    if (!videos.length) {
      corpo.innerHTML = `<p class="vazio">Nenhum vídeo no banco ainda. Clique em "Adicionar vídeo".</p>`;
      return;
    }
    corpo.innerHTML = `<div class="tabela-caixa"><table class="planilha">
      <thead><tr><th></th><th>Título</th><th>Nicho</th><th>Formato</th><th>Marca</th><th>Destaque</th><th class="acoes">No site</th><th></th></tr></thead>
      <tbody>${videos.map((v) => `
        <tr data-id="${esc(v.id)}" class="${v.exemplo ? "exemplo" : ""} ${v.visivel === false ? "escondido" : ""}">
          <td style="width:28px"><button type="button" class="alca" title="Arraste para mudar a ordem" aria-label="Arrastar">${ic("alca")}</button></td>
          <td class="curto" title="${esc(v.titulo)}">${esc(v.titulo) || "<span class='nota'>sem título</span>"}${v.exemplo ? '<span class="tag-exemplo">exemplo</span>' : ""}</td>
          <td>${esc(nomeNicho(v.nicho))}</td>
          <td>${esc(v.formato)}</td>
          <td class="curto">${esc(v.marca)}</td>
          <td>${esc(v.destaque)}</td>
          <td class="acoes"><button type="button" class="icone" data-olho title="${v.visivel === false ? "Escondido. Clique para mostrar no site" : "Aparece no site. Clique para esconder"}">${ic(v.visivel === false ? "olho-f" : "olho")}</button></td>
          <td class="acoes"><button type="button" class="icone" data-editar title="Editar">${ic("lapis")}</button><button type="button" class="icone" data-apagar title="Apagar">${ic("lixo")}</button></td>
        </tr>`).join("")}</tbody></table></div>`;
  }

  function formVideo(v) {
    const sugestoes = (campo) => [...new Set(videos.map((x) => x[campo]).filter(Boolean))].sort();
    P.formulario({
      titulo: v ? "Editar vídeo" : "Adicionar vídeo",
      valores: v || { visivel: true },
      campos: [
        { nome: "titulo", rotulo: "Título", obrigatorio: true, inteiro: true, dica: "Ex.: treino na academia" },
        { nome: "link", rotulo: "Link do vídeo", obrigatorio: true, inteiro: true, dica: "videos/nome.mp4 ou link do Instagram, TikTok, YouTube" },
        { nome: "capa", rotulo: "Capa (link de imagem, opcional)", inteiro: true, dica: "Para vídeos da pasta videos/ a capa é achada sozinha" },
        { nome: "nicho", rotulo: "Nicho (pra aparecer no site)", tipo: "lista", opcoes: [["", "Sem nicho"], ...nichos.map((n) => [n.id, n.nome])] },
        { nome: "formato", rotulo: "Formato", sugestoes: sugestoes("formato"), dica: "Ex.: Reels, Unboxing" },
        { nome: "marca", rotulo: "Marca", sugestoes: sugestoes("marca") },
        { nome: "destaque", rotulo: "Destaque", dica: "Ex.: 2,4M views" },
        { nome: "visivel", rotulo: "Mostrar no site", tipo: "marcar", inteiro: true }
      ],
      aoSalvar: async (dados) => {
        if (v) {
          const r = await P.atualizar("videos", v.id, dados);
          if (r.erro) return r.erro;
          Object.assign(v, r.dados || dados);
        } else {
          dados.ordem = videos.reduce((m, x) => Math.max(m, P.num(x.ordem)), 0) + 1;
          const r = await P.inserir("videos", dados);
          if (r.erro) return r.erro;
          videos.push(r.dados);
        }
        desenhar();
      },
      aoApagar: v ? async () => {
        const r = await P.apagar("videos", v.id);
        if (r.erro) return r.erro;
        videos = videos.filter((x) => x !== v);
        desenhar();
      } : null
    });
  }

  async function salvarOrdem() {
    const mudou = [];
    videos.forEach((v, i) => { if (P.num(v.ordem) !== i + 1) { v.ordem = i + 1; mudou.push(v); } });
    desenharVideos();
    if (!mudou.length) return;
    const res = await Promise.all(mudou.map((v) => P.atualizar("videos", v.id, { ordem: v.ordem })));
    const erro = res.find((r) => r.erro);
    if (erro) { P.toast(erro.erro, true); await carregar(); } else P.toast("Ordem salva. O site já mostra assim.");
  }

  function ligarEventos() {
    el.querySelector("#pf-novo").onclick = () => formVideo(null);
    const corpo = el.querySelector("#pf-videos");
    const achar = (e) => { const tr = e.target.closest("tr[data-id]"); return tr ? videos.find((v) => String(v.id) === tr.dataset.id) : null; };
    corpo.addEventListener("click", async (e) => {
      if (e.target.closest(".alca")) return;
      const v = achar(e);
      if (!v) return;
      if (e.target.closest("[data-olho]")) {
        const novo = v.visivel === false;
        const r = await P.atualizar("videos", v.id, { visivel: novo });
        if (r.erro) return P.toast(r.erro, true);
        v.visivel = novo;
        desenhar();
        P.toast(novo ? "Aparece no site" : "Escondido do site");
        return;
      }
      if (e.target.closest("[data-apagar]")) {
        if (!confirm(`Apagar "${v.titulo}"? Isso não tem como desfazer.`)) return;
        const r = await P.apagar("videos", v.id);
        if (r.erro) return P.toast(r.erro, true);
        videos = videos.filter((x) => x !== v);
        desenhar();
        P.toast("Apagado");
        return;
      }
      formVideo(v);
    });
    // Arrastar pela alcinha
    let arrastando = null;
    const limparAlvo = () => corpo.querySelectorAll(".alvo-cima,.alvo-baixo").forEach((t) => t.classList.remove("alvo-cima", "alvo-baixo"));
    corpo.addEventListener("mousedown", (e) => { const a = e.target.closest(".alca"); if (a) a.closest("tr").draggable = true; });
    corpo.addEventListener("mouseup", () => corpo.querySelectorAll("tr[draggable=true]").forEach((t) => { if (t !== arrastando) t.draggable = false; }));
    corpo.addEventListener("dragstart", (e) => {
      arrastando = e.target.closest("tr[data-id]");
      if (!arrastando) return;
      arrastando.classList.add("arrastando");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", arrastando.dataset.id);
    });
    corpo.addEventListener("dragover", (e) => {
      if (!arrastando) return;
      const tr = e.target.closest("tr[data-id]");
      if (!tr || tr === arrastando) return;
      e.preventDefault();
      limparAlvo();
      const r = tr.getBoundingClientRect();
      tr.classList.add(e.clientY < r.top + r.height / 2 ? "alvo-cima" : "alvo-baixo");
    });
    corpo.addEventListener("drop", (e) => {
      e.preventDefault();
      const tr = e.target.closest("tr[data-id]");
      if (!arrastando || !tr || tr === arrastando) return;
      const antes = tr.classList.contains("alvo-cima");
      const mov = videos.find((v) => String(v.id) === arrastando.dataset.id);
      videos = videos.filter((v) => v !== mov);
      const i = videos.findIndex((v) => String(v.id) === tr.dataset.id);
      videos.splice(antes ? i : i + 1, 0, mov);
      salvarOrdem();
    });
    corpo.addEventListener("dragend", () => {
      if (arrastando) { arrastando.classList.remove("arrastando"); arrastando.draggable = false; }
      arrastando = null;
      limparAlvo();
    });
  }

  P.registrar("portfolio", {
    titulo: "Portfólio",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `
        <div class="faixa" id="pf-faixa"></div>
        <div class="bloco"><h2>Visitas dos últimos 14 dias</h2><div id="pf-grafico"></div></div>
        <div class="bloco"><h2>Por onde as pessoas chegaram <span class="nota">últimos 14 dias</span></h2><div id="pf-origens"></div></div>
        <div class="bloco"><h2>Vídeos mais clicados</h2><div id="pf-cliques"><p class="vazio">Carregando...</p></div></div>
        <div class="bloco"><h2>Do primeiro clique até a mensagem</h2><div id="pf-funil"><p class="vazio">Carregando...</p></div></div>
        <div class="bloco"><h2>Página de orçamento <span class="nota">os pedidos ficam na aba Contatos</span></h2><div id="pf-orcamento"><p class="vazio">Carregando...</p></div></div>
        <div class="bloco"><h2>Botões do WhatsApp mais clicados</h2><div id="pf-whats"><p class="vazio">Carregando...</p></div></div>
        <div class="bloco">
          <div class="bloco-topo"><h2>Meus vídeos <span class="nota" id="pf-qtd"></span></h2>
            <span class="nota">Arraste pela alcinha para mudar a ordem no site</span>
            <button type="button" class="btn principal" id="pf-novo">${ic("mais")}Adicionar vídeo</button></div>
          <div id="pf-videos"><p class="vazio">Carregando...</p></div>
        </div>`;
      resumo = [];
      desenhar();
      ligarEventos();
      await carregar();
    },
    mostrar: carregar
  });
})();
