/* Aba ROTEIROS: escrever roteiros de UGC, mandar o link para a marca e ver o que ela respondeu.
   Tabelas: roteiros e roteiros_eventos (roteiros.sql) e roteiros_grupos (roteiros-grupos.sql).
   Imagens: espaço "roteiros" do Supabase. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const STATUS = [["rascunho", "Rascunho"], ["enviado", "Enviado"], ["visto", "Visto"], ["aprovado", "Aprovado"]];
  const nomeStatus = (s) => (STATUS.find((x) => x[0] === s) || [s, s || ""])[1];
  const ehLink = (u) => /^https?:\/\/\S+$/i.test(u || "");
  // Link do Google Drive vira a miniatura da imagem, igual na página da marca
  const verImagem = (u) => {
    const m = /^https?:\/\/(drive|docs)\.google\.com\//i.test(u) && (u.match(/\/d\/([\w-]{20,})/) || u.match(/[?&]id=([\w-]{20,})/));
    return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w600` : u;
  };
  const COR_PADRAO = "#750707";

  let el, roteiros = [], grupos = [], marcas = [], trabalhos = [], busca = "", filtro = "", tipo = "";
  let pac = null;        // pedido aberto no editor: marca, logo, cor e os vídeos (cópia de trabalho)
  let atual = null;      // a versão do vídeo que está na tela (faz parte do pac)
  let iV = 0, iB = 0;    // qual vídeo e qual versão (0 = A, 1 = B)
  let eventos = [];      // o que a marca fez no pedido aberto
  let mudou = false;     // tem alteração sem salvar

  /* ---------- Ajudantes ---------- */
  const fmtData = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
  const fmtHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  const dia = (t) => t ? fmtData.format(new Date(t)) : "";
  const quando = (t) => t ? `${dia(t)} às ${fmtHora.format(new Date(t))}` : "";
  const sorteia = () => crypto.randomUUID().replace(/-/g, "");
  const linkDaMarca = (r) => new URL("../roteiro/#" + r.codigo, location.href).href;
  const copia = (x) => JSON.parse(JSON.stringify(x));
  // Nos stories, cada cena é um story
  const ehStories = (r) => r.tipo === "stories";
  const nomeParte = (tipo, r) => tipo === "gancho" ? "Gancho" : ehStories(r) ? "Story" : "Cena";
  const parteNova = (tipo, partes, r) => {
    const rotulo = nomeParte(tipo, r || {});
    let n = 1;
    while (partes.some((p) => p.nome === `${rotulo} ${n}`)) n++;
    return { id: sorteia().slice(0, 12), tipo, nome: `${rotulo} ${n}`, fala: "", aparece: "", referencia: "", foto: "" };
  };
  const roteiroNovo = (titulo) => {
    const partes = [];
    ["gancho", "gancho", "cena", "cena"].forEach((t) => partes.push(parteNova(t, partes)));
    return { tipo: "video", titulo: titulo || "", partes, status: "rascunho" };
  };
  // Um combo de stories já vem com 3 para preencher
  const storiesNovos = (titulo, quantos) => {
    const r = { tipo: "stories", titulo: titulo || "", partes: [], status: "rascunho" };
    for (let i = 0; i < (quantos || 3); i++) r.partes.push(parteNova("cena", r.partes, r));
    return r;
  };
  const vazio = (r) => !r.partes.some((p) => p.fala || p.aparece || p.referencia || p.foto);
  // "www.site.com" vira "https://www.site.com"
  const arrumaLink = (t) => {
    t = String(t || "").trim();
    return /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(t) ? "https://" + t : t;
  };
  const pilula = (s) => `<span class="pilula r-${esc(s)}">${esc(nomeStatus(s))}</span>`;

  /* ---------- Pedidos: tudo o que vai para a marca no mesmo link ----------
     Um pedido tem um ou mais vídeos, e cada vídeo é uma lista com a versão A e, se tiver, a B.
     Vídeo avulso com uma versão só não precisa de grupo no banco. */
  const porData = (a, b) => a.criado_em < b.criado_em ? -1 : 1;

  function pedidos(lista = roteiros, gs = grupos) {
    const mapa = new Map();
    lista.slice().sort(porData).forEach((r) => {
      const g = gs.find((x) => x.id === r.grupo_id), chave = g ? g.id : r.id;
      if (!mapa.has(chave)) mapa.set(chave, { grupo: g || null, todos: [] });
      mapa.get(chave).todos.push(r);
    });
    return [...mapa.values()].map((p) => {
      const ehB = (r) => r.versao_de && p.todos.some((x) => x.id === r.versao_de);
      p.videos = p.todos.filter((r) => !ehB(r)).map((a) => [a, ...p.todos.filter((b) => b.versao_de === a.id)]);
      p.marca = p.todos[0].marca;
      p.criado_em = p.todos[0].criado_em;
      return p;
    }).reverse();
  }
  const pedidoDe = (id) => pedidos().find((p) => p.todos.some((r) => r.id === id));
  const aprovado = (video) => video.some((r) => r.status === "aprovado");
  const enviado = (video) => video.some((r) => r.status !== "rascunho");
  const linkDe = (p) => p.grupo ? new URL("../roteiro/#grupo=" + p.grupo.codigo, location.href).href : linkDaMarca(p.todos[0]);

  function estado(p) {
    if (!p.videos.some(enviado)) return "rascunho";
    if (p.videos.every(aprovado)) return "aprovado";
    return p.todos.some((r) => r.status === "visto" || r.status === "aprovado") ? "visto" : "enviado";
  }
  function pilulaDoPedido(p) {
    const e = estado(p), env = p.videos.filter(enviado), n = env.filter(aprovado).length;
    const faltam = env.length ? p.videos.length - env.length : 0;
    return (p.videos.length > 1 && n ? `<span class="pilula r-${e}">${n} de ${env.length} ${env.length === 1 ? "aprovado" : "aprovados"}</span>` : pilula(e)) +
      (faltam ? ` <span class="nota">+ ${faltam} em rascunho</span>` : "");
  }
  // A marca já aprovou a outra versão deste vídeo
  const naoEscolhido = (video, r) => r.status !== "aprovado" && r.status !== "rascunho" && aprovado(video);
  // "Vídeo 2", "Combo Stories 1". Vídeos e stories são contados separados, e sem número quando tem um só.
  const nomeItem = (videos, v) => {
    const iguais = videos.filter((x) => ehStories(x[0]) === ehStories(videos[v][0]));
    return (ehStories(videos[v][0]) ? "Combo Stories" : "Vídeo") + (iguais.length > 1 ? " " + (iguais.indexOf(videos[v]) + 1) : "");
  };
  // Quantos de cada: "2 vídeos e 1 combo de stories"
  const contar = (videos) => {
    const st = videos.filter((v) => ehStories(v[0])).length, vi = videos.length - st;
    return [vi && `${vi} ${vi === 1 ? "vídeo" : "vídeos"}`, st && `${st} ${st === 1 ? "combo" : "combos"} de stories`].filter(Boolean).join(" e ");
  };
  const nomeNoPedido = (p, r) => {
    const v = p.videos.findIndex((x) => x.includes(r));
    return [p.videos.length > 1 ? nomeItem(p.videos, v) : "", r.titulo, p.videos[v].length > 1 ? "versão " + "AB"[p.videos[v].indexOf(r)] : ""].filter(Boolean).join(", ") || "Roteiro";
  };

  /* ---------- Banco ---------- */
  async function carregar() {
    const [r, m, g, t] = await Promise.all([P.ler("roteiros", [["criado_em", false]]), P.ler("marcas", [["nome", true]]), P.ler("roteiros_grupos", [["criado_em", true]]), P.ler("campanhas")]);
    trabalhos = t.dados;
    roteiros = r.dados;
    grupos = g.dados;
    marcas = m.dados.filter((x) => !x.exemplo && x.nome);
    if (!pac) desenharLista();
  }

  async function carregarEventos(ids) {
    if (!ids.length) return [];
    try {
      const r = await window.banco.from("roteiros_eventos").select("*").in("roteiro_id", ids).order("criado_em", { ascending: true });
      if (r.error) { P.toast(P.explicarErro(r.error, "roteiros_eventos"), true); return []; }
      return r.data || [];
    } catch (e) { P.toast(P.explicarErro(e, "roteiros_eventos"), true); return []; }
  }

  /* ---------- Lista ---------- */
  const TIPOS = [["", "Todos"], ["um", "Avulsos"], ["varios", "Mais de um"]];

  function desenharLista() {
    const todos = pedidos();
    el.innerHTML = `
      <div class="faixa">${[["", "Total"], ...STATUS].map(([k, rot]) =>
        `<div><small>${rot}</small><strong>${k ? todos.filter((p) => estado(p) === k).length : todos.length}</strong></div>`).join("")}</div>
      <div class="bloco">
        <div class="bloco-topo">
          <div class="segmento" id="rt-tipo" role="group" aria-label="Filtrar por quantidade">${TIPOS.map(([v, r]) => `<button type="button" data-tipo="${v}" aria-pressed="${tipo === v}">${r}</button>`).join("")}</div>
          <select class="campo-sel" id="rt-filtro" aria-label="Filtrar por status"><option value="">Todos os status</option>${STATUS.map(([v, r]) => `<option value="${v}" ${filtro === v ? "selected" : ""}>${r}</option>`).join("")}</select>
          <input type="search" class="busca" id="rt-busca" placeholder="Buscar por marca ou título" aria-label="Buscar roteiro" value="${esc(busca)}">
          <span style="flex:1"></span>
          <button type="button" class="btn principal" id="rt-novo">${ic("mais")}Novo roteiro</button>
        </div>
        <div id="rt-tabela"></div>
      </div>`;
    el.querySelector("#rt-busca").addEventListener("input", (e) => { busca = e.target.value.trim(); desenharTabela(); });
    el.querySelector("#rt-filtro").addEventListener("change", (e) => { filtro = e.target.value; desenharTabela(); });
    el.querySelector("#rt-tipo").onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      tipo = b.dataset.tipo;
      el.querySelectorAll("#rt-tipo button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      desenharTabela();
    };
    el.querySelector("#rt-novo").onclick = () => abrir({ grupo: null, videos: [[roteiroNovo()]] });
    el.querySelector("#rt-tabela").addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-id]");
      if (!tr) return;
      const p = pedidoDe(tr.dataset.id);
      if (e.target.closest("[data-copiar]")) return copiarLink(p);
      if (e.target.closest("[data-duplicar]")) return duplicar(p);
      abrir(p);
    });
    desenharTabela();
  }

  function desenharTabela() {
    const b = busca.toLowerCase();
    const lista = pedidos().filter((p) => (!filtro || estado(p) === filtro) &&
      (!tipo || (p.videos.length > 1) === (tipo === "varios")) &&
      (!b || [p.marca, ...p.todos.map((r) => r.titulo)].some((x) => String(x || "").toLowerCase().includes(b))));
    const corpo = el.querySelector("#rt-tabela");
    if (!lista.length) {
      corpo.innerHTML = `<p class="vazio">${roteiros.length ? "Nenhum roteiro com essa busca ou filtro." : "Nenhum roteiro ainda. Clique em \"Novo roteiro\" para escrever o primeiro."}</p>`;
      return;
    }
    corpo.innerHTML = `<div class="tabela-caixa"><table class="planilha">
      <thead><tr><th>Marca</th><th>Conteúdo</th><th>Status</th><th>Criado em</th><th></th></tr></thead>
      <tbody>${lista.map((p) => {
        const titulos = p.videos.map((v) => v[0].titulo).filter(Boolean).join(", ");
        const duas = p.videos.filter((v) => v.length > 1).length;
        const resumo = (p.videos.length > 1 ? contar(p.videos) : ehStories(p.todos[0]) ? "Avulso, combo de stories" : "Avulso") + (duas ? (p.videos.length > 1 ? `, ${duas} com 2 versões` : ", 2 versões") : "");
        return `<tr data-id="${esc(p.todos[0].id)}">
          <td><b>${esc(p.marca) || "<span class='nota'>sem marca</span>"}</b></td>
          <td class="curto" title="${esc(titulos)}">${resumo}${titulos ? `<br><span class="nota">${esc(titulos)}</span>` : ""}</td>
          <td>${pilulaDoPedido(p)}</td>
          <td>${dia(p.criado_em)}</td>
          <td class="acoes">
            <button type="button" class="btn" data-copiar>${ic("link")}Copiar link</button>
            <button type="button" class="btn" data-duplicar>${ic("copiar")}Duplicar</button>
          </td>
        </tr>`;
      }).join("")}</tbody></table></div>`;
  }

  /* ---------- Ações ---------- */
  const temTexto = (r) => r.partes.some((p) => p.fala || p.aparece);

  async function entregarLink(url, aviso) {
    let copiou = true;
    try { await navigator.clipboard.writeText(url); } catch (e) { copiou = false; }
    return () => {
      if (copiou) P.toast(aviso || "Link copiado. Agora é só mandar para a marca.");
      else P.janela({ titulo: "Link da marca", corpo: `<p class="nota">Não consegui copiar sozinho. Copie daqui:</p><div class="campos"><div class="inteiro"><input readonly value="${esc(url)}" onfocus="this.select()" aria-label="Link da marca"></div></div>` });
    };
  }

  // Tira do rascunho: a partir daqui a marca consegue abrir
  async function liberar(lista) {
    let erro = "";
    for (const r of lista) {
      const s = await P.atualizar("roteiros", r.id, { status: "enviado", enviado_em: new Date().toISOString() });
      if (s.erro) { erro = s.erro; break; }
      guardar(s.dados);
    }
    if (pac) { copiarSituacao(); redesenhar(); } else desenharLista();
    return erro;
  }

  // O link é copiado primeiro, ainda no clique, porque o Safari não deixa copiar depois de esperar o banco
  async function copiarLink(p) {
    const url = linkDe(p);
    const rascunhos = p.todos.filter((r) => r.status === "rascunho");
    const prontos = rascunhos.filter(temTexto), vazios = rascunhos.filter((r) => !temTexto(r));
    const jaFoi = rascunhos.length < p.todos.length;
    if (!p.marca) return P.toast("Escreva o nome da marca antes de mandar o link.", true);
    if (!jaFoi && !prontos.length) return P.toast("O roteiro ainda está vazio. Escreva pelo menos uma parte antes de mandar o link.", true);
    // Primeiro envio com tudo escrito: copia direto
    if (!rascunhos.length || !jaFoi && !vazios.length) {
      const avisar = await entregarLink(url);
      const erro = await (prontos.length ? liberar(prontos) : "");
      return erro ? P.toast("O link ainda não abre inteiro para a marca. " + erro, true) : avisar();
    }
    const nomes = (l) => `<ul>${l.map((r) => `<li>${esc(nomeNoPedido(p, r))}</li>`).join("")}</ul>`;
    const j = P.janela({
      titulo: "Copiar link",
      corpo: `<div class="rt-liberar">${prontos.length ? `<p>Ainda em rascunho. A marca vai ver quando você liberar:</p>${nomes(prontos)}` : ""}
        ${vazios.length ? `<p>Ainda sem texto, continua escondido da marca:</p>${nomes(vazios)}` : ""}</div>`,
      pe: `<span style="flex:1"></span>${jaFoi ? `<button type="button" class="btn" data-so-copiar>${prontos.length ? "Copiar sem liberar" : "Copiar link"}</button>` : ""}${prontos.length ? '<button type="button" class="btn principal" data-liberar>Liberar e copiar</button>' : ""}`
    });
    const so = j.el.querySelector("[data-so-copiar]"), lib = j.el.querySelector("[data-liberar]");
    if (so) so.onclick = async () => { const avisar = await entregarLink(url); j.fechar(); avisar(); };
    if (lib) lib.onclick = async () => {
      lib.disabled = true;
      const avisar = await entregarLink(url);
      const erro = await liberar(prontos);
      j.fechar();
      if (erro) P.toast("Nem tudo foi liberado. " + erro, true); else avisar();
    };
  }

  // A cópia abre no editor e só vai para o banco quando você salvar
  async function duplicar(p) {
    if (!podeSair()) return;
    soltarEndereco();
    await abrir({ grupo: null, marca: p.marca, logo: p.todos[0].logo, cor: p.todos[0].cor,
      videos: p.videos.map((v) => v.map((r) => ({ tipo: r.tipo, titulo: r.titulo, partes: copia(r.partes), status: "rascunho" }))) });
    marcarMudou();
    P.toast("Cópia pronta. Ajuste o que quiser e clique em Salvar.");
  }

  function guardar(linha) {
    const i = roteiros.findIndex((x) => x.id === linha.id);
    if (i >= 0) roteiros[i] = linha; else roteiros.unshift(linha);
  }

  const podeSair = () => !mudou || confirm("Você tem alterações sem salvar. Sair mesmo assim?");
  window.addEventListener("beforeunload", (e) => { if (mudou) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- Editor ---------- */
  async function abrir(p, id) {
    const base = p.todos ? p.todos[0] : p;
    pac = {
      trabalho: p.trabalho || null, grupo_id: p.grupo ? p.grupo.id : null, marca: p.marca || "", logo: base.logo || "", cor: base.cor || COR_PADRAO, apagar: [],
      videos: p.videos.map((v) => v.map((r) => ({ ...copia(r), partes: (Array.isArray(r.partes) ? r.partes : []).map((x) => ({ fala: "", aparece: "", referencia: "", foto: "", ...copia(x) })) })))
    };
    iV = Math.max(0, pac.videos.findIndex((v) => v.some((r) => id && r.id === id)));
    iB = Math.max(0, pac.videos[iV].findIndex((r) => id && r.id === id));
    atual = pac.videos[iV][iB];
    eventos = [];
    mudou = false;
    desenharEditor();
    window.scrollTo(0, 0);
    if (idsAbertos().length) await atualizarRespostas();
  }
  const abertos = () => pac.videos.flat();
  const idsAbertos = () => abertos().map((r) => r.id).filter(Boolean);
  const pedidoSalvo = () => pedidoDe(idsAbertos()[0]);

  // Troca o vídeo ou a versão que está na tela. O que você escreveu nos outros continua guardado.
  function ir(v, b) {
    iV = v; iB = b || 0;
    atual = pac.videos[iV][iB];
    redesenhar();
  }
  function redesenhar() { desenharCabeca(); desenharVideo(); desenharRespostas(); desenharPartes(); }

  function maisVideo() {
    pac.videos.push([roteiroNovo()]);
    marcarMudou();
    ir(pac.videos.length - 1);
  }

  // O pacote que você marcou na aba Marcas
  function pacoteDaMarca() {
    const nome = pac.marca.trim().toLowerCase();
    return nome ? marcas.find((x) => x.pacote && x.nome.trim().toLowerCase() === nome) : null;
  }

  // Os combos de stories que o pacote pede, lidos do texto "O que inclui": um a cada 3 stories.
  // Entende "6 stories", "3 stories em cada perfil", "3 stories no perfil do Dudu", "2× 03 stories" e "2 combos de stories".
  function storiesDoPacote() {
    const m = pacoteDaMarca(), perfis = {};
    String(m && m.pacote_detalhe || "").split("\n").forEach((escrita) => {
      // "2 combos de 3 stories (6 no total)" vira "6 stories"
      const linha = escrita.replace(/(\d+)\s+combos?\s+(?:(?:de|com)\s+)?(?:(\d+)\s+)?stories\b(?:\s*\([^)]*\))?/gi, (_, n, cada) => `${n * (cada || 3)} stories`);
      const vezes = Number((linha.match(/^\D{0,3}(\d+)\s*[×x]\s/) || [])[1] || 1);
      for (const [, n, onde] of linha.matchAll(/(\d+)\s+stor(?:ies|y)\b(?:\s+(em cada perfil|no perfil d[aeo] \S+?)(?=[\s,.:;)]|$))?/gi)) {
        const quem = !onde ? [""] : /cada/i.test(onde) ? ["Perfil da Sarah", "Perfil do Dudu"] : [onde.replace(/^no p/i, "P")];
        quem.forEach((q) => { perfis[q] = (perfis[q] || 0) + vezes * Number(n); });
      }
    });
    return Object.entries(perfis).flatMap(([quem, total]) => {
      const n = Math.min(20, Math.ceil(total / 3));
      return Array.from({ length: n }, (_, i) => ({
        quantos: Math.min(3, total - i * 3),
        titulo: quem
      }));
    });
  }
  // Os que o pacote pede e ainda não estão no pedido
  const storiesQueFaltam = () => storiesDoPacote().slice(pac.videos.filter((v) => ehStories(v[0])).length);

  function maisStories() {
    const faltam = storiesQueFaltam(), onde = pac.videos.length;
    (faltam.length ? faltam : [{}]).forEach((x) => pac.videos.push([storiesNovos(x.titulo, x.quantos)]));
    marcarMudou();
    ir(onde);
  }

  const marcarApagar = (r) => { if (r.id) pac.apagar.push(r.id); };

  function tirarVideo(v) {
    const video = pac.videos[v], oque = nomeItem(pac.videos, v);
    if (video.some((r) => r.id || !vazio(r)) && !confirm(`Tirar ${oque}? Quando você salvar, esse roteiro e o que a marca respondeu nele são apagados.`)) return;
    video.slice().reverse().forEach(marcarApagar);
    pac.videos.splice(v, 1);
    marcarMudou();
    ir(Math.min(v, pac.videos.length - 1));
  }

  function desenharVideo() {
    const c = el.querySelector("#rt-video");
    const varios = pac.videos.length > 1, video = pac.videos[iV], duas = video.length > 1;
    const st = ehStories(video[0]), nome = nomeItem(pac.videos, iV), faltam = storiesQueFaltam().length;
    // O último do mesmo tipo, antes deste
    let antes = iV - 1;
    while (antes >= 0 && ehStories(pac.videos[antes][0]) !== st) antes--;
    // Para começar um roteiro vazio a partir de outro já escrito
    const base = !vazio(atual) ? null : iB ? [video[0], "da versão A"] : antes >= 0 ? [pac.videos[antes][0], "de " + nomeItem(pac.videos, antes)] : null;
    el.querySelectorAll("#rt-quantos button").forEach((b) => b.setAttribute("aria-pressed", (b.dataset.q === "varios") === varios));
    c.innerHTML = `
      <div class="rt-videos">${varios ? pac.videos.map((v, i) => `<button type="button" class="chip" data-v="${i}" aria-pressed="${i === iV}">${nomeItem(pac.videos, i)}${aprovado(v) ? " ✓" : ""}</button>`).join("") : ""}
        ${varios ? `<button type="button" class="btn" data-mais>${ic("mais")}Vídeo</button>` : ""}
        <button type="button" class="btn" data-stories>${ic("mais")}${faltam > 1 ? `${faltam} Combos Stories` : "Combo Stories"}</button>
        ${varios ? `<span style="flex:1"></span><button type="button" class="btn" data-tirar>${ic("lixo")}Tirar ${nome}</button>` : ""}</div>
      <div class="campos">
        <div><label for="rt-titulo">✨ Título ${st ? "do combo (opcional)" : "do vídeo"}</label><input id="rt-titulo" maxlength="200" value="${esc(atual.titulo)}" placeholder="${st ? "Ex.: Rotina com o produto" : `Ex.: Criativo ${iV + 1}`}"></div>
        <div class="rt-duas"><label class="marcar"><input type="checkbox" id="rt-duas" ${duas ? "checked" : ""}>👯 Mandar duas versões ${st ? "deste combo" : "deste vídeo"}</label></div>
      </div>
      ${duas ? `<div class="rt-versoes"><div class="segmento" role="group" aria-label="Versão">${video.map((r, i) => `<button type="button" data-b="${i}" aria-pressed="${i === iB}">Versão ${"AB"[i]}${r.status === "aprovado" ? " ✓" : ""}</button>`).join("")}</div>
        <span class="nota">${naoEscolhido(video, atual) ? "Não escolhida: a marca aprovou a outra." : "A marca aprova só uma."}</span></div>` : ""}
      ${base && !vazio(base[0]) ? `<button type="button" class="btn rt-base" data-base>${ic("copiar")}Começar com uma cópia ${base[1]}</button>` : ""}`;
    c.querySelector("#rt-titulo").oninput = (e) => { video.forEach((r) => { r.titulo = e.target.value; }); marcarMudou(); };
    c.querySelectorAll("[data-v]").forEach((b) => { b.onclick = () => ir(Number(b.dataset.v)); });
    c.querySelectorAll("[data-b]").forEach((b) => { b.onclick = () => ir(iV, Number(b.dataset.b)); });
    c.querySelector("[data-stories]").onclick = maisStories;
    if (varios) {
      c.querySelector("[data-mais]").onclick = maisVideo;
      c.querySelector("[data-tirar]").onclick = () => tirarVideo(iV);
    }
    const copiar = c.querySelector("[data-base]");
    if (copiar) copiar.onclick = () => { atual.partes = copia(base[0].partes); marcarMudou(); ir(iV, iB); };
    c.querySelector("#rt-duas").onchange = (e) => {
      if (e.target.checked) {
        if (aprovado(video)) { e.target.checked = false; return P.toast("A marca já aprovou este roteiro, então ele fica com uma versão só.", true); }
        video.push(st ? storiesNovos(video[0].titulo, video[0].partes.length) : roteiroNovo(video[0].titulo));
        marcarMudou();
        return ir(iV, 1);
      }
      const b = video[1];
      if (b.status === "aprovado") { e.target.checked = true; return P.toast("A marca aprovou a versão B, então ela não pode ser tirada.", true); }
      if ((b.id || !vazio(b)) && !confirm("Tirar a versão B? Quando você salvar, ela é apagada.")) { e.target.checked = true; return; }
      marcarApagar(b);
      video.pop();
      marcarMudou();
      ir(iV, 0);
    };
  }

  // Tira o roteiro do endereço, para o link do e-mail funcionar de novo
  const soltarEndereco = () => history.replaceState(null, "", "#roteiros");

  async function abrirItem(id) {
    if (id === "novo") { if (podeSair()) { pac = atual = null; mudou = false; await abrir({ grupo: null, videos: [[roteiroNovo()]] }); } return; }
    if (pac && idsAbertos().includes(id)) {
      const v = pac.videos.findIndex((x) => x.some((r) => r.id === id));
      return ir(v, pac.videos[v].findIndex((r) => r.id === id));
    }
    const p = pedidoDe(id);
    if (!p) return P.toast("Esse roteiro não existe mais.", true);
    if (podeSair()) await abrir(p, id);
  }

  function fechar() {
    if (!podeSair()) return;
    pac = atual = null; mudou = false;
    soltarEndereco();
    desenharLista();
    carregar();
  }

  // Traz para o editor o que mudou por causa da marca, sem mexer no que você está escrevendo
  function copiarSituacao() {
    abertos().forEach((r) => {
      const novo = roteiros.find((x) => x.id === r.id);
      if (novo) ["status", "enviado_em", "aberto_em", "gancho_id", "gancho_em", "aprovado_por", "aprovado_em"].forEach((c) => { r[c] = novo[c]; });
    });
  }

  async function atualizarRespostas() {
    const era = pac;
    const [ev, r] = await Promise.all([carregarEventos(idsAbertos()), P.ler("roteiros", [["criado_em", false]])]);
    if (pac !== era) return;
    eventos = ev;
    if (!r.erro) { roteiros = r.dados; copiarSituacao(); }
    // Quem está digitando não perde o lugar do cursor
    const campo = document.activeElement && el.contains(document.activeElement) && document.activeElement.matches("input, textarea") ? document.activeElement.id : "";
    redesenhar();
    const volta = campo && document.getElementById(campo);
    if (volta) volta.focus({ preventScroll: true });
  }

  function marcarMudou() {
    mudou = true;
    const s = el.querySelector("#rt-estado");
    if (s) s.textContent = "Alterações sem salvar";
  }

  function desenharEditor() {
    el.innerHTML = `
      <div class="rt-cabeca" id="rt-cabeca"></div>
      <div class="bloco">
        <h2>Marca</h2>
        <div class="campos">
          <div><label for="rt-marca">🏷️ Nome da marca *</label><input id="rt-marca" maxlength="200" list="rt-marcas" autocomplete="off" value="${esc(pac.marca)}">
            <datalist id="rt-marcas">${marcas.map((m) => `<option value="${esc(m.nome)}">`).join("")}</datalist><div id="rt-pacote"></div></div>
          <div><label>📦 O que a marca contratou?</label><div class="segmento" id="rt-quantos" role="group" aria-label="O que a marca contratou?">
            <button type="button" data-q="um">Avulso</button><button type="button" data-q="varios">Mais de um</button></div></div>
          <div><label for="rt-logo">🖼️ Logo (envie a imagem ou cole o link dela)</label><div class="rt-logo" id="rt-logo-caixa"></div></div>
          <div><label for="rt-cor">🎨 Cor da marca</label><div class="rt-cor"><input type="color" id="rt-cor" value="${esc(pac.cor)}"><input id="rt-cor-texto" maxlength="7" value="${esc(pac.cor)}" aria-label="Código da cor"></div></div>
        </div>
      </div>
      <div class="bloco" id="rt-video"></div>
      <div id="rt-respostas"></div>
      <div id="rt-partes"></div>
      <div class="rt-rodape">
        <button type="button" class="btn" data-add="gancho">${ic("mais")}Gancho</button>
        <button type="button" class="btn" data-add="cena">${ic("mais")}Cena</button>
        <span class="nota" id="rt-estado"></span>
        <button type="button" class="btn principal" id="rt-salvar">Salvar</button>
      </div>`;

    el.querySelector("#rt-marca").addEventListener("input", (e) => { pac.marca = e.target.value; marcarMudou(); desenharPacote(); desenharVideo(); });
    el.querySelector("#rt-quantos").onclick = (e) => {
      const b = e.target.closest("button");
      if (!b || (b.dataset.q === "varios") === pac.videos.length > 1) return;
      if (b.dataset.q === "varios") return maisVideo();
      // Voltar para avulso: os itens a mais que ainda estão vazios somem sozinhos
      if (pac.videos.slice(1).flat().some((r) => r.id || !vazio(r))) return P.toast("Para virar avulso, tire os outros primeiro.", true);
      pac.videos.length = 1;
      marcarMudou();
      ir(0);
    };
    const cor = el.querySelector("#rt-cor"), corTexto = el.querySelector("#rt-cor-texto");
    cor.addEventListener("input", () => { pac.cor = corTexto.value = cor.value; marcarMudou(); });
    corTexto.addEventListener("input", () => {
      const v = corTexto.value.trim().replace(/^#?/, "#");
      pac.cor = v;
      if (/^#[0-9a-f]{6}$/i.test(v)) cor.value = v;
      marcarMudou();
    });
    el.querySelectorAll("[data-add]").forEach((b) => { b.onclick = () => adicionar(b.dataset.add); });
    el.querySelector("#rt-salvar").onclick = () => salvar();
    desenharLogo();
    desenharPacote();
    redesenhar();
  }

  // Lembrete do pacote que você marcou na aba Marcas. A marca não vê.
  function desenharPacote() {
    const m = pacoteDaMarca();
    el.querySelector("#rt-pacote").innerHTML = m ? `<p class="rt-pacote"><b>Pacote: ${esc(P.nomePacote(m.pacote))}</b>${m.pacote_detalhe ? "\n" + esc(m.pacote_detalhe) : ""}</p>` : "";
  }

  function desenharCabeca() {
    const c = el.querySelector("#rt-cabeca");
    if (!c) return;
    const p = pedidoSalvo(), doTrabalho = trabalhos.find((t) => t.roteiro_id && idsAbertos().includes(t.roteiro_id));
    c.innerHTML = `
      <button type="button" class="btn" id="rt-voltar">${ic("esq")}Todos os roteiros</button>
      ${doTrabalho ? `<a class="btn" href="#campanhas/${esc(doTrabalho.id)}">Ver trabalho</a>` : ""}
      ${p ? pilulaDoPedido(p) : pilula("rascunho")}
      <span style="flex:1"></span>
      ${p ? `
        <button type="button" class="btn" id="rt-ver">${ic("olho")}Ver como a marca</button>
        <button type="button" class="btn" id="rt-copiar">${ic("link")}Copiar link</button>
        <button type="button" class="btn" id="rt-duplicar">${ic("copiar")}Duplicar</button>
        <button type="button" class="btn perigo" id="rt-apagar">${ic("lixo")}Apagar</button>` : ""}`;
    c.querySelector("#rt-voltar").onclick = fechar;
    if (!p) return;
    const salvo = (fazer) => () => {
      if (mudou) return P.toast("Salve as alterações primeiro.", true);
      fazer(pedidoSalvo());
    };
    c.querySelector("#rt-ver").onclick = salvo((x) => window.open(linkDe(x), "_blank", "noopener"));
    c.querySelector("#rt-copiar").onclick = salvo(copiarLink);
    c.querySelector("#rt-duplicar").onclick = salvo(duplicar);
    c.querySelector("#rt-apagar").onclick = async () => {
      const x = pedidoSalvo();
      if (!confirm(`Apagar ${x.videos.length > 1 ? `este pedido inteiro (${contar(x.videos)})` : "este roteiro"} e tudo o que a marca respondeu? Isso não tem como desfazer, e o link para de funcionar.`)) return;
      const erro = await apagarRoteiros(x.todos.map((r) => r.id).reverse());
      if (erro) { P.toast(erro, true); return; }
      if (x.grupo) { await P.apagar("roteiros_grupos", x.grupo.id); grupos = grupos.filter((g) => g !== x.grupo); }
      pac = atual = null; mudou = false;
      soltarEndereco();
      desenharLista();
      P.toast("Apagado");
    };
  }

  async function apagarRoteiros(ids) {
    for (const id of ids) {
      const s = await P.apagar("roteiros", id);
      if (s.erro) return s.erro;
      roteiros = roteiros.filter((x) => x.id !== id);
    }
    return "";
  }

  /* ---------- O que a marca fez ---------- */
  function desenharRespostas() {
    const c = el.querySelector("#rt-respostas");
    if (!c) return;
    const feitos = eventos.filter((e) => e.roteiro_id === atual.id);
    if (!atual.id || atual.status === "rascunho" && !feitos.length) {
      // O resto do pedido já foi para a marca, mas esta parte ainda não
      const oque = iB ? "Esta versão" : "Este roteiro";
      c.innerHTML = abertos().some((r) => r.id && r.status !== "rascunho")
        ? `<div class="bloco"><h2>O que a marca fez</h2><p class="nota">${oque} ainda é rascunho, então a marca não vê. Salve e clique em "Copiar link" para liberar. Depois, o que ela fizer aparece aqui.</p></div>` : "";
      return;
    }
    const gancho = atual.partes.find((p) => p.id === atual.gancho_id);
    const n = feitos.filter((e) => e.tipo === "comentario").length;
    const onde = [pac.videos.length > 1 ? `em ${nomeItem(pac.videos, iV)}` : "", pac.videos[iV].length > 1 ? `${pac.videos.length > 1 ? "" : "na "}versão ${"AB"[iB]}` : ""].filter(Boolean).join(", ");
    const frase = (e) => ({
      abriu: "Abriu o roteiro pela primeira vez",
      gancho: `Escolheu o gancho <b>${esc(e.parte_nome)}</b>`,
      comentario: `<b>${esc(e.nome || "A marca")}</b> comentou em <b>${esc(e.parte_nome)}</b>`,
      aprovou: `<b>${esc(e.nome)}</b> aprovou o roteiro`
    }[e.tipo] || esc(e.tipo));
    c.innerHTML = `<div class="bloco">
      <div class="bloco-topo"><h2>O que a marca fez ${onde}</h2><button type="button" class="btn" id="rt-atualizar">Atualizar</button></div>
      <div class="rt-resumo">
        <div><small>Abriu</small><b>${atual.aberto_em ? quando(atual.aberto_em) : "Ainda não"}</b></div>
        <div><small>Gancho escolhido</small><b>${gancho ? esc(gancho.nome) : "Nenhum"}</b></div>
        <div><small>Comentários</small><b>${n}</b></div>
        <div><small>Aprovação</small><b>${atual.aprovado_em ? `${esc(atual.aprovado_por)}, ${quando(atual.aprovado_em)}` : "Ainda não"}</b></div>
      </div>
      ${feitos.length ? `<ul class="rt-historico">${feitos.slice().reverse().map((e) => `
        <li><small>${quando(e.criado_em)}</small><div>${frase(e)}${e.texto ? `<p>${esc(e.texto)}</p>` : ""}</div></li>`).join("")}</ul>` : ""}
    </div>`;
    c.querySelector("#rt-atualizar").onclick = async (e) => { e.target.disabled = true; await atualizarRespostas(); P.toast("Atualizado"); };
  }

  /* ---------- Logo e fotos ---------- */
  function desenharLogo() {
    const c = el.querySelector("#rt-logo-caixa");
    c.innerHTML = `${ehLink(pac.logo) ? `<img src="${esc(verImagem(pac.logo))}" alt="Logo da marca">` : ""}
      <input id="rt-logo" value="${esc(pac.logo)}" placeholder="https://">
      <label class="btn">Enviar<input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp,image/gif"></label>`;
    const campo = c.querySelector("#rt-logo");
    // Link de site no lugar do link da imagem: avisa aqui, porque na página da marca o logo só sumiria
    const previa = c.querySelector("img");
    if (previa) previa.onerror = () => {
      previa.remove();
      c.insertAdjacentHTML("beforeend", `<p class="rt-aviso" role="alert">Esse link não abre uma imagem, então o logo não vai aparecer para a marca. Salve a imagem do logo e clique em "Enviar".</p>`);
    };
    campo.addEventListener("input", () => { pac.logo = campo.value.trim(); marcarMudou(); });
    campo.addEventListener("change", () => { pac.logo = arrumaLink(campo.value); desenharLogo(); });
    c.querySelector("input[type=file]").onchange = async (e) => {
      const alvo = pac;
      const url = await enviarImagem(e.target, 600, true);
      if (url && pac === alvo) { pac.logo = url; marcarMudou(); desenharLogo(); }
    };
  }

  // Diminui a imagem no próprio navegador antes de mandar, para a página da marca abrir rápido
  async function diminuir(arquivo, lado, transparente) {
    const url = URL.createObjectURL(arquivo);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const t = document.createElement("canvas");
      t.width = Math.max(1, Math.round(img.naturalWidth * k));
      t.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = t.getContext("2d");
      if (!transparente) { g.fillStyle = "#fff"; g.fillRect(0, 0, t.width, t.height); }
      g.drawImage(img, 0, 0, t.width, t.height);
      return await new Promise((ok) => t.toBlob(ok, transparente ? "image/png" : "image/jpeg", 0.85));
    } finally { URL.revokeObjectURL(url); }
  }

  async function enviarImagem(campo, lado, transparente) {
    const arquivo = campo.files[0];
    if (!arquivo) return "";
    const rotulo = campo.closest("label");
    rotulo.classList.add("enviando");
    campo.disabled = true;
    try {
      let img = arquivo;
      if (arquivo.type !== "image/gif") {
        try { img = await diminuir(arquivo, lado, transparente); } catch (e) { img = null; }
        if (!img) { P.toast("Não consegui abrir essa imagem. Use JPG, PNG ou WEBP.", true); return ""; }
      }
      if (img.size > 5242880) { P.toast("Essa imagem é muito pesada. O limite é 5 MB.", true); return ""; }
      const final = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif" }[img.type];
      if (!final) { P.toast("Use uma imagem JPG, PNG, WEBP ou GIF.", true); return ""; }
      const caixa = window.banco.storage.from("roteiros");
      const nome = sorteia() + "." + final;
      const r = await caixa.upload(nome, img, { contentType: img.type, cacheControl: "31536000" });
      if (r.error) { P.toast("Não consegui enviar a imagem: " + (r.error.message || "erro desconhecido"), true); return ""; }
      return caixa.getPublicUrl(nome).data.publicUrl;
    } catch (e) {
      P.toast("Não consegui enviar a imagem. Confira a internet.", true);
      return "";
    } finally {
      rotulo.classList.remove("enviando");
      campo.disabled = false;
      campo.value = "";
    }
  }

  /* ---------- Partes: ganchos e cenas ---------- */
  function adicionar(tipo) {
    const nova = parteNova(tipo, atual.partes, atual);
    // Gancho entra depois do último gancho; cena entra no fim
    let i = atual.partes.length;
    if (tipo === "gancho") { i = 0; atual.partes.forEach((p, k) => { if (p.tipo === "gancho") i = k + 1; }); }
    atual.partes.splice(i, 0, nova);
    marcarMudou();
    desenharPartes();
    const alvo = el.querySelector(`[data-parte="${nova.id}"]`);
    if (alvo) { alvo.scrollIntoView({ block: "center" }); alvo.querySelector("textarea").focus({ preventScroll: true }); }
  }

  function desenharPartes() {
    const c = el.querySelector("#rt-partes");
    if (!c) return;
    const st = ehStories(atual);
    el.querySelector('[data-add="gancho"]').hidden = st;
    el.querySelector('[data-add="cena"]').innerHTML = ic("mais") + nomeParte("cena", atual);
    const doTipo = (t) => atual.partes.filter((p) => p.tipo === t);
    const cartao = (p, k, lista) => {
      const id = "p-" + p.id;
      const coms = eventos.filter((e) => e.roteiro_id === atual.id && e.tipo === "comentario" && e.parte_id === p.id);
      return `<div class="rt-parte ${p.id === atual.gancho_id ? "escolhida" : ""}" data-parte="${esc(p.id)}">
        <div class="rt-parte-topo">
          <input class="rt-nome" data-campo="nome" maxlength="100" value="${esc(p.nome)}" aria-label="Nome da parte">
          ${p.id === atual.gancho_id ? '<span class="pilula r-aprovado">Escolhido pela marca</span>' : ""}
          <button type="button" class="icone" data-sobe title="Subir" aria-label="Subir ${esc(p.nome)}" ${k === 0 ? "disabled" : ""}>${ic("cima")}</button>
          <button type="button" class="icone" data-desce title="Descer" aria-label="Descer ${esc(p.nome)}" ${k === lista.length - 1 ? "disabled" : ""}>${ic("baixo")}</button>
          <button type="button" class="icone" data-tira title="Tirar" aria-label="Tirar ${esc(p.nome)}">${ic("lixo")}</button>
        </div>
        <div class="campos">
          <div><label for="${id}-f">🎙️ Fala</label><textarea id="${id}-f" data-campo="fala">${esc(p.fala)}</textarea></div>
          <div><label for="${id}-a">👀 O que aparece</label><textarea id="${id}-a" data-campo="aparece" ${st ? 'placeholder="Imagem, texto na tela, @ da marca, link e cupom"' : ""}>${esc(p.aparece)}</textarea></div>
          <div><label for="${id}-r">🔗 Referência (link)</label><input id="${id}-r" data-campo="referencia" value="${esc(p.referencia)}" placeholder="https://"></div>
          <div><label>🖼️ Referência (foto)</label><div class="rt-logo">
            ${ehLink(p.foto) ? `<img src="${esc(p.foto)}" alt="Foto de referência"><button type="button" class="btn" data-tira-foto>Tirar foto</button>` : ""}
            <label class="btn">${p.foto ? "Trocar" : "Enviar foto"}<input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp,image/gif"></label></div></div>
        </div>
        ${coms.length ? `<div class="rt-coms">${coms.map((e) => `<p><b>${esc(e.nome || "A marca")}</b> <small>${quando(e.criado_em)}</small><br>${esc(e.texto)}</p>`).join("")}</div>` : ""}
      </div>`;
    };
    const bloco = (t, titulo, vazio) => {
      const lista = doTipo(t);
      return `<div class="bloco"><h2>${titulo}</h2>${lista.length ? lista.map(cartao).join("") : `<p class="vazio">${vazio}</p>`}</div>`;
    };
    c.innerHTML = (st ? "" : bloco("gancho", "Ganchos, a marca escolhe um", "Nenhum gancho. Sem gancho, a marca só comenta e aprova.")) +
      (st ? bloco("cena", "Stories deste combo", "Nenhum story ainda.") : bloco("cena", "Cenas", "Nenhuma cena ainda."));

    c.querySelectorAll("[data-parte]").forEach((caixa) => {
      const p = atual.partes.find((x) => x.id === caixa.dataset.parte);
      caixa.querySelectorAll("[data-campo]").forEach((campo) => {
        campo.addEventListener("input", () => { p[campo.dataset.campo] = campo.value; marcarMudou(); });
        if (campo.dataset.campo === "referencia") campo.addEventListener("change", () => { p.referencia = campo.value = arrumaLink(campo.value); });
      });
      const mover = (passo) => () => {
        const irmas = doTipo(p.tipo), outra = irmas[irmas.indexOf(p) + passo];
        if (!outra) return;
        const a = atual.partes.indexOf(p), b = atual.partes.indexOf(outra);
        atual.partes[a] = outra; atual.partes[b] = p;
        marcarMudou(); desenharPartes();
      };
      caixa.querySelector("[data-sobe]").onclick = mover(-1);
      caixa.querySelector("[data-desce]").onclick = mover(1);
      caixa.querySelector("[data-tira]").onclick = () => {
        if ((p.fala || p.aparece || p.referencia || p.foto) && !confirm(`Tirar "${p.nome}" do roteiro?`)) return;
        atual.partes = atual.partes.filter((x) => x !== p);
        marcarMudou(); desenharPartes();
      };
      const tiraFoto = caixa.querySelector("[data-tira-foto]");
      if (tiraFoto) tiraFoto.onclick = () => { p.foto = ""; marcarMudou(); desenharPartes(); };
      caixa.querySelector("input[type=file]").onchange = async (e) => {
        const era = pac;
        const url = await enviarImagem(e.target, 1400, false);
        if (url && pac === era) { p.foto = url; marcarMudou(); desenharPartes(); }
      };
    });
  }

  /* ---------- Salvar ---------- */
  const CAMPOS = ["id", "tipo", "nome", "fala", "aparece", "referencia", "foto"];
  // O banco devolve os campos em outra ordem: aqui eles voltam para a mesma, para comparar
  const texto = (partes) => JSON.stringify((partes || []).map((p) => CAMPOS.map((c) => p[c] || "")));
  const limpas = (partes, r) => partes.map((p) => ({
    id: p.id, tipo: p.tipo, nome: p.nome.trim() || nomeParte(p.tipo, r),
    fala: p.fala.trim(), aparece: p.aparece.trim(), referencia: arrumaLink(p.referencia), foto: p.foto || ""
  }));

  async function salvar() {
    const geral = { marca: pac.marca.trim(), logo: arrumaLink(pac.logo) || null, cor: pac.cor };
    const parar = (msg, campo) => { P.toast(msg, true); const c = campo && el.querySelector(campo); if (c) c.focus(); };
    if (!geral.marca) return parar("Escreva o nome da marca.", "#rt-marca");
    if (!/^#[0-9a-f]{6}$/i.test(geral.cor)) return parar("A cor precisa ser um código como #750707.", "#rt-cor-texto");
    if (geral.logo && !ehLink(geral.logo)) return parar("O link do logo precisa começar com http:// ou https://", "#rt-logo");

    const cancelam = [];
    for (let v = 0; v < pac.videos.length; v++) for (let b = 0; b < pac.videos[v].length; b++) {
      const r = pac.videos[v][b], partes = limpas(r.partes, r);
      const ruim = partes.find((p) => p.referencia && !ehLink(p.referencia));
      if (ruim) { if (r !== atual) ir(v, b); return parar(`A referência de "${ruim.nome}" precisa ser um link que comece com http:// ou https://`, `#p-${ruim.id}-r`); }
      // Mudar o texto depois da aprovação faz a aprovação perder o valor
      const antes = roteiros.find((x) => x.id === r.id);
      if (antes && antes.status === "aprovado" && texto(antes.partes) !== texto(partes)) cancelam.push(r);
    }
    if (cancelam.length) {
      const quais = cancelam.length > 1 ? "estes roteiros" : pac.videos.length > 1 ? nomeItem(pac.videos, pac.videos.findIndex((v) => v.includes(cancelam[0]))) : "este roteiro";
      if (!confirm(`A marca já aprovou ${quais}. Se você salvar a mudança no texto, a aprovação é cancelada e ela precisa aprovar de novo. Salvar?`)) return;
    }

    const btn = el.querySelector("#rt-salvar"), era = pac;
    btn.disabled = true;
    const erro = await gravar(geral, cancelam);
    if (pac !== era) return;
    btn.disabled = false;
    if (erro) return P.toast(erro, true);
    mudou = false;
    const rolagem = window.scrollY;
    desenharEditor();
    window.scrollTo(0, rolagem);
    P.toast("Salvo");
  }

  // Grava um por um e guarda o número de cada um na hora: se a internet cair no meio, salvar de novo não repete nada
  async function gravar(geral, cancelam) {
    const eu = pac;
    if (!eu.grupo_id && eu.videos.flat().length > 1) {
      const g = await P.inserir("roteiros_grupos", { nome: "" });
      if (g.erro) return g.erro;
      grupos.push(g.dados);
      eu.grupo_id = g.dados.id;
    }
    // Tirou do pedido justamente o vídeo que guardava a ligação com o trabalho: liga de novo no fim
    const ligado = trabalhos.find((t) => t.roteiro_id && eu.apagar.includes(t.roteiro_id));
    if (ligado) eu.trabalho = ligado.id;
    while (eu.apagar.length) {
      const erro = await apagarRoteiros([eu.apagar[0]]);
      if (erro) return erro;
      eu.apagar.shift();
    }
    for (const video of eu.videos) for (const r of video) {
      const dados = { ...geral, tipo: r.tipo || "video", titulo: (r.titulo || "").trim(), partes: limpas(r.partes, r), grupo_id: eu.grupo_id, versao_de: r === video[0] ? null : video[0].id };
      if (cancelam.includes(r)) Object.assign(dados, { status: "visto", aprovado_por: null, aprovado_em: null });
      const antes = roteiros.find((x) => x.id === r.id);
      if (antes && Object.keys(dados).every((c) => c === "partes" ? texto(antes.partes) === texto(dados.partes) : (antes[c] || null) === (dados[c] || null))) continue;
      dados.atualizado_em = new Date().toISOString();
      const s = r.id ? await P.atualizar("roteiros", r.id, dados) : await P.inserir("roteiros", dados);
      if (s.erro) return s.erro;
      guardar(s.dados);
      Object.assign(r, copia(s.dados));
    }
    Object.assign(eu, { marca: geral.marca, logo: geral.logo || "" });
    // Este roteiro nasceu na aba Trabalhos: guarda a ligação na primeira vez que salva
    if (eu.trabalho) {
      const t = await P.atualizar("campanhas", eu.trabalho, { roteiro_id: eu.videos[0][0].id });
      if (t.erro) return "O roteiro foi salvo, mas não consegui ligar ao trabalho. " + t.erro;
      trabalhos = trabalhos.filter((x) => x.id !== eu.trabalho).concat(t.dados);
      eu.trabalho = null;
    }
    return "";
  }

  /* ---------- Para a aba Trabalhos ---------- */
  P.pedidosDeRoteiros = (lista, gs) => pedidos(lista, gs).map((p) => ({
    id: p.todos[0].id, ids: p.todos.map((r) => r.id), marca: p.marca || "", estado: estado(p), pilula: pilulaDoPedido(p),
    nome: [p.marca || "Sem marca", p.videos.length > 1 ? contar(p.videos) : p.todos[0].titulo || contar(p.videos), dia(p.criado_em)].join(", ")
  }));
  // Abre o editor já com a marca e os conteúdos do trabalho. Só vai para o banco quando você salvar.
  P.roteiroParaTrabalho = async (t) => {
    if (!podeSair()) return;
    pac = atual = null; mudou = false;
    history.pushState(null, "", "#roteiros");
    await P.irPara("roteiros");
    const videos = [];
    for (let i = 0; i < Math.min(t.videos, 20); i++) videos.push([roteiroNovo()]);
    for (let i = 0; i < Math.min(t.stories, 20); i++) videos.push([storiesNovos("", 3)]);
    await abrir({ grupo: null, trabalho: t.id, marca: t.marca, videos: videos.length ? videos : [[roteiroNovo()]] });
    marcarMudou();
  };

  // A ficha dos posts do Instagram usa os mesmos
  P.enviarImagem = enviarImagem;
  P.arrumaLink = arrumaLink;

  P.registrar("roteiros", {
    titulo: "Roteiros",
    iniciar: async (aba) => { el = aba; el.innerHTML = '<p class="vazio">Carregando...</p>'; await carregar(); },
    mostrar: async () => { if (!pac) await carregar(); else if (idsAbertos().length && !mudou) await atualizarRespostas(); },
    abrirItem
  });
})();
