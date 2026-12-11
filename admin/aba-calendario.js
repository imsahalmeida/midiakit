/* Aba CALENDÁRIO: o mês inteiro, de segunda a domingo.
   Os prazos das campanhas aparecem sozinhos (vêm da tabela campanhas). */
(function () {
  "use strict";
  const { esc, ic } = P;
  const TIPOS = [["gravar", "Gravar"], ["editar", "Editar"], ["postar", "Postar"]];
  const nomeTipo = (t) => (TIPOS.find((x) => x[0] === t) || [t, t || ""])[1];
  const nomeMes = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  const nomeDia = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  let el, itens = [], campanhas = [];
  let mes = P.hoje().slice(0, 7); // "2026-12"
  const ligados = { gravar: true, editar: true, postar: true, prazo: true };

  async function carregar() {
    const [a, b] = await Promise.all([P.ler("calendario", [["data", true]]), P.ler("campanhas")]);
    itens = a.dados;
    campanhas = b.dados;
    P.conferirCampos("calendario", itens, ["titulo", "marca", "tipo", "data", "status"]);
    desenhar();
  }

  // Tudo que cai num dia: itens do calendário + prazos das campanhas
  function doDia(iso) {
    const lista = [];
    itens.forEach((x) => { if (String(x.data).slice(0, 10) === iso && ligados[x.tipo] !== false) lista.push({ tipo: x.tipo, texto: x.titulo || "(sem título)", feito: x.status === "feito", item: x }); });
    if (ligados.prazo) campanhas.forEach((c) => {
      if (c.prazo && String(c.prazo).slice(0, 10) === iso) lista.push({ tipo: "prazo", texto: "Prazo: " + (c.campanha || "campanha"), feito: c.status === "Entregue", campanha: c });
    });
    return lista;
  }
  const botaoItem = (x, i) => x.campanha
    ? `<button type="button" class="item i-prazo ${x.feito ? "feito" : ""}" data-prazo="${esc(x.campanha.id)}" title="${esc(x.texto)}${x.campanha.cliente ? " · " + esc(x.campanha.cliente) : ""}">${esc(x.texto)}</button>`
    : `<button type="button" class="item i-${esc(x.tipo)} ${x.feito ? "feito" : ""}" data-item="${esc(x.item.id)}" title="${esc(nomeTipo(x.tipo))}: ${esc(x.texto)}${x.item.marca ? " · " + esc(x.item.marca) : ""}${x.item.exemplo ? " (exemplo)" : ""}">${esc(x.texto)}</button>`;

  function desenhar() {
    const hoje = P.hoje();
    const primeiro = mes + "-01";
    const d1 = P.isoParaData(primeiro);
    const recuo = (d1.getUTCDay() + 6) % 7; // segunda = 0
    const fimMes = new Date(Date.UTC(d1.getUTCFullYear(), d1.getUTCMonth() + 1, 0)).getUTCDate();
    const semanas = Math.ceil((recuo + fimMes) / 7);
    const inicio = P.somarDias(primeiro, -recuo);

    const nm = nomeMes.format(d1);
    el.querySelector("#cl-mes").textContent = nm.charAt(0).toUpperCase() + nm.slice(1);
    el.querySelectorAll("[data-tipo]").forEach((b) => b.setAttribute("aria-pressed", ligados[b.dataset.tipo] ? "true" : "false"));

    let html = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((s) => `<div class="sem">${s}</div>`).join("");
    for (let i = 0; i < semanas * 7; i++) {
      const iso = P.somarDias(inicio, i);
      const lista = doDia(iso);
      const fora = iso.slice(0, 7) !== mes;
      html += `<div class="dia-c ${fora ? "fora" : ""} ${iso === hoje ? "hoje" : ""}" data-dia="${iso}" title="Clique para adicionar em ${P.dataBR(iso)}">
        <span class="n">${P.isoParaData(iso).getUTCDate()}</span>
        <button type="button" class="mais-add" data-add aria-label="Adicionar em ${P.dataBR(iso)}">${ic("mais")}</button>
        ${lista.slice(0, 3).map(botaoItem).join("")}
        ${lista.length > 3 ? `<button type="button" class="ver-mais" data-ver>+${lista.length - 3} mais</button>` : ""}
        ${lista.length ? '<span class="tem-itens"></span>' : ""}
      </div>`;
    }
    el.querySelector("#cl-grade").innerHTML = html;
    desenharAtrasados(hoje);
  }

  function desenharAtrasados(hoje) {
    const atras = itens.filter((x) => x.status !== "feito" && P.dataValida(x.data) && String(x.data).slice(0, 10) < hoje)
      .sort((a, b) => String(a.data).localeCompare(String(b.data)));
    el.querySelector("#cl-atras-qtd").textContent = atras.length ? "(" + atras.length + ")" : "";
    el.querySelector("#cl-atras").innerHTML = atras.length
      ? `<ul class="atrasados">${atras.map((x) => {
          const n = P.diasEntre(String(x.data).slice(0, 10), hoje);
          return `<li data-item="${esc(x.id)}">
            <span class="pilula i-${esc(x.tipo)}">${esc(nomeTipo(x.tipo))}</span>
            <span><b>${esc(x.titulo)}</b>${x.marca ? ` <span class="nota">· ${esc(x.marca)}</span>` : ""}</span>
            <span class="ha">${P.dataBR(x.data)} · há ${P.plural(n, "dia", "dias")}</span>
            <button type="button" class="btn" data-feito>Marcar feito</button>
          </li>`;
        }).join("")}</ul>`
      : `<p class="vazio">Nada atrasado. Tudo que passar do dia sem ser feito aparece aqui.</p>`;
  }

  function formItem(x, dataInicial) {
    const sugestoes = [...new Set([...itens.map((i) => i.marca), ...campanhas.map((c) => c.cliente)].filter(Boolean))].sort();
    P.formulario({
      titulo: x ? "Editar item" : "Adicionar no calendário",
      valores: x ? { ...x, data: String(x.data).slice(0, 10) } : { data: dataInicial || P.hoje(), tipo: "gravar", status: "a fazer" },
      campos: [
        { nome: "titulo", rotulo: "O que é", obrigatorio: true, inteiro: true, dica: "Ex.: gravar unboxing" },
        { nome: "marca", rotulo: "Marca", sugestoes },
        { nome: "tipo", rotulo: "Tipo", tipo: "lista", opcoes: TIPOS },
        { nome: "data", rotulo: "Data", tipo: "data", obrigatorio: true },
        { nome: "status", rotulo: "Status", tipo: "lista", opcoes: [["a fazer", "A fazer"], ["feito", "Feito"]] }
      ],
      aoSalvar: async (dados) => {
        if (x) {
          const r = await P.atualizar("calendario", x.id, dados);
          if (r.erro) return r.erro;
          Object.assign(x, r.dados || dados);
        } else {
          const r = await P.inserir("calendario", dados);
          if (r.erro) return r.erro;
          itens.push(r.dados);
        }
        desenhar();
      },
      aoApagar: x ? async () => {
        const r = await P.apagar("calendario", x.id);
        if (r.erro) return r.erro;
        itens = itens.filter((i) => i !== x);
        desenhar();
      } : null
    });
  }

  function verDia(iso) {
    const lista = doDia(iso);
    const j = P.janela({
      titulo: nomeDia.format(P.isoParaData(iso)),
      corpo: `<div class="dia-lista">${lista.map(botaoItem).join("") || '<p class="vazio">Nada neste dia.</p>'}</div>`,
      pe: `<span style="flex:1"></span><button type="button" class="btn principal" data-add>${ic("mais")}Adicionar neste dia</button>`
    });
    j.el.querySelector(".dia-lista").addEventListener("click", (e) => { j.fechar(); clicarItem(e); });
    j.el.querySelector("[data-add]").onclick = () => { j.fechar(); formItem(null, iso); };
  }

  function clicarItem(e) {
    const bi = e.target.closest("[data-item]");
    if (bi) { formItem(itens.find((i) => String(i.id) === bi.dataset.item)); return true; }
    const bp = e.target.closest("[data-prazo]");
    if (bp) {
      const c = campanhas.find((x) => String(x.id) === bp.dataset.prazo);
      if (c && P.editarCampanha) P.editarCampanha(c, carregar);
      return true;
    }
    return false;
  }

  P.registrar("calendario", {
    titulo: "Calendário",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `
        <div class="cal-topo">
          <button type="button" class="icone" id="cl-ant" aria-label="Mês anterior">${ic("esq")}</button>
          <h2 id="cl-mes"></h2>
          <button type="button" class="icone" id="cl-prox" aria-label="Próximo mês">${ic("dir")}</button>
          <button type="button" class="btn" id="cl-hoje">Este mês</button>
          <div class="chips" role="group" aria-label="Mostrar">
            ${TIPOS.map(([v, r]) => `<button type="button" class="chip" data-tipo="${v}"><i class="c-${v}"></i>${r}</button>`).join("")}
            <button type="button" class="chip" data-tipo="prazo"><i class="c-prazo"></i>Prazos de campanha</button>
          </div>
        </div>
        <div class="mes" id="cl-grade"></div>
        <div class="bloco" style="margin-top:16px">
          <h2>Ficou pra trás <span class="nota" id="cl-atras-qtd"></span></h2>
          <div id="cl-atras"></div>
        </div>`;
      const mudarMes = (n) => {
        const d = P.isoParaData(mes + "-01");
        d.setUTCMonth(d.getUTCMonth() + n);
        mes = P.dataParaIso(d).slice(0, 7);
        desenhar();
      };
      el.querySelector("#cl-ant").onclick = () => mudarMes(-1);
      el.querySelector("#cl-prox").onclick = () => mudarMes(1);
      el.querySelector("#cl-hoje").onclick = () => { mes = P.hoje().slice(0, 7); desenhar(); };
      el.querySelectorAll("[data-tipo]").forEach((b) => { b.onclick = () => { ligados[b.dataset.tipo] = !ligados[b.dataset.tipo]; desenhar(); }; });
      el.querySelector("#cl-grade").addEventListener("click", (e) => {
        if (clicarItem(e)) return;
        const dia = e.target.closest("[data-dia]");
        if (!dia) return;
        if (e.target.closest("[data-ver]")) return verDia(dia.dataset.dia);
        if (window.matchMedia("(max-width: 520px)").matches && doDia(dia.dataset.dia).length && !e.target.closest("[data-add]")) return verDia(dia.dataset.dia);
        formItem(null, dia.dataset.dia);
      });
      el.querySelector("#cl-atras").addEventListener("click", async (e) => {
        const li = e.target.closest("[data-item]");
        if (!li) return;
        const x = itens.find((i) => String(i.id) === li.dataset.item);
        if (!x) return;
        if (e.target.closest("[data-feito]")) {
          const r = await P.atualizar("calendario", x.id, { status: "feito" });
          if (r.erro) return P.toast(r.erro, true);
          x.status = "feito";
          desenhar();
          P.toast("Marcado como feito");
        } else formItem(x);
      });
      desenhar();
      await carregar();
    },
    mostrar: carregar
  });
})();
