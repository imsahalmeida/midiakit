/* Grupo INSTAGRAM: as abas Agenda (instagram) e Ideias (ideias), da ideia solta até o post no ar.
   Tabela instagram_posts. O guia da semana fica em painel_config.
   Os posts de marcas vêm do Planner (Trabalhos e Parcerias), sem digitar de novo.
   Aqui nada é publicado no Instagram: é só organização. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const FORMATOS = ["Reels", "Carrossel", "Foto", "Stories"];
  const ETAPAS = [["Ideia", "Ideia", 3], ["Roteiro", "Roteiro", 4], ["Gravar", "Gravar", 5], ["Editar", "Editar", 6], ["Pronto", "Pronto", 7], ["Postado", "Postado", 9]];
  const OBJETIVOS = ["Alcance", "Conexão", "Autoridade", "Informação", "Entretenimento", "Desejo", "Venda"];
  const FUNIL = ["Topo", "Meio", "Fundo"];
  const QUEM = [["eu", "Eu"], ["casal", "Casal"]];
  const DIAS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
  const LISTAS = [["andamento", "Em andamento"], ["postados", "Postados"]];
  const nomeEtapa = (v) => (ETAPAS.find((x) => x[0] === v) || ETAPAS[0])[1];
  const corEtapa = (v) => "e-" + (ETAPAS.find((x) => x[0] === v) || ETAPAS[0])[2];
  const dia = (t) => (P.dataValida(t) ? String(t).slice(0, 10) : "");
  const segunda = (iso) => P.somarDias(iso, -((P.isoParaData(iso).getUTCDay() + 6) % 7));
  const soMes = (iso) => new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(P.isoParaData(iso));

  /* ---------- Os posts, usados também pelo Planner e pela Visão geral ---------- */
  const ehLink = (t) => /^https?:\/\//i.test(t || "");
  // As partes do roteiro, sempre com os mesmos campos e na mesma ordem
  const limpas = (l) => (Array.isArray(l) ? l : []).map((p) => ({ id: String(p.id), tipo: p.tipo === "gancho" ? "gancho" : "cena", nome: (p.nome || "").trim() || (p.tipo === "gancho" ? "Gancho" : "Cena"), fala: (p.fala || "").trim(), aparece: (p.aparece || "").trim(), referencia: (p.referencia || "").trim(), foto: p.foto || "" }));
  const textoRoteiro = (l) => limpas(l).filter((p) => p.fala || p.aparece || p.referencia).map((p) => [p.nome.toUpperCase(), p.fala && `Fala: ${p.fala}`, p.aparece && `Aparece: ${p.aparece}`, p.referencia && `Referência: ${p.referencia}`].filter(Boolean).join("\n")).join("\n\n");
  let fila = Promise.resolve();
  const etapaAntes = {};
  const I = P.instagram = {
    posts: [],
    buscar: async () => { await fila; I.posts = (await P.ler("instagram_posts", [["criado_em", false]])).dados; },
    // A tela muda na hora e o banco recebe uma gravação por vez. Se recusar, volta ao que era.
    salvar: (x, mud) => {
      const antes = {};
      Object.keys(mud).forEach((k) => { antes[k] = x[k]; });
      Object.assign(x, mud);
      const r = fila.then(async () => {
        const y = await P.atualizar("instagram_posts", x.id, mud);
        if (y.erro) Object.keys(mud).forEach((k) => { if (x[k] === mud[k]) x[k] = antes[k]; });
        return y;
      });
      fila = r;
      return r;
    },
    marcar: (x, v) => { if (v) etapaAntes[x.id] = x.etapa; return I.salvar(x, { etapa: v ? "Postado" : etapaAntes[x.id] || "Pronto" }); },
    // Ficha do post: dados em cima, roteiro em partes embaixo. Salva sozinha.
    // x vazio: post novo, que só vai para o banco quando você escreve algo. depois(): redesenha a tela de onde foi aberta.
    abrir: (x, { valores, depois } = {}) => {
      const v = { titulo: "", etapa: "Ideia", quem: "eu", ...(x || valores) };
      const lista = (n, rotulo, l, vazio) => `<div><label for="f-${n}">${P.emoji(rotulo)}</label><select id="f-${n}" data-c="${n}">${vazio ? `<option value="">${vazio}</option>` : ""}${l.map((o) => { const [a, b] = Array.isArray(o) ? o : [o, o]; return `<option value="${a}" ${a === v[n] ? "selected" : ""}>${b}</option>`; }).join("")}</select></div>`;
      const campo = (n, rotulo, extra, valor) => `<div><label for="f-${n}">${P.emoji(rotulo)}</label><input id="f-${n}" data-c="${n}" ${extra} value="${esc(valor || "")}"></div>`;
      const area = (n, rotulo) => `<div><label for="f-${n}">${P.emoji(rotulo)}</label><textarea id="f-${n}" data-c="${n}" maxlength="5000">${esc(v[n] || "")}</textarea></div>`;
      const copiar = (n, r) => `<button type="button" class="tb-dica ig-copiar" data-copiar="${n}">${ic("copiar")}${r}</button>`;
      const j = P.janela({
        titulo: x ? "Post" : "Post novo", classe: "ig-ficha", podeFechar: () => { encerrar(); return false; },
        corpo: `<input id="f-titulo" class="ig-titulo" data-c="titulo" maxlength="300" value="${esc(v.titulo)}" placeholder="Título ou ideia" aria-label="Título ou ideia" autocomplete="off">
          <div class="campos ig-dados">${lista("formato", "Formato", FORMATOS, "Escolher")}${lista("etapa", "Etapa", ETAPAS)}${campo("dia", "Dia", 'type="date"', dia(v.dia))}${campo("hora", "Hora", 'type="time"', v.hora)}${lista("objetivo", "Objetivo", OBJETIVOS, "Escolher")}${lista("funil", "Funil", FUNIL, "Escolher")}${lista("quem", "Quem aparece", QUEM)}${campo("referencia", "Link de referência", 'maxlength="1000" placeholder="https://"', v.referencia)}</div>
          <div class="ig-roteiro-topo"><h4>Roteiro</h4>${copiar("roteiro", "Copiar roteiro")}</div><div id="f-partes"></div>
          <div class="ig-add"><button type="button" class="btn" data-add="gancho">${ic("mais")}Gancho</button><button type="button" class="btn" data-add="cena"></button></div>
          <div class="campos ig-textos">${area("legenda", "Legenda")}${area("obs", "Anotações")}</div>${copiar("legenda", "Copiar legenda")}`,
        pe: `<button type="button" class="btn perigo" data-apagar ${x ? "" : "hidden"}>${ic("lixo")}Apagar</button><span class="nota ig-estado" role="status"></span><button type="button" class="btn principal" data-pronto>Pronto</button>`
      });
      const $ = (s) => j.el.querySelector(s), estado = $(".ig-estado");

      /* Partes do roteiro */
      const nomeCena = () => ({ Stories: "Story", Carrossel: "Slide" }[$("#f-formato").value] || "Cena");
      const nova = (tipo) => {
        const r = tipo === "gancho" ? "Gancho" : nomeCena();
        let n = 1;
        while (partes.some((p) => p.nome === `${r} ${n}`)) n++;
        return { id: crypto.randomUUID().slice(0, 13), tipo, nome: `${r} ${n}`, fala: "", aparece: "", referencia: "", foto: "" };
      };
      let partes = limpas(v.roteiro);
      if (!partes.length) ["gancho", "cena", "cena"].forEach((t) => { if (t === "cena" || nomeCena() !== "Story") partes.push(nova(t)); });
      function desenharPartes(foco) {
        $('[data-add="gancho"]').hidden = nomeCena() === "Story";
        $('[data-add="cena"]').innerHTML = ic("mais") + nomeCena();
        const irmas = (p) => partes.filter((y) => y.tipo === p.tipo);
        partes = [...partes.filter((p) => p.tipo === "gancho"), ...partes.filter((p) => p.tipo !== "gancho")];
        $("#f-partes").innerHTML = partes.map((p) => {
          const l = irmas(p), k = l.indexOf(p), id = "fp-" + esc(p.id);
          return `<div class="rt-parte ${p.tipo === "gancho" ? "ig-gancho" : ""}" data-parte="${esc(p.id)}"><div class="rt-parte-topo"><input class="rt-nome" data-p="nome" maxlength="100" value="${esc(p.nome)}" aria-label="Nome da parte">
              <button type="button" class="icone" data-anda="-1" aria-label="Subir ${esc(p.nome)}" title="Subir" ${k ? "" : "disabled"}>${ic("cima")}</button><button type="button" class="icone" data-anda="1" aria-label="Descer ${esc(p.nome)}" title="Descer" ${k < l.length - 1 ? "" : "disabled"}>${ic("baixo")}</button><button type="button" class="icone" data-tira aria-label="Tirar ${esc(p.nome)}" title="Tirar">${ic("lixo")}</button></div>
            <div class="campos"><div><label for="${id}-f">🎙️ Fala</label><textarea id="${id}-f" data-p="fala" maxlength="5000">${esc(p.fala)}</textarea></div><div><label for="${id}-a">👀 O que aparece</label><textarea id="${id}-a" data-p="aparece" maxlength="5000">${esc(p.aparece)}</textarea></div>
              <div><label for="${id}-r">🔗 Referência (link)</label><input id="${id}-r" data-p="referencia" maxlength="1000" value="${esc(p.referencia)}" placeholder="https://"></div>
              <div><label>🖼️ Referência (foto)</label><div class="rt-logo">${ehLink(p.foto) ? `<img src="${esc(p.foto)}" alt="Foto de referência"><button type="button" class="btn" data-tira-foto>Tirar foto</button>` : ""}<label class="btn">${p.foto ? "Trocar" : "Enviar foto"}<input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp,image/gif"></label></div></div></div></div>`;
        }).join("") || '<p class="nota">Nenhuma parte ainda. Use os botões abaixo.</p>';
        const alvo = foco && [...j.el.querySelectorAll("[data-parte]")].find((c) => c.dataset.parte === foco);
        if (alvo) { alvo.scrollIntoView({ block: "center" }); alvo.querySelector("textarea").focus({ preventScroll: true }); }
      }
      const parteDe = (e) => { const c = e.target.closest("[data-parte]"); return c && partes.find((p) => p.id === c.dataset.parte); };

      /* Salvar sozinho: só o que mudou, uma gravação por vez */
      const temTexto = (l) => l.some((p) => p.fala || p.aparece || p.referencia || p.foto);
      const coleta = () => {
        const d = {};
        j.el.querySelectorAll("[data-c]").forEach((c) => {
          const k = c.dataset.c, t = c.value.trim();
          // Data ou link pela metade, enquanto você digita: espera ficar certo
          if (c.validity.badInput || (k === "dia" && t && t < "2020-01-01") || (k === "referencia" && t && !ehLink(t))) return;
          if (k === "titulo" && !t) { if (!x) d.titulo = "Sem título"; return; }
          d[k] = t || null;
        });
        // Roteiro só com as partes em branco não precisa ir para o banco
        const l = limpas(partes).map((p) => (p.referencia && !ehLink(p.referencia) ? { ...p, referencia: "" } : p));
        d.roteiro = temTexto(l) ? l : [];
        return d;
      };
      const igual = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
      let salvo = x ? { ...x, dia: dia(x.dia) || null, roteiro: limpas(x.roteiro) } : null, tocou = false, gravou = false, rodando = null, espera, falhou = "";
      const mudancas = () => { const d = coleta(); return Object.fromEntries(Object.entries(d).filter(([k, y]) => !salvo || !igual(y, salvo[k]))); };
      const pendente = () => (x || tocou) && Object.keys(mudancas()).length > 0;
      const avisar = (t, erro) => { estado.textContent = t; estado.classList.toggle("erro", !!erro); };
      async function gravar() {
        clearTimeout(espera);
        while (rodando) await rodando;
        if (!pendente()) { if (!falhou && gravou) avisar("Tudo salvo"); return true; }
        const mud = mudancas();
        if ((mud.etapa || (salvo && salvo.etapa)) === "Postado" && !$("#f-dia").value && !$("#f-dia").validity.badInput) mud.dia = $("#f-dia").value = P.hoje();
        avisar("Salvando...");
        rodando = (async () => {
          let r;
          if (JSON.stringify(mud.roteiro || "").length > 55000) r = { erro: "O roteiro ficou muito longo." };
          else r = x ? await I.salvar(x, mud) : await P.inserir("instagram_posts", mud);
          falhou = r.erro || "";
          if (!falhou) {
            if (!x) { x = r.dados; I.posts.unshift(x); $("[data-apagar]").hidden = false; }
            salvo = { ...salvo, ...mud }; gravou = true;
          }
          rodando = null;
        })();
        await rodando;
        if (falhou) { avisar("Não salvou. " + falhou, true); return false; }
        avisar("Tudo salvo");
        return true;
      }
      const mexeu = (ms) => { tocou = true; avisar("Salvando..."); clearTimeout(espera); espera = setTimeout(gravar, ms); };
      const sair = (e) => { if (pendente()) { gravar(); e.preventDefault(); } };
      const sumiu = () => { if (document.hidden && pendente()) gravar(); };
      const fim = () => { clearTimeout(espera); window.removeEventListener("beforeunload", sair); document.removeEventListener("visibilitychange", sumiu); j.fechar(); if (gravou && depois) depois(x); };
      let fechando = false;
      async function encerrar() {
        if (fechando) return;
        fechando = true;
        // Com a mesma falha de antes, você pode escolher fechar sem salvar
        const jaFalhou = !!falhou, ok = await gravar();
        fechando = false;
        if (ok || (jaFalhou && confirm("Não consegui salvar as últimas mudanças. Fechar mesmo assim?"))) fim();
      }
      window.addEventListener("beforeunload", sair);
      document.addEventListener("visibilitychange", sumiu);

      /* O que você mexe */
      const caixa = $(".janela");
      caixa.addEventListener("input", (e) => {
        const p = parteDe(e), k = e.target.dataset.p;
        if (p && k) p[k] = e.target.value;
        if ((p && k) || e.target.dataset.c) mexeu(900);
      });
      caixa.addEventListener("change", async (e) => {
        const c = e.target, p = parteDe(e);
        if (c.type === "file") {
          const url = p && await P.enviarImagem(c, 1400, false);
          if (url) { p.foto = url; desenharPartes(); mexeu(0); }
          return;
        }
        if (c.dataset.c === "referencia" || c.dataset.p === "referencia") {
          c.value = P.arrumaLink(c.value);
          if (c.value && !ehLink(c.value)) { P.toast("O link precisa começar com http:// ou https://.", true); c.value = p ? "" : (salvo && salvo.referencia) || ""; }
          if (p) p.referencia = c.value;
        }
        // Mudou o formato: "Cena 1" vira "Slide 1" ou "Story 1". Nome que você escreveu fica como está.
        if (c.dataset.c === "formato") {
          partes.forEach((y) => { if (y.tipo === "cena") y.nome = y.nome.replace(/^(Cena|Slide|Story)(?= \d+$)/, nomeCena()); });
          if (nomeCena() === "Story") partes = partes.filter((y) => y.tipo === "cena" || temTexto([y]));
          else if (!partes.some((y) => y.tipo === "gancho") && !temTexto(partes)) partes.unshift(nova("gancho"));
          desenharPartes();
        }
        mexeu(0);
      });
      caixa.addEventListener("click", async (e) => {
        const b = e.target.closest("button"), p = parteDe(e);
        if (!b) return;
        if (b.dataset.add) { const n = nova(b.dataset.add); partes.push(n); return desenharPartes(n.id); }
        if (p && b.dataset.anda) {
          const l = partes.filter((y) => y.tipo === p.tipo), o = l[l.indexOf(p) + Number(b.dataset.anda)], i = partes.indexOf(p), k = partes.indexOf(o);
          if (o) { partes[i] = o; partes[k] = p; desenharPartes(); mexeu(0); }
        } else if (p && "tiraFoto" in b.dataset) { p.foto = ""; desenharPartes(); mexeu(0); }
        else if (p && "tira" in b.dataset) {
          if (temTexto([p]) && !confirm(`Tirar "${p.nome}" do roteiro?`)) return;
          partes = partes.filter((y) => y !== p); desenharPartes(); mexeu(0);
        } else if (b.dataset.copiar) {
          const t = b.dataset.copiar === "legenda" ? $("#f-legenda").value.trim() : textoRoteiro(partes);
          if (t) P.copiar(t); else P.toast(b.dataset.copiar === "legenda" ? "A legenda está vazia." : "O roteiro está vazio.");
        } else if ("pronto" in b.dataset) encerrar();
        else if ("apagar" in b.dataset) {
          if (!confirm("Apagar este post de vez? Isso não tem como desfazer.")) return;
          clearTimeout(espera);
          while (rodando) await rodando;
          const r = await P.apagar("instagram_posts", x.id);
          if (r.erro) return avisar(r.erro, true);
          const id = x.id;
          I.posts = I.posts.filter((y) => y.id !== id);
          gravou = false; fim(); if (depois) depois(); P.toast("Apagado");
        }
      });
      desenharPartes();
      avisar(x ? "Salva sozinho" : "Salva sozinho quando você começar a escrever");
      return j;
    }
  };

  /* ---------- As duas páginas: Agenda (el) e Ideias (elI) ---------- */
  let el, elI, config = {}, trabalhos = [], roteiros = [], pedidos = [], ref = P.hoje(), periodo = "semana", visual = "planilha", lista = "andamento", todos = false;
  const PERIODOS = [["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"]];
  const f = { de: "", formato: "", objetivo: "", marca: "", busca: "" }, fi = { ...f };
  const lembrar = (k, v) => { try { if (v) localStorage.setItem(k, v); return localStorage.getItem(k); } catch (e) { return null; } };
  if (["colunas", "resultados"].includes(lembrar("instagramVisual"))) visual = lembrar("instagramVisual");
  if (PERIODOS.some((x) => x[0] === lembrar("instagramPeriodo"))) periodo = lembrar("instagramPeriodo");

  async function carregar() {
    const [t, c, r, g] = await Promise.all([P.planner.buscar(), P.ler("painel_config"), P.ler("roteiros", [["criado_em", false]]), P.ler("roteiros_grupos")]);
    trabalhos = t.campanhas; roteiros = r.dados; pedidos = P.pedidosDeRoteiros(r.dados, g.dados);
    config = (c.dados[0] && c.dados[0].dados) || {};
    desenhar();
  }
  const guia = () => { const g = Array.isArray(config.guia_semana) ? config.guia_semana : []; return DIAS.map((_, i) => g[i] || {}); };
  // Posts de marcas: o Planner já junta Trabalhos e Parcerias. O formato sai do nome da entrega.
  const formatoMarca = (m) => (m.tipo === "stories" ? "Stories" : /carross/i.test(m.texto) ? "Carrossel" : /reels|v[ií]deo/i.test(m.texto) ? "Reels" : /foto/i.test(m.texto) ? "Foto" : "");
  const daMarca = () => { const { tudo, soltos } = P.planner.itens(); return [...tudo, ...soltos].filter((x) => /^[pc]\|/.test(x.k) && ["feed", "stories"].includes(x.tipo)); };
  // Post de um trabalho: janela com a situação e o roteiro que já está ligado ao trabalho
  function abrirMarca(k) {
    const x = daMarca().find((y) => y.k === k), c = trabalhos.find((t) => String(t.id) === k.split("|")[1]);
    if (!x || !c) return false;
    const p = c.roteiro_id && pedidos.find((y) => y.ids.includes(c.roteiro_id));
    const textos = p ? p.ids.map((id) => roteiros.find((r) => r.id === id)).filter((r) => r && !r.versao_de) : [];
    const j = P.janela({
      titulo: x.marca,
      corpo: `<p style="margin:0"><b>${esc(x.texto)}</b></p><p class="nota" style="margin:2px 0 16px">${[x.feito ? "Postado" : x.nota || "A fazer", x.data ? P.dataBR(x.data) : "sem dia"].map(esc).join(" · ")}</p>
        <div class="ig-roteiro-topo"><h4>Roteiro</h4>${p ? p.pilula : ""}</div>
        ${p ? `<div class="dia-lista">${textos.map((r, i) => `<a class="pl-item ig-item" href="#roteiros/${esc(r.id)}"><span><b>${textos.length > 1 ? `${i + 1}. ` : ""}${esc(r.titulo || "Roteiro")}</b><small>abrir roteiro</small></span></a>`).join("")}</div>` : `<p class="nota" style="margin:0 0 10px">Este trabalho ainda não tem roteiro ligado.</p><button type="button" class="btn" data-escrever>${ic("roteiro")}Escrever roteiro</button>`}`,
      pe: `<span style="flex:1"></span><a class="btn principal" href="${esc(linkMarca(x))}">Abrir trabalho</a>`
    });
    j.el.querySelectorAll("a").forEach((a) => a.addEventListener("click", j.fechar));
    const b = j.el.querySelector("[data-escrever]");
    if (b) b.onclick = () => { j.fechar(); P.roteiroParaTrabalho({ id: c.id, marca: P.trabalho.marca(c), videos: P.num(c.qtd), stories: P.num(c.qtd_stories) }); };
    return true;
  }
  const ligaMarca = (x) => `href="${esc(linkMarca(x))}"${x.k[0] === "c" ? ` data-job="${esc(x.k)}"` : ""}`;
  const linkMarca = (x) => (x.k[0] === "c" ? "#campanhas/" + x.k.split("|")[1] : "#parcerias");

  const ondeFica = (x) => (x.etapa === "Postado" ? "postados" : x.etapa === "Ideia" && !dia(x.dia) ? "ideias" : "andamento");
  const NOME_LISTA = { andamento: "a agenda do Instagram", ideias: "Ideias", postados: "Postados" };
  const tem = (texto, b) => !b || texto.toLowerCase().includes(b.toLowerCase());
  const passa = (x, q) => q.de !== "marcas" && (!q.de || x.quem === q.de) && (!q.formato || x.formato === q.formato) && (!q.objetivo || x.objetivo === q.objetivo)
    && tem([x.titulo, x.legenda, textoRoteiro(x.roteiro), x.obs].join(" "), q.busca);
  // Entrega de marca não tem objetivo: com esse filtro ligado, só entram os seus posts
  const passaMarca = (m) => (!f.de || f.de === "marcas") && (f.de === "marcas" || !f.objetivo) && (!f.formato || formatoMarca(m) === f.formato) && (f.de !== "marcas" || !f.marca || m.marca === f.marca) && tem(`${m.marca} ${m.texto}`, f.busca);
  const filtrando = (q) => !!(q.de || q.formato || q.objetivo || q.busca);

  /* ---------- Filtros ---------- */
  const barraFiltros = (comMarcas) => `<div class="ig-filtros" data-filtros><div class="segmento" role="group" aria-label="De quem é o conteúdo">${[["", "Tudo"], ["eu", "Eu"], ["casal", "Casal"], ...(comMarcas ? [["marcas", "Marcas"]] : [])].map(([v, r]) => `<button type="button" data-de="${v}">${r}</button>`).join("")}</div>
      ${comMarcas ? '<select class="campo-sel" data-f="marca" aria-label="Marca" hidden></select>' : ""}
      <select class="campo-sel" data-f="formato" aria-label="Formato"><option value="">Formato</option>${FORMATOS.map((x) => `<option>${x}</option>`).join("")}</select>
      <select class="campo-sel" data-f="objetivo" aria-label="Objetivo"><option value="">Objetivo</option>${OBJETIVOS.map((x) => `<option>${x}</option>`).join("")}</select>
      <input class="busca" type="search" data-f="busca" placeholder="Buscar" aria-label="Buscar"><button type="button" class="tb-dica" data-limpar hidden>Limpar filtros</button></div>`;
  function pintarFiltros(raiz, q) {
    const b = raiz.querySelector("[data-filtros]"), m = b.querySelector('[data-f="marca"]');
    if (m) {
      const nomes = [...new Set(daMarca().map((x) => x.marca))].sort((x, y) => x.localeCompare(y, "pt-BR"));
      if (q.marca && !nomes.includes(q.marca)) q.marca = "";
      m.innerHTML = '<option value="">Todas as marcas</option>' + nomes.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
      m.hidden = q.de !== "marcas";
      b.querySelector('[data-f="objetivo"]').hidden = q.de === "marcas";
    }
    b.querySelectorAll("[data-de]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.de === q.de));
    b.querySelectorAll("[data-f]").forEach((x) => { if (x.value.trim() !== q[x.dataset.f]) x.value = q[x.dataset.f]; x.classList.toggle("ligado", !!q[x.dataset.f]); });
    b.querySelector("[data-limpar]").hidden = !filtrando(q);
  }
  function ligarFiltros(raiz, q, desenha) {
    const b = raiz.querySelector("[data-filtros]");
    b.addEventListener("click", (e) => {
      const d = e.target.closest("[data-de]");
      if (d) { q.de = d.dataset.de; if (q.de === "marcas") q.objetivo = ""; else q.marca = ""; }
      else if (e.target.closest("[data-limpar]")) { Object.keys(q).forEach((k) => { q[k] = ""; }); b.querySelector("[data-de]").focus(); }
      else return;
      desenha();
    });
    b.addEventListener("input", (e) => { const k = e.target.dataset.f; if (k) { q[k] = e.target.value.trim(); desenha(); } });
  }

  /* ---------- Agenda: dia, semana ou mês ---------- */
  const tipoDe = (p) => (p.formato === "Stories" ? "stories" : "feed");
  function desenharAgenda() {
    if (!el) return;
    const hoje = P.hoje(), g = guia(), marcas = daMarca(), ini = segunda(ref), fim = P.somarDias(ini, 6), mes = ref.slice(0, 7);
    const meusDo = (iso) => I.posts.filter((p) => dia(p.dia) === iso).sort((a, b) => (a.hora || "99").localeCompare(b.hora || "99"));
    const deste = (iso) => ({ meus: meusDo(iso).filter((p) => passa(p, f)), deles: marcas.filter((m) => m.data === iso && passaMarca(m)) });
    const doGuia = (iso) => g[(P.isoParaData(iso).getUTCDay() + 6) % 7];
    const pontos = (o) => [...new Set([...o.meus.map(tipoDe), ...o.deles.map((m) => m.tipo)])].map((t) => `<i class="c-${t}"></i>`).join("");
    const quantos = (o) => P.plural(o.meus.length + o.deles.length, "post", "posts");
    // O que falta olha para todos os posts, mesmo com filtro ligado
    const falta = (iso) => {
      const x = doGuia(iso), stories = x.formato === "Stories", l = [...meusDo(iso).map(tipoDe), ...marcas.filter((m) => m.data === iso).map((m) => m.tipo)];
      return iso >= hoje && !filtrando(f) && !l.includes(stories ? "stories" : "feed");
    };
    const intencao = (x) => { const t = [x.formato, x.objetivo].filter(Boolean).join(" · "); return t || x.nota ? `<p class="ig-intencao"><b>${esc(t)}</b>${x.nota ? `<small>${esc(x.nota)}</small>` : ""}</p>` : ""; };
    const cartoes = (o) => o.meus.map((p) => `<button type="button" class="pl-item ig-item i-${tipoDe(p)} ${p.etapa === "Postado" ? "feito" : ""}" data-post="${esc(p.id)}" draggable="true"><span><b>${esc(p.titulo)}</b><small>${[p.formato, p.hora, nomeEtapa(p.etapa), p.quem === "casal" && "casal"].filter(Boolean).map(esc).join(" · ")}</small></span></button>`).join("")
      + o.deles.map((m) => `<a class="pl-item ig-item i-${m.tipo} ${m.feito ? "feito" : ""}" ${ligaMarca(m)} draggable="false"><span><b>${esc(m.marca)}</b><small>${esc(m.texto)} · marca</small></span></a>`).join("");
    const vazio = (iso) => { const x = doGuia(iso); return falta(iso) ? `<button type="button" class="ig-vazio" data-planejar="${iso}">${ic("mais")}${x.formato ? `Falta ${esc(x.formato.toLowerCase())}` : x.objetivo ? "Falta o post" : "Planejar"}</button>` : ""; };
    const mais = (iso, cls) => (iso >= hoje ? `<button type="button" class="${cls}" data-planejar="${iso}" aria-label="Planejar ${P.dataBR(iso)}">${ic("mais")}</button>` : "");
    const semana = Array.from({ length: 7 }, (_, i) => P.somarDias(ini, i));

    el.querySelector("#ig-periodo").textContent = periodo === "dia" ? `${Number(ref.slice(8))} de ${soMes(ref)}` : periodo === "mes" ? `${soMes(ref).replace(/^./, (c) => c.toUpperCase())} de ${ref.slice(0, 4)}` : ini.slice(0, 7) === fim.slice(0, 7) ? `${Number(ini.slice(8))} a ${Number(fim.slice(8))} de ${soMes(fim)}` : `${P.dataCurta(ini)} a ${P.dataCurta(fim)}`;
    el.querySelector("#ig-agora").hidden = periodo === "dia" ? ref === hoje : periodo === "mes" ? mes === hoje.slice(0, 7) : ini === segunda(hoje);
    el.querySelectorAll("[data-periodo]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.periodo === periodo));
    el.querySelector("[data-guia]").textContent = g.some((x) => x.formato || x.objetivo || x.nota) ? "Mudar guia" : "Montar meu guia";
    let html;
    if (periodo === "semana") html = `<div class="pl-semana">${semana.map((iso, i) => `<section class="pl-dia ${iso === hoje ? "hoje" : iso < hoje ? "passou" : ""}" data-dia="${iso}"><header><span>${DIAS[i].slice(0, 3).toLowerCase()}</span><b>${Number(iso.slice(8))}</b>${mais(iso, "pl-mais")}</header><div class="pl-itens">${intencao(g[i])}${cartoes(deste(iso))}${vazio(iso)}</div></section>`).join("")}</div>`;
    else if (periodo === "dia") {
      const o = deste(ref), x = doGuia(ref), i = P.diasEntre(ini, ref);
      html = `<div class="pl-faixa ig-faixa">${semana.map((iso, n) => `<button type="button" data-dia="${iso}" data-ir="${iso}" class="${iso === hoje ? "hoje" : ""}" aria-pressed="${iso === ref}" aria-label="${DIAS[n]}, ${P.dataBR(iso)}, ${quantos(deste(iso))}"><span>${DIAS[n].slice(0, 3).toLowerCase()}</span><b>${Number(iso.slice(8))}</b><span class="pl-pontos">${pontos(deste(iso))}</span></button>`).join("")}</div>
        <section class="bloco ig-dia" data-dia="${ref}"><div class="pl-soltos-topo"><h2>${ref === hoje ? "Hoje, " + DIAS[i].toLowerCase() : DIAS[i]}</h2>${ref >= hoje ? `<button type="button" class="btn" data-planejar="${ref}">${ic("mais")}Colocar neste dia</button>` : ""}</div>${intencao(x) ? `<div class="ig-pede"><span class="nota">O guia pede</span>${intencao(x)}</div>` : ""}<div class="ig-dodia">${cartoes(o) || (falta(ref) ? "" : `<p class="nota" style="margin:0">${filtrando(f) ? "Nada neste dia com esse filtro." : "Nada marcado neste dia."}</p>`)}${vazio(ref)}</div></section>`;
    } else {
      const um = mes + "-01", prox = P.isoParaData(um); prox.setUTCMonth(prox.getUTCMonth() + 1);
      const de = segunda(um), total = Math.ceil(P.diasEntre(de, P.dataParaIso(prox)) / 7) * 7;
      html = `<div class="mes">${DIAS.map((d) => `<div class="sem">${d.slice(0, 3)}</div>`).join("")}${Array.from({ length: total }, (_, n) => {
        const iso = P.somarDias(de, n), o = deste(iso), l = [...o.meus.map((p) => `<button type="button" class="item i-${tipoDe(p)} ${p.etapa === "Postado" ? "feito" : ""}" data-post="${esc(p.id)}" draggable="true" title="${esc(p.titulo)}">${esc(p.titulo)}</button>`), ...o.deles.map((m) => `<a class="item i-${m.tipo} ${m.feito ? "feito" : ""}" ${ligaMarca(m)} draggable="false" title="${esc(m.marca)}: ${esc(m.texto)}">${esc(m.marca)}</a>`)];
        return `<div class="dia-c ${iso.slice(0, 7) !== mes ? "fora" : ""} ${iso === hoje ? "hoje" : ""}" data-dia="${iso}"><button type="button" class="n ig-n" data-ir="${iso}" aria-label="Ver ${P.dataBR(iso)}, ${quantos(o)}">${Number(iso.slice(8))}</button>${mais(iso, "mais-add")}${l.slice(0, 3).join("")}${l.length > 3 ? `<button type="button" class="ver-mais" data-ir="${iso}">+${l.length - 3} mais</button>` : ""}${l.length ? `<span class="tem-itens">${pontos(o)}</span>` : ""}</div>`;
      }).join("")}</div>`;
    }
    el.querySelector("#ig-semana").innerHTML = html;
  }
  function andar(n) {
    if (periodo === "mes") { const d = P.isoParaData(ref.slice(0, 7) + "-01"); d.setUTCMonth(d.getUTCMonth() + n); ref = P.dataParaIso(d); }
    else ref = P.somarDias(periodo === "semana" ? segunda(ref) : ref, periodo === "semana" ? 7 * n : n);
    desenharAgenda();
  }
  // Dia vazio: escolhe uma ideia guardada ou cria um post novo, já com o que o guia pede
  function planejar(iso) {
    const i = P.diasEntre(segunda(iso), iso), x = guia()[i], novo = () => I.abrir(null, { valores: { dia: iso, formato: x.formato || "", objetivo: x.objetivo || "", quem: f.de === "casal" ? "casal" : "eu", etapa: "Ideia" }, depois: desenhar });
    const nota = (p) => (p.formato && p.formato === x.formato ? 2 : 0) + (p.objetivo && p.objetivo === x.objetivo ? 2 : 0) + (p.etapa === "Pronto" ? 1 : 0);
    const livres = I.posts.filter((p) => !dia(p.dia) && p.etapa !== "Postado" && (f.de !== "casal" || p.quem === "casal")).sort((a, b) => nota(b) - nota(a));
    if (!livres.length) return novo();
    const j = P.janela({
      titulo: `${DIAS[i]}, ${P.dataCurta(iso)}`,
      corpo: `<p class="nota" style="margin-top:0">${x.formato || x.objetivo ? `O guia pede: ${esc([x.formato, x.objetivo, x.nota].filter(Boolean).join(", "))}. ` : ""}Escolha uma ideia guardada ou crie um post novo.</p>
        <div class="dia-lista ig-escolher">${livres.map((p) => `<button type="button" class="pl-item ig-item i-${tipoDe(p)}" data-usar="${esc(p.id)}"><span><b>${esc(p.titulo)}</b><small>${[p.formato, p.objetivo, nomeEtapa(p.etapa)].filter(Boolean).map(esc).join(" · ")}</small></span></button>`).join("")}</div>`,
      pe: `<span style="flex:1"></span><button type="button" class="btn principal" data-novo>${ic("mais")}Post novo</button>`
    });
    j.el.querySelector("[data-novo]").onclick = () => { j.fechar(); novo(); };
    j.el.querySelector(".ig-escolher").onclick = (e) => {
      const b = e.target.closest("[data-usar]"), p = b && I.posts.find((y) => String(y.id) === b.dataset.usar);
      if (p) { j.fechar(); mudar(p, { dia: iso, ...(p.etapa === "Ideia" ? { etapa: "Roteiro" } : {}) }, `${P.dataCurta(iso)}: ${p.titulo}`); }
    };
  }
  function formGuia() {
    const g = guia(), sel = (l, v, campo, vazio, nome) => `<select data-g="${campo}" aria-label="${vazio} de ${nome}"><option value="">${vazio}</option>${l.map((o) => `<option ${o === v ? "selected" : ""}>${o}</option>`).join("")}</select>`;
    const j = P.janela({
      titulo: "Meu guia da semana", larga: true,
      corpo: `<p class="nota" style="margin-top:0">O que você quer postar em cada dia. Deixe em branco o dia que for livre.</p><div class="ig-guia campos">${DIAS.map((d, i) => `<div data-i="${i}"><b>${d}</b>${sel(FORMATOS, g[i].formato, "formato", "Formato", d)}${sel(OBJETIVOS, g[i].objetivo, "objetivo", "Objetivo", d)}<input data-g="nota" maxlength="80" value="${esc(g[i].nota || "")}" placeholder="Lembrete" aria-label="Lembrete de ${d}"></div>`).join("")}</div>`,
      pe: '<span style="flex:1"></span><button type="button" class="btn" data-cancelar>Cancelar</button><button type="button" class="btn principal" data-salvar>Salvar</button>'
    });
    j.el.querySelector("[data-cancelar]").onclick = j.fechar;
    j.el.querySelector("[data-salvar]").onclick = async (e) => {
      const b = e.currentTarget, novo = [...j.el.querySelectorAll("[data-i]")].map((l) => Object.fromEntries([...l.querySelectorAll("[data-g]")].map((c) => [c.dataset.g, c.value.trim()])));
      b.disabled = true;
      const r = await P.guardarConfig({ guia_semana: novo });
      b.disabled = false;
      if (r.erro) return P.toast(r.erro, true);
      config = r.dados;
      j.fechar();
      desenharAgenda();
      P.toast("Guia salvo");
    };
  }

  /* ---------- Planilhas ---------- */
  const escolha = (x, campo, opcoes, vazio) => `<select data-c="${campo}" class="${campo === "etapa" ? "tb-etapa " + corEtapa(x.etapa) : x[campo] ? "" : "sem"}" aria-label="${vazio}: ${esc(x.titulo)}">${campo === "etapa" || campo === "quem" ? "" : `<option value="">${vazio}</option>`}${opcoes.map((o) => { const [v, r] = Array.isArray(o) ? o : [o, o]; return `<option value="${v}" ${v === x[campo] ? "selected" : ""}>${r}</option>`; }).join("")}</select>`;
  const atrasou = (x) => !!dia(x.dia) && dia(x.dia) < P.hoje() && x.etapa !== "Postado";
  const celTitulo = (x) => `<td class="ig-t"><textarea data-c="titulo" rows="1" maxlength="300" aria-label="Título">${esc(x.titulo)}</textarea></td>`;
  const celRef = (x) => `<td><input data-c="referencia" maxlength="1000" value="${esc(x.referencia || "")}" placeholder="https://" aria-label="Link de referência: ${esc(x.titulo)}"></td>`;
  const celDia = (x) => `<td><input type="date" data-c="dia" class="${atrasou(x) ? "atrasou" : x.dia ? "" : "sem"}" value="${dia(x.dia)}" aria-label="Dia: ${esc(x.titulo)}"></td>`;
  const celAcoes = (x, antes = "") => `<td class="acoes">${antes}${/^https?:\/\//i.test(x.referencia || "") ? `<a class="icone" href="${esc(x.referencia)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir referência de ${esc(x.titulo)}">${ic("link")}</a>` : ""}<button type="button" class="icone" data-abrir aria-label="Abrir ficha: ${esc(x.titulo)}" title="Roteiro, legenda e anotações">${ic("lapis")}</button></td>`;
  const linha = (x) => `<tr data-id="${esc(x.id)}">${celTitulo(x)}
      <td>${escolha(x, "formato", FORMATOS, "Formato")}</td><td>${escolha(x, "etapa", ETAPAS, "Etapa")}</td>${celDia(x)}
      <td><input type="time" data-c="hora" class="${x.hora ? "" : "sem"}" value="${esc(x.hora || "")}" aria-label="Hora: ${esc(x.titulo)}"></td>
      <td>${escolha(x, "objetivo", OBJETIVOS, "Objetivo")}</td>${celRef(x)}<td>${escolha(x, "quem", QUEM, "Quem aparece")}</td>${celAcoes(x)}</tr>`;
  const linhaIdeia = (x) => `<tr data-id="${esc(x.id)}">${celTitulo(x)}
      <td>${escolha(x, "formato", FORMATOS, "Formato")}</td><td>${escolha(x, "objetivo", OBJETIVOS, "Objetivo")}</td><td>${escolha(x, "quem", QUEM, "Quem aparece")}</td>
      <td><input data-c="obs" maxlength="5000" value="${esc(x.obs || "")}" placeholder="Anotar" aria-label="Anotações: ${esc(x.titulo)}"></td>
      ${celRef(x)}${celDia(x)}${celAcoes(x, `<button type="button" class="btn ig-vou" data-vou aria-label="Vou gravar: ${esc(x.titulo)}" title="Leva para a agenda do Instagram, na etapa Roteiro">Vou gravar</button>`)}</tr>`;
  const linhaMarca = (x) => `<tr class="ig-marca"><td class="ig-t"><a ${ligaMarca(x)}><b>${esc(x.marca)}</b> ${esc(x.texto)}</a></td><td><span class="pilula tb-collab">marca</span></td><td>${x.feito ? "Postado" : esc(x.nota || "A fazer")}</td><td>${x.data ? P.dataBR(x.data) : '<span class="nota">sem dia</span>'}</td><td colspan="4"><span class="nota">muda em ${x.k[0] === "c" ? "Trabalhos" : "Parcerias"}</span></td><td class="acoes"><a class="icone" ${ligaMarca(x)} aria-label="Abrir ${esc(x.marca)}">${ic("dir")}</a></td></tr>`;
  const tabela = (cls, cols, linhas) => `<div class="tabela-caixa"><table class="planilha ig-tabela ${cls}"><thead><tr>${[...cols, ""].map((t) => `<th>${t || '<span class="sr-only">Ações</span>'}</th>`).join("")}</tr></thead><tbody>${linhas}</tbody></table></div>`;

  function desenharPlanilha() {
    // Stories de marca são muitos: só entram na planilha quando você filtra por marcas ou por stories
    const marcas = daMarca().filter((x) => (x.tipo === "feed" || f.de === "marcas" || f.formato === "Stories") && passaMarca(x)), meus = I.posts.filter((x) => passa(x, f));
    const ordem = ETAPAS.map((e) => e[0]), data = (y) => (y.m ? y.m.data : dia(y.x.dia)) || "";
    const todas = {
      andamento: [...meus.filter((x) => ondeFica(x) === "andamento").map((x) => ({ x })), ...marcas.filter((m) => !m.feito).map((m) => ({ m }))]
        .sort((a, b) => (data(a) || "9999").localeCompare(data(b) || "9999") || (a.x && b.x ? ordem.indexOf(b.x.etapa) - ordem.indexOf(a.x.etapa) : a.x ? -1 : 1)),
      postados: [...meus.filter((x) => ondeFica(x) === "postados").map((x) => ({ x })), ...marcas.filter((m) => m.feito).map((m) => ({ m }))].sort((a, b) => data(b).localeCompare(data(a)))
    };
    el.querySelector("#ig-listas").innerHTML = LISTAS.map(([v, r]) => `<button type="button" class="chip" data-lista="${v}" aria-pressed="${lista === v}">${r} <span class="nota">${todas[v].length}</span></button>`).join("");
    const l = todas[lista], mostra = todos ? l : l.slice(0, 60);
    const vazio = filtrando(f) ? "Nada encontrado com esse filtro." : { andamento: "Nada em andamento. Dê um dia para uma ideia e ela aparece aqui.", postados: "Quando um post for para o ar, ele aparece aqui." }[lista];
    el.querySelector("#ig-corpo").innerHTML = l.length ? tabela("", ["Título", "Formato", "Etapa", "Dia", "Hora", "Objetivo", "Referência", "Quem"], mostra.map((y) => (y.m ? linhaMarca(y.m) : linha(y.x))).join("")) + (l.length > mostra.length ? `<button type="button" class="btn" data-todos style="margin-top:12px">Mostrar mais ${l.length - mostra.length}</button>` : "") : `<p class="vazio">${vazio}</p>`;
  }
  function desenharIdeias() {
    if (!elI) return;
    pintarFiltros(elI, fi);
    const todas = I.posts.filter((x) => ondeFica(x) === "ideias"), l = todas.filter((x) => passa(x, fi));
    elI.querySelector("#id-conta").textContent = l.length === todas.length ? P.plural(l.length, "ideia guardada", "ideias guardadas") : `${l.length} de ${todas.length}`;
    elI.querySelector("#id-corpo").innerHTML = l.length ? tabela("ig-ideias", ["Ideia", "Formato", "Objetivo", "Quem", "Anotações", "Referência", "Colocar no dia"], l.map(linhaIdeia).join("")) : `<p class="vazio">${filtrando(fi) ? "Nada encontrado com esse filtro." : "Nenhuma ideia guardada. Escreva a primeira no campo lá em cima."}</p>`;
  }

  /* ---------- Colunas ---------- */
  function desenharColunas() {
    const meus = I.posts.filter((x) => passa(x, f)), alturas = P.rolagemDasColunas(el.querySelector("#ig-corpo"));
    el.querySelector("#ig-listas").innerHTML = "";
    el.querySelector("#ig-corpo").innerHTML = f.de === "marcas" ? '<p class="vazio">Os posts de marcas têm etapas próprias. Veja na planilha, ou mude em Trabalhos e Parcerias.</p>' : `<div class="tb-quadro">${ETAPAS.map(([v, r]) => {
      const l = meus.filter((x) => x.etapa === v).sort((a, b) => (v === "Postado" ? dia(b.dia).localeCompare(dia(a.dia)) : (dia(a.dia) || "9999").localeCompare(dia(b.dia) || "9999"))), mostra = v === "Postado" ? l.slice(0, 10) : l;
      return `<section class="tb-coluna" data-coluna="${v}"><header><h2>${r}</h2><span class="nota">${l.length}</span></header><div class="tb-rolar" aria-label="${r}">${mostra.map((x) => `<article class="tb-cartao" data-id="${esc(x.id)}" draggable="true">
          <button type="button" class="ig-nome" data-abrir>${esc(x.titulo)}</button>
          ${x.formato || x.objetivo || x.quem === "casal" ? `<div class="ig-etiquetas">${[x.formato, x.objetivo, x.quem === "casal" && "Casal"].filter(Boolean).map((t) => `<span class="pilula">${esc(t)}</span>`).join("")}</div>` : ""}
          ${dia(x.dia) ? `<span class="nota ${atrasou(x) ? "atrasou" : ""}">${P.dataCurta(x.dia)}${x.hora ? ", " + esc(x.hora) : ""}</span>` : ""}
          ${escolha(x, "etapa", ETAPAS, "Etapa")}</article>`).join("")}</div>${l.length > mostra.length ? `<p class="nota">e mais ${l.length - mostra.length} na planilha</p>` : ""}</section>`;
    }).join("")}</div><p class="nota" style="margin:4px 0 0">Os posts de marcas têm etapas próprias, por isso aparecem só na planilha e na agenda.</p>`;
    P.limitarColunas(el.querySelector("#ig-corpo"), alturas);
  }

  /* ---------- Resultados: o que você copia do Instagram, e o que mais funciona ----------
     A conta é salvamentos + compartilhamentos. Post sem número não entra na média. */
  const NUMEROS = ["alcance", "salvamentos", "compartilhamentos"];
  const nota = (x) => (x.salvamentos == null && x.compartilhamentos == null ? null : P.num(x.salvamentos) + P.num(x.compartilhamentos));
  const inteiro = (n) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  const postados = () => I.posts.filter((x) => x.etapa === "Postado" && passa(x, f));
  function resumoResultados() {
    const l = postados(), com = l.filter((x) => nota(x) != null);
    if (!com.length) return '<p class="nota" style="margin:0 0 14px">Copie os números de cada post do Instagram. Com eles, o painel mostra qual formato e qual assunto rendem mais. O Instagram pode levar até 48 horas para fechar os números.</p>';
    const media = (xs) => xs.reduce((s, x) => s + nota(x), 0) / xs.length, geral = media(com);
    const grupo = (titulo, campo, nomes) => {
      const g = [...new Set(com.map((x) => x[campo]).filter(Boolean))].map((v) => { const xs = com.filter((x) => x[campo] === v); return { nome: (nomes.find((o) => Array.isArray(o) && o[0] === v) || [0, v])[1], n: xs.length, m: media(xs) }; }).sort((a, b) => b.m - a.m), maior = g.length ? g[0].m : 0;
      return g.length ? `<section><h3>${titulo}</h3>${g.map((x) => `<div class="rs-linha"><span>${esc(x.nome)}</span><b>${inteiro(x.m)}</b><i><u style="width:${maior ? (x.m / maior) * 100 : 0}%"></u></i><small class="nota">${x.n === 1 ? "só 1 post, ainda é pouco para concluir" : `média de ${x.n} posts`}</small></div>`).join("")}</section>` : "";
    };
    return `<p class="rs-frase">Seus posts têm em média <b>${inteiro(geral)}</b> salvamentos e compartilhamentos. <span class="nota">${com.length} de ${P.plural(l.length, "post", "posts")} com números.</span></p><div class="rs-grupos">${grupo("Por formato", "formato", FORMATOS)}${grupo("Por objetivo", "objetivo", OBJETIVOS)}${grupo("Quem aparece", "quem", QUEM)}</div>`;
  }
  function desenharResultados() {
    el.querySelector("#ig-listas").innerHTML = "";
    const corpo = el.querySelector("#ig-corpo");
    if (f.de === "marcas") { corpo.innerHTML = '<p class="vazio">Os resultados são dos posts criados aqui no Instagram. Os de marcas ficam em Trabalhos e Parcerias.</p>'; return; }
    // Sem número primeiro, para você preencher. Depois, do melhor para o pior.
    const l = postados().sort((a, b) => (nota(a) == null ? -1 : 0) - (nota(b) == null ? -1 : 0) || (nota(a) == null ? dia(b.dia).localeCompare(dia(a.dia)) : nota(b) - nota(a))), mostra = todos ? l : l.slice(0, 60);
    const cel = (x, k, r, curto) => `<td data-r="${curto}"><input data-c="${k}" class="rs-num" inputmode="numeric" maxlength="12" value="${x[k] == null ? "" : inteiro(x[k])}" placeholder="0" aria-label="${r} de ${esc(x.titulo)}"></td>`;
    corpo.innerHTML = l.length ? `<div id="rs-resumo">${resumoResultados()}</div>${tabela("rs-tabela", ["Post", "Formato", "Dia", "Alcance", "Salvos", "Compartilhados", "Soma"], mostra.map((x) => `<tr data-id="${esc(x.id)}"><td class="ig-t"><button type="button" class="ig-nome" data-abrir>${esc(x.titulo)}</button></td><td>${esc(x.formato || "")}</td><td>${P.dataBR(x.dia)}</td>${cel(x, "alcance", "Alcance", "Alcance")}${cel(x, "salvamentos", "Salvamentos", "Salvos")}${cel(x, "compartilhamentos", "Compartilhamentos", "Compartilhados")}<td class="rs-soma" data-r="Soma">${nota(x) == null ? "" : inteiro(nota(x))}</td><td></td></tr>`).join(""))}${l.length > mostra.length ? `<button type="button" class="btn" data-todos style="margin-top:12px">Mostrar mais ${l.length - mostra.length}</button>` : ""}`
      : `<p class="vazio">${filtrando(f) ? "Nenhum post publicado com esse filtro." : "Quando você marcar um post como Postado, ele aparece aqui para anotar os números."}</p>`;
  }
  // Aceita "1.234", "1234" ou vazio. Devolve undefined se não for número.
  const lerNumero = (t) => { const s = String(t || "").replace(/[.\s]/g, ""); return s === "" ? null : /^\d{1,9}$/.test(s) ? Number(s) : undefined; };

  function desenharLista() {
    el.querySelectorAll("[data-visual]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.visual === visual));
    if (visual === "colunas") desenharColunas(); else if (visual === "resultados") desenharResultados(); else desenharPlanilha();
  }
  function desenharPagina() { if (!el) return; pintarFiltros(el, f); desenharAgenda(); desenharLista(); }
  function desenhar() { desenharPagina(); desenharIdeias(); }

  async function mudar(x, mud, aviso) {
    if (mud.etapa === "Postado" && !dia(x.dia)) mud.dia = P.hoje();
    const p = I.salvar(x, mud);
    desenhar();
    const r = await p;
    if (r.erro) { desenhar(); P.toast(r.erro, true); } else if (aviso) P.toast(aviso);
  }

  /* ---------- Ideia rápida, igual nas duas páginas ---------- */
  const novaHtml = (id) => `<form class="bloco pl-hoje ig-nova"><label for="${id}">💡 Teve uma ideia?</label><input id="${id}" name="ideia" maxlength="300" autocomplete="off" placeholder="Escreva e aperte Enter"><button class="btn principal">${ic("mais")}Guardar</button></form>`;
  async function guardarIdeia(form, q) {
    const campo = form.elements.ideia, titulo = campo.value.trim(), b = form.querySelector("button");
    if (!titulo || b.disabled) return campo.focus();
    b.disabled = true;
    const r = await P.inserir("instagram_posts", { titulo, etapa: "Ideia", quem: q.de === "casal" ? "casal" : "eu" });
    b.disabled = false;
    if (r.erro) return P.toast(r.erro, true);
    I.posts.unshift(r.dados);
    // Só limpa se você não começou a escrever a próxima
    if (campo.value.trim() === titulo) campo.value = "";
    // A ideia nova tem que aparecer na lista
    Object.assign(fi, { formato: "", objetivo: "", busca: "" });
    if (fi.de && fi.de !== r.dados.quem) fi.de = "";
    desenhar();
    campo.focus();
    P.toast("Guardada em Ideias");
  }
  const doEvento = (e) => { const k = e.target.closest("[data-id]"); return k && I.posts.find((x) => String(x.id) === k.dataset.id); };

  // Mexeu numa célula: salva na hora. A linha só sai do lugar se mudar de lista.
  function ligarCelulas(corpo) {
    corpo.addEventListener("change", async (e) => {
      const x = doEvento(e), c = e.target, campo = c.dataset.c;
      if (!x || !campo) return;
      if (NUMEROS.includes(campo)) {
        const n = lerNumero(c.value), era = x[campo] == null ? null : x[campo], por = () => { c.value = x[campo] == null ? "" : inteiro(x[campo]); };
        if (n === undefined) { por(); return P.toast("Escreva só o número, sem mil ou K.", true); }
        if (n === era) return por();
        const p = I.salvar(x, { [campo]: n }), pintar = () => { por(); c.closest("tr").querySelector(".rs-soma").textContent = nota(x) == null ? "" : inteiro(nota(x)); const r = corpo.querySelector("#rs-resumo"); if (r) r.innerHTML = resumoResultados(); };
        // A linha fica no lugar enquanto você digita. A ordem muda na próxima vez que abrir.
        pintar();
        const r = await p;
        if (r.erro) { pintar(); P.toast(r.erro, true); }
        return;
      }
      const v = c.value.replace(/\s*\n\s*/g, " ").trim() || null;
      if (campo === "titulo" && !v) { c.value = x.titulo; return P.toast("O título não pode ficar vazio.", true); }
      if (campo === "referencia" && v && !/^https?:\/\//i.test(v)) { c.value = x.referencia || ""; return P.toast("O link precisa começar com http:// ou https://.", true); }
      // Data pela metade, enquanto você digita
      if (c.validity.badInput || (campo === "dia" && v && v < "2020-01-01")) return;
      if (v === (campo === "dia" ? dia(x.dia) || null : x[campo] || null)) return;
      const antes = ondeFica(x), mud = { [campo]: v };
      if (corpo.id === "ig-corpo" && visual === "colunas") return mudar(x, mud);
      if (v === "Postado" && !dia(x.dia)) mud.dia = P.hoje();
      // Deu um dia para a ideia: ela foi escolhida e já começa pelo roteiro
      if (corpo.id === "id-corpo" && campo === "dia" && v) mud.etapa = "Roteiro";
      const p = I.salvar(x, mud), agora = ondeFica(x);
      desenharAgenda();
      if (agora !== antes) { desenhar(); P.toast(`Foi para ${NOME_LISTA[agora]}`); }
      else if (campo === "referencia") desenhar(); // o botão de abrir o link aparece ou some
      else {
        if (campo === "etapa") c.className = "tb-etapa " + corEtapa(v); else if (campo !== "titulo") c.classList.toggle("sem", !v && campo !== "obs");
        const d = corpo.querySelector(`[data-id="${CSS.escape(String(x.id))}"] [data-c="dia"]`);
        if (d) d.classList.toggle("atrasou", atrasou(x));
      }
      const r = await p;
      if (r.erro) { desenhar(); P.toast(r.erro, true); }
    });
    corpo.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input[data-c]:not([type]), textarea[data-c]")) { e.preventDefault(); e.target.blur(); } });
  }
  // Arrastar: "quem" é o que se pega, "onde" é o lugar em que se solta
  function ligarArrastar(raiz, quem, onde, soltar) {
    let levando = null;
    const alvo = (d) => raiz.querySelectorAll(onde).forEach((x) => x.classList.toggle("alvo", x === d));
    raiz.addEventListener("dragstart", (e) => {
      const k = e.target.closest && e.target.closest(quem);
      if (!k) return;
      levando = k.dataset.id || k.dataset.post;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", "");
      k.classList.add("levando");
    });
    raiz.addEventListener("dragover", (e) => { const d = levando && e.target.closest(onde); if (d) e.preventDefault(); if (levando) alvo(d); });
    raiz.addEventListener("drop", (e) => { const d = levando && e.target.closest(onde), x = d && I.posts.find((y) => String(y.id) === levando); if (x) { e.preventDefault(); soltar(x, d); } });
    raiz.addEventListener("dragend", (e) => { levando = null; alvo(null); const k = e.target.closest && e.target.closest(quem); if (k) k.classList.remove("levando"); });
  }

  // Vem da busca e do botão + do topo
  function abrirPost(id) {
    if (id === "novo") return I.abrir(null, { valores: { etapa: "Roteiro" }, depois: desenhar });
    const x = I.posts.find((y) => String(y.id) === id);
    if (x) I.abrir(x, { depois: desenhar }); else P.toast("Esse post não existe mais.", true);
  }

  P.registrar("instagram", {
    titulo: "Instagram",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `${novaHtml("ig-ideia")}${barraFiltros(true)}
        <div class="cal-topo"><button type="button" class="icone" data-andar="-1" aria-label="Anterior">${ic("esq")}</button><h2 id="ig-periodo"></h2><button type="button" class="icone" data-andar="1" aria-label="Próximo">${ic("dir")}</button>
          <button type="button" class="btn" id="ig-agora">Hoje</button><div class="segmento" role="group" aria-label="Ver por">${PERIODOS.map(([v, r]) => `<button type="button" data-periodo="${v}">${r}</button>`).join("")}</div><button type="button" class="btn ig-guia-b" data-guia></button></div>
        <div id="ig-semana"></div>
        <div class="bloco"><div class="bloco-topo ig-topo"><div class="segmento" role="group" aria-label="Jeito de ver"><button type="button" data-visual="planilha">Planilha</button><button type="button" data-visual="colunas">Colunas</button><button type="button" data-visual="resultados">Resultados</button></div><div class="ig-listas" id="ig-listas" role="group" aria-label="O que mostrar"></div>
          <button type="button" class="btn principal" data-novo>${ic("mais")}Post</button></div><div id="ig-corpo"></div></div>`;
      const focar = (s) => { const b = el.querySelector(s); if (b) b.focus({ preventScroll: true }); };
      ligarFiltros(el, f, desenharPagina);
      el.querySelector(".ig-nova").addEventListener("submit", (e) => { e.preventDefault(); guardarIdeia(e.target, f); });
      el.querySelector("#ig-agora").onclick = () => { ref = P.hoje(); desenharAgenda(); };
      el.addEventListener("click", (e) => {
        const d = (n) => { const b = e.target.closest(`[data-${n}]`); return b && b.dataset[n]; };
        if (d("job") && !e.metaKey && !e.ctrlKey) { if (abrirMarca(d("job"))) e.preventDefault(); return; }
        if (d("andar")) return andar(Number(d("andar")));
        if (d("periodo")) {
          // Saiu do mês atual para semana ou dia: mostra hoje
          if (periodo === "mes" && ref.slice(0, 7) === P.hoje().slice(0, 7)) ref = P.hoje();
          periodo = d("periodo"); lembrar("instagramPeriodo", periodo); return desenharAgenda();
        }
        if (e.target.closest("[data-guia]")) return formGuia();
        if (d("planejar")) return planejar(d("planejar"));
        if (d("post")) { const x = I.posts.find((y) => String(y.id) === d("post")); return x && I.abrir(x, { depois: desenhar }); }
        // No mês, clicar no dia abre a visão de Dia
        const ir = d("ir") || (periodo === "mes" && !e.target.closest("a") && e.target.closest("#ig-semana") && d("dia"));
        if (ir) { ref = ir; periodo = "dia"; desenharAgenda(); return focar(`[data-ir="${ir}"]`); }
        if (d("visual")) { visual = d("visual"); lembrar("instagramVisual", visual); return desenharLista(); }
        if (d("lista")) { const v = d("lista"); lista = v; todos = false; desenharLista(); return focar(`[data-lista="${v}"]`); }
        if (e.target.closest("[data-todos]")) { todos = true; return desenharLista(); }
        if (e.target.closest("[data-novo]")) return I.abrir(null, { valores: { quem: f.de === "casal" ? "casal" : "eu", etapa: "Roteiro" }, depois: (x) => { if (!x) return desenhar(); const o = ondeFica(x); if (o === "ideias") P.toast("Guardada em Ideias"); else lista = o; desenhar(); } });
        if (e.target.closest("[data-abrir]")) { const x = doEvento(e); if (x) I.abrir(x, { depois: desenhar }); }
      });
      const corpo = el.querySelector("#ig-corpo");
      ligarCelulas(corpo);
      ligarArrastar(corpo, ".tb-cartao[draggable]", ".tb-coluna", (x, d) => { if (x.etapa !== d.dataset.coluna) mudar(x, { etapa: d.dataset.coluna }); });
      ligarArrastar(el.querySelector("#ig-semana"), "[data-post]", "[data-dia]", (x, d) => {
        const iso = d.dataset.dia;
        if (iso === dia(x.dia)) return;
        if (x.etapa !== "Postado" && iso < P.hoje()) return P.toast("Esse dia já passou. Escolha de hoje para a frente.", true);
        mudar(x, { dia: iso }, `${P.dataCurta(iso)}: ${x.titulo}`);
      });
      desenhar();
      await carregar();
    },
    mostrar: carregar,
    abrirItem: abrirPost
  });

  P.registrar("ideias", {
    titulo: "Ideias",
    iniciar: async (aba) => {
      elI = aba;
      elI.innerHTML = `${novaHtml("id-ideia")}${barraFiltros(false)}<div class="bloco"><div class="bloco-topo"><h2 id="id-conta"></h2><button type="button" class="btn" data-nova>${ic("mais")}Ideia completa</button></div><div id="id-corpo"></div></div>`;
      ligarFiltros(elI, fi, desenharIdeias);
      elI.querySelector(".ig-nova").addEventListener("submit", (e) => { e.preventDefault(); guardarIdeia(e.target, fi); });
      elI.addEventListener("click", (e) => {
        if (e.target.closest("[data-vou]")) { const x = doEvento(e); if (x) mudar(x, { etapa: "Roteiro" }, "Foi para a agenda do Instagram, na etapa Roteiro"); return; }
        if (e.target.closest("[data-nova]")) return I.abrir(null, { valores: { quem: fi.de === "casal" ? "casal" : "eu" }, depois: desenhar });
        if (e.target.closest("[data-abrir]")) { const x = doEvento(e); if (x) I.abrir(x, { depois: desenhar }); }
      });
      ligarCelulas(elI.querySelector("#id-corpo"));
      desenharIdeias();
      await carregar();
    },
    mostrar: carregar,
    abrirItem: abrirPost
  });
})();
