/* Aba ROTEIROS: escrever roteiros de UGC, mandar o link para a marca e ver o que ela respondeu.
   Tabelas: roteiros e roteiros_eventos (arquivo roteiros.sql). Imagens: espaço "roteiros" do Supabase. */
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

  let el, roteiros = [], marcas = [], busca = "", filtro = "";
  let atual = null;      // roteiro aberto no editor (cópia de trabalho)
  let eventos = [];      // o que a marca fez no roteiro aberto
  let mudou = false;     // tem alteração sem salvar

  /* ---------- Ajudantes ---------- */
  const fmtData = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
  const fmtHora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  const dia = (t) => t ? fmtData.format(new Date(t)) : "";
  const quando = (t) => t ? `${dia(t)} às ${fmtHora.format(new Date(t))}` : "";
  const sorteia = () => crypto.randomUUID().replace(/-/g, "");
  const linkDaMarca = (r) => new URL("../roteiro/#" + r.codigo, location.href).href;
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const parteNova = (tipo, partes) => {
    const rotulo = tipo === "gancho" ? "Gancho" : "Cena";
    let n = 1;
    while (partes.some((p) => p.nome === `${rotulo} ${n}`)) n++;
    return { id: sorteia().slice(0, 12), tipo, nome: `${rotulo} ${n}`, fala: "", aparece: "", referencia: "", foto: "" };
  };
  const roteiroNovo = () => {
    const partes = [];
    ["gancho", "gancho", "cena", "cena"].forEach((t) => partes.push(parteNova(t, partes)));
    return { marca: "", titulo: "", logo: "", cor: COR_PADRAO, partes, status: "rascunho" };
  };
  // "www.site.com" vira "https://www.site.com"
  const arrumaLink = (t) => {
    t = String(t || "").trim();
    return /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(t) ? "https://" + t : t;
  };
  const pilula = (s) => `<span class="pilula r-${esc(s)}">${esc(nomeStatus(s))}</span>`;

  /* ---------- Banco ---------- */
  async function carregar() {
    const [r, m] = await Promise.all([P.ler("roteiros", [["criado_em", false]]), P.ler("marcas", [["nome", true]])]);
    roteiros = r.dados;
    marcas = m.dados.filter((x) => !x.exemplo && x.nome);
    if (!atual) desenharLista();
  }

  async function carregarEventos(id) {
    try {
      const r = await window.banco.from("roteiros_eventos").select("*").eq("roteiro_id", id).order("criado_em", { ascending: true });
      if (r.error) { P.toast(P.explicarErro(r.error, "roteiros_eventos"), true); return []; }
      return r.data || [];
    } catch (e) { P.toast(P.explicarErro(e, "roteiros_eventos"), true); return []; }
  }

  /* ---------- Lista ---------- */
  function desenharLista() {
    el.innerHTML = `
      <div class="faixa">${[["", "Total"], ...STATUS].map(([k, rot]) =>
        `<div><small>${rot}</small><strong>${k ? roteiros.filter((r) => r.status === k).length : roteiros.length}</strong></div>`).join("")}</div>
      <div class="bloco">
        <div class="bloco-topo">
          <input type="search" class="busca" id="rt-busca" placeholder="Buscar por marca ou título" aria-label="Buscar roteiro" value="${esc(busca)}">
          <select class="campo-sel" id="rt-filtro" aria-label="Filtrar por status"><option value="">Todos os status</option>${STATUS.map(([v, r]) => `<option value="${v}" ${filtro === v ? "selected" : ""}>${r}</option>`).join("")}</select>
          <span style="flex:1"></span>
          <button type="button" class="btn principal" id="rt-novo">${ic("mais")}Novo roteiro</button>
        </div>
        <div id="rt-tabela"></div>
      </div>`;
    el.querySelector("#rt-busca").addEventListener("input", (e) => { busca = e.target.value.trim(); desenharTabela(); });
    el.querySelector("#rt-filtro").addEventListener("change", (e) => { filtro = e.target.value; desenharTabela(); });
    el.querySelector("#rt-novo").onclick = () => abrir(roteiroNovo());
    el.querySelector("#rt-tabela").addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-id]");
      if (!tr) return;
      const r = roteiros.find((x) => x.id === tr.dataset.id);
      if (e.target.closest("[data-copiar]")) return copiarLink(r);
      if (e.target.closest("[data-duplicar]")) return duplicar(r);
      abrir(r);
    });
    desenharTabela();
  }

  function desenharTabela() {
    const b = busca.toLowerCase();
    const lista = roteiros.filter((r) => (!filtro || r.status === filtro) &&
      (!b || [r.marca, r.titulo].some((x) => String(x || "").toLowerCase().includes(b))));
    const corpo = el.querySelector("#rt-tabela");
    if (!lista.length) {
      corpo.innerHTML = `<p class="vazio">${roteiros.length ? "Nenhum roteiro com essa busca ou filtro." : "Nenhum roteiro ainda. Clique em \"Novo roteiro\" para escrever o primeiro."}</p>`;
      return;
    }
    corpo.innerHTML = `<div class="tabela-caixa"><table class="planilha">
      <thead><tr><th>Marca</th><th>Título</th><th>Status</th><th>Criado em</th><th></th></tr></thead>
      <tbody>${lista.map((r) => `
        <tr data-id="${esc(r.id)}">
          <td><b>${esc(r.marca) || "<span class='nota'>sem marca</span>"}</b></td>
          <td class="curto" title="${esc(r.titulo)}">${esc(r.titulo) || "<span class='nota'>sem título</span>"}</td>
          <td>${pilula(r.status)}</td>
          <td>${dia(r.criado_em)}</td>
          <td class="acoes">
            <button type="button" class="btn" data-copiar>${ic("link")}Copiar link da marca</button>
            <button type="button" class="btn" data-duplicar>${ic("copiar")}Duplicar</button>
          </td>
        </tr>`).join("")}</tbody></table></div>`;
  }

  /* ---------- Ações ---------- */
  function podeEnviar(r) {
    if (!r.marca) return "Escreva o nome da marca antes de mandar o link.";
    if (!r.partes.some((p) => p.fala || p.aparece)) return "Este roteiro ainda está vazio. Escreva pelo menos uma parte antes de mandar o link.";
    return "";
  }

  // O link é copiado primeiro, ainda no clique, porque o Safari não deixa copiar depois de esperar o banco
  async function copiarLink(r) {
    const falta = podeEnviar(r);
    if (falta) return P.toast(falta, true);
    const url = linkDaMarca(r);
    let copiou = true;
    try { await navigator.clipboard.writeText(url); } catch (e) { copiou = false; }
    if (r.status === "rascunho") {
      const s = await P.atualizar("roteiros", r.id, { status: "enviado", enviado_em: new Date().toISOString() });
      if (s.erro) return P.toast("O link ainda não abre para a marca. " + s.erro, true);
      guardar(s.dados);
      if (atual && atual.id === r.id) { atual.status = s.dados.status; atual.enviado_em = s.dados.enviado_em; desenharCabeca(); desenharRespostas(); }
      else if (!atual) desenharLista();
    }
    if (copiou) P.toast("Link copiado. Agora é só mandar para a marca.");
    else P.janela({ titulo: "Link da marca", corpo: `<p class="nota">Não consegui copiar sozinho. Copie daqui:</p><div class="campos"><div class="inteiro"><input readonly value="${esc(url)}" onfocus="this.select()" aria-label="Link da marca"></div></div>` });
  }

  async function duplicar(r) {
    if (!podeSair()) return;
    const s = await P.inserir("roteiros", {
      marca: r.marca, titulo: ((r.titulo || "Roteiro") + " (cópia)").slice(0, 200),
      logo: r.logo || null, cor: r.cor, partes: copia(r.partes)
    });
    if (s.erro) return P.toast(s.erro, true);
    roteiros.unshift(s.dados);
    abrir(s.dados);
    P.toast("Cópia criada como rascunho");
  }

  function guardar(linha) {
    const i = roteiros.findIndex((x) => x.id === linha.id);
    if (i >= 0) roteiros[i] = linha; else roteiros.unshift(linha);
  }

  const podeSair = () => !mudou || confirm("Você tem alterações sem salvar. Sair mesmo assim?");
  window.addEventListener("beforeunload", (e) => { if (mudou) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- Editor ---------- */
  async function abrir(r) {
    atual = copia(r);
    atual.partes = (Array.isArray(atual.partes) ? atual.partes : []).map((p) => ({ fala: "", aparece: "", referencia: "", foto: "", ...p }));
    eventos = [];
    mudou = false;
    desenharEditor();
    window.scrollTo(0, 0);
    if (r.id) await atualizarRespostas();
  }

  // Tira o roteiro do endereço, para o link do e-mail funcionar de novo
  const soltarEndereco = () => history.replaceState(null, "", "#roteiros");

  async function abrirItem(id) {
    if (atual && atual.id === id) return;
    const r = roteiros.find((x) => x.id === id);
    if (!r) return P.toast("Esse roteiro não existe mais.", true);
    if (podeSair()) await abrir(r);
  }

  function fechar() {
    if (!podeSair()) return;
    atual = null; mudou = false;
    soltarEndereco();
    desenharLista();
    carregar();
  }

  // Busca de novo só o que a marca fez, sem mexer no que você está escrevendo
  async function atualizarRespostas() {
    const id = atual.id;
    const [ev, r] = await Promise.all([carregarEventos(id), P.ler("roteiros", [["criado_em", false]])]);
    if (!atual || atual.id !== id) return;
    eventos = ev;
    if (!r.erro) {
      roteiros = r.dados;
      const novo = roteiros.find((x) => x.id === id);
      if (novo) ["status", "enviado_em", "aberto_em", "gancho_id", "gancho_em", "aprovado_por", "aprovado_em"].forEach((c) => { atual[c] = novo[c]; });
    }
    desenharCabeca();
    desenharRespostas();
    desenharPartes();
  }

  function marcarMudou() {
    mudou = true;
    const s = el.querySelector("#rt-estado");
    if (s) s.textContent = "Alterações sem salvar";
  }

  function desenharEditor() {
    el.innerHTML = `
      <div class="rt-cabeca" id="rt-cabeca"></div>
      <div id="rt-respostas"></div>
      <div class="bloco">
        <h2>Marca</h2>
        <div class="campos">
          <div><label for="rt-marca">Nome da marca *</label><input id="rt-marca" maxlength="200" list="rt-marcas" autocomplete="off" value="${esc(atual.marca)}">
            <datalist id="rt-marcas">${marcas.map((m) => `<option value="${esc(m.nome)}">`).join("")}</datalist></div>
          <div><label for="rt-titulo">Título do roteiro</label><input id="rt-titulo" maxlength="200" value="${esc(atual.titulo)}" placeholder="Ex.: Criativo 1"></div>
          <div><label for="rt-logo">Logo (envie a imagem ou cole o link dela)</label><div class="rt-logo" id="rt-logo-caixa"></div></div>
          <div><label for="rt-cor">Cor da marca</label><div class="rt-cor"><input type="color" id="rt-cor" value="${esc(atual.cor || COR_PADRAO)}"><input id="rt-cor-texto" maxlength="7" value="${esc(atual.cor || COR_PADRAO)}" aria-label="Código da cor"></div></div>
        </div>
      </div>
      <div id="rt-partes"></div>
      <div class="rt-rodape">
        <button type="button" class="btn" data-add="gancho">${ic("mais")}Gancho</button>
        <button type="button" class="btn" data-add="cena">${ic("mais")}Cena</button>
        <span class="nota" id="rt-estado"></span>
        <button type="button" class="btn principal" id="rt-salvar">Salvar</button>
      </div>`;

    el.querySelector("#rt-marca").addEventListener("input", (e) => { atual.marca = e.target.value; marcarMudou(); });
    el.querySelector("#rt-titulo").addEventListener("input", (e) => { atual.titulo = e.target.value; marcarMudou(); });
    const cor = el.querySelector("#rt-cor"), corTexto = el.querySelector("#rt-cor-texto");
    cor.addEventListener("input", () => { atual.cor = corTexto.value = cor.value; marcarMudou(); });
    corTexto.addEventListener("input", () => {
      const v = corTexto.value.trim().replace(/^#?/, "#");
      atual.cor = v;
      if (/^#[0-9a-f]{6}$/i.test(v)) cor.value = v;
      marcarMudou();
    });
    el.querySelectorAll("[data-add]").forEach((b) => { b.onclick = () => adicionar(b.dataset.add); });
    el.querySelector("#rt-salvar").onclick = () => salvar();
    desenharCabeca();
    desenharRespostas();
    desenharLogo();
    desenharPartes();
  }

  function desenharCabeca() {
    const c = el.querySelector("#rt-cabeca");
    if (!c) return;
    c.innerHTML = `
      <button type="button" class="btn" id="rt-voltar">${ic("esq")}Todos os roteiros</button>
      ${pilula(atual.status)}
      <span style="flex:1"></span>
      ${atual.id ? `
        <button type="button" class="btn" id="rt-ver">${ic("olho")}Ver como a marca</button>
        <button type="button" class="btn" id="rt-copiar">${ic("link")}Copiar link da marca</button>
        <button type="button" class="btn" id="rt-duplicar">${ic("copiar")}Duplicar</button>
        <button type="button" class="btn perigo" id="rt-apagar">${ic("lixo")}Apagar</button>` : ""}`;
    c.querySelector("#rt-voltar").onclick = fechar;
    if (!atual.id) return;
    const salvo = (fazer) => () => {
      if (mudou) return P.toast("Salve as alterações primeiro.", true);
      fazer(roteiros.find((x) => x.id === atual.id) || atual);
    };
    c.querySelector("#rt-ver").onclick = salvo((r) => window.open(linkDaMarca(r), "_blank", "noopener"));
    c.querySelector("#rt-copiar").onclick = salvo(copiarLink);
    c.querySelector("#rt-duplicar").onclick = salvo(duplicar);
    c.querySelector("#rt-apagar").onclick = async () => {
      if (!confirm("Apagar este roteiro e tudo o que a marca respondeu? Isso não tem como desfazer, e o link para de funcionar.")) return;
      const s = await P.apagar("roteiros", atual.id);
      if (s.erro) return P.toast(s.erro, true);
      roteiros = roteiros.filter((x) => x.id !== atual.id);
      atual = null; mudou = false;
      soltarEndereco();
      desenharLista();
      P.toast("Apagado");
    };
  }

  /* ---------- O que a marca fez ---------- */
  function desenharRespostas() {
    const c = el.querySelector("#rt-respostas");
    if (!c) return;
    if (!atual.id || atual.status === "rascunho" && !eventos.length) { c.innerHTML = ""; return; }
    const gancho = atual.partes.find((p) => p.id === atual.gancho_id);
    const n = eventos.filter((e) => e.tipo === "comentario").length;
    const frase = (e) => ({
      abriu: "Abriu o roteiro pela primeira vez",
      gancho: `Escolheu o gancho <b>${esc(e.parte_nome)}</b>`,
      comentario: `<b>${esc(e.nome || "A marca")}</b> comentou em <b>${esc(e.parte_nome)}</b>`,
      aprovou: `<b>${esc(e.nome)}</b> aprovou o roteiro`
    }[e.tipo] || esc(e.tipo));
    c.innerHTML = `<div class="bloco">
      <div class="bloco-topo"><h2>O que a marca fez</h2><button type="button" class="btn" id="rt-atualizar">Atualizar</button></div>
      <div class="rt-resumo">
        <div><small>Abriu</small><b>${atual.aberto_em ? quando(atual.aberto_em) : "Ainda não"}</b></div>
        <div><small>Gancho escolhido</small><b>${gancho ? esc(gancho.nome) : "Nenhum"}</b></div>
        <div><small>Comentários</small><b>${n}</b></div>
        <div><small>Aprovação</small><b>${atual.aprovado_em ? `${esc(atual.aprovado_por)}, ${quando(atual.aprovado_em)}` : "Ainda não"}</b></div>
      </div>
      ${eventos.length ? `<ul class="rt-historico">${eventos.slice().reverse().map((e) => `
        <li><small>${quando(e.criado_em)}</small><div>${frase(e)}${e.texto ? `<p>${esc(e.texto)}</p>` : ""}</div></li>`).join("")}</ul>` : ""}
    </div>`;
    c.querySelector("#rt-atualizar").onclick = async (e) => { e.target.disabled = true; await atualizarRespostas(); P.toast("Atualizado"); };
  }

  /* ---------- Logo e fotos ---------- */
  function desenharLogo() {
    const c = el.querySelector("#rt-logo-caixa");
    c.innerHTML = `${ehLink(atual.logo) ? `<img src="${esc(verImagem(atual.logo))}" alt="Logo da marca">` : ""}
      <input id="rt-logo" value="${esc(atual.logo)}" placeholder="https://">
      <label class="btn">Enviar<input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp,image/gif"></label>`;
    const campo = c.querySelector("#rt-logo");
    // Link de site no lugar do link da imagem: avisa aqui, porque na página da marca o logo só sumiria
    const previa = c.querySelector("img");
    if (previa) previa.onerror = () => {
      previa.remove();
      c.insertAdjacentHTML("beforeend", `<p class="rt-aviso" role="alert">Esse link não abre uma imagem, então o logo não vai aparecer para a marca. Salve a imagem do logo e clique em "Enviar".</p>`);
    };
    campo.addEventListener("input", () => { atual.logo = campo.value.trim(); marcarMudou(); });
    campo.addEventListener("change", () => { atual.logo = arrumaLink(campo.value); desenharLogo(); });
    c.querySelector("input[type=file]").onchange = async (e) => {
      const alvo = atual;
      const url = await enviarImagem(e.target, 600, true);
      if (url && atual === alvo) { atual.logo = url; marcarMudou(); desenharLogo(); }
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
    const nova = parteNova(tipo, atual.partes);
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
    const doTipo = (t) => atual.partes.filter((p) => p.tipo === t);
    const cartao = (p, k, lista) => {
      const id = "p-" + p.id;
      const coms = eventos.filter((e) => e.tipo === "comentario" && e.parte_id === p.id);
      return `<div class="rt-parte ${p.id === atual.gancho_id ? "escolhida" : ""}" data-parte="${esc(p.id)}">
        <div class="rt-parte-topo">
          <input class="rt-nome" data-campo="nome" maxlength="100" value="${esc(p.nome)}" aria-label="Nome da parte">
          ${p.id === atual.gancho_id ? '<span class="pilula r-aprovado">Escolhido pela marca</span>' : ""}
          <button type="button" class="icone" data-sobe title="Subir" aria-label="Subir ${esc(p.nome)}" ${k === 0 ? "disabled" : ""}>${ic("cima")}</button>
          <button type="button" class="icone" data-desce title="Descer" aria-label="Descer ${esc(p.nome)}" ${k === lista.length - 1 ? "disabled" : ""}>${ic("baixo")}</button>
          <button type="button" class="icone" data-tira title="Tirar" aria-label="Tirar ${esc(p.nome)}">${ic("lixo")}</button>
        </div>
        <div class="campos">
          <div><label for="${id}-f">Fala</label><textarea id="${id}-f" data-campo="fala">${esc(p.fala)}</textarea></div>
          <div><label for="${id}-a">O que aparece</label><textarea id="${id}-a" data-campo="aparece">${esc(p.aparece)}</textarea></div>
          <div><label for="${id}-r">Referência (link)</label><input id="${id}-r" data-campo="referencia" value="${esc(p.referencia)}" placeholder="https://"></div>
          <div><label>Referência (foto)</label><div class="rt-logo">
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
    c.innerHTML = bloco("gancho", "Ganchos, a marca escolhe um", "Nenhum gancho. Sem gancho, a marca só comenta e aprova.") +
      bloco("cena", "Cenas", "Nenhuma cena ainda.");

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
        const alvo = atual;
        const url = await enviarImagem(e.target, 1400, false);
        if (url && atual === alvo) { p.foto = url; marcarMudou(); desenharPartes(); }
      };
    });
  }

  /* ---------- Salvar ---------- */
  async function salvar() {
    const dados = {
      marca: atual.marca.trim(), titulo: atual.titulo.trim(),
      logo: arrumaLink(atual.logo) || null, cor: atual.cor,
      partes: atual.partes.map((p) => ({
        id: p.id, tipo: p.tipo, nome: p.nome.trim() || (p.tipo === "gancho" ? "Gancho" : "Cena"),
        fala: p.fala.trim(), aparece: p.aparece.trim(), referencia: arrumaLink(p.referencia), foto: p.foto || ""
      }))
    };
    if (!dados.marca) { P.toast("Escreva o nome da marca.", true); el.querySelector("#rt-marca").focus(); return; }
    if (!/^#[0-9a-f]{6}$/i.test(dados.cor)) { P.toast("A cor precisa ser um código como #750707.", true); el.querySelector("#rt-cor-texto").focus(); return; }
    if (dados.logo && !ehLink(dados.logo)) { P.toast("O link do logo precisa começar com http:// ou https://", true); el.querySelector("#rt-logo").focus(); return; }
    const ruim = dados.partes.find((p) => p.referencia && !ehLink(p.referencia));
    if (ruim) { P.toast(`A referência de "${ruim.nome}" precisa ser um link que comece com http:// ou https://`, true); el.querySelector(`#p-${ruim.id}-r`).focus(); return; }

    // Mudar o texto depois da aprovação faz a aprovação perder o valor
    const antes = roteiros.find((x) => x.id === atual.id);
    if (antes && antes.status === "aprovado" && JSON.stringify(antes.partes.map(ordenada)) !== JSON.stringify(dados.partes.map(ordenada))) {
      if (!confirm(`${antes.aprovado_por} já aprovou este roteiro. Se você salvar a mudança, a aprovação é cancelada e a marca precisa aprovar de novo. Salvar?`)) return;
      Object.assign(dados, { status: "visto", aprovado_por: null, aprovado_em: null });
    }
    dados.atualizado_em = new Date().toISOString();

    const btn = el.querySelector("#rt-salvar");
    btn.disabled = true;
    const s = atual.id ? await P.atualizar("roteiros", atual.id, dados) : await P.inserir("roteiros", dados);
    btn.disabled = false;
    if (s.erro) return P.toast(s.erro, true);
    guardar(s.dados);
    const rolagem = window.scrollY;
    atual = copia(s.dados);
    mudou = false;
    desenharEditor();
    window.scrollTo(0, rolagem);
    P.toast("Salvo");
  }
  // O banco devolve os campos em outra ordem: aqui eles voltam para a mesma, para comparar
  const ordenada = (p) => ["id", "tipo", "nome", "fala", "aparece", "referencia", "foto"].map((c) => p[c] || "");

  P.registrar("roteiros", {
    titulo: "Roteiros",
    iniciar: async (aba) => { el = aba; el.innerHTML = '<p class="vazio">Carregando...</p>'; await carregar(); },
    mostrar: async () => { if (!atual) await carregar(); else if (atual.id && !mudou) await atualizarRespostas(); },
    abrirItem
  });
})();
