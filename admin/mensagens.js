/* MENSAGENS: os textos para mandar às marcas, separados por momento da conversa.
   A aba guarda e edita. A janela preenche o nome e os dados da marca, de qualquer lugar do painel.
   Nada é enviado sozinho: você revisa, copia ou abre a conversa no WhatsApp.
   Os textos ficam em painel_config, em "mensagens_lista". */
(function () {
  "use strict";
  const { esc, ic } = P;
  const SITE = "https://imsahalmeida.github.io/midiakit/";
  // [chave, nome, quando usar, precisa de um trabalho?]
  const MOMENTOS = [["abordagem", "Abordagem", "O primeiro contato com a marca"], ["followup", "Follow-up", "Para voltar a falar com quem não respondeu"],
    ["cobranca", "Cobrança", "Quando o pagamento atrasou", true], ["renovacao", "Renovação", "Quando o uso em anúncios está acabando", true], ["outra", "Outros momentos", "Agradecer, pedir briefing, mandar o vídeo"]];
  // Os textos que já vêm no painel
  const PADRAO = [
    { id: "primeiro", momento: "abordagem", nome: "Primeiro contato", texto: "Oi, {marca}! Tudo bem?\n\nEu sou a Sarah Almeida, criadora de conteúdo UGC e influenciadora. Conheci a marca de vocês e pensei em algumas ideias de vídeo que combinam muito com ela.\n\nMeu portfólio e os meus pacotes estão aqui: {site}\n\nPosso te mandar uma ideia de conteúdo?" },
    { id: "retorno", momento: "followup", nome: "Retomar conversa", texto: "Oi, {marca}! Tudo bem?\n\nPassando para retomar a nossa conversa. Conseguiram dar uma olhada no que te mandei?\n\nSe fizer sentido, posso ajustar a proposta para o que vocês precisam agora. Meu portfólio está aqui: {site}" },
    { id: "cobranca", momento: "cobranca", nome: "Cobrar pagamento", texto: "Oi, {marca}! Tudo bem?\n\nPassando para lembrar do pagamento de {valor}, referente a {entrega}, que estava previsto para {vencimento}.\n\nConsegue verificar para mim, por favor? Se já foi feito, é só me mandar o comprovante. Obrigada!" },
    { id: "renovacao", momento: "renovacao", nome: "Renovar uso em anúncios", texto: "Oi, {marca}! Tudo bem?\n\nO prazo para usar em anúncios o conteúdo que fiz para vocês ({entrega}) vai até {fim}.\n\nSe quiserem continuar com os anúncios no ar, consigo renovar por mais 30 ou 60 dias. Quer que eu te mande os valores?" }
  ];
  // O que cada palavra entre chaves vira. Sem o dado, aparece entre colchetes para você completar.
  const PALAVRAS = [["marca", "nome da marca"], ["site", "link do seu portfólio"], ["valor", "valor do trabalho"], ["entrega", "o que foi entregue"], ["vencimento", "dia previsto do pagamento"], ["fim", "último dia de uso em anúncios"]];
  const dia = (t) => (P.dataValida(t) ? P.dataBR(t) : "");
  const mesmo = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  const momento = (k) => (MOMENTOS.find((x) => x[0] === k) || MOMENTOS[4])[1];
  const pedeTrabalho = (k) => !!(MOMENTOS.find((x) => x[0] === k) || [])[3];
  let lista = [];
  // Quem ainda não mexeu em nada vê os textos do painel, com as mudanças feitas antes desta aba existir
  function listaDe(dados) {
    const l = dados && dados.mensagens_lista, antigas = (dados && dados.mensagens) || {};
    if (!Array.isArray(l)) return PADRAO.map((x) => ({ ...x, texto: antigas[x.id] || x.texto }));
    return l.filter((x) => x && x.id && x.texto).map((x) => ({ id: String(x.id), momento: MOMENTOS.some((m) => m[0] === x.momento) ? x.momento : "outra", nome: x.nome || "Sem nome", texto: String(x.texto) }));
  }
  async function ler() {
    const r = await P.ler("painel_config");
    if (!r.erro) lista = listaDe(r.dados[0] && r.dados[0].dados);
    else if (!lista.length) lista = listaDe(null);
    return lista;
  }
  // Lê de novo antes de gravar, para não perder o que você mudou em outra janela
  async function gravar(mudar) {
    const a = await P.ler("painel_config");
    if (a.erro) return a.erro;
    const nova = mudar(listaDe(a.dados[0] && a.dados[0].dados)), r = await P.guardarConfig({ mensagens_lista: nova });
    if (r.erro) return r.erro;
    lista = nova;
    desenhar();
  }

  function preencher(texto, marca, c) {
    const T = P.trabalho, d = {
      marca: marca.nome, site: SITE, valor: c && P.num(c.valor) ? P.moeda(c.valor) : "", entrega: c ? T.titulo(c) || T.entregas(c) : "",
      vencimento: c ? dia(c.pagamento_previsto) : "", fim: c ? dia(c.uso_ate) : ""
    };
    return texto.replace(/\{([a-z]+)\}/g, (tudo, k) => { const p = PALAVRAS.find((x) => x[0] === k); return p ? d[k] || `[${p[1]}]` : tudo; });
  }

  // marca: { nome, telefone, instagram, email }. Sem os contatos, procura na aba Contatos pelo nome.
  // tipo: o momento da conversa. msg: um texto certo.
  async function abrir({ marca, trabalho, tipo, msg }) {
    const [, ms] = await Promise.all([ler(), marca.id ? { dados: [] } : P.ler("marcas")]);
    const m = { ...(ms.dados.find((x) => !x.exemplo && mesmo(x.nome, marca.nome)) || {}), ...marca }, L = P.contatoMarca;
    // Cobrança e renovação só fazem sentido com um trabalho
    const doMomento = (k) => lista.filter((x) => x.momento === k), momentos = MOMENTOS.filter((x) => (trabalho || !x[3]) && doMomento(x[0]).length);
    if (!momentos.length) { P.toast("Crie um texto na aba Mensagens primeiro.", true); return; }
    const primeira = lista.find((x) => x.id === msg && momentos.some((k) => k[0] === x.momento));
    let atual = primeira || doMomento((momentos.find((x) => x[0] === tipo) || momentos.find((x) => x[0] === "followup") || momentos[0])[0])[0];
    const zap = L.zap(m.telefone), insta = L.insta(m.instagram);
    const j = P.janela({
      titulo: `Mensagem para ${m.nome || "a marca"}`, larga: true, classe: "ms-janela",
      corpo: `<div class="ms-tipos" role="group" aria-label="Momento da conversa">${momentos.map(([k, r]) => `<button type="button" class="chip" data-tipo="${k}">${r}</button>`).join("")}</div>
        <div class="campos ms-campo"><div class="inteiro" data-qual hidden><label for="ms-qual">💬 Texto</label><select id="ms-qual"></select></div><div class="inteiro"><label for="ms-texto">✍️ Revise antes de mandar</label><textarea id="ms-texto" maxlength="3000"></textarea></div></div>
        <p class="ms-falta" role="status" hidden></p><button type="button" class="tb-dica" data-modelo>${ic("lapis")}Mudar este texto pronto</button>`,
      pe: `<button type="button" class="btn" data-copiar>${ic("copiar")}Copiar</button>${m.email ? '<button type="button" class="btn" data-email>E-mail</button>' : ""}${insta ? `<button type="button" class="btn" data-insta>${ic("insta")}Copiar e abrir Instagram</button>` : ""}<span style="flex:1"></span>${zap ? `<button type="button" class="btn principal" data-zap>${ic("zap")}Abrir no WhatsApp</button>` : ""}`
    });
    const $ = (s) => j.el.querySelector(s), campo = $("#ms-texto");
    const conferir = () => {
      const f = [...new Set(campo.value.match(/\[[^\]\n]+\]/g) || [])], a = $(".ms-falta");
      a.hidden = !f.length;
      a.textContent = `Falta completar: ${f.map((x) => x.slice(1, -1)).join(", ")}.`;
      return !f.length;
    };
    const pintar = () => {
      const l = doMomento(atual.momento), q = $("#ms-qual");
      j.el.querySelectorAll("[data-tipo]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tipo === atual.momento));
      $("[data-qual]").hidden = l.length < 2;
      q.innerHTML = l.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join("");
      q.value = atual.id;
      campo.value = preencher(atual.texto, m, trabalho);
      campo.dataset.puro = campo.value;
      conferir();
    };
    const trocar = (nova) => {
      if (!nova || nova.id === atual.id) return;
      if (campo.value !== campo.dataset.puro && !confirm("Trocar de mensagem? O que você mudou neste texto se perde.")) { $("#ms-qual").value = atual.id; return; }
      atual = nova; pintar();
    };
    // Não deixa sair uma mensagem com buraco
    const pronto = () => { if (!campo.value.trim()) { campo.focus(); return false; } if (conferir()) return true; P.toast("Complete o que está entre colchetes antes de mandar.", true); campo.focus(); return false; };
    campo.oninput = conferir;
    j.el.querySelectorAll("[data-tipo]").forEach((b) => { b.onclick = () => { if (b.dataset.tipo !== atual.momento) trocar(doMomento(b.dataset.tipo)[0]); }; });
    $("#ms-qual").onchange = (e) => trocar(lista.find((x) => x.id === e.target.value));
    $("[data-copiar]").onclick = () => { if (pronto()) P.copiar(campo.value.trim()); };
    const abrirLink = (url) => window.open(url, "_blank", "noopener");
    if (zap) $("[data-zap]").onclick = () => { if (pronto()) abrirLink(zap + "?text=" + encodeURIComponent(campo.value.trim())); };
    if (insta) $("[data-insta]").onclick = () => { if (pronto()) { P.copiar(campo.value.trim()); abrirLink(insta); } };
    if (m.email) $("[data-email]").onclick = () => { if (pronto()) location.href = `mailto:${encodeURIComponent(m.email).replace(/%40/g, "@")}?body=${encodeURIComponent(campo.value.trim())}`; };
    $("[data-modelo]").onclick = () => editar(atual, (nova) => { if (!nova) return; const puro = campo.value === campo.dataset.puro; atual = { ...nova, momento: momentos.some((x) => x[0] === nova.momento) ? nova.momento : atual.momento }; if (puro) pintar(); }, true);
    pintar();
  }

  /* ---------- Criar e editar um texto ---------- */
  function editar(x, depois, semApagar) {
    const original = x && PADRAO.find((p) => p.id === x.id);
    const j = P.formulario({
      titulo: x && x.id ? "Editar mensagem" : "Nova mensagem", valores: x || { momento: "abordagem" },
      campos: [{ nome: "nome", rotulo: "Nome, só para você", obrigatorio: true, dica: "Abordagem para restaurante" }, { nome: "momento", rotulo: "Momento da conversa", tipo: "lista", opcoes: MOMENTOS.map(([k, r]) => [k, r]) }, { nome: "texto", rotulo: "Texto", tipo: "area", obrigatorio: true }],
      aoSalvar: async (d) => {
        if (d.nome.length > 80) return "O nome pode ter até 80 letras.";
        if (d.texto.length > 3000) return "O texto pode ter até 3.000 letras.";
        const nova = { id: (x && x.id) || "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...d };
        const erro = await gravar((l) => (l.some((y) => y.id === nova.id) ? l.map((y) => (y.id === nova.id ? nova : y)) : [...l, nova]));
        if (erro) return erro;
        if (depois) depois(nova);
      },
      aoApagar: x && x.id && !semApagar ? () => gravar((l) => l.filter((y) => y.id !== x.id)) : null
    });
    j.el.querySelector(".janela").classList.add("larga", "ms-textos");
    const area = j.el.querySelector("#f-texto");
    area.maxLength = 3000; j.el.querySelector("#f-nome").maxLength = 80;
    area.closest("div").insertAdjacentHTML("beforeend", `<p class="nota">Clique para colocar no texto. O painel troca pelo dado certo na hora de mandar.</p><div class="ms-palavras">${PALAVRAS.map(([k, r]) => `<button type="button" class="chip" data-palavra="{${k}}">${r}</button>`).join("")}</div>${original ? `<button type="button" class="tb-dica" data-original>Voltar ao texto original</button>` : ""}`);
    area.closest("div").onclick = (e) => {
      const b = e.target.closest("[data-palavra]");
      if (b) { area.setRangeText(b.dataset.palavra, area.selectionStart, area.selectionEnd, "end"); area.focus(); }
      if (e.target.closest("[data-original]")) { area.value = original.texto; area.focus(); }
    };
  }

  /* ---------- Para quem é ---------- */
  async function escolher(msg) {
    const T = P.trabalho, comTrabalho = pedeTrabalho(msg.momento), r = await P.ler(comTrabalho ? "campanhas" : "marcas");
    if (r.erro) return P.toast(r.erro, true);
    const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const l = r.dados.filter((x) => !x.exemplo).map((x) => (comTrabalho
      ? { x, nome: T.marca(x), sub: [T.titulo(x) || T.entregas(x), P.num(x.valor) ? P.moeda(x.valor) : "", msg.momento === "renovacao" && dia(x.uso_ate) ? "uso até " + dia(x.uso_ate) : "", msg.momento === "cobranca" && dia(x.pagamento_previsto) ? "receber em " + dia(x.pagamento_previsto) : ""] }
      : { x, nome: x.nome || "Sem nome", sub: [x.instagram] })).map((o) => ({ ...o, sub: o.sub.filter(Boolean).join(" · ") })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    const j = P.janela({
      titulo: comTrabalho ? "De qual trabalho?" : "Para qual marca?", classe: "at-janela at-busca",
      corpo: `<input type="search" class="at-campo" maxlength="120" placeholder="${comTrabalho ? "Buscar marca ou entrega" : "Buscar ou escrever o nome"}" aria-label="Buscar" autocomplete="off"><div class="at-lista"></div>`
    });
    const campo = j.el.querySelector("input"), caixa = j.el.querySelector(".at-lista");
    const pintar = () => {
      const t = semAcento(campo.value.trim()), achou = l.filter((o) => semAcento(o.nome + " " + o.sub).includes(t)), nova = !comTrabalho && t && !l.some((o) => semAcento(o.nome) === t);
      caixa.innerHTML = achou.slice(0, 30).map((o) => `<button type="button" data-i="${l.indexOf(o)}"><b>${esc(o.nome)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ""}</button>`).join("") +
        (achou.length > 30 ? `<p class="nota">e mais ${achou.length - 30}. Escreva o nome para achar.</p>` : "") +
        (nova ? `<button type="button" data-nova><b>Usar "${esc(campo.value.trim())}"</b><small>Não está nos seus contatos. Serve só para esta mensagem.</small></button>` : "") ||
        `<p class="nota">${t ? "Nada encontrado." : comTrabalho ? "Nenhum trabalho ainda." : "Nenhum contato ainda. Escreva o nome da marca."}</p>`;
    };
    campo.oninput = pintar;
    campo.onkeydown = (e) => { const b = e.key === "Enter" && caixa.querySelector("button"); if (b && campo.value.trim()) { e.preventDefault(); b.click(); } };
    caixa.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const o = l[b.dataset.i], nome = campo.value.trim();
      j.fechar();
      abrir(!o ? { marca: { nome }, msg: msg.id } : comTrabalho ? { marca: { nome: o.nome }, trabalho: o.x, msg: msg.id } : { marca: o.x, msg: msg.id });
    };
    pintar();
    campo.focus();
  }

  /* ---------- A aba ---------- */
  let el = null;
  const comPalavras = (t) => esc(t).replace(/\{([a-z]+)\}/g, (tudo, k) => { const p = PALAVRAS.find((x) => x[0] === k); return p ? `<b class="ms-palavra">${p[1]}</b>` : tudo; });
  function desenhar() {
    if (!el) return;
    const faltam = PADRAO.filter((p) => !lista.some((x) => x.id === p.id));
    el.querySelector("#ms-grupos").innerHTML = MOMENTOS.map(([k, r, quando]) => {
      const l = lista.filter((x) => x.momento === k);
      return `<section class="bloco"><div class="tb-grupo"><h2>${r} <span class="nota">${quando}</span></h2><button type="button" class="icone" data-nova="${k}" aria-label="Nova mensagem de ${r}" title="Nova mensagem">${ic("mais")}</button></div>
        ${l.map((x) => `<div class="ms-linha" data-id="${esc(x.id)}"><div><b>${esc(x.nome)}</b><p>${comPalavras(x.texto)}</p></div><span class="ms-acoes"><button type="button" class="btn" data-usar>Usar</button><button type="button" class="icone" data-editar aria-label="Editar ${esc(x.nome)}" title="Editar">${ic("lapis")}</button></span></div>`).join("") || '<p class="nota ms-vazio">Nenhum texto aqui ainda.</p>'}</section>`;
    }).join("") + (faltam.length ? `<button type="button" class="tb-dica" data-recuperar>Trazer de volta ${faltam.length === 1 ? "o texto original apagado" : `os ${faltam.length} textos originais apagados`}</button>` : "");
  }
  const carregar = async () => { await ler(); desenhar(); };
  P.registrar("mensagens", {
    titulo: "Mensagens",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `<div class="ms-topo"><p class="nota">Clique em Usar, escolha a marca e o painel preenche os dados. Nada é enviado sozinho.</p><button type="button" class="btn principal" data-nova="abordagem">${ic("mais")}Nova mensagem</button></div><div id="ms-grupos"><p class="vazio">Carregando...</p></div>`;
      el.addEventListener("click", async (e) => {
        const n = e.target.closest("[data-nova]"), linha = e.target.closest("[data-id]"), x = linha && lista.find((y) => y.id === linha.dataset.id);
        if (n) return editar({ momento: n.dataset.nova });
        if (e.target.closest("[data-recuperar]")) { const erro = await gravar((l) => [...l, ...PADRAO.filter((p) => !l.some((y) => y.id === p.id))]); return P.toast(erro || "Textos de volta", !!erro); }
        if (x && e.target.closest("[data-usar]")) return escolher(x);
        if (x && e.target.closest("[data-editar]")) return editar(x);
      });
      await carregar();
    },
    mostrar: carregar,
    abrirItem: (id) => { const x = lista.find((y) => y.id === id); if (x) editar(x); }
  });

  P.mensagem = abrir;
  P.mensagens = { ler, momento };
})();
