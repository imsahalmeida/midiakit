/* Motor do painel: confere o login, troca de aba, fala com o banco,
   abre formulários e avisa quando algo falta. */

// Primeira coisa: conferir se tem sessão aberta. A página só aparece depois disso.
var conferenciaDeSessao = window.banco
  ? window.banco.auth.getSession().catch(function (e) { return { falhou: e }; })
  : Promise.resolve({ semBanco: true });

window.P = (function () {
  "use strict";
  const db = window.banco;
  const P = { abas: {}, iniciadas: {} };

  /* ---------- Atalhos ---------- */
  P.$ = (s, r) => (r || document).querySelector(s);
  P.$$ = (s, r) => [...(r || document).querySelectorAll(s)];
  P.esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  P.ic = (nome) => `<svg class="ic" aria-hidden="true"><use href="#i-${nome}"/></svg>`;
  P.num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

  /* ---------- Datas (sempre no horário de Brasília) ---------- */
  const fmtISO = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
  P.hoje = () => fmtISO.format(new Date());
  P.isoParaData = (iso) => { const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)); };
  P.dataParaIso = (dt) => dt.toISOString().slice(0, 10);
  P.somarDias = (iso, n) => { const d = P.isoParaData(iso); d.setUTCDate(d.getUTCDate() + n); return P.dataParaIso(d); };
  P.diasEntre = (de, ate) => Math.round((P.isoParaData(ate) - P.isoParaData(de)) / 86400000);
  P.dataValida = (iso) => /^\d{4}-\d{2}-\d{2}/.test(String(iso || ""));
  P.dataBR = (iso) => P.dataValida(iso) ? String(iso).slice(0, 10).split("-").reverse().join("/") : "";
  const meses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  P.dataCurta = (iso) => { if (!P.dataValida(iso)) return ""; const d = P.isoParaData(iso); return d.getUTCDate() + " " + meses[d.getUTCMonth()]; };
  P.moeda = (v) => P.num(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  P.plural = (n, um, varios) => n + " " + (n === 1 ? um : varios);

  /* ---------- Avisos ---------- */
  let tToast;
  P.toast = (msg, erro) => {
    const t = P.$("#toast");
    t.textContent = msg;
    t.className = "mostra" + (erro ? " erro" : "");
    clearTimeout(tToast);
    tToast = setTimeout(() => { t.className = ""; }, erro ? 5000 : 2600);
  };
  // Aviso fixo no topo (ex.: "falta a tabela X"). Não repete o mesmo aviso.
  P.avisar = (chave, texto, tipo) => {
    const caixa = P.$("#avisos");
    if (!caixa) return;
    let a = caixa.querySelector(`[data-chave="${CSS.escape(chave)}"]`);
    if (!a) {
      a = document.createElement("div");
      a.dataset.chave = chave;
      caixa.appendChild(a);
    }
    a.className = "aviso" + (tipo === "erro" ? " erro" : "");
    a.innerHTML = `<span>${P.esc(texto)}</span><button type="button" aria-label="Fechar aviso">${P.ic("fechar")}</button>`;
    a.querySelector("button").onclick = () => a.remove();
  };
  P.limparAviso = (chave) => { const a = P.$(`#avisos [data-chave="${CSS.escape(chave)}"]`); if (a) a.remove(); };

  // Traduz o erro do banco para português simples
  P.explicarErro = (err, tabela) => {
    if (!err) return "";
    const sql = /^(campanhas|parcerias|painel)/.test(tabela) ? "trabalhos-parcerias.sql" : /^contratos/.test(tabela) ? "contratos.sql" : /^instagram/.test(tabela) ? "instagram.sql" : /^financeiro/.test(tabela) ? "financeiro.sql" : "banco.sql";
    const code = String(err.code || "");
    const msg = [err.message, err.details, err.hint].filter(Boolean).join(" ");
    if (code === "42P01" || code === "PGRST205" || /does not exist|could not find the table/i.test(msg) && /relation|table/i.test(msg)) {
      return `A tabela "${tabela}" ainda não existe no banco. Rode o arquivo ${sql} no Supabase. O resto do painel continua funcionando.`;
    }
    if (code === "42703" || code === "PGRST204" || /column/i.test(msg) && /does not exist|could not find/i.test(msg)) {
      const m = msg.match(/'([^']+)' column/i) || msg.match(/column\s+(?:[a-z_]+\.)?"?([a-z_]+)"?\s+does not exist/i);
      if (m && /^(uso_|alcance|salvamentos|compartilhamentos)/.test(m[1])) return "Faltam os campos novos no banco. Rode o arquivo melhorias.sql no Supabase.";
      if (m && /^retomar_/.test(m[1])) return "Falta o lembrete de retorno no banco. Rode o arquivo marcas-retorno.sql no Supabase.";
      return `Falta o campo "${m ? m[1] : "?"}" na tabela "${tabela}". Rode o ${sql} de novo no Supabase.`;
    }
    if (code === "PGRST202" || /could not find the function/i.test(msg)) return `Falta uma função do banco (${tabela}). Rode o banco.sql de novo no Supabase.`;
    if (code === "42501" || /permission denied|row-level security/i.test(msg)) return `O banco recusou o acesso a "${tabela}". Confira se você entrou com o seu e-mail e se o banco.sql foi rodado.`;
    if (code === "23514") return "Algum valor não é aceito pelo banco (por exemplo, uma situação ou status fora da lista).";
    if (code === "PGRST301" || /jwt/i.test(msg)) return "Sua sessão expirou. Saia e entre de novo.";
    if (/failed to fetch|networkerror|network|load failed/i.test(msg)) return "Sem conexão com o banco agora. Confira a internet.";
    return `Não consegui falar com o banco (${tabela}): ${err.message || "erro desconhecido"}`;
  };
  const falhou = (err, tabela) => { const texto = P.explicarErro(err, tabela); P.avisar("tabela-" + tabela, texto, "erro"); return texto; };

  /* ---------- Banco ---------- */
  // Lê uma tabela inteira. Nunca quebra: devolve { dados, erro }.
  P.ler = async (tabela, ordem) => {
    try {
      let q = db.from(tabela).select("*");
      (ordem || []).forEach(([col, asc]) => { q = q.order(col, { ascending: asc !== false }); });
      let r = await q;
      if (r.error && ordem && ordem.length && (r.error.code === "42703" || /column/i.test(r.error.message || ""))) {
        falhou(r.error, tabela);
        r = await db.from(tabela).select("*");
      }
      if (r.error) return { dados: [], erro: falhou(r.error, tabela) };
      P.limparAviso("tabela-" + tabela);
      return { dados: r.data || [], erro: null };
    } catch (e) {
      return { dados: [], erro: falhou(e, tabela) };
    }
  };
  // Confere se as linhas têm os campos que a tela espera
  P.conferirCampos = (tabela, linhas, campos) => {
    if (!linhas.length) return;
    const faltam = campos.filter((c) => !(c in linhas[0]));
    if (faltam.length) P.avisar("campos-" + tabela, `Falta${faltam.length > 1 ? "m" : ""} na tabela "${tabela}": ${faltam.join(", ")}. Rode o ${tabela === "campanhas" ? "trabalhos-parcerias.sql" : "banco.sql"} de novo. O resto funciona normal.`);
  };
  const tentar = async (tabela, fazer) => {
    try {
      const r = await fazer();
      if (r.error) return { erro: P.explicarErro(r.error, tabela) };
      return { dados: r.data, erro: null };
    } catch (e) { return { erro: P.explicarErro(e, tabela) }; }
  };
  P.inserir = (tabela, linha) => tentar(tabela, () => db.from(tabela).insert(linha).select().single());
  P.atualizar = (tabela, id, mud, chave) => tentar(tabela, () => db.from(tabela).update(mud).eq(chave || "id", id).select().single());
  P.apagar = (tabela, id, chave) => tentar(tabela, () => db.from(tabela).delete().eq(chave || "id", id));
  P.gravar = (tabela, linha, conflito) => tentar(tabela, () => db.from(tabela).upsert(linha, { onConflict: conflito }));
  // Suas escolhas do painel ficam numa linha só. Lê de novo antes de gravar, para uma aba não apagar a escolha da outra.
  P.guardarConfig = async (mud) => {
    const a = await tentar("painel_config", () => db.from("painel_config").select("*"));
    if (a.erro) return a;
    const dados = { ...((a.dados[0] && a.dados[0].dados) || {}), ...mud }, r = await P.gravar("painel_config", { id: 1, dados }, "id");
    return r.erro ? r : { dados, erro: null };
  };
  P.rpc = (nome, args) => tentar(nome, () => db.rpc(nome, args || {}));

  /* ---------- Janela ---------- */
  P.janela = ({ titulo, corpo, pe, larga, classe, podeFechar }) => {
    const fundo = document.createElement("div");
    fundo.className = "janela-fundo";
    fundo.innerHTML = `
      <div class="janela ${larga ? "larga" : ""} ${classe || ""}" role="dialog" aria-modal="true" aria-label="${P.esc(titulo)}">
        <div class="janela-topo"><h3>${P.esc(titulo)}</h3><button type="button" class="icone" data-fechar aria-label="Fechar">${P.ic("fechar")}</button></div>
        <div class="janela-corpo">${corpo || ""}</div>
        ${pe ? `<div class="janela-pe">${pe}</div>` : ""}
      </div>`;
    const antes = document.activeElement;
    const fechar = () => { fundo.remove(); document.removeEventListener("keydown", tecla); if (antes && antes.focus) antes.focus(); };
    const tecla = (e) => { if (e.key === "Escape") tentarFechar(); };
    // Clicou fora, no X ou apertou Esc: quem abriu pode salvar antes
    const tentarFechar = () => { if (!podeFechar || podeFechar()) fechar(); };
    fundo.addEventListener("mousedown", (e) => { if (e.target === fundo) tentarFechar(); });
    fundo.querySelector("[data-fechar]").onclick = tentarFechar;
    document.addEventListener("keydown", tecla);
    document.body.appendChild(fundo);
    const foco = fundo.querySelector(".janela-corpo input, .janela-corpo select, .janela-corpo textarea, .janela-corpo button");
    if (foco) setTimeout(() => foco.focus(), 30);
    return { el: fundo, fechar };
  };

  /* ---------- Formulário pronto ----------
     campos: [{ nome, rotulo, tipo: texto|email|tel|link|data|numero|dinheiro|area|lista|marcar, opcoes, obrigatorio, inteiro, sugestoes }] */
  // Um emoji para cada campo do painel, num lugar só. Vale a primeira linha que combinar com o começo do nome.
  const EMOJIS = [
    [/^(Nome da marca|Marca)/, "🏷️"], [/^Instagram|^Meu Instagram/, "📸"], [/^E-mail/, "💌"], [/^Telefone/, "📱"],
    [/^(Categoria|Tipo|Contar)/, "🗂️"], [/^Nicho/, "🎯"], [/^(De onde veio|De quem|Agência|Plataformas)/, "🧭"], [/^Como começou/, "👋"],
    [/^(Pacote|Nome do pacote|O que inclui|O que a marca contratou)/, "📦"], [/^(Vídeos|Reels|O que é)/, "🎬"], [/^Fotos/, "📷"], [/^Combos/, "📲"],
    [/^(Vai para o meu feed|Também vai para o meu feed|Post em collab)/, "🤝"], [/^Repostagem/, "🎵"],
    [/^Hora/, "⏰"], [/^Quantas horas/, "⏱️"], [/^Quantas diárias/, "☀️"], [/^(Local|Endereço|Cidade)/, "📍"], [/^(Onde podem usar|Imagem liberada)/, "🖼️"],
    [/^Figurino/, "👗"], [/^(Dias de uso|Pode usar até)/, "📣"], [/^(Etapa|Status|Situação|Momento)/, "🚦"],
    [/^(Quando deve cair|Recebi em)/, "🗓️"], [/^(Prazo|Dia|Data|Começa|Último contato|Contados|De qual mês)/, "📅"], [/^(Repete|Retomar)/, "🔁"], [/^(Até|Vale)/, "⏳"],
    [/^Roteiro/, "✍️"], [/^(É permuta|A marca vai mandar|O que a marca vai dar)/, "🎁"], [/^(Valor|Cachê)/, "💰"], [/^Já recebi/, "✅"], [/^(Chave PIX|Como paga)/, "💸"],
    [/^(Nome da campanha|Título)/, "✨"], [/^(Observação|Anotações|Detalhes|Entregas|Descreva)/, "📝"], [/^(Sobre o quê|Texto|Legenda|Revise)/, "💬"],
    [/^(Meu nome|Nome completo|Como me apresento|Como se apresenta|Representante|Quem aparece)/, "🙋"], [/^(CPF|RG|CNPJ)/, "🪪"], [/^Razão social/, "🏢"],
    [/^(Link|Referência \(link)/, "🔗"], [/^(Capa|Referência \(foto|Logo)/, "🖼️"], [/^Formato/, "🎞️"], [/^Objetivo/, "🎯"], [/^Funil/, "🧲"],
    [/^Destaque/, "⭐"], [/^Mostrar no site/, "👀"], [/^Quantas marcas/, "🏆"], [/^Nome, só/, "🏷️"], [/^(Trabalho|Tipo de contrato)/, "💼"],
    [/^(Quantos|Quantas|Ajustes|Rodadas)/, "🔢"], [/^Aviso/, "🔔"], [/^(Paga até|Multa|Juros)/, "💸"], [/^(Meses|Duração|Uso em|Por quanto)/, "⏳"],
    [/^Fala/, "🎙️"], [/^O que aparece/, "👀"], [/^Cor da marca/, "🎨"]
  ];
  P.emoji = (nome) => { const e = EMOJIS.find(([r]) => r.test(nome)); return e ? `${e[1]}\u2002${nome}` : nome; };

  // Colunas: no máximo 3 cartões à vista. O resto fica na barra de rolar, e ela não volta ao topo quando a tela redesenha.
  P.rolagemDasColunas = (area) => { const r = {}; area.querySelectorAll("[data-coluna]").forEach((c) => { const x = c.querySelector(".tb-rolar"); if (x) r[c.dataset.coluna] = x.scrollTop; }); return r; };
  P.limitarColunas = (area, antes = {}) => area.querySelectorAll("[data-coluna]").forEach((c) => {
    const x = c.querySelector(".tb-rolar"), l = x ? x.querySelectorAll(".tb-cartao, .pc-cartao") : [];
    if (l.length <= 3) return;
    x.classList.add("cheia");
    x.tabIndex = 0;
    const medir = () => { const alto = l[2].getBoundingClientRect().bottom - l[0].getBoundingClientRect().top; x.style.maxHeight = alto > 0 ? Math.ceil(alto) + 2 + "px" : ""; };
    medir();
    // As letras do painel podem chegar depois e mudar a altura dos cartões
    if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(medir);
    x.scrollTop = antes[c.dataset.coluna] || 0;
  });

  P.formulario = ({ titulo, campos, valores, aoSalvar, aoApagar, textoSalvar }) => {
    valores = valores || {};
    const campoHtml = (c) => {
      const id = "f-" + c.nome;
      const v = valores[c.nome];
      const req = c.obrigatorio ? "required" : "";
      const cls = c.inteiro || c.tipo === "area" ? "inteiro" : "";
      if (c.tipo === "marcar") return `<div class="${cls}"><label class="marcar"><input type="checkbox" id="${id}" name="${c.nome}" ${v ? "checked" : ""}>${P.esc(P.emoji(c.rotulo))}</label></div>`;
      let ctl;
      if (c.tipo === "lista") {
        ctl = `<select id="${id}" name="${c.nome}" ${req}>${c.opcoes.map(([val, rot]) => `<option value="${P.esc(val)}" ${String(v == null ? c.padrao : v) === String(val) ? "selected" : ""}>${P.esc(rot)}</option>`).join("")}</select>`;
      } else if (c.tipo === "area") {
        ctl = `<textarea id="${id}" name="${c.nome}" ${req}>${P.esc(v)}</textarea>`;
      } else {
        const tipo = { email: "email", tel: "tel", link: "url", data: "date", hora: "time", numero: "number", dinheiro: "number" }[c.tipo] || "text";
        const extra = c.tipo === "dinheiro" ? 'step="0.01" min="0" inputmode="decimal"' : c.tipo === "numero" ? 'step="1" min="0" inputmode="numeric"' : "";
        const lista = c.sugestoes && c.sugestoes.length ? `list="${id}-l"` : "";
        ctl = `<input id="${id}" name="${c.nome}" type="${tipo === "url" ? "text" : tipo}" ${extra} ${lista} ${req} value="${P.esc(v == null ? "" : v)}" placeholder="${P.esc(c.dica || "")}">` +
          (lista ? `<datalist id="${id}-l">${c.sugestoes.map((s) => `<option value="${P.esc(s)}">`).join("")}</datalist>` : "");
      }
      return `<div class="${cls}"><label for="${id}">${P.esc(P.emoji(c.rotulo))}${c.obrigatorio ? " *" : ""}</label>${ctl}</div>`;
    };
    const j = P.janela({
      titulo,
      corpo: `<form class="campos" novalidate>${campos.map(campoHtml).join("")}<button type="submit" hidden></button></form><p class="erro-form" hidden></p>`,
      pe: `${aoApagar ? `<button type="button" class="btn perigo" data-apagar>${P.ic("lixo")}Apagar</button>` : ""}<span style="flex:1"></span><button type="button" class="btn" data-cancelar>Cancelar</button><button type="button" class="btn principal" data-salvar>${P.esc(textoSalvar || "Salvar")}</button>`
    });
    const form = j.el.querySelector("form");
    const erroEl = j.el.querySelector(".erro-form");
    const mostrarErro = (t) => { erroEl.textContent = t; erroEl.hidden = !t; };
    const salvar = async () => {
      const out = {};
      for (const c of campos) {
        const el = form.elements[c.nome];
        if (c.tipo === "marcar") { out[c.nome] = el.checked; continue; }
        let v = el.value.trim();
        if (c.obrigatorio && !v) { mostrarErro(`Preencha "${c.rotulo}".`); el.focus(); return; }
        if (c.tipo === "numero") v = v === "" ? 0 : Math.max(0, Math.round(Number(v)) || 0);
        else if (c.tipo === "dinheiro") v = v === "" ? 0 : Math.max(0, Number(String(v).replace(",", ".")) || 0);
        else if (v === "") v = null;
        out[c.nome] = v;
      }
      const btn = j.el.querySelector("[data-salvar]");
      btn.disabled = true;
      const erro = await aoSalvar(out);
      btn.disabled = false;
      if (erro) { mostrarErro(erro); return; }
      j.fechar();
      P.toast("Salvo");
    };
    form.addEventListener("submit", (e) => { e.preventDefault(); salvar(); });
    j.el.querySelector("[data-salvar]").onclick = salvar;
    j.el.querySelector("[data-cancelar]").onclick = j.fechar;
    if (aoApagar) j.el.querySelector("[data-apagar]").onclick = async () => {
      if (!confirm("Apagar de vez? Isso não tem como desfazer.")) return;
      const erro = await aoApagar();
      if (erro) { mostrarErro(erro); return; }
      j.fechar();
      P.toast("Apagado");
    };
    return j;
  };

  /* ---------- Planilha em CSV (abre certinho no Excel, com acento) ---------- */
  P.baixarCsv = (nome, cabecalho, linhas) => {
    const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const texto = "﻿" + [cabecalho, ...linhas].map((l) => l.map(q).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = nome + "-" + P.hoje() + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  // Cabeçalho que ordena: seta no ativo, sinal apagado nos outros
  P.cabecalhoOrdena = (colunas, ordem) => colunas.map(([chave, rotulo, cls]) => {
    if (!chave) return `<th class="${cls || ""}">${rotulo}</th>`;
    const ativo = ordem && ordem.col === chave;
    const sort = ativo ? (ordem.asc ? "ascending" : "descending") : "none";
    const seta = ativo ? (ordem.asc ? "▲" : "▼") : "↕";
    return `<th class="ordena ${cls || ""}" data-ordena="${chave}" aria-sort="${sort}" tabindex="0">${rotulo}<span class="seta" aria-hidden="true">${seta}</span></th>`;
  }).join("");

  /* ---------- Abas ---------- */
  P.registrar = (nome, aba) => { P.abas[nome] = aba; };
  // O endereço pode ser só a aba (#roteiros) ou a aba e um item dela (#roteiros/id), como no link do e-mail
  P.irPara = async (destino) => {
    let [nome, item] = String(destino).split("/");
    if (!document.getElementById("aba-" + nome)) nome = "inicio";
    P.$$(".aba").forEach((s) => { s.hidden = s.id !== "aba-" + nome; });
    P.$$(".menu nav a").forEach((a) => { if (a.dataset.aba === nome) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    document.body.classList.remove("gaveta-aberta");
    document.body.dataset.aba = nome;
    const aba = P.abas[nome];
    const el = document.getElementById("aba-" + nome);
    const titulos = { inicio: "Visão geral", portfolio: "Portfólio", marcas: "Contatos", mensagens: "Mensagens", calendario: "Planner", instagram: "Instagram", ideias: "Ideias", campanhas: "Trabalhos", parcerias: "Parcerias", roteiros: "Roteiros", contratos: "Contratos", financeiro: "Financeiro", checklist: "Checklist do portfólio" };
    const frases = { calendario: "um dia de cada vez", instagram: "agenda de conteúdo", ideias: "anota antes que fuja", campanhas: "do briefing ao pix", roteiros: "o gancho vem primeiro", contratos: "tudo combinado no papel", financeiro: "o seu trabalho vale", marcas: "quem já chegou e quem vem aí", mensagens: "a palavra certa na hora certa", parcerias: "quem cresce comigo", portfolio: "a minha vitrine", checklist: "os últimos retoques" };
    const titulo = (aba && aba.titulo) || titulos[nome];
    P.$("#titulo-aba").innerHTML = P.esc(titulo) + (frases[nome] ? ` <i>${frases[nome]}</i>` : "");
    document.title = titulo + " | Painel";
    if (!aba) { el.innerHTML = `<div class="aviso erro">Esta parte do painel não carregou. Recarregue a página.</div>`; return; }
    try {
      if (!P.iniciadas[nome]) { P.iniciadas[nome] = true; await aba.iniciar(el); }
      else if (aba.mostrar) await aba.mostrar(el);
      if (item && aba.abrirItem) await aba.abrirItem(item);
    } catch (e) {
      console.error(e);
      P.avisar("aba-" + nome, `Algo deu errado na aba ${titulos[nome]}: ${e.message}. As outras abas continuam funcionando.`, "erro");
    }
  };

  P.comecar = async () => {
    window.addEventListener("error", (e) => P.avisar("js", "Algo deu errado nesta tela (" + (e.message || "erro") + "). O resto do painel continua funcionando.", "erro"));
    window.addEventListener("unhandledrejection", (e) => P.avisar("js", "Algo deu errado ao falar com o banco (" + ((e.reason && e.reason.message) || "erro") + ").", "erro"));
    const r = await conferenciaDeSessao;
    const mostrarSoAviso = (texto) => {
      document.documentElement.classList.remove("conferindo");
      P.$(".conteudo").innerHTML = `<div class="aviso erro">${P.esc(texto)} <a href="../login/">Ir para o login</a></div>`;
      P.$("#menu nav").hidden = true;
    };
    if (r && r.semBanco) return mostrarSoAviso("Não consegui carregar a conexão com o banco. Confira a internet e recarregue a página.");
    if (r && r.falhou) return mostrarSoAviso("Não consegui conferir o seu login agora. Confira a internet e recarregue a página.");
    const sessao = r && r.data && r.data.session;
    // Sem login: guarda o destino para voltar a ele depois de entrar
    if (!sessao) { try { sessionStorage.setItem("irPara", location.hash); } catch (e) {} location.replace("../login/"); return; }
    try { if (!location.hash && sessionStorage.getItem("irPara")) history.replaceState(null, "", sessionStorage.getItem("irPara")); sessionStorage.removeItem("irPara"); } catch (e) {}

    // Sessão ok: agora sim a página aparece
    document.documentElement.classList.remove("conferindo");
    try { localStorage.setItem("naoContarVisita", "1"); } catch (e) {}
    P.usuario = sessao.user;
    P.$("#meu-email").textContent = sessao.user.email || "";
    db.auth.onAuthStateChange((evento, s) => { if (evento === "SIGNED_OUT" || (!s && evento !== "INITIAL_SESSION")) location.replace("../login/"); });
    P.$("#sair").onclick = async () => { try { await db.auth.signOut(); } catch (e) {} location.replace("../login/"); };
    const tema = () => {
      const escuro = document.documentElement.dataset.tema === "escuro";
      P.$("#tema").innerHTML = `${P.ic(escuro ? "sol" : "lua")}<span>${escuro ? "Modo claro" : "Modo escuro"}</span>`;
      P.$('meta[name="theme-color"]').content = escuro ? "#170c0d" : "#8c1a1e";
    };
    tema();
    P.$("#tema").onclick = () => {
      if (document.documentElement.dataset.tema === "escuro") delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = "escuro";
      try { localStorage.setItem("painelTema", document.documentElement.dataset.tema || "claro"); } catch (e) {}
      tema();
    };
    P.$("#abrir-menu").onclick = () => document.body.classList.add("gaveta-aberta");
    P.$("#fundo-gaveta").onclick = () => document.body.classList.remove("gaveta-aberta");
    window.addEventListener("hashchange", () => P.irPara(location.hash.slice(1)));
    P.irPara(location.hash.slice(1) || "inicio");
  };

  return P;
})();
