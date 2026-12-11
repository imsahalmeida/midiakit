/* Aba MARCAS: a base de contatos de empresa, em formato de planilha. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const SITUACOES = [["lead", "Lead"], ["conversando", "Conversando"], ["cliente", "Cliente"], ["parada", "Parada"]];
  const nomeSit = (s) => (SITUACOES.find((x) => x[0] === s) || [s, s || ""])[1];
  let el, marcas = [], busca = "", filtro = "";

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
    P.conferirCampos("marcas", marcas, ["nome", "instagram", "email", "telefone", "situacao", "obs", "ultimo_contato"]);
    desenhar();
  }

  function filtradas() {
    const b = busca.toLowerCase().replace(/^@/, "");
    return marcas.filter((m) => {
      if (filtro && m.situacao !== filtro) return false;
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
      <thead><tr><th>Marca</th><th>Instagram</th><th>E-mail</th><th>Telefone</th><th>Situação</th><th>Observação</th><th>Último contato</th></tr></thead>
      <tbody>${lista.map((m) => `
        <tr data-id="${esc(m.id)}" class="${m.exemplo ? "exemplo" : ""}">
          <td><b>${esc(m.nome) || "<span class='nota'>sem nome</span>"}</b>${m.exemplo ? '<span class="tag-exemplo">exemplo</span>' : ""}${m.origem === "site" ? ' <span class="tag-exemplo" title="Veio pelo formulário do site">site</span>' : ""}</td>
          <td>${arroba(m.instagram) ? `<a href="${esc(linkInsta(m.instagram))}" target="_blank" rel="noopener" data-fora>@${esc(arroba(m.instagram))}</a>` : ""}</td>
          <td class="curto">${m.email ? `<a href="mailto:${esc(m.email)}" data-fora>${esc(m.email)}</a>` : ""}</td>
          <td><span class="links-linha">${esc(m.telefone)}${linkZap(m.telefone) ? `<a class="icone" href="${esc(linkZap(m.telefone))}" target="_blank" rel="noopener" title="Abrir no WhatsApp" data-fora>${ic("zap")}</a>` : ""}</span></td>
          <td><span class="pilula s-${esc(m.situacao)}">${esc(nomeSit(m.situacao))}</span></td>
          <td class="curto" title="${esc(m.obs)}">${esc(m.obs)}</td>
          <td>${P.dataBR(m.ultimo_contato)}</td>
        </tr>`).join("")}</tbody></table></div>`;
  }

  function formMarca(m) {
    P.formulario({
      titulo: m ? "Editar marca" : "Adicionar marca",
      valores: m || { situacao: "lead", ultimo_contato: P.hoje() },
      campos: [
        { nome: "nome", rotulo: "Marca", obrigatorio: true, inteiro: true },
        { nome: "instagram", rotulo: "Instagram", dica: "@marca" },
        { nome: "email", rotulo: "E-mail", tipo: "email" },
        { nome: "telefone", rotulo: "Telefone / WhatsApp", tipo: "tel", dica: "(11) 99999-9999" },
        { nome: "situacao", rotulo: "Situação", tipo: "lista", opcoes: SITUACOES },
        { nome: "ultimo_contato", rotulo: "Último contato", tipo: "data" },
        { nome: "obs", rotulo: "Observação", tipo: "area" }
      ],
      aoSalvar: async (dados) => {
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
  }

  function baixar() {
    const lista = filtradas();
    if (!lista.length) return P.toast("Não tem nenhuma marca para baixar.", true);
    P.baixarCsv("marcas", ["Marca", "Instagram", "E-mail", "Telefone", "Situação", "Observação", "Último contato"],
      lista.map((m) => [m.nome, m.instagram, m.email, m.telefone, nomeSit(m.situacao), m.obs, P.dataBR(m.ultimo_contato)]));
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
            <span style="flex:1"></span>
            <button type="button" class="btn" id="mc-baixar">${ic("baixar")}Baixar CSV</button>
            <button type="button" class="btn principal" id="mc-novo">${ic("mais")}Adicionar marca</button>
          </div>
          <div id="mc-tabela"><p class="vazio">Carregando...</p></div>
        </div>`;
      el.querySelector("#mc-busca").addEventListener("input", (e) => { busca = e.target.value.trim(); desenhar(); });
      el.querySelector("#mc-filtro").addEventListener("change", (e) => { filtro = e.target.value; desenhar(); });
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
