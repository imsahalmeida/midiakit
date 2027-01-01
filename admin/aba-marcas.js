/* Aba MARCAS: a base de contatos de empresa, em formato de planilha. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const SITUACOES = [["lead", "Lead"], ["conversando", "Conversando"], ["cliente", "Cliente"], ["parada", "Parada"]];
  const nomeSit = (s) => (SITUACOES.find((x) => x[0] === s) || [s, s || ""])[1];
  let el, marcas = [], busca = "", filtro = "", filtroPacote = "", filtroRetorno = "";

  /* ---------- Pacotes ----------
     Os mesmos do portfólio (index.html, "INVESTIMENTO"). Mudou lá, mude aqui também.
     O que inclui é copiado para a marca na hora da escolha: mudar o preço depois não mexe nas marcas antigas. */
  const PACOTES = [
    ["ugc-essencial", "UGC Essencial", "1 vídeo, 2 fotos\n30 dias de licenciamento para anúncios\nR$ 390"],
    ["ugc-conexao", "UGC Conexão", "2 vídeos, 3 fotos\n30 dias de licenciamento para anúncios\nR$ 590"],
    ["ugc-destaque", "UGC Destaque", "3 vídeos, 4 fotos\n60 dias de licenciamento para anúncios\nR$ 890"],
    ["ugc-impacto", "UGC Impacto", "4 vídeos, 6 fotos\n60 dias de licenciamento para anúncios\nR$ 1.250"],
    ["influ-essencial", "Influenciadora Essencial", "1 foto no feed, 1 combo de 3 stories\nR$ 320"],
    ["influ-conexao", "Influenciadora Conexão", "1 Reels, 1 combo de 3 stories\nR$ 560"],
    ["influ-destaque", "Influenciadora Destaque", "1 Reels com repost no TikTok, 2 combos de 3 stories (6 no total)\nR$ 760"],
    ["influ-impacto", "Influenciadora Impacto", "2 Reels com repost no TikTok, 2 combos de 3 stories (6 no total)\nR$ 1.160"],
    ["casal-ugc-conexao", "UGC em casal Conexão", "1 vídeo com os dois, 2 fotos do casal\n30 dias de licenciamento para anúncios\nR$ 490"],
    ["casal-ugc-impacto", "UGC em casal Impacto", "2 vídeos com os dois, 4 fotos do casal\n60 dias de licenciamento para anúncios\nR$ 890"],
    ["casal-influ-conexao", "Influenciadores em casal Conexão", "1 Reels com os dois, 1 combo de 3 stories em cada perfil\nR$ 890"],
    ["casal-influ-impacto", "Influenciadores em casal Impacto", "2 Reels com os dois, 2 combos de 3 stories (6 no total) em cada perfil\nR$ 1.490"],
    ["personalizado", "Personalizado", ""]
  ];
  const nomePacote = (id) => id ? (PACOTES.find((x) => x[0] === id) || [id, id])[1] : "";
  P.nomePacote = nomePacote;
  // As mesmas quantidades em números, para preencher um trabalho: vídeos, fotos, combos de stories e valor
  const NUMEROS = {
    "ugc-essencial": [1, 2, 0, 390], "ugc-conexao": [2, 3, 0, 590], "ugc-destaque": [3, 4, 0, 890], "ugc-impacto": [4, 6, 0, 1250],
    "influ-essencial": [0, 1, 1, 320], "influ-conexao": [1, 0, 1, 560], "influ-destaque": [1, 0, 2, 760], "influ-impacto": [2, 0, 2, 1160],
    "casal-ugc-conexao": [1, 2, 0, 490], "casal-ugc-impacto": [2, 4, 0, 890], "casal-influ-conexao": [1, 0, 1, 890], "casal-influ-impacto": [2, 0, 2, 1490]
  };
  P.pacotes = PACOTES.filter((x) => NUMEROS[x[0]]).map(([id, nome, texto]) => {
    const [videos, fotos, stories, valor] = NUMEROS[id], ugc = id.includes("ugc");
    return { id, nome, videos, fotos, stories, valor, categoria: ugc ? "UGC" : "Influ",
      curto: nome.replace(/^(UGC|Influenciadora|Influenciadores) /, "").replace("em casal", "Casal"),
      // UGC: só o licenciamento, porque as quantidades têm campo próprio. Influ: a linha do que inclui.
      detalhe: texto.split("\n")[ugc ? 1 : 0] };
  });

  // O que a marca montou na página de orçamento, tirado da observação que o site grava
  function pedidoDoSite(obs) {
    const m = String(obs || "").replace(/\r/g, "").match(/(?:^|\n)PEDIDO(?: FORA DA TABELA)?:\n([\s\S]*?)(?=\n\n(?:Sobre o produto: |Veio pela página de orçamento)|$)/);
    if (!m || !m[1].trim()) return null;
    const texto = m[1].trim().slice(0, 3000);
    // Escolheu só um pacote pronto, sem mais nada: sugere o próprio pacote
    const itens = texto.split("\n").filter((l) => l.startsWith("• "));
    const um = itens.length === 1 && (itens[0].match(/^• 1× Pacote (UGC) (\S+) \(/) || itens[0].match(/^• 1× Pacote()? (\S+) no meu perfil/));
    const pronto = um && PACOTES.find((x) => x[1] === (um[1] ? "UGC " : "Influenciadora ") + um[2]);
    return pronto ? { id: pronto[0], texto: pronto[2] } : { id: "personalizado", texto };
  }

  // Liga o campo Pacote ao que ele inclui, dentro da janela da marca
  function ligarPacote(janela, m) {
    const lista = janela.querySelector("#f-pacote"), inclui = janela.querySelector("#f-pacote_detalhe");
    const pedido = pedidoDoSite(m && m.obs);
    const textoDe = (id) => id === "personalizado" ? (pedido && pedido.id === id ? pedido.texto : "") : (PACOTES.find((x) => x[0] === id) || [])[2] || "";
    let antes = textoDe(lista.value);
    const trocar = () => {
      // O que você escreveu à mão não é trocado
      if (!inclui.value.trim() || inclui.value.trim() === antes) inclui.value = textoDe(lista.value);
      antes = textoDe(lista.value);
      inclui.closest("div").hidden = !lista.value && !inclui.value.trim();
    };
    lista.onchange = trocar;
    trocar();
    if (!pedido || lista.value) return;
    lista.closest("div").insertAdjacentHTML("afterend", `<p class="nota inteiro">Esta marca montou um pedido no site${pedido.id === "personalizado" ? "" : `: ${esc(nomePacote(pedido.id))}`}. <button type="button" class="btn" data-usar>Usar o pedido do site</button></p>`);
    const usar = janela.querySelector("[data-usar]");
    usar.onclick = () => { lista.value = pedido.id; trocar(); usar.closest("p").remove(); lista.focus(); };
  }

  const soDigitos = (t) => String(t || "").replace(/\D/g, "");
  const linkZap = (tel) => {
    let d = soDigitos(tel);
    if (!d) return "";
    if (d.length <= 11) d = "55" + d.replace(/^0+/, "");
    return "https://wa.me/" + d;
  };
  const arroba = (ig) => String(ig || "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "");
  const linkInsta = (ig) => arroba(ig) ? "https://www.instagram.com/" + encodeURIComponent(arroba(ig)) + "/" : "";

  P.contatoMarca = { zap: linkZap, insta: linkInsta };

  /* ---------- Lembrete de retorno ----------
     Cada marca pode ter um dia para você voltar a falar com ela. Chegou o dia, ela aparece na Visão geral. */
  const DIAS = [3, 5, 7, 15];
  const diaCurto = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const porExtenso = (d) => diaCurto.format(P.isoParaData(d)).replace(/\./g, "").replace(/ de /g, " ");
  const retomarEm = (m) => (P.dataValida(m.retomar_em) ? String(m.retomar_em).slice(0, 10) : "");
  // Caiu no fim de semana, passa para segunda
  const daquiA = (n) => { const d = P.somarDias(P.hoje(), n), s = P.isoParaData(d).getUTCDay(); return s === 6 ? P.somarDias(d, 2) : s === 0 ? P.somarDias(d, 1) : d; };
  const devidas = (l) => l.filter((m) => !m.exemplo && retomarEm(m) && retomarEm(m) <= P.hoje()).sort((a, b) => retomarEm(a).localeCompare(retomarEm(b)));
  const quandoRetomar = (m) => {
    const d = retomarEm(m), n = d ? P.diasEntre(P.hoje(), d) : 0;
    return !d ? "" : n < 0 ? `era ${P.dataCurta(d)}` : n === 0 ? "hoje" : n === 1 ? "amanhã" : porExtenso(d);
  };
  const botoesContato = (m) => [
    `<button type="button" class="icone" data-mensagem title="Mensagem pronta" aria-label="Mensagem pronta para ${esc(m.nome)}">${ic("mensagem")}</button>`,
    linkZap(m.telefone) && `<a class="icone" href="${esc(linkZap(m.telefone))}" target="_blank" rel="noopener" title="Abrir no WhatsApp" aria-label="WhatsApp de ${esc(m.nome)}" data-fora>${ic("zap")}</a>`,
    linkInsta(m.instagram) && `<a class="icone" href="${esc(linkInsta(m.instagram))}" target="_blank" rel="noopener" title="Abrir no Instagram" aria-label="Instagram de ${esc(m.nome)}" data-fora>${ic("insta")}</a>`
  ].filter(Boolean).join("");

  // A janela "Retomar": registra que você falou e já deixa o próximo lembrete marcado
  function janelaRetomar(m, depois) {
    const vencido = !!retomarEm(m) && retomarEm(m) <= P.hoje();
    const j = P.janela({
      titulo: m.nome || "Marca", classe: "ret-janela",
      corpo: `<button type="button" class="btn ret-escrever" data-escrever>${ic("mensagem")}Escrever mensagem</button><label class="marcar"><input type="checkbox" data-falei ${vencido ? "checked" : ""}>Falei com a marca hoje</label>
        <p class="ret-pergunta">Quando você quer voltar a falar?</p>
        <div class="ret-dias">${DIAS.map((n) => `<button type="button" data-dia="${daquiA(n)}"><b>${n} dias</b><small>${porExtenso(daquiA(n))}</small></button>`).join("")}</div>
        <div class="campos"><div><label for="ret-data">📅 Ou escolha o dia</label><input type="date" id="ret-data" min="${P.hoje()}" value="${vencido ? "" : retomarEm(m)}"></div>
          <div><label for="ret-obs">💬 Sobre o quê</label><input id="ret-obs" maxlength="200" value="${esc(m.retomar_obs)}" placeholder="Ex.: perguntar se viram a proposta"></div></div>
        <p class="erro-form" hidden></p>`,
      pe: `${m.situacao === "lead" || m.situacao === "conversando" ? '<button type="button" class="btn" data-parar title="A marca vai para a situação Parada e o lembrete some">Não insistir mais</button>' : ""}<button type="button" class="btn" data-sem>Sem lembrete</button><span style="flex:1"></span><button type="button" class="btn principal" data-salvar>Salvar</button>`
    });
    const q = (s) => j.el.querySelector(s), data = q("#ret-data");
    const marcarDia = () => j.el.querySelectorAll("[data-dia]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.dia === data.value));
    const erro = (t) => { q(".erro-form").textContent = t; q(".erro-form").hidden = !t; };
    const salvar = async (mud, texto) => {
      if (q("[data-falei]").checked && mud.situacao !== "parada") mud.ultimo_contato = P.hoje();
      const botoes = j.el.querySelectorAll(".janela-pe button");
      botoes.forEach((b) => { b.disabled = true; });
      const r = await P.atualizar("marcas", m.id, mud);
      botoes.forEach((b) => { b.disabled = false; });
      if (r.erro) return erro(r.erro);
      Object.assign(m, r.dados || mud);
      j.fechar();
      depois();
      P.toast(texto);
    };
    j.el.querySelectorAll("[data-dia]").forEach((b) => { b.onclick = () => { data.value = b.dataset.dia; erro(""); marcarDia(); }; });
    data.oninput = marcarDia;
    marcarDia();
    q("[data-escrever]").onclick = () => P.mensagem({ marca: m, tipo: "followup" });
    q("[data-salvar]").onclick = () => {
      if (!data.value) return erro("Escolha o dia, ou clique em \"Sem lembrete\".");
      if (data.value < P.hoje()) return erro("Escolha um dia de hoje em diante.");
      salvar({ retomar_em: data.value, retomar_obs: q("#ret-obs").value.trim() || null }, `Combinado, te lembro ${data.value === P.hoje() ? "hoje" : porExtenso(data.value)}`);
    };
    q("[data-sem]").onclick = () => salvar({ retomar_em: null, retomar_obs: null }, "Lembrete retirado");
    if (q("[data-parar]")) q("[data-parar]").onclick = () => salvar({ retomar_em: null, retomar_obs: null, situacao: "parada" }, "Tudo bem, a marca foi para Parada");
  }
  P.retomar = { DIAS, daquiA, devidas, retomarEm, botoesContato, abrir: janelaRetomar };

  async function carregar() {
    const r = await P.ler("marcas", [["criado_em", false]]);
    marcas = r.dados;
    P.conferirCampos("marcas", marcas, ["nome", "instagram", "email", "telefone", "situacao", "obs", "ultimo_contato", "pacote", "pacote_detalhe"]);
    if (marcas.length && !("retomar_em" in marcas[0])) P.avisar("marcas-retorno", "Falta o lembrete de retorno no banco. Rode o arquivo marcas-retorno.sql no Supabase. O resto funciona normal.");
    else P.limparAviso("marcas-retorno");
    desenhar();
  }

  function filtradas() {
    const b = busca.toLowerCase().replace(/^@/, "");
    const l = marcas.filter((m) => {
      if (filtro && m.situacao !== filtro) return false;
      if (filtroPacote && (filtroPacote === "sem" ? m.pacote : m.pacote !== filtroPacote)) return false;
      if (filtroRetorno === "agora" ? !devidas([m]).length : filtroRetorno === "com" ? !retomarEm(m) : filtroRetorno === "sem" && retomarEm(m)) return false;
      if (!b) return true;
      return [m.nome, m.instagram, m.email].some((x) => String(x || "").toLowerCase().replace(/^@/, "").includes(b));
    });
    // Olhando os lembretes, o mais antigo vem primeiro
    return filtroRetorno === "agora" || filtroRetorno === "com" ? l.sort((a, b) => retomarEm(a).localeCompare(retomarEm(b))) : l;
  }

  function desenhar() {
    const lista = filtradas();
    const reais = marcas.filter((m) => !m.exemplo);
    el.querySelector("#mc-faixa").innerHTML = [["", "Total"], ...SITUACOES].map(([k, rot]) =>
      `<div><small>${rot}</small><strong>${k ? reais.filter((m) => m.situacao === k).length : reais.length}</strong></div>`).join("");
    const agora = devidas(marcas).length;
    el.querySelector("#mc-retorno").innerHTML = [["", "Todos os retornos"], ["agora", `Para retomar agora (${agora})`], ["com", "Com lembrete"], ["sem", "Sem lembrete"]].map(([v, r]) => `<option value="${v}" ${filtroRetorno === v ? "selected" : ""}>${r}</option>`).join("");
    const corpo = el.querySelector("#mc-tabela");
    if (!lista.length) {
      corpo.innerHTML = `<p class="vazio">${filtroRetorno === "agora" && !agora ? "Ninguém para retomar agora. Tudo em dia!" : marcas.length ? "Nenhuma marca com essa busca ou filtro." : "Nenhuma marca ainda. Clique em \"Adicionar marca\", ou espere o formulário do site trazer a primeira."}</p>`;
      return;
    }
    corpo.innerHTML = `<div class="tabela-caixa"><table class="planilha">
      <thead><tr><th>Marca</th><th>Instagram</th><th>E-mail</th><th>Telefone</th><th>Situação</th><th>Retomar</th><th>Pacote</th><th>Observação</th><th>Último contato</th></tr></thead>
      <tbody>${lista.map((m) => `
        <tr data-id="${esc(m.id)}" class="${m.exemplo ? "exemplo" : ""}">
          <td><b>${esc(m.nome) || "<span class='nota'>sem nome</span>"}</b>${m.exemplo ? '<span class="tag-exemplo">exemplo</span>' : ""}${m.origem === "site" ? ' <span class="tag-exemplo" title="Veio pelo formulário do site">site</span>' : ""}</td>
          <td>${arroba(m.instagram) ? `<a href="${esc(linkInsta(m.instagram))}" target="_blank" rel="noopener" data-fora>@${esc(arroba(m.instagram))}</a>` : ""}</td>
          <td class="curto">${m.email ? `<a href="mailto:${esc(m.email)}" data-fora>${esc(m.email)}</a>` : ""}</td>
          <td><span class="links-linha">${esc(m.telefone)}${linkZap(m.telefone) ? `<a class="icone" href="${esc(linkZap(m.telefone))}" target="_blank" rel="noopener" title="Abrir no WhatsApp" data-fora>${ic("zap")}</a>` : ""}<button type="button" class="icone" data-mensagem title="Mensagem pronta" aria-label="Mensagem pronta para ${esc(m.nome)}">${ic("mensagem")}</button></span></td>
          <td><span class="pilula s-${esc(m.situacao)}">${esc(nomeSit(m.situacao))}</span></td>
          <td><button type="button" class="ret-chip ${!retomarEm(m) ? "vazio" : devidas([m]).length ? "agora" : ""}" data-retomar title="${esc(m.retomar_obs || "Marcar quando voltar a falar")}">${quandoRetomar(m) || "+ lembrete"}</button></td>
          <td title="${esc(m.pacote_detalhe)}">${esc(nomePacote(m.pacote)) || (pedidoDoSite(m.obs) ? '<span class="nota">pedido do site</span>' : "")}</td>
          <td class="curto" title="${esc(m.obs)}">${esc(m.obs)}</td>
          <td>${P.dataBR(m.ultimo_contato)}</td>
        </tr>`).join("")}</tbody></table></div>`;
  }

  function formMarca(m) {
    const j = P.formulario({
      titulo: m ? "Editar marca" : "Adicionar marca",
      valores: m || { situacao: "lead", ultimo_contato: P.hoje() },
      campos: [
        { nome: "nome", rotulo: "Marca", obrigatorio: true, inteiro: true },
        { nome: "instagram", rotulo: "Instagram", dica: "@marca" },
        { nome: "email", rotulo: "E-mail", tipo: "email" },
        { nome: "telefone", rotulo: "Telefone / WhatsApp", tipo: "tel", dica: "(11) 99999-9999" },
        { nome: "situacao", rotulo: "Situação", tipo: "lista", opcoes: SITUACOES },
        { nome: "ultimo_contato", rotulo: "Último contato", tipo: "data" },
        { nome: "retomar_em", rotulo: "Retomar em", tipo: "data" },
        { nome: "retomar_obs", rotulo: "Sobre o quê retomar", dica: "Ex.: perguntar se viram a proposta" },
        { nome: "pacote", rotulo: "Pacote", tipo: "lista", inteiro: true, opcoes: [["", "Nenhum ainda"], ...PACOTES] },
        { nome: "pacote_detalhe", rotulo: "O que inclui", tipo: "area" },
        { nome: "obs", rotulo: "Observação", tipo: "area" }
      ],
      aoSalvar: async (dados) => {
        if ((dados.pacote_detalhe || "").length > 3000) return "O texto de \"O que inclui\" ficou muito longo. O limite é de 3.000 letras.";
        if ((dados.retomar_obs || "").length > 200) return "O assunto do retorno pode ter até 200 letras.";
        if (dados.retomar_em && dados.retomar_em < P.hoje() && dados.retomar_em !== (m ? retomarEm(m) : "")) return "O dia de retomar precisa ser de hoje em diante.";
        if (!dados.retomar_em) dados.retomar_obs = null;
        if (dados.instagram) dados.instagram = "@" + arroba(dados.instagram);
        if (m) {
          const r = await P.atualizar("marcas", m.id, dados);
          if (r.erro) return r.erro;
          Object.assign(m, r.dados || dados);
        } else {
          const r = await P.inserir("marcas", dados);
          if (r.erro) return r.erro;
          marcas.unshift(r.dados);
        }
        desenhar();
      },
      aoApagar: m ? async () => {
        const r = await P.apagar("marcas", m.id);
        if (r.erro) return r.erro;
        marcas = marcas.filter((x) => x !== m);
        desenhar();
      } : null
    });
    ligarPacote(j.el, m);
  }

  function baixar() {
    const lista = filtradas();
    if (!lista.length) return P.toast("Não tem nenhuma marca para baixar.", true);
    P.baixarCsv("marcas", ["Marca", "Instagram", "E-mail", "Telefone", "Situação", "Pacote", "O que inclui", "Observação", "Último contato", "Retomar em", "Sobre o quê"],
      lista.map((m) => [m.nome, m.instagram, m.email, m.telefone, nomeSit(m.situacao), nomePacote(m.pacote), m.pacote_detalhe, m.obs, P.dataBR(m.ultimo_contato), P.dataBR(m.retomar_em), m.retomar_obs]));
  }

  P.registrar("marcas", {
    titulo: "Contatos",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `
        <div class="faixa" id="mc-faixa"></div>
        <div class="bloco">
          <div class="bloco-topo">
            <input type="search" class="busca" id="mc-busca" placeholder="Buscar por nome, @ ou e-mail" aria-label="Buscar marca">
            <select class="campo-sel" id="mc-filtro" aria-label="Filtrar por situação"><option value="">Todas as situações</option>${SITUACOES.map(([v, r]) => `<option value="${v}">${r}</option>`).join("")}</select>
            <select class="campo-sel" id="mc-pacote" aria-label="Filtrar por pacote"><option value="">Todos os pacotes</option>${PACOTES.map(([v, r]) => `<option value="${v}">${r}</option>`).join("")}<option value="sem">Sem pacote</option></select>
            <select class="campo-sel" id="mc-retorno" aria-label="Filtrar por retorno"></select>
            <span style="flex:1"></span>
            <button type="button" class="btn" id="mc-baixar">${ic("baixar")}Baixar CSV</button>
            <button type="button" class="btn principal" id="mc-novo">${ic("mais")}Adicionar marca</button>
          </div>
          <div id="mc-tabela"><p class="vazio">Carregando...</p></div>
        </div>`;
      el.querySelector("#mc-busca").addEventListener("input", (e) => { busca = e.target.value.trim(); desenhar(); });
      el.querySelector("#mc-filtro").addEventListener("change", (e) => { filtro = e.target.value; desenhar(); });
      el.querySelector("#mc-pacote").addEventListener("change", (e) => { filtroPacote = e.target.value; desenhar(); });
      el.querySelector("#mc-retorno").addEventListener("change", (e) => { filtroRetorno = e.target.value; desenhar(); });
      el.querySelector("#mc-baixar").onclick = baixar;
      el.querySelector("#mc-novo").onclick = () => formMarca(null);
      el.querySelector("#mc-tabela").addEventListener("click", (e) => {
        if (e.target.closest("[data-fora]")) return;
        const tr = e.target.closest("tr[data-id]");
        const m = tr && marcas.find((x) => String(x.id) === tr.dataset.id);
        if (m && e.target.closest("[data-mensagem]")) return P.mensagem({ marca: m, tipo: m.ultimo_contato || m.situacao !== "lead" ? "followup" : "abordagem" });
        if (m && e.target.closest("[data-retomar]")) return janelaRetomar(m, desenhar);
        if (m) formMarca(m);
      });
      await carregar();
    },
    mostrar: carregar,
    // #marcas/retomar mostra só quem está na hora; #marcas/id abre a marca
    abrirItem: (item) => {
      if (item === "nova") return formMarca(null);
      if (item === "retomar") { filtroRetorno = "agora"; filtro = filtroPacote = busca = ""; ["#mc-busca", "#mc-filtro", "#mc-pacote"].forEach((s) => { el.querySelector(s).value = ""; }); return desenhar(); }
      const m = marcas.find((x) => String(x.id) === item);
      if (m) formMarca(m);
    }
  });
})();
