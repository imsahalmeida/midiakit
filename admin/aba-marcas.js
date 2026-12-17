/* Aba MARCAS: a base de contatos de empresa, em formato de planilha. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const SITUACOES = [["lead", "Lead"], ["conversando", "Conversando"], ["cliente", "Cliente"], ["parada", "Parada"]];
  const nomeSit = (s) => (SITUACOES.find((x) => x[0] === s) || [s, s || ""])[1];
  let el, marcas = [], busca = "", filtro = "", filtroPacote = "";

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

  async function carregar() {
    const r = await P.ler("marcas", [["criado_em", false]]);
    marcas = r.dados;
    P.conferirCampos("marcas", marcas, ["nome", "instagram", "email", "telefone", "situacao", "obs", "ultimo_contato", "pacote", "pacote_detalhe"]);
    desenhar();
  }

  function filtradas() {
    const b = busca.toLowerCase().replace(/^@/, "");
    return marcas.filter((m) => {
      if (filtro && m.situacao !== filtro) return false;
      if (filtroPacote && (filtroPacote === "sem" ? m.pacote : m.pacote !== filtroPacote)) return false;
      if (!b) return true;
      return [m.nome, m.instagram, m.email].some((x) => String(x || "").toLowerCase().replace(/^@/, "").includes(b));
    });
  }

  function desenhar() {
    const lista = filtradas();
    const reais = marcas.filter((m) => !m.exemplo);
    el.querySelector("#mc-faixa").innerHTML = [["", "Total"], ...SITUACOES].map(([k, rot]) =>
      `<div><small>${rot}</small><strong>${k ? reais.filter((m) => m.situacao === k).length : reais.length}</strong></div>`).join("");
    const corpo = el.querySelector("#mc-tabela");
    if (!lista.length) {
      corpo.innerHTML = `<p class="vazio">${marcas.length ? "Nenhuma marca com essa busca ou filtro." : "Nenhuma marca ainda. Clique em \"Adicionar marca\", ou espere o formulário do site trazer a primeira."}</p>`;
      return;
    }
    corpo.innerHTML = `<div class="tabela-caixa"><table class="planilha">
      <thead><tr><th>Marca</th><th>Instagram</th><th>E-mail</th><th>Telefone</th><th>Situação</th><th>Pacote</th><th>Observação</th><th>Último contato</th></tr></thead>
      <tbody>${lista.map((m) => `
        <tr data-id="${esc(m.id)}" class="${m.exemplo ? "exemplo" : ""}">
          <td><b>${esc(m.nome) || "<span class='nota'>sem nome</span>"}</b>${m.exemplo ? '<span class="tag-exemplo">exemplo</span>' : ""}${m.origem === "site" ? ' <span class="tag-exemplo" title="Veio pelo formulário do site">site</span>' : ""}</td>
          <td>${arroba(m.instagram) ? `<a href="${esc(linkInsta(m.instagram))}" target="_blank" rel="noopener" data-fora>@${esc(arroba(m.instagram))}</a>` : ""}</td>
          <td class="curto">${m.email ? `<a href="mailto:${esc(m.email)}" data-fora>${esc(m.email)}</a>` : ""}</td>
          <td><span class="links-linha">${esc(m.telefone)}${linkZap(m.telefone) ? `<a class="icone" href="${esc(linkZap(m.telefone))}" target="_blank" rel="noopener" title="Abrir no WhatsApp" data-fora>${ic("zap")}</a>` : ""}</span></td>
          <td><span class="pilula s-${esc(m.situacao)}">${esc(nomeSit(m.situacao))}</span></td>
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
        { nome: "pacote", rotulo: "Pacote", tipo: "lista", inteiro: true, opcoes: [["", "Nenhum ainda"], ...PACOTES] },
        { nome: "pacote_detalhe", rotulo: "O que inclui", tipo: "area" },
        { nome: "obs", rotulo: "Observação", tipo: "area" }
      ],
      aoSalvar: async (dados) => {
        if ((dados.pacote_detalhe || "").length > 3000) return "O texto de \"O que inclui\" ficou muito longo. O limite é de 3.000 letras.";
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
    P.baixarCsv("marcas", ["Marca", "Instagram", "E-mail", "Telefone", "Situação", "Pacote", "O que inclui", "Observação", "Último contato"],
      lista.map((m) => [m.nome, m.instagram, m.email, m.telefone, nomeSit(m.situacao), nomePacote(m.pacote), m.pacote_detalhe, m.obs, P.dataBR(m.ultimo_contato)]));
  }

  P.registrar("marcas", {
    titulo: "Marcas",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `
        <div class="faixa" id="mc-faixa"></div>
        <div class="bloco">
          <div class="bloco-topo">
            <input type="search" class="busca" id="mc-busca" placeholder="Buscar por nome, @ ou e-mail" aria-label="Buscar marca">
            <select class="campo-sel" id="mc-filtro" aria-label="Filtrar por situação"><option value="">Todas as situações</option>${SITUACOES.map(([v, r]) => `<option value="${v}">${r}</option>`).join("")}</select>
            <select class="campo-sel" id="mc-pacote" aria-label="Filtrar por pacote"><option value="">Todos os pacotes</option>${PACOTES.map(([v, r]) => `<option value="${v}">${r}</option>`).join("")}<option value="sem">Sem pacote</option></select>
            <span style="flex:1"></span>
            <button type="button" class="btn" id="mc-baixar">${ic("baixar")}Baixar CSV</button>
            <button type="button" class="btn principal" id="mc-novo">${ic("mais")}Adicionar marca</button>
          </div>
          <div id="mc-tabela"><p class="vazio">Carregando...</p></div>
        </div>`;
      el.querySelector("#mc-busca").addEventListener("input", (e) => { busca = e.target.value.trim(); desenhar(); });
      el.querySelector("#mc-filtro").addEventListener("change", (e) => { filtro = e.target.value; desenhar(); });
      el.querySelector("#mc-pacote").addEventListener("change", (e) => { filtroPacote = e.target.value; desenhar(); });
      el.querySelector("#mc-baixar").onclick = baixar;
      el.querySelector("#mc-novo").onclick = () => formMarca(null);
      el.querySelector("#mc-tabela").addEventListener("click", (e) => {
        if (e.target.closest("[data-fora]")) return;
        const tr = e.target.closest("tr[data-id]");
        if (tr) formMarca(marcas.find((m) => String(m.id) === tr.dataset.id));
      });
      await carregar();
    },
    mostrar: carregar
  });
})();
