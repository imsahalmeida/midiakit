/* Aba CONTRATOS: preenche o seu modelo com os dados de cada trabalho.
   Os modelos, os seus dados e os contratos ficam só no banco (contratos.sql). */
(function () {
  "use strict";
  const { esc, ic } = P;
  const MODELOS = [["ugc", "UGC"], ["influ", "Influ"]];
  const STATUS = [["rascunho", "Rascunho"], ["enviado", "Enviado"], ["assinado", "Assinado"]];
  const PAGAMENTOS = [["parcelas", "Metade na assinatura, metade no envio para aprovação"], ["assinatura", "Tudo na assinatura"], ["entrega", "Tudo no envio para aprovação"], ["combinado", "Outro combinado"]];
  const nomeDe = (l, v) => (l.find((x) => x[0] === v) || [v, v || ""])[1];
  const pilula = (s) => `<span class="pilula r-${s === "assinado" ? "aprovado" : s}">${nomeDe(STATUS, s)}</span>`;
  P.pilulaContrato = pilula;
  const igual = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

  let el, contratos = [], modelos = {}, config = {}, trabalhos = [], marcas = [], busca = "";
  let atual = null, mudou = false; // o contrato aberto (cópia de trabalho)

  /* ---------- Números por extenso ---------- */
  const UNI = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
  const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const CEM = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
  const ate999 = (n) => {
    if (n === 100) return "cem";
    const p = [];
    if (n >= 100) { p.push(CEM[Math.floor(n / 100)]); n %= 100; }
    if (n >= 20) { p.push(DEZ[Math.floor(n / 10)]); n %= 10; }
    if (n) p.push(UNI[n]);
    return p.join(" e ");
  };
  function extenso(n, feminino) {
    n = Math.floor(n);
    if (!n) return "zero";
    const mil = Math.floor(n / 1000), resto = n % 1000;
    let t = mil ? (mil === 1 ? "mil" : ate999(mil) + " mil") : "";
    if (resto) t += (t ? (resto <= 100 || resto % 100 === 0 ? " e " : " ") : "") + ate999(resto);
    return feminino ? t.replace(/\bum\b/g, "uma").replace(/\bdois\b/g, "duas").replace(/entos\b/g, "entas") : t;
  }
  const quantos = (n, um, varios, fem) => `${n} (${extenso(n, fem)}) ${n === 1 ? um : varios}`;
  function dinheiro(v) {
    const total = Math.round(P.num(v) * 100), r = Math.floor(total / 100), c = total % 100;
    const t = [r && `${extenso(r)} ${r === 1 ? "real" : "reais"}`, c && `${extenso(c)} ${c === 1 ? "centavo" : "centavos"}`].filter(Boolean).join(" e ");
    return `${P.moeda(total / 100).replace(/\s/g, " ")} (${t})`;
  }
  const dataLonga = (iso) => P.dataValida(iso) ? new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(P.isoParaData(iso.slice(0, 10))) : "";

  /* ---------- Contrato mensal: começo, fim e total ---------- */
  const ultimoDia = (m) => { const d = P.isoParaData(m + "-01"); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.getUTCDate(); };
  // 18/12 por 6 meses vai até 17/06
  function fimDe(inicio, meses) {
    const d = P.isoParaData(inicio.slice(0, 7) + "-01"); d.setUTCMonth(d.getUTCMonth() + meses);
    const m = P.dataParaIso(d).slice(0, 7), dia = Number(inicio.slice(8, 10));
    return dia > ultimoDia(m) ? `${m}-${ultimoDia(m)}` : P.somarDias(`${m}-${String(dia).padStart(2, "0")}`, -1);
  }
  // Vazio: falta preencher. Zero: sem prazo para acabar.
  const temMeses = (d) => d.meses !== "" && d.meses != null;

  /* ---------- Dados do contrato viram as palavras do modelo ---------- */
  const soDigitos = (t) => String(t || "").replace(/\D/g, "");
  const perfil = (t) => t ? "@" + String(t).trim().replace(/^@/, "") : "";

  function palavras(c) {
    const d = c.dados, eu = config, n = (x) => Math.max(0, Math.round(P.num(d[x])));
    const influ = c.modelo === "influ", pessoa = soDigitos(d.documento).length === 11, anuncios = n("anuncios");
    const mensal = !!d.mensal, meses = n("meses"), comFim = mensal && meses > 0;
    const metade = Math.ceil(Math.round(P.num(d.valor) * 100) / 2) / 100;
    const se = {
      casal: !!d.casal, solo: !d.casal, empresa: !pessoa, pessoa, video: n("duracao") > 0, produto: !!d.produto, permuta: !!d.permuta, pago: !d.permuta,
      anuncios: anuncios > 0, sem_anuncios: !anuncios, collab: !!d.collab, sem_collab: !d.collab, mensal, unico: !mensal, com_fim: comFim, parcelas: !mensal && !d.permuta && d.pagamento === "parcelas",
      sinal: !mensal && !d.permuta && (d.pagamento === "parcelas" || d.pagamento === "assinatura"), integral: !mensal && !d.permuta && d.pagamento !== "combinado"
    };
    // [valor, nome do campo que falta quando está vazio]. Sem nome: pode ficar vazio.
    const p = {
      marca_nome: [d.razao, "razão social da marca"], marca_documento: [d.documento, "CNPJ ou CPF da marca"], marca_endereco: [d.endereco, "endereço da marca"],
      marca_representante: [d.representante || "seu representante legal"],
      eu_nome: [eu.eu_nome, "seu nome completo"], eu_qualificacao: [eu.eu_qualificacao, "sua qualificação"], eu_rg: [eu.eu_rg, "seu RG"], eu_cpf: [eu.eu_cpf, "seu CPF"], eu_endereco: [eu.eu_endereco, "seu endereço"], eu_pix: [eu.eu_pix, "sua chave PIX"],
      par_nome: [eu.par_nome, "nome do parceiro"], par_qualificacao: [eu.par_qualificacao, "qualificação do parceiro"], par_rg: [eu.par_rg, "RG do parceiro"], par_cpf: [eu.par_cpf, "CPF do parceiro"], par_endereco: [eu.par_endereco, "endereço do parceiro"],
      perfis: [[perfil(eu.eu_perfil), d.casal && perfil(eu.par_perfil)].filter(Boolean).join(" e "), "seu perfil do Instagram"],
      foro: [eu.foro || "São Paulo/SP"], data: [dataLonga(d.data), "data do contrato"],
      pacote_texto: [d.pacote ? ` (${d.pacote})` : ""], escopo: [d.escopo, "o que está incluído"], duracao: [String(n("duracao"))],
      prazo: [n("prazo") ? `${n("prazo")} (${extenso(n("prazo"))}) dias ${d.prazo_tipo === "corridos" ? "corridos" : "úteis"}` : "", "prazo de entrega"],
      se_produto_prazo: [d.produto ? " e do recebimento do produto, o que ocorrer por último" : ""], se_produto_atraso: [d.produto ? " ou na entrega do produto" : ""],
      ajustes: [n("ajustes") ? quantos(n("ajustes"), "rodada", "rodadas", true) : "", "rodadas de ajuste"],
      valor: [P.num(d.valor) ? dinheiro(d.valor) : "", "valor"], parcela1: [P.num(d.valor) ? dinheiro(metade) : "", "valor"], parcela2: [P.num(d.valor) ? dinheiro(P.num(d.valor) - metade) : "", "valor"],
      forma_pagamento: [{ parcelas: ", em duas parcelas:", assinatura: ", em parcela única, na assinatura deste contrato.", entrega: ", em parcela única, no envio dos conteúdos para aprovação." }[d.pagamento] || (d.pagamento_texto ? `, da seguinte forma: ${d.pagamento_texto.replace(/\.$/, "")}.` : ""), "forma de pagamento"],
      contrapartida: [String(d.contrapartida || "").replace(/\.$/, ""), "o que a marca vai dar na permuta"],
      anuncios_dias: [`${anuncios} (${extenso(anuncios)}) dias`], fora_do_prazo: [anuncios ? ", inclusive em mídia paga após o prazo," : ", inclusive em mídia paga,"],
      obrigacao_marca: [d.permuta ? "cumprir a contrapartida" : "pagar os valores"],
      collab: [influ && d.collab ? `, em colaboração (collab) com o perfil oficial da CONTRATANTE${d.marca_perfil ? " " + perfil(d.marca_perfil) : ""}` : ""],
      cada_mes: [mensal ? ", em cada mês de vigência," : ""], em_cada_mes: [mensal ? " em cada mês" : ""],
      vigencia: [!dataLonga(d.inicio) || !temMeses(d) ? "" : meses ? `pelo prazo de ${quantos(meses, "mês", "meses")}, de ${dataLonga(d.inicio)} a ${dataLonga(fimDe(d.inicio, meses))}` : `por prazo indeterminado, a partir de ${dataLonga(d.inicio)}`, "começo e duração do contrato"],
      mes_devido: [d.permuta ? "" : ", e o valor do mês continua devido"],
      dia_pagamento: [n("dia_pagamento") ? ((x) => `${x} (${extenso(x)})`)(Math.min(31, n("dia_pagamento"))) : "", "dia do pagamento"],
      quando_paga: [d.quando_paga === "seguinte" ? "do mês seguinte ao das entregas" : "de cada mês"],
      valor_total: [comFim && P.num(d.valor) ? `, totalizando ${dinheiro(P.num(d.valor) * meses)} ao fim da vigência` : ""],
      o_que_suspende: [influ || d.collab ? "a produção e as publicações" : "a produção e as entregas"],
      aviso: [n("aviso") ? `${n("aviso")} (${extenso(n("aviso"))}) ${n("aviso") === 1 ? "dia" : "dias"}` : "", "dias de aviso para encerrar"],
      contra_aviso: [d.permuta ? "a contrapartida" : "os pagamentos"],
      marca_collab: [d.marca_perfil ? " " + perfil(d.marca_perfil) : ""],
      collab_quantos: [((q) => `${q} (${extenso(q)}) ${q === 1 ? "será publicado" : "serão publicados"}`)(Math.max(1, n("collab_qtd")))],
      tiktok: [d.tiktok ? `, com repostagem dos vídeos no TikTok ${d.casal ? "dos mesmos perfis" : "do mesmo perfil"}, já incluída no valor deste contrato` : ""],
      libera_arquivos: [anuncios ? " e a liberação dos arquivos para anúncios" : ""], aceitar_collab: [d.collab ? " aceitar os convites de collab;" : ""]
    };
    return { se, p };
  }

  /* ---------- O modelo vira o contrato ----------
     # título   ### subtítulo   ## cláusula (numerada)   . item numerado   - item com marcador
     {se algo} a linha só entra quando vale   [uma pessoa|casal]   {campo}
     {#nome} marca um número, {ref nome} cita esse número. Devolve texto simples já resolvido. */
  function montar(c) {
    const { se, p } = palavras(c), faltas = new Set(), refs = {};
    let clausula = 0, item = 0;
    const linhas = [];
    String(modelos[c.modelo] || "").replace(/\r/g, "").split("\n").forEach((l) => {
      const m = l.match(/^\{se ([^}]+)\}\s*/);
      if (m) { if (!m[1].split(",").every((x) => se[x.trim()])) return; l = l.slice(m[0].length); }
      l = l.trim();
      if (!l) return;
      let num = "";
      if (/^## /.test(l)) { clausula++; item = 0; num = String(clausula); l = l.slice(3); linhas.push({ t: "h2", l }); }
      else if (/^\. /.test(l)) { item++; num = `${clausula}.${item}`; l = l.slice(2); linhas.push({ t: "n", l }); }
      else linhas.push({ t: "", l });
      const u = linhas[linhas.length - 1], r = u.l.match(/\{#(\w+)\}\s*/);
      u.num = num;
      if (r) { refs[r[1]] = num; u.l = u.l.replace(r[0], ""); }
    });
    const trocar = (l) => l
      .replace(/\[([^[\]|]*)\|([^[\]]*)\]/g, (_, a, b) => c.dados.casal ? b : a)
      .replace(/\{ref (\w+)\}/g, (_, r) => refs[r] || "?")
      .replace(/\{(\w+)\}/g, (t, k) => {
        if (k === "assinaturas" || !p[k]) return t;
        const [v, falta] = p[k];
        if (v) return String(v).replace(/\s*\n\s*/g, " ").trim() === "" ? "" : k === "escopo" ? v : String(v).replace(/\s*\n\s*/g, ", ");
        if (!falta) return "";
        faltas.add(falta);
        return `[preencher: ${falta}]`;
      });
    const saida = linhas.flatMap((x) => {
      if (x.l === "{escopo}" && c.dados.escopo) {
        const it = c.dados.escopo.split("\n").map((t) => t.trim().replace(/^[-•]\s*/, "").replace(/[;.]$/, "")).filter(Boolean);
        return it.map((t, i) => `- ${t}${i < it.length - 1 || se.anuncios ? ";" : "."}`);
      }
      if (x.l === "{assinaturas}") {
        return [["CONTRATANTE", p.marca_nome[0]], [c.dados.casal ? "CONTRATADA 1" : "CONTRATADA", p.eu_nome[0]], c.dados.casal && ["CONTRATADO 2", p.par_nome[0]]].filter(Boolean).map(([a, b]) => `___ ${a}: ${b || ""}`);
      }
      const l = trocar(x.l);
      return x.t === "h2" ? `## CLÁUSULA ${x.num}ª. ${l}` : x.t === "n" ? `${x.num}. ${l}` : l;
    });
    return { texto: saida.join("\n"), faltas: [...faltas] };
  }

  // Do texto simples para a folha. Tudo é escapado antes, então nada do que for digitado vira código.
  function folha(texto) {
    const rico = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[preencher: ([^\]]+)\]/g, '<mark>[$1]</mark>');
    let html = "", lista = false;
    String(texto || "").split("\n").forEach((l) => {
      l = l.trim();
      const it = /^- /.test(l);
      if (it !== lista) { html += it ? "<ul>" : "</ul>"; lista = it; }
      if (!l) return;
      if (it) html += `<li>${rico(l.slice(2))}</li>`;
      else if (/^___/.test(l)) html += `<p class="assina">${rico(l.slice(3).trim())}</p>`;
      else if (/^### /.test(l)) html += `<h2>${rico(l.slice(4))}</h2>`;
      else if (/^## /.test(l)) html += `<h2>${rico(l.slice(3))}</h2>`;
      else if (/^# /.test(l)) html += `<h1>${rico(l.slice(2))}</h1>`;
      else html += `<p>${rico(l)}</p>`;
    });
    return html + (lista ? "</ul>" : "");
  }

  // Depois de enviado ou assinado, o texto fica congelado: mudar o modelo não muda contrato antigo
  const congelado = (c) => c.status !== "rascunho";
  const textoDe = (c) => congelado(c) || c.dados.manual ? { texto: c.texto, faltas: (c.texto.match(/\[preencher: [^\]]+\]/g) || []).map((x) => x.slice(12, -1)) } : montar(c);

  /* ---------- Sair com o contrato pronto ---------- */
  const CSS_FOLHA = "@page{margin:2.2cm}body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.5;color:#000;margin:0}h1{font-size:13pt;text-align:center;margin:0 0 18pt}h2{font-size:11pt;margin:16pt 0 6pt;page-break-after:avoid;break-after:avoid}p{margin:0 0 7pt;text-align:justify}ul{margin:0 0 7pt;padding-left:20pt}li{margin-bottom:3pt}mark{background:#ffe58a}.assina{margin-top:48pt;border-top:1px solid #000;padding-top:4pt;width:75%;text-align:left;page-break-inside:avoid;break-inside:avoid}";
  const nomeArquivo = (c) => `Contrato ${nomeDe(MODELOS, c.modelo)} ${c.marca || "sem marca"}`.replace(/[\\/:*?"<>|]/g, "").trim();
  const pagina = (c) => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(nomeArquivo(c))}</title><style>${CSS_FOLHA}</style></head><body>${folha(textoDe(c).texto)}</body></html>`;

  function conferirFaltas(c) {
    const f = textoDe(c).faltas;
    return !f.length || confirm(`Ainda falta preencher: ${f.join(", ")}.\n\nGerar assim mesmo?`);
  }
  function gerarPdf(c) {
    if (!conferirFaltas(c)) return;
    const j = window.open("", "_blank");
    if (!j) return P.toast("O navegador bloqueou a janela. Libere os pop-ups deste site e tente de novo.", true);
    j.document.write(pagina(c));
    j.document.close();
    setTimeout(() => { j.focus(); j.print(); }, 300);
  }
  function gerarWord(c) {
    if (!conferirFaltas(c)) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff", pagina(c)], { type: "application/msword" }));
    a.download = nomeArquivo(c) + ".doc";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------- Banco ---------- */
  async function carregar() {
    const [a, b, c, t, m] = await Promise.all([P.ler("contratos", [["criado_em", false]]), P.ler("contratos_modelos"), P.ler("contratos_config"), P.ler("campanhas", [["criado_em", false]]), P.ler("marcas")]);
    marcas = m.dados;
    contratos = a.dados;
    modelos = Object.fromEntries(b.dados.map((m) => [m.id, m.texto]));
    config = (c.dados[0] && c.dados[0].dados) || {};
    trabalhos = t.dados;
    if (!atual) desenharLista();
  }

  /* ---------- Lista ---------- */
  function desenharLista() {
    const faltaEu = ["eu_nome", "eu_rg", "eu_cpf", "eu_endereco", "eu_pix", "eu_perfil"].some((k) => !config[k]);
    el.innerHTML = `
      ${faltaEu ? `<div class="aviso">Preencha seus dados uma vez só. Eles entram sozinhos em todos os contratos e ficam só no seu banco protegido. <button type="button" class="tb-dica" data-dados>Preencher agora</button></div>` : ""}
      <div class="bloco">
        <div class="bloco-topo">
          <input type="search" class="busca" id="ct-busca" placeholder="Buscar marca" aria-label="Buscar contrato" value="${esc(busca)}">
          <div class="tb-botoes ct-botoes">
            <button type="button" class="btn" data-dados>Meus dados</button>
            <button type="button" class="btn" data-modelos>${ic("lapis")}Modelos</button>
            <button type="button" class="btn principal" id="ct-novo">${ic("mais")}Novo contrato</button>
          </div>
        </div>
        <div id="ct-tabela"></div>
      </div>`;
    el.querySelectorAll("[data-dados]").forEach((b) => { b.onclick = formDados; });
    el.querySelector("[data-modelos]").onclick = formModelos;
    el.querySelector("#ct-novo").onclick = () => abrir(novo());
    el.querySelector("#ct-busca").oninput = (e) => { busca = e.target.value; desenharTabela(); };
    el.querySelector("#ct-tabela").onclick = (e) => { const tr = e.target.closest("[data-id]"); if (tr) abrir(contratos.find((c) => c.id === tr.dataset.id)); };
    desenharTabela();
  }
  function desenharTabela() {
    const l = contratos.filter((c) => c.marca.toLowerCase().includes(busca.trim().toLowerCase()));
    el.querySelector("#ct-tabela").innerHTML = l.length ? `<div class="tabela-caixa"><table class="planilha"><thead><tr><th>Marca</th><th>Modelo</th><th>Valor</th><th>Situação</th><th>Criado em</th></tr></thead><tbody>${l.map((c) =>
      `<tr data-id="${esc(c.id)}"><td><button type="button" class="tb-nome"><b>${esc(c.marca) || "Sem marca"}</b>${String(c.dados.escopo || c.dados.pacote || "").trim() ? `<small>${esc([c.dados.pacote, P.num(c.dados.videos) && P.plural(P.num(c.dados.videos), "vídeo", "vídeos"), P.num(c.dados.fotos) && P.plural(P.num(c.dados.fotos), "foto", "fotos"), P.num(c.dados.stories) && P.plural(P.num(c.dados.stories), "combo de stories", "combos de stories")].filter(Boolean).join(", "))}</small>` : ""}</button></td><td>${nomeDe(MODELOS, c.modelo)}${c.dados.casal ? ", casal" : ""}${c.dados.permuta ? ", permuta" : ""}${c.dados.mensal ? ", mensal" : ""}</td><td>${c.dados.permuta ? "Permuta" : P.moeda(c.dados.valor) + (c.dados.mensal ? " por mês" : "")}</td><td>${pilula(c.status)}</td><td>${P.dataBR(c.criado_em)}</td></tr>`).join("")}</tbody></table></div>`
      : `<p class="vazio">${contratos.length ? "Nenhum contrato com essa busca." : "Nenhum contrato ainda. Clique em \"Novo contrato\" ou em \"Gerar contrato\" na aba Trabalhos."}</p>`;
  }

  /* ---------- Contrato novo, já preenchido pelo trabalho ---------- */
  const novo = () => ({ modelo: "ugc", marca: "", status: "rascunho", trabalho_id: null, texto: "", dados: { data: P.hoje(), duracao: 60, prazo: 7, prazo_tipo: "uteis", ajustes: 1, pagamento: "parcelas", produto: true, casal: false, permuta: false, anuncios: 0 } });

  function puxarMarca(c) {
    // Dados da empresa do último contrato com a mesma marca
    const antes = c.marca && contratos.find((x) => x.id !== c.id && igual(x.marca, c.marca) && x.dados.documento);
    if (antes) ["razao", "documento", "endereco", "representante", "marca_perfil"].forEach((k) => { if (!c.dados[k]) c.dados[k] = antes.dados[k]; });
  }
  // As quantidades viram as linhas de "o que está incluído"
  function linhasDe(c) {
    const d = c.dados, influ = c.modelo === "influ", v = P.num(d.videos), f = P.num(d.fotos), st = P.num(d.stories);
    return [
      v && (influ ? `${v} (${extenso(v)}) Reels em formato vertical (9:16)` : `${quantos(v, "vídeo UGC", "vídeos UGC")} em formato vertical (9:16), com roteiro, captação e edição`),
      f && quantos(f, "foto", "fotos", true) + (influ ? " no feed" : ""),
      st && `${quantos(st, "combo", "combos")} de 3 (três) stories${st > 1 ? " cada" : ""}`
    ].filter(Boolean);
  }
  // Muda alguma coisa e refaz só as linhas automáticas. O que você escreveu a mais continua.
  function refazerEscopo(c, mudar) {
    const antes = linhasDe(c), d = c.dados;
    mudar();
    const suas = String(d.escopo || "").split("\n").filter((l) => l.trim() && !antes.includes(l.trim()));
    d.escopo = [...linhasDe(c), ...suas].join("\n");
  }
  const diasDeAnuncio = (t) => { const m = /an[úu]ncio|tr[áa]fego|licen/i.test(t) && String(t).match(/(\d+)\s*dias/i); return m ? Number(m[1]) : 0; };
  // Para diferenciar dois trabalhos da mesma marca
  const descrever = (t) => { const T = P.trabalho; return [T.titulo(t), t.serie_mes && new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(P.isoParaData(t.serie_mes + "-01")), T.categoria(t), T.entregas(t), t.permuta ? "permuta" : P.num(t.valor) ? P.moeda(t.valor) : "", P.dataValida(t.prazo) ? "entrega " + P.dataCurta(String(t.prazo).slice(0, 10)) : "", T.etapa(t) === "Entregue" ? "já entregue" : "", temContrato(t) ? "já tem contrato" : ""].filter(Boolean).join(", "); };
  const pacoteDe = (id) => (P.pacotes || []).find((x) => x.id === id);

  function usarPacote(c, id) {
    const d = c.dados, antes = pacoteDe(d.pacote_id), p = pacoteDe(id);
    refazerEscopo(c, () => {
      d.pacote_id = id;
      d.pacote = p ? "Pacote " + p.nome : id ? "Pacote personalizado" : "";
      if (!p) return;
      Object.assign(d, { videos: p.videos, fotos: p.fotos, stories: p.stories, duracao: p.videos ? d.duracao || 60 : 0, anuncios: diasDeAnuncio(p.detalhe), tiktok: /tiktok/i.test(p.detalhe) });
      // Valor que você negociou diferente não é trocado
      if (!P.num(d.valor) || (antes && P.num(d.valor) === antes.valor)) d.valor = p.valor;
    });
  }

  // Valores de partida do mensal. O que você já preencheu não muda.
  function virarMensal(d, mud = {}) {
    Object.entries({ inicio: d.data || P.hoje(), meses: "", dia_pagamento: 10, quando_paga: "mesmo", aviso: 30 }).forEach(([k, v]) => { if (d[k] == null || d[k] === "") d[k] = v; });
    Object.assign(d, { mensal: true }, mud);
  }
  function puxarRepeticao(d, t) {
    const serie = t.serie_id ? trabalhos.filter((x) => x.serie_id === t.serie_id).sort((a, b) => a.serie_mes.localeCompare(b.serie_mes)) : [];
    const ultimo = serie[serie.length - 1];
    if (!ultimo || (!ultimo.repete && serie.length < 2)) { d.mensal = false; return; }
    const de = serie[0].serie_mes, ate = ultimo.repete_ate, hoje = P.hoje();
    virarMensal(d, {
      inicio: de === hoje.slice(0, 7) ? hoje : de + "-01",
      meses: ate ? (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(de.slice(5, 7)) + 1 : 0
    });
  }

  function puxarTrabalho(c, t) {
    const T = P.trabalho, d = c.dados, influ = T.categoria(t) === "Influ", id = t.pacote || "", detalhe = String(t.entregas || "");
    const outroPacote = !pacoteDe(id), emCollab = T.conteudos(t).filter((x) => x.collab).length;
    Object.assign(c, { trabalho_id: t.id, modelo: influ ? "influ" : "ugc", marca: T.marca(t) });
    Object.assign(d, {
      casal: id.startsWith("casal"), pacote_id: id, pacote: id ? (outroPacote ? "Pacote personalizado" : "Pacote " + P.nomePacote(id)) : "", permuta: !!t.permuta, valor: P.num(t.valor),
      videos: P.num(t.qtd), fotos: P.num(t.qtd_fotos), stories: P.num(t.qtd_stories), duracao: P.num(t.qtd) ? d.duracao || 60 : 0,
      collab: emCollab > 0 || !!t.collab, collab_qtd: emCollab || 1,
      tiktok: influ && /tiktok/i.test(detalhe), anuncios: P.num(t.uso_dias) || diasDeAnuncio(detalhe)
    });
    puxarRepeticao(d, t);
    d.escopo = linhasDe(c).join("\n");
    puxarMarca(c);
    return c;
  }

  // Escreveu o nome da marca: acha o que já foi fechado com ela. Devolve true se preencheu.
  // Se você já tinha escolhido ou escrito alguma coisa, não troca nada sozinho.
  // Fechou de novo com a mesma marca: só entram os trabalhos abertos que ainda não têm contrato.
  // No trabalho que se repete, um contrato vale para todos os meses
  const temContrato = (t) => contratos.some((x) => x.trabalho_id && (x.trabalho_id === t.id || (t.serie_id && trabalhos.some((y) => y.id === x.trabalho_id && y.serie_id === t.serie_id))));
  const trabalhosDaMarca = (c) => c.marca ? trabalhos.filter((t) => igual(P.trabalho.marca(t), c.marca) && !["Cancelado", "Entregue"].includes(P.trabalho.etapa(t)) && !P.trabalho.presenca(t) && !temContrato(t))
    // Os meses do mesmo trabalho contam como um: fica o mais recente
    .filter((t, i, l) => !t.serie_id || !l.some((y) => y.serie_id === t.serie_id && y.serie_mes > t.serie_mes)) : [];
  function puxarFechado(c) {
    const d = c.dados;
    if (c.id || c.trabalho_id || d.pacote_id || d.escopo || P.num(d.valor)) return false;
    const l = trabalhosDaMarca(c);
    if (l.length === 1) { puxarTrabalho(c, l[0]); return true; }
    if (l.length) return false;
    // Marca nova, sem nenhum trabalho: usa o pacote da aba Marcas. Se já trabalhou com ela, esse pacote pode ser o antigo.
    if (trabalhos.some((t) => igual(P.trabalho.marca(t), c.marca))) return false;
    const m = marcas.find((x) => c.marca && igual(x.nome, c.marca) && x.pacote);
    if (!m || contratos.some((x) => igual(x.marca, c.marca))) return false;
    const p = pacoteDe(m.pacote);
    if (p) { c.modelo = p.categoria === "Influ" ? "influ" : "ugc"; d.casal = p.id.startsWith("casal"); }
    usarPacote(c, m.pacote);
    return true;
  }

  // Personalizado: o que ficou combinado, anotado no trabalho ou na aba Marcas
  function combinado(c) {
    if (c.dados.pacote_id !== "personalizado") return "";
    const t = trabalhos.find((x) => x.id === c.trabalho_id), m = marcas.find((x) => c.marca && igual(x.nome, c.marca) && x.pacote === "personalizado");
    return String((t && t.pacote === "personalizado" && t.entregas) || (m && m.pacote_detalhe) || "").trim();
  }

  /* ---------- Editor ---------- */
  const podeSair = () => !mudou || confirm("Você tem alterações sem salvar neste contrato. Sair mesmo assim?");
  window.addEventListener("beforeunload", (e) => { if (mudou) { e.preventDefault(); e.returnValue = ""; } });

  function abrir(c, jaMudou) {
    if (!podeSair()) return;
    atual = JSON.parse(JSON.stringify(c));
    mudou = !!jaMudou;
    desenharEditor();
    window.scrollTo(0, 0);
  }
  function fechar() {
    if (!podeSair()) return;
    atual = null; mudou = false;
    desenharLista();
    carregar();
  }

  function desenharEditor() {
    const c = atual, d = c.dados, travado = congelado(c), influ = c.modelo === "influ";
    const campo = (k, rot, extra = "", cls = "") => `<div class="${cls}"><label for="ct-${k}">${P.emoji(rot)}</label><input id="ct-${k}" data-k="${k}" value="${esc(d[k] == null ? "" : d[k])}" ${extra}></div>`;
    const num = (k, rot, dica = "") => campo(k, rot, `type="number" min="0" step="1" inputmode="numeric" placeholder="${dica}"`);
    const area = (k, rot, dica = "") => `<div class="inteiro"><label for="ct-${k}">${P.emoji(rot)}</label><textarea id="ct-${k}" data-k="${k}" placeholder="${esc(dica)}">${esc(d[k] || "")}</textarea></div>`;
    const marcar = (k, rot) => `<div class="inteiro"><label class="marcar"><input type="checkbox" data-k="${k}" ${d[k] ? "checked" : ""}>${P.emoji(rot)}</label></div>`;
    const lista = (k, rot, op, v, cls = "") => `<div class="${cls}"><label for="ct-${k}">${P.emoji(rot)}</label><select id="ct-${k}" data-k="${k}">${op.map(([a, b]) => `<option value="${esc(a)}" ${String(v || "") === String(a) ? "selected" : ""}>${esc(b)}</option>`).join("")}</select></div>`;
    const escolha = (k, rot, op, v) => `<div class="segmento" role="group" aria-label="${rot}">${op.map(([a, b]) => `<button type="button" data-escolha="${k}" data-v="${a}" aria-pressed="${a === v}">${b}</button>`).join("")}</div>`;
    const parte = (t) => `<h4 class="inteiro tb-parte">${t}</h4>`;
    const T = P.trabalho;
    el.innerHTML = `
      <div class="ct-cabeca">
        <button type="button" class="btn" id="ct-voltar">${ic("esq")}Todos os contratos</button>
        ${c.trabalho_id && trabalhos.some((t) => t.id === c.trabalho_id) ? `<a class="btn" href="#campanhas/${esc(c.trabalho_id)}">Ver trabalho</a>` : ""}
        <select class="campo-sel" id="ct-status" aria-label="Situação do contrato">${STATUS.map(([v, r]) => `<option value="${v}" ${c.status === v ? "selected" : ""}>${r}</option>`).join("")}</select>
        <span style="flex:1"></span>
        ${c.id ? `<button type="button" class="btn perigo" id="ct-apagar">${ic("lixo")}Apagar</button>` : ""}
        <button type="button" class="btn" id="ct-word">${ic("baixar")}Word</button>
        <button type="button" class="btn" id="ct-pdf">${ic("baixar")}PDF</button>
        <button type="button" class="btn principal" id="ct-salvar">Salvar</button>
      </div>
      <div class="ct-duas">
        <div class="bloco ct-ficha">
          ${travado ? `<p class="aviso">Contrato ${nomeDe(STATUS, c.status).toLowerCase()}: o texto está travado. Para mudar alguma coisa, volte a situação para Rascunho.</p>` : ""}
          ${!travado && d.manual ? `<p class="aviso">Você ajustou o texto à mão, então os campos não mudam mais o contrato. <button type="button" class="tb-dica" id="ct-refazer">Voltar a usar os campos</button></p>` : ""}
          <fieldset class="campos" ${travado ? "disabled" : ""}>
            ${lista("trabalho", "Trabalho", [["", "Nenhum"], ...trabalhos.filter((t) => t.id === c.trabalho_id || T.etapa(t) !== "Cancelado").map((t) => [t.id, `${T.marca(t)}: ${descrever(t)}`])], c.trabalho_id, "inteiro")}
            <div class="inteiro"><label>💼 Tipo de contrato</label><div class="ct-tipo">
              ${escolha("modelo", "Modelo", MODELOS, c.modelo)}${escolha("casal", "Quem participa", [["", "Só eu"], ["1", "Em casal"]], d.casal ? "1" : "")}${escolha("permuta", "Pagamento", [["", "Pago"], ["1", "Permuta"]], d.permuta ? "1" : "")}${escolha("mensal", "Duração", [["", "Uma entrega"], ["1", "Todo mês"]], d.mensal ? "1" : "")}
            </div></div>
            ${parte("Dados da empresa")}
            <div><label for="ct-marca">🏷️ Nome da marca *</label><input id="ct-marca" data-k="marca" list="ct-marcas" autocomplete="off" value="${esc(c.marca)}"><datalist id="ct-marcas">${[...new Set([...trabalhos.filter((t) => T.etapa(t) !== "Cancelado").map(T.marca), ...marcas.filter((m) => !m.exemplo).map((m) => m.nome), ...contratos.map((x) => x.marca)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")).map((n) => `<option value="${esc(n)}">`).join("")}</datalist></div>
            <div class="inteiro" id="ct-achei" hidden></div>
            ${campo("documento", "CNPJ (ou CPF)")}
            ${campo("razao", "Razão social", "", "inteiro")}
            ${campo("endereco", "Endereço completo com CEP e cidade", "", "inteiro")}
            ${campo("representante", "Representante (opcional)", 'placeholder="seu representante legal"')}
            ${influ || d.collab ? campo("marca_perfil", "Instagram da marca", 'placeholder="@marca"') : ""}
            ${d.mensal ? `${parte("Duração")}
              ${campo("inicio", "Começa em", 'type="date"')}
              ${num("meses", "Quantos meses (0 = sem prazo para acabar)")}
              ${num("aviso", "Aviso para encerrar antes (dias)")}` : ""}
            ${parte(d.mensal ? "O que está incluído em cada mês" : "O que está incluído")}
            <div class="inteiro"><label>📦 Pacote fechado</label><div class="tb-pacotes">${[...(P.pacotes || []).filter((p) => (p.categoria === "Influ") === influ && p.id.startsWith("casal") === !!d.casal).map((p) => [p.id, p.curto.replace("Casal ", ""), P.moeda(p.valor).replace(/,00$/, "")]), ["personalizado", "Personalizado", ""]].map(([id, nome, preco]) =>
              `<button type="button" class="chip" data-pacote="${id}" aria-pressed="${d.pacote_id === id}">${esc(nome)}${preco ? `<span class="nota">${preco}</span>` : ""}</button>`).join("")}</div></div>
            ${d.pacote_id === "personalizado" ? campo("pacote", "Nome do pacote no contrato", "", "inteiro") : ""}
            <div class="inteiro tb-qtds">${num("videos", influ ? "Reels" : "Vídeos")}${num("fotos", "Fotos")}${influ || P.num(d.stories) ? num("stories", "Combos de stories") : ""}</div>
            <div class="inteiro ct-combinado" id="ct-comb"></div>
            ${area("escopo", "Entregas (uma por linha)", "1 (um) vídeo UGC em formato vertical (9:16)")}
            ${num("duracao", "Duração máxima (segundos)")}
            ${num("anuncios", "Dias de uso em anúncio", "0 = não incluído")}
            ${marcar("collab", influ ? "Post em collab com a marca" : "Também vai para o meu feed, em collab com a marca")}${influ ? marcar("tiktok", "Repostagem no TikTok incluída") : d.collab ? num("collab_qtd", "Quantos conteúdos em collab") : ""}
            ${parte("Prazos")}
            ${num("prazo", "Dias para entregar")}
            ${lista("prazo_tipo", "Contados em", [["uteis", "Dias úteis"], ["corridos", "Dias corridos"]], d.prazo_tipo)}
            ${num("ajustes", "Rodadas de ajuste")}
            ${campo("data", "Data do contrato", 'type="date"')}
            ${marcar("produto", "A marca vai mandar produto")}
            ${parte(d.permuta ? "Permuta" : "Pagamento")}
            ${d.permuta ? area("contrapartida", d.mensal ? "O que a marca vai dar em cada mês" : "O que a marca vai dar em troca", "10 sessões do tratamento, conforme o plano combinado") : `
              ${campo("valor", d.mensal ? "Valor por mês (R$)" : "Valor (R$)", 'type="number" min="0" step="0.01" inputmode="decimal"')}
              ${d.mensal ? num("dia_pagamento", "Paga até o dia") + lista("quando_paga", "De qual mês", [["mesmo", "Do próprio mês"], ["seguinte", "Do mês seguinte às entregas"]], d.quando_paga, "inteiro") : lista("pagamento", "Como paga", PAGAMENTOS, d.pagamento)}
              ${!d.mensal && d.pagamento === "combinado" ? area("pagamento_texto", "Descreva o combinado", "50% na assinatura e 50% até 30 dias após a entrega") : ""}`}
          </fieldset>
        </div>
        <div class="ct-direita">
          <div id="ct-faltas"></div>
          <article class="ct-folha" id="ct-folha" aria-label="Prévia do contrato"></article>
          ${travado ? "" : '<p class="ct-pe"><button type="button" class="tb-dica" id="ct-manual">Ajustar o texto à mão</button></p>'}
        </div>
      </div>`;
    el.querySelector("#ct-voltar").onclick = fechar;
    el.querySelector("#ct-salvar").onclick = () => salvar();
    el.querySelector("#ct-pdf").onclick = () => gerarPdf(atual);
    el.querySelector("#ct-word").onclick = () => gerarWord(atual);
    el.querySelector("#ct-status").onchange = trocarStatus;
    const ap = el.querySelector("#ct-apagar"); if (ap) ap.onclick = apagar;
    const mn = el.querySelector("#ct-manual"); if (mn) mn.onclick = ajustarTexto;
    const rf = el.querySelector("#ct-refazer"); if (rf) rf.onclick = () => { if (!confirm("O que você escreveu à mão vai ser trocado pelo texto do modelo. Continuar?")) return; atual.dados.manual = false; mudou = true; desenharEditor(); };
    const ficha = el.querySelector(".ct-ficha");
    ficha.querySelectorAll("[data-pacote]").forEach((b) => { b.onclick = () => {
      const id = b.dataset.pacote;
      usarPacote(atual, d.pacote_id === id ? "" : id);
      mudou = true;
      desenharEditor();
      el.querySelector(`[data-pacote="${id}"]`).focus({ preventScroll: true });
    }; });
    desenharCombinado();
    ficha.addEventListener("input", mexeu);
    ficha.addEventListener("change", mexeu);
    ficha.querySelectorAll("[data-escolha]").forEach((b) => { b.onclick = () => {
      const k = b.dataset.escolha, v = b.dataset.v;
      const mudar = () => { if (k === "modelo") { atual.modelo = v; if (v === "ugc") d.stories = 0; } else d[k] = !!v; if (k === "mensal" && v) virarMensal(d); };
      if (k === "permuta" || k === "mensal") mudar();
      else {
        refazerEscopo(atual, mudar);
        // O pacote era do outro tipo: escolha de novo
        const p = pacoteDe(d.pacote_id);
        if (p && ((p.categoria === "Influ") !== (atual.modelo === "influ") || p.id.startsWith("casal") !== !!d.casal)) { d.pacote_id = ""; d.pacote = ""; }
      }
      mudou = true;
      desenharEditor();
      el.querySelector(`[data-escolha="${k}"][data-v="${v}"]`).focus({ preventScroll: true });
    }; });
    previa();
  }

  function desenharCombinado() {
    const caixa = el.querySelector("#ct-comb"), d = atual.dados, texto = combinado(atual);
    caixa.hidden = !texto;
    caixa.innerHTML = texto ? `<small>O que foi combinado com a marca:</small><p>${esc(texto)}</p><button type="button" class="tb-dica" id="ct-usar">Colocar nas entregas</button>` : "";
    if (!texto) return;
    caixa.querySelector("#ct-usar").onclick = () => {
      const tem = String(d.escopo || "").split("\n").map((l) => l.trim()).filter(Boolean);
      // Preço e títulos do pedido não entram na lista de entregas
      const novas = texto.split("\n").map((l) => l.trim().replace(/^[-•]\s*/, "")).filter((l) => l && !tem.includes(l) && !/R\$/.test(l) && !/:$/.test(l));
      d.escopo = [...tem, ...novas].join("\n");
      mudou = true;
      desenharEditor();
      P.toast("Pronto. Confira as entregas e apague o que repetir.");
    };
  }

  function aplicarFechado() {
    if (congelado(atual) || atual.dados.manual) return;
    if (puxarFechado(atual)) {
      const foco = document.activeElement && el.contains(document.activeElement) ? document.activeElement.dataset.k : "";
      mudou = true;
      desenharEditor();
      const volta = foco && el.querySelector(`[data-k="${foco}"]`);
      if (volta) volta.focus({ preventScroll: true });
      P.toast("Preenchi com o que já foi fechado com essa marca.");
      return;
    }
    // Mais de um trabalho com a marca, ou você já tinha começado a preencher: você escolhe
    const l = atual.trabalho_id ? [] : trabalhosDaMarca(atual), caixa = el.querySelector("#ct-achei");
    if (!caixa) return;
    caixa.hidden = !l.length;
    caixa.innerHTML = l.length ? `<div class="ct-combinado"><small>${l.length > 1 ? "Essa marca tem mais de um trabalho. De qual é o contrato?" : "Achei um trabalho dessa marca:"}</small><div class="tb-pacotes">${l.map((t) =>
      `<button type="button" class="chip" data-usa="${esc(t.id)}">${esc(descrever(t))}</button>`).join("")}</div></div>` : "";
    caixa.querySelectorAll("[data-usa]").forEach((b) => { b.onclick = () => { puxarTrabalho(atual, trabalhos.find((t) => t.id === b.dataset.usa)); mudou = true; desenharEditor(); }; });
  }

  function mexeu(e) {
    const x = e.target, k = x.dataset.k, d = atual.dados;
    if (!k || (e.type === "input") !== (x.matches("input:not([type=checkbox]), textarea"))) {
      // A marca pronta: aproveita os dados do último contrato com ela
      if (k === "marca" && e.type === "change") {
        puxarMarca(atual);
        // Espera um instante: se você clicou num botão ao sair do campo, o clique não se perde
        const era = atual;
        setTimeout(() => { if (atual === era) aplicarFechado(); }, 250);
        desenharCombinado();
        el.querySelectorAll(".ct-ficha input:not([type=checkbox])").forEach((i) => { if (!i.value && d[i.dataset.k]) i.value = d[i.dataset.k]; });
        previa();
      }
      return;
    }
    mudou = true;
    if (k === "trabalho") {
      const t = trabalhos.find((y) => y.id === x.value);
      if (t) puxarTrabalho(atual, t); else atual.trabalho_id = null;
    } else if (k === "marca") {
      atual.marca = x.value;
      // Escolheu da lista de sugestões: já puxa, sem esperar sair do campo
      if (!e.inputType || e.inputType === "insertReplacementText") { puxarMarca(atual); aplicarFechado(); }
    }
    else if (["videos", "fotos", "stories"].includes(k)) {
      refazerEscopo(atual, () => { d[k] = Math.max(0, Math.round(Number(x.value) || 0)); });
      el.querySelector("#ct-escopo").value = d.escopo;
      if (k === "videos" && d.videos && !P.num(d.duracao)) { d.duracao = 60; el.querySelector("#ct-duracao").value = 60; }
      if (k === "videos" && !d.videos) { d.duracao = 0; el.querySelector("#ct-duracao").value = 0; }
    }
    else d[k] = x.type === "checkbox" ? x.checked : x.type === "number" ? (x.value === "" ? "" : Math.max(0, Number(x.value) || 0)) : x.value;
    // Estes mudam quais campos aparecem
    if (["trabalho", "pagamento", "collab"].includes(k)) {
      desenharEditor();
      const volta = el.querySelector(`[data-k="${k}"]`);
      if (volta) volta.focus({ preventScroll: true });
    } else previa();
  }

  function previa() {
    const { texto, faltas } = textoDe(atual);
    const semModelo = !texto && !modelos[atual.modelo];
    el.querySelector("#ct-faltas").innerHTML = faltas.length ? `<div class="aviso">Falta preencher: ${esc(faltas.join(", "))}. ${faltas.some((f) => /^(seu|sua)|parceiro/.test(f)) ? '<button type="button" class="tb-dica">Abrir Meus dados</button>' : ""}</div>` : "";
    const b = el.querySelector("#ct-faltas button"); if (b) b.onclick = formDados;
    el.querySelector("#ct-folha").innerHTML = semModelo ? '<p class="vazio">O texto do modelo ainda não está no banco. Rode o arquivo SQL que tem os modelos.</p>' : folha(texto);
  }

  async function salvar(recado) {
    const c = atual;
    c.marca = c.marca.trim();
    if (!c.marca) { P.toast("Escreva o nome da marca.", true); const m = el.querySelector("#ct-marca"); if (m) m.focus(); return false; }
    // Digitou a marca e já clicou em Salvar: preenche antes, para você conferir
    if (!c.dados.manual && puxarFechado(c)) { mudou = true; desenharEditor(); P.toast("Preenchi com o que já foi fechado com essa marca. Confira e salve."); return false; }
    const linha = { trabalho_id: c.trabalho_id || null, modelo: c.modelo, marca: c.marca, status: c.status, dados: c.dados, texto: textoDe(c).texto };
    const btn = el.querySelector("#ct-salvar");
    btn.disabled = true;
    const r = c.id ? await P.atualizar("contratos", c.id, linha) : await P.inserir("contratos", linha);
    btn.disabled = false;
    if (r.erro) { P.toast(r.erro, true); return false; }
    contratos = [r.dados, ...contratos.filter((x) => x.id !== r.dados.id)];
    if (atual !== c) return true;
    atual = JSON.parse(JSON.stringify(r.dados));
    mudou = false;
    desenharEditor();
    P.toast(recado || "Salvo");
    return true;
  }

  async function trocarStatus(e) {
    const antes = atual.status, novoStatus = e.target.value;
    if (antes === "rascunho") {
      const { texto, faltas } = textoDe(atual);
      if (faltas.length) { e.target.value = antes; return P.toast("Antes, preencha: " + faltas.join(", ") + ".", true); }
      atual.texto = texto;
    }
    atual.status = novoStatus;
    if (!await salvar(novoStatus === "rascunho" ? "Voltou para rascunho. Já pode mudar." : "Contrato " + nomeDe(STATUS, novoStatus).toLowerCase())) { atual.status = antes; e.target.value = antes; }
  }

  async function apagar() {
    if (!confirm("Apagar este contrato de vez? Isso não tem como desfazer.")) return;
    const r = await P.apagar("contratos", atual.id);
    if (r.erro) return P.toast(r.erro, true);
    contratos = contratos.filter((x) => x.id !== atual.id);
    atual = null; mudou = false;
    desenharLista();
    P.toast("Apagado");
  }

  const janelaTexto = (titulo, nota, texto, aoSalvar) => {
    const j = P.janela({ titulo, larga: true, corpo: `<p class="nota">${nota}</p><div class="campos"><div class="inteiro"><textarea class="ct-texto" aria-label="${titulo}">${esc(texto)}</textarea></div></div>`,
      pe: '<span style="flex:1"></span><button type="button" class="btn" data-cancelar>Cancelar</button><button type="button" class="btn principal" data-ok>Salvar</button>' });
    j.el.querySelector("[data-cancelar]").onclick = j.fechar;
    j.el.querySelector("[data-ok]").onclick = () => aoSalvar(j.el.querySelector("textarea").value, j);
    return j;
  };
  function ajustarTexto() {
    janelaTexto("Ajustar o texto à mão", "Vale só para este contrato. Deixe preenchido o que precisa antes, porque depois os campos param de mudar o texto. Para negrito, use **duas estrelas**.", textoDe(atual).texto, (t, j) => {
      if (t.length > 80000) return P.toast("O texto ficou longo demais.", true);
      atual.dados.manual = true; atual.texto = t; mudou = true;
      j.fechar(); desenharEditor();
      P.toast("Texto ajustado. Não esqueça de salvar.");
    });
  }

  /* ---------- Meus dados e modelos ---------- */
  function formDados() {
    const j = P.formulario({
      titulo: "Meus dados nos contratos", valores: { eu_qualificacao: "brasileira, solteira, criadora de conteúdo UGC, influenciadora e modelo", foro: "São Paulo/SP", ...config },
      campos: [
        { nome: "eu_nome", rotulo: "Meu nome completo", inteiro: true }, { nome: "eu_qualificacao", rotulo: "Como me apresento", inteiro: true },
        { nome: "eu_cpf", rotulo: "CPF" }, { nome: "eu_rg", rotulo: "RG" }, { nome: "eu_endereco", rotulo: "Endereço completo", inteiro: true },
        { nome: "eu_pix", rotulo: "Chave PIX" }, { nome: "eu_perfil", rotulo: "Meu Instagram", dica: "@perfil" }, { nome: "foro", rotulo: "Cidade do contrato", inteiro: true },
        { nome: "par_nome", rotulo: "Nome completo do parceiro", inteiro: true }, { nome: "par_qualificacao", rotulo: "Como se apresenta", inteiro: true },
        { nome: "par_cpf", rotulo: "CPF do parceiro" }, { nome: "par_rg", rotulo: "RG do parceiro" }, { nome: "par_endereco", rotulo: "Endereço do parceiro", inteiro: true },
        { nome: "par_perfil", rotulo: "Instagram do parceiro", dica: "@perfil" }
      ],
      aoSalvar: async (d) => {
        const r = await P.gravar("contratos_config", { id: 1, dados: d }, "id");
        if (r.erro) return r.erro;
        config = d;
        if (atual) previa(); else desenharLista();
      }
    });
    j.el.querySelector("#f-par_nome").closest("div").insertAdjacentHTML("beforebegin", '<h4 class="inteiro tb-parte">Para contratos em casal</h4>');
  }

  function formModelos() {
    let qual = "ugc";
    const j = janelaTexto("Meus modelos", `Mude só as frases. O que está entre chaves ou colchetes é preenchido sozinho: <b>{valor}</b> vira o valor, <b>[uma pessoa|casal]</b> escolhe a frase certa, <b>{se permuta}</b> faz a linha aparecer só em permuta. Os números das cláusulas também são automáticos. Contratos enviados ou assinados não mudam.
      <span class="segmento ct-qual" role="group" aria-label="Qual modelo">${MODELOS.map(([v, r]) => `<button type="button" data-qual="${v}" aria-pressed="${v === qual}">${r}</button>`).join("")}</span>`, modelos.ugc || "", async (t, jan) => {
      if (!t.trim()) return P.toast("O modelo não pode ficar vazio.", true);
      const r = await P.gravar("contratos_modelos", { id: qual, texto: t }, "id");
      if (r.erro) return P.toast(r.erro, true);
      modelos[qual] = t;
      jan.fechar(); P.toast("Modelo salvo");
    });
    const area = j.el.querySelector("textarea");
    j.el.querySelectorAll("[data-qual]").forEach((b) => { b.onclick = () => {
      if (b.dataset.qual === qual) return;
      if (area.value !== (modelos[qual] || "") && !confirm("Trocar de modelo sem salvar o que você mudou?")) return;
      qual = b.dataset.qual; area.value = modelos[qual] || "";
      j.el.querySelectorAll("[data-qual]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    }; });
  }

  // Botão "Gerar contrato" da aba Trabalhos
  P.contratoParaTrabalho = async (t) => {
    if (!podeSair()) return;
    atual = null; mudou = false;
    history.pushState(null, "", "#contratos");
    await P.irPara("contratos");
    abrir(puxarTrabalho(novo(), t), true);
  };

  P.registrar("contratos", {
    titulo: "Contratos",
    iniciar: async (aba) => { el = aba; el.innerHTML = '<p class="vazio">Carregando...</p>'; await carregar(); },
    mostrar: async () => { if (!atual) await carregar(); },
    abrirItem: (id) => {
      history.replaceState(null, "", "#contratos");
      if (atual && atual.id === id) return;
      const c = contratos.find((x) => x.id === id);
      if (c) abrir(c); else P.toast("Esse contrato não existe mais.", true);
    }
  });
})();
