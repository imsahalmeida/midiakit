/* Aba CAMPANHAS: os trabalhos com marcas, com valores, prazos e pagamento. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const FUNIL = ["Briefing", "Roteiro", "Aprovação Roteiro", "Gravação", "Edição", "Aprovado", "Entregue"];
  const TIPOS = ["Conteúdo", "Publicidade"];
  let el, campanhas = [], filtro = "todas", busca = "", ordem = null; // ordem = { col, asc }

  async function carregar() {
    const r = await P.ler("campanhas", [["criado_em", false]]);
    campanhas = r.dados;
    P.conferirCampos("campanhas", campanhas, ["campanha", "cliente", "tipo", "status", "qtd", "valor", "prazo", "pagamento", "ativa", "favorita"]);
    desenhar();
  }

  // Aviso de prazo: atrasado (vermelho) ou vence em até 3 dias (amarelo). Entregue não recebe aviso.
  function avisoPrazo(c) {
    if (!P.dataValida(c.prazo) || c.status === "Entregue") return "";
    const n = P.diasEntre(P.hoje(), String(c.prazo).slice(0, 10));
    if (n < 0) return `<span class="alerta vermelho">atrasado ${P.plural(-n, "dia", "dias")}</span>`;
    if (n === 0) return `<span class="alerta amarelo">vence hoje</span>`;
    if (n <= 3) return `<span class="alerta amarelo">vence em ${P.plural(n, "dia", "dias")}</span>`;
    return "";
  }

  // Como cada coluna é comparada na ordenação
  const valorDe = {
    favorita: (c) => (c.favorita ? 1 : 0),
    campanha: (c) => String(c.campanha || "").toLowerCase(),
    cliente: (c) => String(c.cliente || "").toLowerCase(),
    tipo: (c) => String(c.tipo || "").toLowerCase(),
    status: (c) => { const i = FUNIL.indexOf(c.status); return i < 0 ? 99 : i; },
    qtd: (c) => P.num(c.qtd),
    valor: (c) => P.num(c.valor),
    prazo: (c) => (P.dataValida(c.prazo) ? String(c.prazo).slice(0, 10) : "9999-99-99"),
    pagamento: (c) => (c.pagamento === "pago" ? 1 : 0)
  };

  function lista() {
    const b = busca.toLowerCase();
    let l = campanhas.filter((c) => {
      if (filtro === "ativas" && c.ativa === false) return false;
      if (filtro === "finalizadas" && c.ativa !== false) return false;
      if (b && ![c.campanha, c.cliente].some((x) => String(x || "").toLowerCase().includes(b))) return false;
      return true;
    });
    if (ordem && valorDe[ordem.col]) {
      const f = valorDe[ordem.col];
      l = l.slice().sort((x, y) => {
        const a = f(x), z = f(y);
        const r = typeof a === "number" ? a - z : a.localeCompare(z, "pt-BR");
        return ordem.asc ? r : -r;
      });
    }
    return l;
  }

  function desenhar() {
    const reais = campanhas.filter((c) => !c.exemplo);
    const total = reais.reduce((s, c) => s + P.num(c.valor), 0);
    const videos = reais.reduce((s, c) => s + P.num(c.qtd), 0);
    const ticket = videos > 0 ? total / videos : 0;
    const aReceber = reais.filter((c) => c.pagamento !== "pago").reduce((s, c) => s + P.num(c.valor), 0);
    const recebido = reais.filter((c) => c.pagamento === "pago").reduce((s, c) => s + P.num(c.valor), 0);
    el.querySelector("#cp-faixa").innerHTML = `
      <div><small>Campanhas</small><strong>${reais.length}</strong></div>
      <div><small>Ativas</small><strong>${reais.filter((c) => c.ativa !== false).length}</strong></div>
      <div><small>Valor total</small><strong>${P.moeda(total)}</strong><em>ticket médio por vídeo: ${P.moeda(ticket)}</em></div>
      <div><small>A receber</small><strong>${P.moeda(aReceber)}</strong><em>já recebido: ${P.moeda(recebido)}</em></div>`;
    el.querySelectorAll("[data-filtro]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.filtro === filtro ? "true" : "false"));

    const l = lista();
    const corpo = el.querySelector("#cp-tabela");
    const cab = P.cabecalhoOrdena([
      ["favorita", `<span class="sr-only">Favorita</span>${ic("estrela")}`], ["campanha", "Campanha"], ["cliente", "Cliente"], ["tipo", "Tipo"],
      ["status", "Status"], ["qtd", "Qtd", "num"], ["valor", "Valor", "num"], ["prazo", "Prazo"], ["pagamento", "Pagamento"]
    ], ordem);
    corpo.innerHTML = `<div class="tabela-caixa"><table class="planilha">
      <thead><tr>${cab}</tr></thead>
      <tbody>${l.length ? l.map((c) => {
        const f = FUNIL.indexOf(c.status);
        return `<tr data-id="${esc(c.id)}" class="${c.favorita ? "favorita" : ""} ${c.exemplo ? "exemplo" : ""}">
          <td style="width:34px"><button type="button" class="estrela ${c.favorita ? "ligada" : ""}" data-estrela aria-label="${c.favorita ? "Tirar destaque" : "Destacar"}" aria-pressed="${!!c.favorita}">${ic("estrela")}</button></td>
          <td><b>${esc(c.campanha) || "<span class='nota'>sem nome</span>"}</b>${c.exemplo ? '<span class="tag-exemplo">exemplo</span>' : ""}${c.ativa === false ? ' <span class="nota">· finalizada</span>' : ""}</td>
          <td>${esc(c.cliente)}</td>
          <td>${c.tipo ? `<span class="pilula ${c.tipo === "Publicidade" ? "t-publicidade" : "t-conteudo"}">${esc(c.tipo)}</span>` : ""}</td>
          <td>${c.status ? `<span class="pilula f-${f < 0 ? 0 : f}">${esc(c.status)}</span>` : ""}</td>
          <td class="num">${P.num(c.qtd)}</td>
          <td class="num">${P.moeda(c.valor)}</td>
          <td style="white-space:nowrap">${P.dataBR(c.prazo)}${avisoPrazo(c)}</td>
          <td><span class="pilula ${c.pagamento === "pago" ? "pago" : "pendente"}">${c.pagamento === "pago" ? "Pago" : "Pendente"}</span></td>
        </tr>`;
      }).join("") : `<tr><td colspan="9"><p class="vazio">${campanhas.length ? "Nenhuma campanha com esse filtro ou busca." : "Nenhuma campanha ainda. Clique em \"Adicionar campanha\"."}</p></td></tr>`}</tbody></table></div>`;
  }

  function formCampanha(c, depois) {
    P.formulario({
      titulo: c ? "Editar campanha" : "Adicionar campanha",
      valores: c ? { ...c, prazo: P.dataValida(c.prazo) ? String(c.prazo).slice(0, 10) : "" } : { tipo: "Conteúdo", status: "Briefing", pagamento: "pendente", qtd: 0, valor: 0, ativa: true },
      campos: [
        { nome: "campanha", rotulo: "Campanha", obrigatorio: true, inteiro: true },
        { nome: "cliente", rotulo: "Cliente", sugestoes: [...new Set(campanhas.map((x) => x.cliente).filter(Boolean))].sort() },
        { nome: "tipo", rotulo: "Tipo", tipo: "lista", opcoes: TIPOS.map((t) => [t, t]) },
        { nome: "status", rotulo: "Status", tipo: "lista", opcoes: FUNIL.map((t) => [t, t]) },
        { nome: "prazo", rotulo: "Prazo", tipo: "data" },
        { nome: "qtd", rotulo: "Quantidade de vídeos", tipo: "numero" },
        { nome: "valor", rotulo: "Valor total (R$)", tipo: "dinheiro" },
        { nome: "pagamento", rotulo: "Pagamento", tipo: "lista", opcoes: [["pendente", "Pendente"], ["pago", "Pago"]] },
        { nome: "ativa", rotulo: "Campanha ativa", tipo: "marcar" },
        { nome: "favorita", rotulo: "Destacar com estrela", tipo: "marcar" }
      ],
      aoSalvar: async (dados) => {
        if (c) {
          const r = await P.atualizar("campanhas", c.id, dados);
          if (r.erro) return r.erro;
          Object.assign(c, r.dados || dados);
        } else {
          const r = await P.inserir("campanhas", dados);
          if (r.erro) return r.erro;
          campanhas.unshift(r.dados);
        }
        if (el) desenhar();
        if (depois) depois();
      },
      aoApagar: c ? async () => {
        const r = await P.apagar("campanhas", c.id);
        if (r.erro) return r.erro;
        campanhas = campanhas.filter((x) => String(x.id) !== String(c.id));
        if (el) desenhar();
        if (depois) depois();
      } : null
    });
  }
  // O calendário usa isto para abrir uma campanha pelo prazo
  P.editarCampanha = (c, depois) => {
    const daqui = campanhas.find((x) => String(x.id) === String(c.id));
    formCampanha(daqui || c, depois);
  };

  function baixar() {
    const l = lista();
    if (!l.length) return P.toast("Não tem nenhuma campanha para baixar.", true);
    P.baixarCsv("campanhas", ["Favorita", "Campanha", "Cliente", "Tipo", "Status", "Qtd", "Valor", "Prazo", "Pagamento", "Ativa"],
      l.map((c) => [c.favorita ? "sim" : "", c.campanha, c.cliente, c.tipo, c.status, P.num(c.qtd), P.num(c.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 }),
        P.dataBR(c.prazo), c.pagamento === "pago" ? "Pago" : "Pendente", c.ativa === false ? "não" : "sim"]));
  }

  function ordenarPor(col) {
    ordem = ordem && ordem.col === col ? { col, asc: !ordem.asc } : { col, asc: true };
    desenhar();
  }

  P.registrar("campanhas", {
    titulo: "Campanhas",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `
        <div class="faixa" id="cp-faixa"></div>
        <div class="bloco">
          <div class="bloco-topo">
            <div class="segmento" role="group" aria-label="Filtrar campanhas">
              <button type="button" data-filtro="todas">Todas</button><button type="button" data-filtro="ativas">Ativas</button><button type="button" data-filtro="finalizadas">Finalizadas</button>
            </div>
            <input type="search" class="busca" id="cp-busca" placeholder="Buscar campanha ou cliente" aria-label="Buscar campanha">
            <span style="flex:1"></span>
            <button type="button" class="btn" id="cp-baixar">${ic("baixar")}Baixar CSV</button>
            <button type="button" class="btn principal" id="cp-novo">${ic("mais")}Adicionar campanha</button>
          </div>
          <div id="cp-tabela"><p class="vazio">Carregando...</p></div>
        </div>`;
      el.querySelectorAll("[data-filtro]").forEach((b) => { b.onclick = () => { filtro = b.dataset.filtro; desenhar(); }; });
      el.querySelector("#cp-busca").addEventListener("input", (e) => { busca = e.target.value.trim(); desenhar(); });
      el.querySelector("#cp-baixar").onclick = baixar;
      el.querySelector("#cp-novo").onclick = () => formCampanha(null);
      const tabela = el.querySelector("#cp-tabela");
      tabela.addEventListener("click", async (e) => {
        const th = e.target.closest("[data-ordena]");
        if (th) return ordenarPor(th.dataset.ordena);
        const tr = e.target.closest("tr[data-id]");
        if (!tr) return;
        const c = campanhas.find((x) => String(x.id) === tr.dataset.id);
        if (!c) return;
        if (e.target.closest("[data-estrela]")) {
          const r = await P.atualizar("campanhas", c.id, { favorita: !c.favorita });
          if (r.erro) return P.toast(r.erro, true);
          c.favorita = !c.favorita;
          desenhar();
          return;
        }
        formCampanha(c);
      });
      tabela.addEventListener("keydown", (e) => {
        const th = e.target.closest("[data-ordena]");
        if (th && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); ordenarPor(th.dataset.ordena); }
      });
      desenhar();
      await carregar();
    },
    mostrar: carregar
  });
})();
