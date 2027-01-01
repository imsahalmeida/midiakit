/* Aba TRABALHOS: o que entregar, em que etapa está e o que falta receber.
   No banco a tabela continua se chamando "campanhas". */
(function () {
  "use strict";
  const { esc, ic } = P;
  // Na ordem em que o trabalho anda
  const ETAPAS = ["Negociação", "Fechado", "Aguardando produto", "Roteiro", "Aprovação do roteiro", "Gravação", "Edição", "Enviar", "Aprovação final", "Entregue", "Cancelado"];
  // O que cada etapa quer dizer: aparece ao passar o mouse
  const EXPLICA = {
    "Negociação": "Conversando sobre valor e entrega", "Fechado": "Marca confirmou", "Aguardando produto": "O produto está a caminho",
    "Roteiro": "Escrevendo", "Aprovação do roteiro": "Com a marca", "Gravação": "Gravar vídeos e fotos", "Edição": "Editar o material",
    "Enviar": "Pronto, falta mandar", "Aprovação final": "Enviado, a marca está vendo", "Entregue": "Aprovado, falta receber"
  };
  // Figuração e modelo: você vai até lá. As etapas são menos, e com outro nome.
  const PRESENCA = ["Figuração", "Modelo"], NOME_PRESENCA = { "Negociação": "Teste ou negociação", Fechado: "Confirmado", Entregue: "Feito" };
  const etapasDe = (presenca, atual) => ETAPAS.filter((x) => !presenca || NOME_PRESENCA[x] || x === "Cancelado" || x === atual);
  const nomeEtapa = (presenca, x) => (presenca && NOME_PRESENCA[x]) || x;
  const CATEGORIAS = [["", "Todos"], ["UGC", "UGC"], ["Influ", "Influ"], ["Figuração", "Figuração"], ["Modelo", "Modelo"]];
  const VISUAIS = [["lista", "Lista"], ["grade", "Grade"], ["colunas", "Colunas"]];
  let listas = { plataformas: [], agencias: [] };
  let el, trabalhos = [], marcas = [], parcerias = [], meses = [], roteiros = [], contratos = [];
  let ver = "ativos", categoria = "", origem = "", nicho = "", busca = "", visual = "lista";
  let painelAberto = false, ordem = "prazo", marcados = {}; // marcados: { prazo: ["atrasado"], etapa: ["Edição"] }
  try { const v = localStorage.getItem("trabalhosVisual"); if (VISUAIS.some((x) => x[0] === v)) visual = v; } catch (e) {}

  /* ---------- Como ler um trabalho ----------
     Os cadastros antigos não têm etapa nem categoria: descobre pelo status e pelo tipo de antes. */
  const ETAPA_ANTIGA = { "Briefing": "Fechado", "Aprovação Roteiro": "Aprovação do roteiro", "Aprovado": "Enviar" };
  const T = P.trabalho = {
    marca: (c) => c.cliente || c.campanha || "Sem nome",
    titulo: (c) => (c.cliente && c.campanha && c.campanha !== c.cliente ? c.campanha : ""),
    categoria: (c) => c.categoria || (c.tipo === "Publicidade" ? "Influ" : "UGC"),
    // Sem pacote, roteiro nem contrato de conteúdo
    presenca: (c) => PRESENCA.includes(T.categoria(c)),
    etapa: (c) => c.etapa || (c.ativa === false ? "Entregue" : ETAPA_ANTIGA[c.status] || c.status || "Fechado"),
    // "2 vídeos, 3 fotos". Para influ o vídeo é Reels.
    entregas: (c) => {
      if (T.presenca(c)) {
        const x = c.presenca || {}, h = P.num(x.horas), n = P.num(x.diarias);
        return [x.tipo, n > 1 && P.plural(n, "diária", "diárias"), h && `${h.toLocaleString("pt-BR")} ${h === 1 ? "hora" : "horas"}${n > 1 ? " por dia" : ""}`, x.local].filter(Boolean).join(", ");
      }
      const v = P.num(c.qtd), f = P.num(c.qtd_fotos), s = P.num(c.qtd_stories);
      return [v && (T.categoria(c) === "Influ" ? `${v} Reels` : P.plural(v, "vídeo", "vídeos")), f && P.plural(f, "foto", "fotos"),
        s && P.plural(s, "combo de stories", "combos de stories")].filter(Boolean).join(", ");
    },
    pago: (c) => c.pagamento === "pago",
    // Entregue, com valor em dinheiro e ainda não pago
    faltaReceber: (c) => T.etapa(c) === "Entregue" && !c.permuta && !T.pago(c),
    // Uso em anúncios: os dias contam da entrega, como no contrato. avisa: faltam 7 dias ou já passou.
    uso: (c) => {
      const ate = diaDe(c.uso_ate);
      if (!ate || c.uso_fim || c.exemplo || T.etapa(c) === "Cancelado") return null;
      const n = P.diasEntre(P.hoje(), ate);
      return { ate, n, avisa: n <= 7, texto: n < 0 ? `acabou há ${P.plural(-n, "dia", "dias")}` : n === 0 ? "acaba hoje" : n <= 7 ? `acaba em ${P.plural(n, "dia", "dias")}` : `até ${P.dataBR(ate)}` };
    },
    usoVencendo: (l) => l.filter((c) => (T.uso(c) || {}).avisa).sort((a, b) => T.uso(a).ate.localeCompare(T.uso(b).ate)),
    encerrado: (c) => T.etapa(c) === "Cancelado" || (T.etapa(c) === "Entregue" && !T.faltaReceber(c))
  };
  /* ---------- Conteúdos: cada vídeo, foto ou story, com status e data ----------
     A quantidade vem do trabalho. No banco fica só o que você mudou em cada um. */
  T.STATUS = [["fazer", "A fazer"], ["gravado", "Gravado"], ["editado", "Editado"], ["marca", "Com a marca"], ["aprovado", "Aprovado"], ["pronto", "Entregue"]];
  T.nomeStatus = (c, s, vai) => s === "pronto" && vai !== "entrega" ? "Postado" : (T.STATUS.find((x) => x[0] === s) || T.STATUS[0])[1];
  T.conteudos = (c) => {
    const salvos = Array.isArray(c.conteudos) ? c.conteudos : [], influ = T.categoria(c) === "Influ", lista = [];
    const por = (id, vai, nome) => {
      const s = salvos.find((x) => x && x.id === id) || {};
      const status = T.STATUS.some((x) => x[0] === s.status) ? s.status : T.etapa(c) === "Entregue" ? "pronto" : "fazer";
      // Cada um pode ser diferente do geral: num pacote de 3, só 1 em collab
      const propria = typeof s.collab === "boolean" ? s.collab : null, collab = vai !== "stories" && (propria == null ? !!c.collab && (influ || id !== "f1") : propria);
      if (collab) vai = "feed";
      lista.push({ id, vai, nome, collab, propria, titulo: String(s.titulo || ""), status, data: P.dataValida(s.data) ? String(s.data).slice(0, 10) : "", fixa: !!s.fixa, pronto: status === "pronto" });
    };
    const varios = (letra, n, vai, nome) => { n = Math.min(P.num(n), 60); for (let i = 1; i <= n; i++) por(letra + i, vai, nome + (n > 1 ? " " + i : "")); };
    varios("v", c.qtd, influ ? "feed" : "entrega", influ ? "Reels" : "Vídeo");
    // As fotos de UGC vão juntas para a marca. As de influ são um post cada.
    if (influ) varios("f", c.qtd_fotos, "feed", "Foto");
    else if (P.num(c.qtd_fotos)) por("f1", "entrega", P.plural(P.num(c.qtd_fotos), "foto", "fotos"));
    varios("s", c.qtd_stories, "stories", "Combo de stories");
    return lista;
  };
  // mud: { v1: { status: "gravado" }, v2: { data: "2026-12-20" } }. Uma gravação por vez.
  let filaCont = Promise.resolve();
  T.salvarConteudos = (c, mud) => {
    const antes = c.conteudos, resto = (Array.isArray(antes) ? antes : []).filter((x) => x && !mud[x.id]);
    c.conteudos = resto.concat(T.conteudos(c).filter((x) => mud[x.id]).map((x) => {
      const n = { ...x, ...mud[x.id] };
      const propria = mud[x.id] && "collab" in mud[x.id] ? !!mud[x.id].collab : x.propria;
      return { ...(propria == null ? {} : { collab: propria }), id: n.id, titulo: n.titulo.slice(0, 200), status: n.status, data: n.data || "", fixa: !!(n.data && n.fixa) };
    }));
    const novo = c.conteudos;
    filaCont = filaCont.then(async () => {
      const r = await P.atualizar("campanhas", c.id, { conteudos: novo });
      if (r.erro) { if (c.conteudos === novo) c.conteudos = antes; P.toast(r.erro, true); }
      return r;
    });
    return filaCont;
  };
  const emProducao = (c) => !["Negociação", "Entregue", "Cancelado"].includes(T.etapa(c));
  T.emProducao = emProducao;
  // A próxima data. Data flexível que passou vale como hoje: só a da marca atrasa.
  const proximo = (c) => {
    const x = T.conteudos(c).filter((y) => y.data && !y.pronto).sort((a, b) => a.data.localeCompare(b.data))[0];
    return x ? (!x.fixa && x.data < P.hoje() ? P.hoje() : x.data) : "";
  };
  const mesmaMarca = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  /* ---------- Trabalhos que se repetem todo mês ----------
     Cada mês é um trabalho separado, ligado aos outros pelo serie_id. Ao abrir o painel,
     cria os meses que faltam até hoje, copiando o mais recente. */
  const andarMes = (m, n) => { const d = P.isoParaData(m + "-01"); d.setUTCMonth(d.getUTCMonth() + n); return P.dataParaIso(d).slice(0, 7); };
  // O dia 31 vira o último dia nos meses mais curtos
  const diaNoMes = (m, dia) => { const d = P.isoParaData(andarMes(m, 1) + "-01"); d.setUTCDate(0); return `${m}-${String(Math.min(dia, d.getUTCDate())).padStart(2, "0")}`; };
  const nomeMes = (m) => new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(P.isoParaData(m + "-01"));
  const serieDe = (c, lista) => c.serie_id ? (lista || trabalhos).filter((x) => x.serie_id === c.serie_id).sort((a, b) => b.serie_mes.localeCompare(a.serie_mes)) : [];
  // O mais recente da série é quem diz se continua repetindo
  const repete = (c) => { const u = serieDe(c)[0]; return !!(u && u.repete); };
  const ultimoMes = (serie) => serie.map((x) => x.serie_ate && x.serie_ate > x.serie_mes ? x.serie_ate : x.serie_mes).sort().pop();

  let gerando = null;
  T.gerarMeses = (lista, adiantar) => {
    // Um por vez: Trabalhos e Planner podem pedir juntos
    gerando = (gerando || Promise.resolve()).then(() => criarMeses(lista, adiantar)).catch(() => false);
    return gerando;
  };
  // O mês seguinte ao último, se o trabalho ainda repete e o contrato não acabou
  const mesSeguinte = (c, lista) => {
    const serie = serieDe(c, lista), u = serie[0];
    if (!u || !u.repete || u.id !== c.id) return "";
    const m = andarMes(ultimoMes(serie), 1);
    return u.repete_ate && m > u.repete_ate ? "" : m;
  };
  // adiantar: o serie_id que você quer criar antes do dia 1º
  async function criarMeses(lista, adiantar) {
    const agora = P.hoje().slice(0, 7), novos = [];
    [...new Set(lista.map((c) => c.serie_id).filter(Boolean))].forEach((id) => {
      const serie = serieDe({ serie_id: id }, lista), u = serie[0];
      if (!u.repete) return;
      let m = andarMes(ultimoMes(serie), 1);
      const limite = id === adiantar && m > agora ? m : agora;
      for (let i = 0; m <= limite && (!u.repete_ate || m <= u.repete_ate) && i < 12; i++, m = andarMes(m, 1)) {
        const prev = diaDe(u.pagamento_previsto);
        const distancia = prev ? (Number(prev.slice(0, 4)) - Number(u.serie_mes.slice(0, 4))) * 12 + Number(prev.slice(5, 7)) - Number(u.serie_mes.slice(5, 7)) : 0;
        novos.push({
          cliente: u.cliente, campanha: u.campanha, categoria: T.categoria(u), nicho: u.nicho, origem: u.origem, contato: u.contato, pacote: u.pacote, qtd: u.qtd, qtd_fotos: u.qtd_fotos, qtd_stories: u.qtd_stories,
          entregas: u.entregas, obs: u.obs, permuta: u.permuta, collab: !!u.collab, uso_dias: u.uso_dias, valor: u.valor, etapa: "Fechado", pagamento: "pendente",
          prazo: u.repete_dia ? diaNoMes(m, u.repete_dia) : null, pagamento_previsto: prev && !u.permuta ? diaNoMes(andarMes(m, distancia), Number(prev.slice(8))) : null,
          repete: true, repete_dia: u.repete_dia, repete_ate: u.repete_ate, serie_id: id, serie_mes: m
        });
      }
    });
    if (!novos.length) return false;
    const r = await window.banco.from("campanhas").upsert(novos, { onConflict: "serie_id,serie_mes", ignoreDuplicates: true }).select();
    if (r.error) { P.toast("Não consegui criar os trabalhos do mês. " + P.explicarErro(r.error, "campanhas"), true); return false; }
    const feitos = r.data || [];
    if (feitos.length) P.toast(feitos.length === 1 ? `Novo mês: criei o trabalho de ${T.marca(feitos[0])}.` : `Novo mês: criei ${feitos.length} trabalhos que se repetem.`);
    return true;
  }

  const diaDe = (t) => (P.dataValida(t) ? String(t).slice(0, 10) : "");

  async function carregar() {
    const [a, b, c, d, r, g, k, cf] = await Promise.all([P.ler("campanhas", [["criado_em", false]]), P.ler("marcas"), P.ler("parcerias"), P.ler("parcerias_meses"), P.ler("roteiros", [["criado_em", false]]), P.ler("roteiros_grupos"), P.ler("contratos", [["criado_em", false]]), P.ler("painel_config")]);
    contratos = k.dados; lerListas((cf.dados[0] && cf.dados[0].dados) || {});
    if (!a.erro && await T.gerarMeses(a.dados)) a.dados = (await P.ler("campanhas", [["criado_em", false]])).dados;
    trabalhos = a.dados; marcas = b.dados.filter((m) => !m.exemplo && m.nome); parcerias = c.dados; meses = d.dados;
    roteiros = P.pedidosDeRoteiros ? P.pedidosDeRoteiros(r.dados, g.dados) : [];
    P.conferirCampos("campanhas", trabalhos, ["campanha", "cliente", "categoria", "etapa", "entregas", "origem", "contato", "permuta", "valor", "prazo", "pagamento", "entregue_em", "pagamento_previsto", "pago_em", "obs", "nicho", "pacote", "qtd_fotos", "qtd_stories", "roteiro_id", "repete", "repete_dia", "serie_id", "serie_mes", "serie_ate", "repete_ate", "conteudos", "collab", "uso_dias", "uso_ate", "uso_fim"]);
    desenhar();
  }

  const roteiroDe = (c) => c.roteiro_id ? roteiros.find((r) => r.ids.includes(c.roteiro_id)) : null;
  // Roteiros da mesma marca que ainda não são de nenhum trabalho
  const roteirosSoltos = (marca) => roteiros.filter((r) => mesmaMarca(r.marca, marca) && !trabalhos.some((t) => t.roteiro_id && r.ids.includes(t.roteiro_id)));
  // Marcas com pacote escolhido que ainda não viraram trabalho
  const semTrabalho = () => marcas.filter((m) => m.pacote && !trabalhos.some((t) => mesmaMarca(T.marca(t), m.nome)));

  // No trabalho que se repete, vale também o contrato feito em outro mês
  const contratoDe = (c) => {
    const serie = serieDe(c).map((x) => x.id);
    return contratos.find((x) => x.trabalho_id === c.id) || contratos.find((x) => x.trabalho_id && serie.includes(x.trabalho_id));
  };

  /* ---------- Filtros ----------
     Na mesma linha, vale um OU outro. Entre linhas, tem que valer tudo. */
  // Suas listas de plataformas e agências ficam no banco, não aqui no código
  const limpa = (l) => [...new Map((Array.isArray(l) ? l : []).map((x) => String(x).trim().slice(0, 100)).filter(Boolean).map((x) => [x.toLowerCase(), x])).values()];
  function lerListas(dados) { const o = dados.origens || {}; listas = { plataformas: limpa(o.plataformas), agencias: limpa(o.agencias) }; }
  const naLista = (k, nome) => listas[k].some((x) => x.toLowerCase() === String(nome || "").trim().toLowerCase());
  const DIRETO = "Direto com a marca", TODAS = { "*plataformas": ["plataformas", "Todas as plataformas"], "*agencias": ["agencias", "Todas as agências"] };
  const nomeOrigem = (v) => (TODAS[v] ? TODAS[v][1] : v);
  const veioDe = (c, v) => (TODAS[v] ? naLista(TODAS[v][0], c.origem) : String(c.origem || "").trim().toLowerCase() === v.toLowerCase());
  const passo = (c) => ETAPAS.indexOf(T.etapa(c));
  const FILTROS = [
    ["prazo", "Prazo", [
      ["atrasado", "Atrasados", (c) => emProducao(c) && !!quando(c) && quando(c) < P.hoje()],
      ["semana", "Esta semana", (c) => emProducao(c) && quando(c) >= P.hoje() && quando(c) <= P.somarDias(P.hoje(), 7)],
      ["sem", "Sem prazo", (c) => emProducao(c) && !quando(c)]]],
    ["etapa", "Etapa", ETAPAS.map((e) => [e, e, (c) => T.etapa(c) === e])],
    ["dinheiro", "Pagamento", [
      ["receber", "Falta receber", T.faltaReceber],
      ["pago", "Pago", (c) => !c.permuta && T.pago(c)],
      ["permuta", "Permuta", (c) => !!c.permuta]]],
    ["contato", "Contato", [
      ["inbound", "Inbound", (c) => c.contato === "inbound"],
      ["outbound", "Outbound", (c) => c.contato === "outbound"]]],
    ["tipo", "Tipo", [
      ["mes", "Todo mês", (c) => !!c.serie_mes && (repete(c) || serieDe(c).length > 1)],
      ["collab", "Em collab", (c) => !!pilulaCollab(c)]]],
    ["uso", "Uso em anúncios", [
      ["acabando", "Acabando ou acabou", (c) => !!(T.uso(c) || {}).avisa],
      ["valendo", "Valendo", (c) => !!T.uso(c) && T.uso(c).n >= 0]]],
    ["falta", "Ainda falta", [
      ["contrato", "Sem contrato", (c) => emProducao(c) && !contratoDe(c)],
      ["roteiro", "Sem roteiro", (c) => passo(c) > 0 && passo(c) < 5 && !roteiroDe(c)]]]
  ];
  const ORDENS = [["prazo", "Prazo mais próximo"], ["valor", "Maior valor"], ["marca", "Marca, de A a Z"], ["novo", "Cadastro mais recente"]];
  const escolhidos = (k) => marcados[k] || [];

  // menos: deixa uma linha de fora, para contar quantos cada botão dela traria
  function filtrados(menos) {
    const b = busca.toLowerCase();
    return trabalhos.filter((c) =>
      (!categoria || T.categoria(c) === categoria) &&
      (!origem || veioDe(c, origem)) && (!nicho || c.nicho === nicho) &&
      FILTROS.every(([k, , op]) => k === menos || !escolhidos(k).length || op.some(([v, , vale]) => escolhidos(k).includes(v) && vale(c))) &&
      (!b || [c.cliente, c.campanha, c.entregas, c.origem, c.nicho, T.entregas(c)].some((x) => String(x || "").toLowerCase().includes(b))));
  }
  const ordenar = (l) => ordem === "prazo" ? l : [...l].sort(
    ordem === "valor" ? (x, y) => (y.permuta ? 0 : P.num(y.valor)) - (x.permuta ? 0 : P.num(x.valor))
      : ordem === "marca" ? (x, y) => T.marca(x).localeCompare(T.marca(y), "pt-BR") : (x, y) => String(y.criado_em || "").localeCompare(String(x.criado_em || "")));

  function formListas() {
    P.formulario({
      titulo: "Minhas plataformas e agências",
      valores: { plataformas: listas.plataformas.join("\n"), agencias: listas.agencias.join("\n") },
      campos: [{ nome: "plataformas", rotulo: "Plataformas, uma por linha", tipo: "area" }, { nome: "agencias", rotulo: "Agências, uma por linha", tipo: "area" }],
      aoSalvar: async (d) => {
        const l = (t) => limpa((t || "").split("\n"));
        const r = await P.guardarConfig({ origens: { plataformas: l(d.plataformas), agencias: l(d.agencias) } });
        if (r.erro) return r.erro;
        lerListas(r.dados);
        desenhar();
      }
    });
  }
  function limparFiltros() { marcados = {}; origem = ""; nicho = ""; }
  function desenharFiltros() {
    const opcoes = (campo) => [...new Set(trabalhos.map((c) => c[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const origens = opcoes("origem"), nichos = opcoes("nicho");
    const outras = origens.filter((x) => !naLista("plataformas", x) && !naLista("agencias", x));
    if (origem && !TODAS[origem] && ![...listas.plataformas, ...listas.agencias, ...outras].includes(origem)) origem = "";
    if (!nichos.includes(nicho)) nicho = "";
    const ligados = FILTROS.flatMap(([k, , op]) => op.filter((o) => escolhidos(k).includes(o[0])).map((o) => [k, o[0], o[1]]));
    if (origem) ligados.push(["origem", origem, nomeOrigem(origem)]);
    if (nicho) ligados.push(["nicho", nicho, nicho]);
    const botao = el.querySelector("#cp-filtrar");
    botao.innerHTML = `${ic("filtro")}Filtros${ligados.length ? `<span class="tb-conta">${ligados.length}</span>` : ""}`;
    botao.setAttribute("aria-expanded", painelAberto);

    const caixa = el.querySelector("#cp-painel");
    caixa.hidden = !painelAberto;
    if (painelAberto) {
      const naTela = (c) => ver === "historico" ? T.encerrado(c) : !T.encerrado(c);
      const linhas = FILTROS.map(([k, nome, op]) => {
        const l = filtrados(k).filter(naTela);
        // Só aparece o que tem algum trabalho, para a lista ficar curta
        const bs = op.map(([v, r, vale]) => [v, r, l.filter(vale).length]).filter(([v, , n]) => n || escolhidos(k).includes(v));
        return bs.length ? `<div class="tb-filtro" role="group" aria-label="${nome}"><span>${nome}</span><div>${bs.map(([v, r, n]) => `<button type="button" class="chip" data-f="${k}" data-v="${esc(v)}" aria-pressed="${escolhidos(k).includes(v)}">${r}<span class="nota">${n}</span></button>`).join("")}</div></div>` : "";
      }).join("");
      const escolha = (id, rot, op, v) => `<label>${rot}<select class="campo-sel" id="${id}">${op.map(([a, b]) => `<option value="${esc(a)}" ${a === v ? "selected" : ""}>${esc(b)}</option>`).join("")}</select></label>`;
      caixa.innerHTML = `${linhas}<div class="tb-filtro-pe">
        <label>De onde veio<select class="campo-sel" id="cp-origem"><option value="">Todas</option>${[["Plataformas", "*plataformas", listas.plataformas], ["Agências", "*agencias", listas.agencias], ["Outras", "", outras]].filter((x) => x[2].length).map(([nome, todas, l]) => `<optgroup label="${nome}">${[...(todas ? [[todas, nomeOrigem(todas)]] : []), ...l.map((x) => [x, x])].map(([v, r]) => `<option value="${esc(v)}" ${v === origem ? "selected" : ""}>${esc(r)}</option>`).join("")}</optgroup>`).join("")}</select></label>
        ${nichos.length ? escolha("cp-nicho", "Nicho", [["", "Todos"], ...nichos.map((x) => [x, x])], nicho) : ""}
        ${escolha("cp-ordem", "Ordenar por", ORDENS, ordem)}<button type="button" class="tb-dica" data-listas>${ic("lapis")}Minhas plataformas e agências</button></div>`;
    }
    el.querySelector("#cp-ligados").innerHTML = ligados.length ? `<div class="tb-fechadas"><span>Mostrando só:</span>${ligados.map(([k, v, r]) => `<button type="button" class="chip" data-tirar="${k}" data-v="${esc(v)}" aria-label="Tirar o filtro ${esc(r)}">${esc(r)}<span aria-hidden="true">×</span></button>`).join("")}<button type="button" class="tb-dica" data-limpar>Limpar filtros</button></div>` : "";
  }

  // Sem prazo geral, vale a próxima data dos conteúdos
  const quando = (c) => diaDe(c.prazo) || proximo(c);
  const porPrazo = (x, y) => (quando(x) || "9999").localeCompare(quando(y) || "9999");

  // Junta os trabalhos em grupos, na ordem do que pede atenção primeiro
  function grupos(lista) {
    const hoje = P.hoje(), semana = P.somarDias(hoje, 7);
    const fazer = lista.filter(emProducao).sort(porPrazo);
    const p = quando;
    return [
      ["Atrasados", fazer.filter((c) => p(c) && p(c) < hoje)],
      ["Para esta semana", fazer.filter((c) => p(c) >= hoje && p(c) <= semana)],
      ["Mais para a frente", fazer.filter((c) => p(c) > semana)],
      ["Sem prazo", fazer.filter((c) => !p(c))],
      ["Entregue, falta receber", lista.filter(T.faltaReceber).sort((x, y) => (diaDe(x.pagamento_previsto) || "9999").localeCompare(diaDe(y.pagamento_previsto) || "9999"))],
      ["Em negociação", lista.filter((c) => T.etapa(c) === "Negociação").sort(porPrazo)]
    ];
  }
  const historico = (lista) => {
    const d = (c) => diaDe(c.pago_em) || diaDe(c.entregue_em) || diaDe(c.prazo) || diaDe(c.criado_em);
    return lista.filter(T.encerrado).sort((x, y) => d(y).localeCompare(d(x)));
  };

  /* ---------- Desenho ---------- */
  function resumo() {
    const hoje = P.hoje(), mes = hoje.slice(0, 7), reais = trabalhos.filter((c) => !c.exemplo);
    const soma = (l) => l.reduce((s, c) => s + P.num(c.valor), 0);
    const g = grupos(reais), atrasados = g[0][1].length, semana = g[1][1].length;
    const receber = g[4][1];
    const andamento = reais.filter((c) => emProducao(c) && !c.permuta && !T.pago(c));
    const entrou = soma(reais.filter((c) => !c.permuta && T.pago(c) && diaDe(c.pago_em).startsWith(mes)));
    const daqui = P.resumoParcerias(parcerias, meses, mes);
    el.querySelector("#cp-faixa").innerHTML = `
      <div><small>Entregar esta semana</small><strong>${semana}</strong><em>${atrasados ? P.plural(atrasados, "atrasado", "atrasados") : "nada atrasado"}</em></div>
      <div><small>Falta receber</small><strong>${P.moeda(soma(receber))}</strong><em>${P.plural(receber.length, "trabalho entregue", "trabalhos entregues")}${andamento.length ? `, mais ${P.moeda(soma(andamento))} em produção` : ""}</em></div>
      <div><small>Entrou este mês</small><strong>${P.moeda(entrou + daqui.comissao)}</strong><em>${daqui.comissao ? `${P.moeda(daqui.comissao)} de parcerias` : "trabalhos e parcerias"}</em></div>
      <div><small>Parcerias com pendência</small><strong>${daqui.pendentes}</strong><em><a href="#parcerias">ver parcerias</a></em></div>`;
  }

  function avisoData(c) {
    const hoje = P.hoje();
    if (T.faltaReceber(c)) {
      const d = diaDe(c.pagamento_previsto);
      if (!d) return '<span class="nota">sem data para receber</span>';
      const n = P.diasEntre(hoje, d);
      return `<span class="nota">recebe</span> ${P.dataCurta(d)}${n < 0 ? `<span class="alerta vermelho">passou ${P.plural(-n, "dia", "dias")}</span>` : n === 0 ? '<span class="alerta amarelo">hoje</span>' : ""}`;
    }
    if (T.encerrado(c)) {
      const d = diaDe(c.pago_em) || diaDe(c.entregue_em) || diaDe(c.prazo);
      return d ? `<span class="nota">${diaDe(c.pago_em) && !c.permuta ? "pago" : diaDe(c.entregue_em) ? (T.presenca(c) ? "feito" : "entregue") : T.presenca(c) ? "dia" : "prazo"}</span> ${P.dataBR(d)}` : "";
    }
    const d = diaDe(c.prazo);
    if (!d) return "";
    const n = P.diasEntre(hoje, d);
    const a = n < 0 ? `<span class="alerta vermelho">${P.plural(-n, "dia", "dias")} de atraso</span>` : n === 0 ? '<span class="alerta amarelo">hoje</span>' : n <= 3 ? `<span class="alerta amarelo">em ${P.plural(n, "dia", "dias")}</span>` : "";
    return `<span class="nota">${T.presenca(c) ? "dia" : "entrega"}</span> ${P.dataCurta(d)}${a}`;
  }

  /* ---------- Pedaços que se repetem na lista, na grade e nas colunas ---------- */
  const pilulaCat = (c) => `<span class="pilula ${{ Influ: "t-publicidade", "Figuração": "t-figuracao", Modelo: "t-modelo" }[T.categoria(c)] || "t-conteudo"}">${T.categoria(c)}</span>`;
  // "2 de 6", quando o contrato tem mês para acabar
  const entreMeses = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) + 1;
  const conta = (c) => {
    const s = serieDe(c), ate = s.length && s[0].repete_ate, inicio = s.length && s[s.length - 1].serie_mes;
    return ate && ate >= c.serie_mes ? `, ${entreMeses(inicio, c.serie_mes)} de ${entreMeses(inicio, ate)}` : "";
  };
  const pilulaCollab = (c) => {
    const l = T.conteudos(c).filter((x) => x.vai !== "stories"), n = l.filter((x) => x.collab).length;
    return n || (c.collab && !l.length) ? `<span class="pilula tb-collab" title="Vai para o seu feed em collab com a marca">${n < l.length ? `${n} em collab` : "Collab"}</span>` : "";
  };
  const pilulaMes = (c) => c.serie_mes && (repete(c) || serieDe(c).length > 1) ? `<span class="pilula tb-mes" title="${repete(c) ? "Repete todo mês" : "Parou de repetir"}">${repete(c) ? "Todo mês: " : ""}${esc(nomeMes(c.serie_mes))}${conta(c)}</span>` : "";
  const escolhaEtapa = (c) => {
    const et = T.etapa(c);
    return `<select class="tb-etapa e-${ETAPAS.indexOf(et)}" data-etapa aria-label="Etapa de ${esc(T.marca(c))}">${etapasDe(T.presenca(c), et).map((x) => `<option value="${x}" ${x === et ? "selected" : ""}>${nomeEtapa(T.presenca(c), x)}</option>`).join("")}</select>`;
  };
  const valorDe = (c) => c.permuta ? '<span class="pilula">Permuta</span>' : `<b>${P.moeda(c.valor)}</b>${T.pago(c) ? ' <span class="pilula pago">Pago</span>' : ""}`;
  const botaoRecebi = (c) => T.faltaReceber(c) ? `<button type="button" class="btn tb-acao" data-recebi>${ic("check")}Recebi</button>` : "";

  // Roteiro ligado, com a situação dele. Sem roteiro: oferece ligar um que já existe ou escrever.
  function roteiroHtml(c) {
    const r = roteiroDe(c), n = ETAPAS.indexOf(T.etapa(c));
    if (r) {
      const proxima = n < 5 && n > 0 && r.estado === "aprovado" ? "Gravação" : n < 4 && n > 0 && (r.estado === "enviado" || r.estado === "visto") ? "Aprovação do roteiro" : "";
      return `<div class="tb-roteiro"><a href="#roteiros/${esc(r.id)}" title="Abrir o roteiro">${ic("roteiro")}Roteiro</a>${r.pilula}${proxima ? `<button type="button" class="tb-dica" data-ir="${proxima}">Passar para ${proxima}</button>` : ""}</div>`;
    }
    if (n < 1 || n > 4 || T.presenca(c)) return "";
    return `<div class="tb-roteiro">${roteirosSoltos(T.marca(c)).length ? `<button type="button" class="tb-dica" data-ligar>${ic("link")}Ligar ao roteiro que já existe</button>` : `<button type="button" class="tb-dica" data-escrever>${ic("roteiro")}Escrever roteiro</button>`}</div>`;
  }

  const usoHtml = (c) => {
    const u = T.uso(c), cobrar = T.faltaReceber(c) ? `<div class="tb-roteiro"><button type="button" class="tb-dica" data-cobrar>${ic("mensagem")}Escrever cobrança</button></div>` : "";
    return cobrar + (u ? `<div class="tb-roteiro"><button type="button" class="tb-dica ${u.avisa ? "us-avisa" : ""}" data-uso title="Renovar ou encerrar">${ic("relogio")}${T.presenca(c) ? "Uso da imagem" : "Uso em anúncios"} ${u.texto}</button></div>` : "");
  };

  /* ---------- Janela do uso em anúncios: renovou, não renovou ou manda mensagem ---------- */
  T.abrirUso = (c, depois) => {
    const u = T.uso(c);
    if (!u) return;
    // Renovou antes de acabar: soma ao prazo que já existe. Depois: conta de hoje.
    const base = u.ate > P.hoje() ? u.ate : P.hoje(), dias = [30, 60, 90];
    const j = P.janela({
      titulo: `Uso em anúncios: ${T.marca(c)}`, classe: "ret-janela",
      corpo: `<p style="margin:0">${u.n < 0 ? "O prazo acabou em" : "A marca pode usar em anúncios até"} <b>${P.dataBR(u.ate)}</b>.</p>${T.titulo(c) || T.entregas(c) ? `<p class="nota" style="margin:2px 0 0">${esc(T.titulo(c) || T.entregas(c))}</p>` : ""}
        <button type="button" class="btn" data-escrever style="margin-top:12px">${ic("mensagem")}Escrever sobre a renovação</button>
        <p class="ret-pergunta">A marca renovou? Até quando?</p>
        <div class="ret-dias us-dias">${dias.map((n) => `<button type="button" data-dia="${P.somarDias(base, n)}"><b>mais ${n} dias</b><small>${P.dataBR(P.somarDias(base, n))}</small></button>`).join("")}</div>
        <div class="campos"><div><label for="us-data">📅 Ou escolha o dia</label><input type="date" id="us-data" min="${P.hoje()}"></div></div>
        <p class="nota">O valor da renovação não entra sozinho: quando receber, anote em Financeiro, no botão Entrada.</p><p class="erro-form" hidden></p>`,
      pe: '<button type="button" class="btn" data-nao title="O aviso some. Lembre a marca de tirar os anúncios do ar.">Não renovou</button><span style="flex:1"></span><button type="button" class="btn principal" data-salvar>Salvar renovação</button>'
    });
    const q = (s) => j.el.querySelector(s), data = q("#us-data"), erro = (t) => { q(".erro-form").textContent = t; q(".erro-form").hidden = !t; };
    const marcar = () => j.el.querySelectorAll("[data-dia]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.dia === data.value));
    const salvar = async (mud, texto) => {
      const bs = j.el.querySelectorAll(".janela-pe button");
      bs.forEach((b) => { b.disabled = true; });
      const r = await P.atualizar("campanhas", c.id, mud);
      bs.forEach((b) => { b.disabled = false; });
      if (r.erro) return erro(r.erro);
      Object.assign(c, r.dados || mud);
      j.fechar(); depois(); P.toast(texto);
    };
    j.el.querySelectorAll("[data-dia]").forEach((b) => { b.onclick = () => { data.value = b.dataset.dia; erro(""); marcar(); }; });
    data.oninput = marcar;
    marcar();
    q("[data-escrever]").onclick = () => P.mensagem({ marca: { nome: T.marca(c) }, trabalho: c, tipo: "renovacao" });
    q("[data-nao]").onclick = () => salvar({ uso_fim: "encerrado" }, "Anotado. O aviso saiu.");
    q("[data-salvar]").onclick = () => {
      if (!data.value) return erro("Escolha até quando a marca renovou.");
      if (data.value < P.hoje()) return erro("Escolha um dia de hoje em diante.");
      salvar({ uso_ate: data.value, uso_fim: null }, `Renovado até ${P.dataBR(data.value)}`);
    };
  };

  // Contrato do trabalho. Sem contrato: oferece gerar enquanto a produção não começou.
  function contratoHtml(c) {
    const k = contratoDe(c);
    if (k) return `<div class="tb-roteiro"><a href="#contratos/${esc(k.id)}" title="Abrir o contrato">${ic("contrato")}Contrato</a>${P.pilulaContrato(k.status)}</div>`;
    return ETAPAS.indexOf(T.etapa(c)) < 3 && !T.presenca(c) ? `<div class="tb-roteiro"><button type="button" class="tb-dica" data-contrato>${ic("contrato")}Gerar contrato</button></div>` : "";
  }

  // Quantos conteúdos já saíram e qual é o próximo
  function conteudosHtml(c) {
    const l = T.conteudos(c);
    if (!l.length || !emProducao(c)) return "";
    const prontos = l.filter((x) => x.pronto).length, prox = proximo(c), um = l.length === 1;
    // Tudo vai para o feed, tudo vai para a marca, ou um pouco de cada
    const palavra = l.every((x) => x.vai !== "entrega") ? (um ? "postado" : "postados") : l.every((x) => x.vai === "entrega") ? (um ? "entregue" : "entregues") : "prontos";
    const semDia = l.some((x) => x.vai !== "entrega" && !x.pronto && !x.data);
    return `<div class="tb-roteiro"><button type="button" class="tb-dica" data-conteudos title="Ver o status de cada conteúdo">${ic("check")}${prontos} de ${l.length} ${palavra}</button>${prox ? `<span class="nota">próximo ${P.dataCurta(prox)}</span>` : ""}${semDia ? `<button type="button" class="tb-dica" data-conteudos>${ic("cal")}Colocar no planner</button>` : ""}${prontos === l.length ? '<button type="button" class="tb-dica" data-ir="Entregue">Passar para Entregue</button>' : ""}</div>`;
  }

  /* ---------- Janela dos conteúdos. Salva sozinha a cada mudança. ---------- */
  P.abrirConteudos = (c, { depois, recarregar, lista } = {}) => {
    const prox = mesSeguinte(c, lista);
    const j = P.janela({
      titulo: `${T.marca(c)}${c.serie_mes ? ", " + nomeMes(c.serie_mes) : ""}`, larga: true, corpo: '<div id="cn-corpo"></div>',
      pe: `${prox ? `<button type="button" class="btn" data-proximo>${ic("mais")}Criar ${esc(nomeMes(prox))} agora</button>` : ""}<span style="flex:1"></span><button type="button" class="btn principal" data-ok>Pronto</button>`
    });
    const corpo = j.el.querySelector("#cn-corpo");
    let inicio = P.hoje(), passo = "7";
    function pintar() {
      const l = T.conteudos(c), soltos = l.filter((x) => !x.pronto && !x.data);
      corpo.innerHTML = `${soltos.length > 1 ? `<div class="cn-espalhar"><span>Colocar ${soltos.length} sem data:</span><select id="cn-passo" aria-label="Intervalo"><option value="7">um por semana</option><option value="14">um a cada 15 dias</option><option value="1">um por dia</option></select><span>a partir de</span><input type="date" id="cn-inicio" min="${P.hoje()}" aria-label="A partir de" value="${inicio}"><button type="button" class="btn" id="cn-ir">Preencher</button></div>` : ""}
        <ul class="cn-lista">${l.map((x) => `<li data-c="${x.id}" class="${x.pronto ? "pronto" : ""}">
          <div class="cn-nome"><b>${esc(x.nome)}</b><input data-k="titulo" value="${esc(x.titulo)}" maxlength="200" placeholder="Tema (se quiser)" aria-label="Tema de ${esc(x.nome)}"></div>
          <select data-k="status" class="tb-etapa cn-${x.status}" aria-label="Status de ${esc(x.nome)}">${T.STATUS.map(([v]) => `<option value="${v}" ${v === x.status ? "selected" : ""}>${T.nomeStatus(c, v, x.vai)}</option>`).join("")}</select>
          <label class="cn-data"><span class="sr-only">Dia de ${x.vai === "entrega" ? "entregar" : "postar"} ${esc(x.nome)}</span><input type="date" data-k="data" value="${x.data}"></label>
          <div class="cn-marcas"><label class="cn-fixa"><input type="checkbox" data-k="fixa" ${x.fixa ? "checked" : ""} ${x.data ? "" : "disabled"}>data da marca</label>${x.vai === "stories" ? "" : `<label class="cn-fixa"><input type="checkbox" data-k="collab" ${x.collab ? "checked" : ""}>collab no feed</label>`}</div></li>`).join("")}</ul>
        <p class="nota">${l.some((x) => x.vai !== "entrega") ? "Os dias aparecem no Planner." : "A data é opcional e aparece no Planner. O prazo geral continua no trabalho."} Marque "data da marca" só quando o dia não pode mudar, e "collab no feed" no que também vai para o seu perfil.</p>`;
      const sel = corpo.querySelector("#cn-passo");
      if (!sel) return;
      sel.value = passo;
      corpo.querySelector("#cn-ir").onclick = () => {
        inicio = corpo.querySelector("#cn-inicio").value; passo = sel.value;
        if (!inicio || inicio < P.hoje()) return P.toast("Escolha um dia de hoje para a frente.", true);
        salvar(Object.fromEntries(soltos.map((x, i) => [x.id, { data: P.somarDias(inicio, i * Number(passo)) }])));
        pintar();
      };
    }
    const salvar = (mud) => { const p = T.salvarConteudos(c, mud).then((r) => { if (r.erro) pintar(); if (depois) depois(); }); if (depois) depois(); return p; };
    corpo.addEventListener("change", (e) => {
      const li = e.target.closest("[data-c]"), k = e.target.dataset.k;
      if (!li || !k) return;
      salvar({ [li.dataset.c]: { [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value.trim() } });
      if (k === "titulo") return;
      pintar();
      const volta = corpo.querySelector(`[data-c="${li.dataset.c}"] [data-k="${k}"]`);
      if (volta) volta.focus({ preventScroll: true });
    });
    j.el.querySelector("[data-ok]").onclick = j.fechar;
    const bp = j.el.querySelector("[data-proximo]");
    if (bp) bp.onclick = async () => {
      bp.disabled = true;
      if (await T.gerarMeses(lista || trabalhos, c.serie_id)) { j.fechar(); if (recarregar) recarregar(); } else bp.disabled = false;
    };
    pintar();
  };

  const linha = (c) => {
    const sub = [T.titulo(c), T.entregas(c) || c.entregas, c.nicho, c.origem].filter(Boolean).map(esc).join(" · ");
    return `<li class="tb-linha ${c.exemplo ? "exemplo" : ""}" data-id="${esc(c.id)}">
      <div class="tb-quem"><button type="button" class="tb-nome" data-abrir><span><b>${esc(T.marca(c))}</b>${pilulaCat(c)}${pilulaCollab(c)}${pilulaMes(c)}${c.exemplo ? '<span class="tag-exemplo">exemplo</span>' : ""}</span>${sub ? `<small>${sub}</small>` : ""}</button>${conteudosHtml(c)}${contratoHtml(c)}${roteiroHtml(c)}${usoHtml(c)}</div>
      ${escolhaEtapa(c)}
      <span class="tb-data">${avisoData(c)}</span>
      <span class="tb-valor">${valorDe(c)}</span>
      ${botaoRecebi(c)}
    </li>`;
  };

  const cartao = (c, arrasta) => `<article class="tb-cartao ${c.exemplo ? "exemplo" : ""}" data-id="${esc(c.id)}" ${arrasta ? 'draggable="true"' : ""}>
      <button type="button" class="tb-nome" data-abrir><span><b>${esc(T.marca(c))}</b>${pilulaCat(c)}${pilulaCollab(c)}${pilulaMes(c)}${c.exemplo ? '<span class="tag-exemplo">exemplo</span>' : ""}</span>
        ${[T.titulo(c), T.entregas(c) || c.entregas, [c.nicho, c.origem].filter(Boolean).join(" · ")].filter(Boolean).map((x) => `<small>${esc(x)}</small>`).join("")}</button>
      <div class="tb-linha2"><span class="tb-data">${avisoData(c)}</span><span class="tb-valor">${valorDe(c)}</span></div>
      ${conteudosHtml(c)}
      ${contratoHtml(c)}
      ${roteiroHtml(c)}
      ${usoHtml(c)}
      ${escolhaEtapa(c)}
      ${botaoRecebi(c)}
    </article>`;

  const somar = (itens) => itens.filter((c) => !c.permuta && T.etapa(c) !== "Cancelado").reduce((s, c) => s + P.num(c.valor), 0);

  function quadro(lista) {
    return `<div class="tb-quadro" tabindex="0" aria-label="Trabalhos por etapa">${ETAPAS.slice(0, -1).map((et, i) => {
      const itens = ordenar(lista.filter((c) => T.etapa(c) === et && !T.encerrado(c)).sort(porPrazo)), total = somar(itens);
      return `<section class="tb-coluna" data-coluna="${et}"><header title="${EXPLICA[et]}"><i class="e-${i}"></i><h2>${et}</h2><span class="nota">${itens.length}</span></header>
        <p class="nota">${EXPLICA[et]}${total ? `<br>${P.moeda(total)}` : ""}</p><div class="tb-rolar" aria-label="${et}">${itens.map((c) => cartao(c, true)).join("")}</div></section>`;
    }).join("")}</div>`;
  }

  function desenhar() {
    if (!el) return;
    resumo();
    const marcar = (nome, valor) => el.querySelectorAll(`[data-${nome}]`).forEach((b) => b.setAttribute("aria-pressed", b.dataset[nome] === valor));
    marcar("ver", ver); marcar("cat", categoria); marcar("visual", visual);
    // Figuração e Modelo só viram botão quando existe algum
    el.querySelectorAll("[data-cat]").forEach((b) => { b.hidden = ["Figuração", "Modelo"].includes(b.dataset.cat) && b.dataset.cat !== categoria && !trabalhos.some((c) => T.categoria(c) === b.dataset.cat); });
    desenharFiltros();

    const novas = semTrabalho();
    el.querySelector("#cp-fechadas").innerHTML = novas.length ? `<div class="tb-fechadas"><span>Com pacote escolhido e sem trabalho ainda:</span>${novas.map((m) => `<button type="button" class="chip" data-marca="${esc(m.id)}">${ic("mais")}${esc(m.nome)}</button>`).join("")}</div>` : "";

    const l = filtrados(), filtrando = categoria || origem || nicho || busca || Object.values(marcados).some((x) => x.length), area = el.querySelector("#cp-lista");
    const g = (ver === "historico" ? [["Histórico", historico(l)]] : grupos(l)).filter((x) => x[1].length).map(([nome, itens]) => [nome, ordenar(itens)]);
    if (visual === "colunas" && ver === "ativos" && g.length) {
      const q = area.querySelector(".tb-quadro"), rolagem = q ? q.scrollLeft : 0, alturas = P.rolagemDasColunas(area);
      area.innerHTML = quadro(l);
      P.limitarColunas(area, alturas);
      area.firstElementChild.scrollLeft = rolagem;
      return;
    }
    area.innerHTML = g.length ? g.map(([nome, itens]) => {
      const total = somar(itens), topo = `<div class="tb-grupo"><h2>${nome} <span class="nota">${itens.length}</span></h2>${total ? `<span class="nota">${P.moeda(total)}</span>` : ""}</div>`;
      return visual === "lista" ? `<section class="bloco">${topo}<ul class="tb-lista">${itens.map(linha).join("")}</ul></section>`
        : `<section class="tb-secao-grade">${topo}<div class="tb-grade">${itens.map((c) => cartao(c)).join("")}</div></section>`;
    }).join("") : `<div class="bloco"><p class="vazio">${filtrando ? "Nenhum trabalho com esse filtro ou busca." + (ver === "ativos" ? " Veja também no Histórico." : "") : ver === "historico" ? "Nada por aqui ainda. O que você entregar e receber vem para cá." : "Nenhum trabalho em andamento. Clique em \"Novo trabalho\"."}</p></div>`;
  }

  /* ---------- Mudanças ---------- */
  // Entregou: guarda o dia. Voltou atrás: limpa.
  const datasDaEtapa = (c, etapa) => {
    const entregue_em = etapa === "Entregue" ? diaDe(c.entregue_em) || P.hoje() : null, dias = P.num(c.uso_dias), d = { etapa, entregue_em };
    // O prazo de uso em anúncios começa na entrega. Se voltou atrás, a conta que o painel fez some.
    if (dias && entregue_em && !diaDe(c.uso_ate)) d.uso_ate = P.somarDias(entregue_em, dias);
    else if (dias && !entregue_em && diaDe(c.entregue_em) && diaDe(c.uso_ate) === P.somarDias(diaDe(c.entregue_em), dias)) d.uso_ate = null;
    return d;
  };

  function passar(c, etapa) {
    const recado = etapa === "Entregue" ? (c.permuta || T.pago(c) ? `${nomeEtapa(T.presenca(c), etapa)}. Foi para o Histórico.` : `${nomeEtapa(T.presenca(c), etapa)}. Agora falta receber.`) : etapa === "Cancelado" ? "Cancelado. Foi para o Histórico." : `Agora em: ${nomeEtapa(T.presenca(c), etapa)}`;
    return mudar(c, datasDaEtapa(c, etapa), recado);
  }

  async function mudar(c, mud, recado) {
    const r = await P.atualizar("campanhas", c.id, mud);
    if (r.erro) { P.toast(r.erro, true); return desenhar(); }
    Object.assign(c, r.dados || mud);
    desenhar();
    P.toast(recado);
  }

  function formTrabalho(c, depois, inicial) {
    const nomes = [...marcas.map((m) => m.nome), ...trabalhos.map(T.marca), ...parcerias.map((p) => p.marca)].filter(Boolean);
    const origens = [...new Set([DIRETO, ...listas.plataformas, ...listas.agencias, ...trabalhos.map((x) => x.origem).filter(Boolean)])];
    const nichos = [...new Set([...(window.NICHOS || []).map((n) => n.nome), ...trabalhos.map((x) => x.nicho).filter(Boolean)])];
    const pacotes = P.pacotes || [];
    const ligado = c && roteiroDe(c), eraRepetido = !!c && repete(c);
    const j = P.formulario({
      titulo: c ? "Editar trabalho" : "Novo trabalho",
      valores: c ? {
        ...c, ...Object.fromEntries(Object.entries(c.presenca || {}).map(([k, v]) => ["pr_" + k, v || ""])), marca: T.marca(c), titulo: T.titulo(c), categoria: T.categoria(c), etapa: T.etapa(c), roteiro: ligado ? ligado.id : "", repete: repete(c), repete_dia: (serieDe(c)[0] || c).repete_dia || "",
        qtd: P.num(c.qtd) || "", qtd_fotos: P.num(c.qtd_fotos) || "", qtd_stories: P.num(c.qtd_stories) || "",
        uso_dias: P.num(c.uso_dias) || "", uso_ate: diaDe(c.uso_ate), prazo: diaDe(c.prazo), pagamento_previsto: diaDe(c.pagamento_previsto), recebido: T.pago(c), pago_em: diaDe(c.pago_em), valor: P.num(c.valor) || ""
      } : { categoria: categoria || "UGC", etapa: "Fechado", ...inicial },
      campos: [
        { nome: "marca", rotulo: "Marca", obrigatorio: true, sugestoes: [...new Set(nomes)].sort((a, b) => a.localeCompare(b, "pt-BR")) },
        { nome: "categoria", rotulo: "Categoria", tipo: "lista", opcoes: CATEGORIAS.slice(1) },
        { nome: "nicho", rotulo: "Nicho", sugestoes: nichos, dica: "Escolha ou escreva" },
        { nome: "origem", rotulo: "De onde veio", sugestoes: origens, dica: "Agência, plataforma ou direto" },
        { nome: "contato", rotulo: "Como começou", tipo: "lista", inteiro: true, opcoes: [["", "Não marcado"], ["inbound", "Inbound: a marca me procurou"], ["outbound", "Outbound: eu procurei a marca"]] },
        { nome: "pacote", rotulo: "Pacote", tipo: "lista", inteiro: true, opcoes: [["", "Sem pacote"], ...pacotes.map((p) => [p.id, p.nome]), ["personalizado", "Personalizado"]] },
        { nome: "qtd", rotulo: "Vídeos", tipo: "numero" },
        { nome: "qtd_fotos", rotulo: "Fotos", tipo: "numero" },
        { nome: "qtd_stories", rotulo: "Combos de stories", tipo: "numero" },
        { nome: "collab", rotulo: "Vai para o meu feed em collab com a marca", tipo: "marcar", inteiro: true },
        { nome: "pr_tipo", rotulo: "Tipo de trabalho", sugestoes: ["Comercial"], dica: "Escolha ou escreva" },
        { nome: "pr_chegada", rotulo: "Hora de chegar", tipo: "hora" },
        { nome: "pr_horas", rotulo: "Quantas horas por dia", tipo: "dinheiro", dica: "Ex.: 8" },
        { nome: "pr_diarias", rotulo: "Quantas diárias", tipo: "numero", dica: "Ex.: 1" },
        { nome: "pr_local", rotulo: "Local", inteiro: true },
        { nome: "pr_imagem", rotulo: "Onde podem usar a minha imagem", inteiro: true, dica: "Ex.: TV e internet, por 1 ano" },
        { nome: "entregas", rotulo: "Detalhes da entrega", tipo: "area" },
        { nome: "uso_dias", rotulo: "Dias de uso em anúncios", tipo: "numero", dica: "Ex.: 30. Vazio: não incluído" },
        { nome: "uso_ate", rotulo: "Pode usar até", tipo: "data" },
        { nome: "etapa", rotulo: "Etapa", tipo: "lista", opcoes: ETAPAS.map((x) => [x, x]) },
        { nome: "prazo", rotulo: "Prazo de entrega", tipo: "data" },
        { nome: "repete", rotulo: "Repete todo mês", tipo: "marcar" },
        { nome: "repete_dia", rotulo: "Dia da entrega em cada mês", tipo: "numero", dica: "Ex.: 20" },
        { nome: "repete_ate", rotulo: "Até quando vai", tipo: "lista", opcoes: [["", ""]] },
        { nome: "roteiro", rotulo: "Roteiro", tipo: "lista", inteiro: true, opcoes: [["", "Nenhum ainda"], ...roteiros.map((r) => [r.id, r.nome])] },
        { nome: "permuta", rotulo: "É permuta (não entra na conta do dinheiro)", tipo: "marcar", inteiro: true },
        { nome: "valor", rotulo: "Valor (R$)", tipo: "dinheiro" },
        { nome: "pagamento_previsto", rotulo: "Quando deve cair", tipo: "data" },
        { nome: "recebido", rotulo: "Já recebi", tipo: "marcar" },
        { nome: "pago_em", rotulo: "Recebi em", tipo: "data" },
        { nome: "titulo", rotulo: "Nome da campanha (se tiver)", inteiro: true },
        { nome: "obs", rotulo: "Observação", tipo: "area" }
      ],
      aoSalvar: async (d) => {
        const recebeu = d.recebido && !d.permuta;
        const linha = {
          cliente: d.marca, campanha: d.titulo || "", categoria: d.categoria, nicho: d.nicho, origem: d.origem, contato: d.contato, pacote: d.pacote,
          qtd: d.qtd, qtd_fotos: d.qtd_fotos, qtd_stories: d.qtd_stories, entregas: d.entregas, collab: d.collab, prazo: d.prazo, obs: d.obs,
          // O mesmo roteiro de antes: não mexe na ligação
          roteiro_id: ligado && ligado.id === d.roteiro ? c.roteiro_id : d.roteiro,
          permuta: d.permuta, valor: d.valor, pagamento_previsto: d.permuta ? null : d.pagamento_previsto,
          pagamento: recebeu ? "pago" : "pendente", pago_em: recebeu ? d.pago_em || (c && T.pago(c) ? null : P.hoje()) : null,
          uso_dias: d.uso_dias || null, uso_ate: d.uso_ate
        };
        if (PRESENCA.includes(d.categoria)) {
          if (d.pr_horas > 24) return "As horas por dia vão até 24.";
          if (d.pr_diarias > 365) return "Confira a quantidade de diárias.";
          if ([d.pr_tipo, d.pr_local, d.pr_imagem].some((x) => (x || "").length > 300)) return "Um dos textos ficou muito longo. O limite é de 300 letras.";
          linha.presenca = { tipo: d.pr_tipo, chegada: d.pr_chegada, horas: d.pr_horas, diarias: d.pr_diarias, local: d.pr_local, imagem: d.pr_imagem };
        }
        if (d.uso_dias > 3650) return "Os dias de uso em anúncios passaram do limite de 10 anos.";
        // Mudou os dias sem mexer na data: refaz a conta
        const contou = c && diaDe(c.uso_ate) && diaDe(c.entregue_em) && P.num(c.uso_dias) && diaDe(c.uso_ate) === P.somarDias(diaDe(c.entregue_em), P.num(c.uso_dias));
        if (contou && d.uso_ate === diaDe(c.uso_ate) && d.uso_dias !== P.num(c.uso_dias)) linha.uso_ate = null;
        Object.assign(linha, datasDaEtapa({ ...(c || {}), uso_dias: linha.uso_dias, uso_ate: linha.uso_ate }, d.etapa));
        // Data nova: o aviso volta a valer
        if (c && c.uso_fim && (diaDe(linha.uso_ate) || "") !== diaDe(c.uso_ate)) linha.uso_fim = null;
        // Mudou a caixinha geral: vale para todos de novo
        if (c && d.collab !== !!c.collab && Array.isArray(c.conteudos)) linha.conteudos = c.conteudos.map(({ collab, ...x }) => x);
        const dia = d.repete && d.repete_dia ? d.repete_dia : null;
        if (dia > 31) return "O dia da entrega precisa ser de 1 a 31.";
        const ultimo = c && serieDe(c)[0];
        if (!ultimo) {
          if (d.repete) {
            // O prazo já é de um mês à frente: este trabalho vale para aquele mês
            const agora = P.hoje().slice(0, 7), doPrazo = (d.prazo || "").slice(0, 7);
            if (!d.prazo && dia) linha.prazo = diaNoMes(agora, dia) >= P.hoje() ? diaNoMes(agora, dia) : null;
            Object.assign(linha, { repete: true, repete_dia: dia, repete_ate: d.repete_ate, serie_id: crypto.randomUUID(), serie_mes: doPrazo > agora ? doPrazo : agora });
          }
        } else if (ultimo.id === c.id) Object.assign(linha, { repete: d.repete, repete_dia: d.repete ? dia : c.repete_dia, repete_ate: d.repete ? d.repete_ate : c.repete_ate });
        if ((d.entregas || "").length > 1000) return "O texto dos detalhes ficou muito longo. O limite é de 1.000 letras.";
        // Entregue antes de existir essa data: não inventa o dia
        if (c && d.etapa === "Entregue" && T.etapa(c) === "Entregue") { linha.entregue_em = diaDe(c.entregue_em) || null; if (!linha.entregue_em) linha.uso_ate = d.uso_ate; }
        const r = c ? await P.atualizar("campanhas", c.id, linha) : await P.inserir("campanhas", linha);
        if (r.erro) return r.erro;
        if (c) Object.assign(c, r.dados || linha); else trabalhos.unshift(r.dados);
        // Mexeu num mês antigo: ligar ou parar vale para a série, que é guardada no mais recente
        if (ultimo && ultimo.id !== c.id && (ultimo.repete !== d.repete || (d.repete && ((ultimo.repete_dia || null) !== dia || (ultimo.repete_ate || null) !== d.repete_ate)))) {
          const u = await P.atualizar("campanhas", ultimo.id, { repete: d.repete, ...(d.repete ? { repete_dia: dia, repete_ate: d.repete_ate } : {}) });
          if (u.erro) return u.erro;
          Object.assign(ultimo, u.dados);
        }
        // Voltou a repetir depois de parado: cria só daqui para a frente
        if (ultimo && d.repete && !eraRepetido && ultimoMes(serieDe(c)) < P.hoje().slice(0, 7)) {
          const u = await P.atualizar("campanhas", ultimo.id, { serie_ate: P.hoje().slice(0, 7) });
          if (u.erro) return u.erro;
          Object.assign(ultimo, u.dados);
        }
        desenhar();
        if (depois) depois();
      },
      aoApagar: c ? async () => {
        const serie = serieDe(c), sobra = serie.find((x) => x.id !== c.id);
        // Guarda até que mês já foi criado, para o que você apagou não voltar sozinho
        if (sobra && serie[0].id === c.id && c.repete) {
          const parar = confirm("Este trabalho se repete todo mês. Quer parar de repetir também?\n\nOK: para de repetir.\nCancelar: apaga só este, e no mês que vem é criado outro.");
          const u = await P.atualizar("campanhas", sobra.id, { repete: !parar, repete_dia: c.repete_dia, repete_ate: c.repete_ate || null, serie_ate: ultimoMes(serie) });
          if (u.erro) return u.erro;
          Object.assign(sobra, u.dados);
        }
        const r = await P.apagar("campanhas", c.id);
        if (r.erro) return r.erro;
        trabalhos = trabalhos.filter((x) => String(x.id) !== String(c.id));
        desenhar();
        if (depois) depois();
      } : null
    });

    const campo = (n) => j.el.querySelector("#f-" + n), caixa = (n) => campo(n).closest("div");
    // Títulos que separam a ficha em partes
    [["pacote", "O que entregar"], ["etapa", "Andamento"], ["permuta", "Pagamento"], ["titulo", "Mais detalhes"]]
      .forEach(([n, t]) => caixa(n).insertAdjacentHTML("beforebegin", `<h4 class="inteiro tb-parte">${t}</h4>`));
    caixa("uso_ate").insertAdjacentHTML("afterend", '<p class="nota inteiro" id="tb-nota-uso" style="margin:-4px 0 0">Deixe a data vazia para o painel contar os dias a partir da entrega. Ele avisa uma semana antes de acabar.</p>');
    // As quantidades ficam lado a lado
    const qtds = document.createElement("div");
    qtds.className = "inteiro tb-qtds";
    caixa("qtd").before(qtds);
    qtds.append(caixa("qtd"), caixa("qtd_fotos"), caixa("qtd_stories"));
    // Os pacotes viram botões. A lista continua por baixo, guardando a escolha.
    const lista = campo("pacote"), botoes = document.createElement("div");
    botoes.className = "tb-pacotes";
    lista.hidden = true;
    lista.after(botoes);

    const daMarca = () => marcas.find((m) => mesmaMarca(m.nome, campo("marca").value));
    const diasDe = (p) => (/(\d+) dias de licenciamento/.exec(p.detalhe || "") || [])[1] || "";
    const acharPacote = (id) => pacotes.find((p) => p.id === id);
    function desenharPacotes() {
      const cat = campo("categoria").value, m = daMarca();
      const op = pacotes.filter((p) => p.categoria === cat || p.id === lista.value);
      botoes.innerHTML = [...op.map((p) => [p.id, p.curto, P.moeda(p.valor).replace(/,00$/, "")]), ["personalizado", "Personalizado", ""]].map(([id, nome, preco]) =>
        `<button type="button" class="chip" data-pacote="${id}" aria-pressed="${lista.value === id}">${esc(nome)}${preco ? `<span class="nota">${preco}</span>` : ""}</button>`).join("") +
        (m && m.pacote && m.pacote !== lista.value ? `<p class="nota">Na aba Contatos, esta marca está com: <button type="button" class="tb-dica" data-pacote="${esc(m.pacote)}">${esc(P.nomePacote(m.pacote))}</button></p>` : "");
      campo("qtd").labels[0].textContent = P.emoji(cat === "Influ" ? "Reels" : "Vídeos");
      caixa("qtd_stories").hidden = cat !== "Influ" && !Number(campo("qtd_stories").value);
    }
    function usarPacote(id) {
      const antes = acharPacote(lista.value), p = acharPacote(id), m = daMarca();
      const detalhe = p ? p.detalhe : id === "personalizado" && m && m.pacote === id ? (m.pacote_detalhe || "").slice(0, 1000) : "";
      // O que você escreveu à mão não é trocado
      const livre = (n, velho) => !campo(n).value.trim() || (velho != null && campo(n).value.trim() === String(velho));
      if (livre("entregas", antes && antes.detalhe)) campo("entregas").value = detalhe;
      if (livre("uso_dias", antes && diasDe(antes))) campo("uso_dias").value = p ? diasDe(p) : "";
      if (livre("valor", antes && antes.valor)) campo("valor").value = p ? p.valor : "";
      if (p) {
        campo("categoria").value = p.categoria;
        [["qtd", p.videos], ["qtd_fotos", p.fotos], ["qtd_stories", p.stories]].forEach(([n, v]) => { campo(n).value = v || ""; });
      }
      lista.value = id;
      desenharPacotes();
    }
    botoes.onclick = (e) => {
      const b = e.target.closest("[data-pacote]");
      if (b) usarPacote(b.dataset.pacote === lista.value ? "" : b.dataset.pacote);
    };
    campo("categoria").addEventListener("change", desenharPacotes);
    // Marca que já tem pacote ou roteiro: puxa sozinho no trabalho novo
    const puxarDaMarca = () => {
      const m = daMarca();
      // Se já trabalhou com ela, o pacote da aba Marcas pode ser o antigo: só sugere
      if (!c && m && m.pacote && !lista.value && !trabalhos.some((t) => mesmaMarca(T.marca(t), m.nome))) usarPacote(m.pacote); else desenharPacotes();
      const soltos = roteirosSoltos(campo("marca").value);
      if (!c && !campo("roteiro").value && soltos.length === 1) campo("roteiro").value = soltos[0].id;
    };
    campo("marca").addEventListener("change", puxarDaMarca);
    puxarDaMarca();

    // Collab em UGC: explica o que muda
    campo("collab").closest("label").insertAdjacentHTML("afterend", '<p class="pc-explica" id="tb-explica-collab" aria-live="polite"></p>');
    const explicarCollab = () => {
      const nota = j.el.querySelector("#tb-explica-collab");
      nota.hidden = !campo("collab").checked;
      nota.textContent = campo("categoria").value === "Influ" ? "Aparece no contrato como collab." : "Os vídeos entram no Planner como post do feed. Se for só um deles, salve, clique em \"0 de 3\" no cartão e desmarque os outros.";
    };
    // Figuração e modelo têm ficha própria: diária, horas, local e cachê no lugar de vídeos e pacote.
    // Um campo de conteúdo que já tem algo escrito nunca some.
    const PROPRIOS = ["pr_tipo", "pr_chegada", "pr_horas", "pr_diarias", "pr_local", "pr_imagem"], parteEntrega = caixa("pacote").previousElementSibling;
    const TIPOS_DE = { Modelo: ["Ensaio de fotos", "Campanha em vídeo", "Desfile", "Evento", "Prova de roupa"], "Figuração": ["Comercial", "Série ou novela", "Filme", "Videoclipe", "Programa de TV"] };
    const ajustarPresenca = () => {
      const cat = campo("categoria").value, f = PRESENCA.includes(cat), tem = (n) => !!campo(n).value.trim() && campo(n).value !== "0";
      const nome = (n, sim, nao) => { campo(n).labels[0].textContent = P.emoji(f ? sim : nao); };
      PROPRIOS.forEach((n) => { caixa(n).hidden = !f; });
      ["nicho", "pacote", "roteiro", "uso_dias"].forEach((n) => { caixa(n).hidden = f && !tem(n); });
      qtds.hidden = f && !["qtd", "qtd_fotos", "qtd_stories"].some(tem);
      ["collab", "repete"].forEach((n) => { caixa(n).hidden = f && !campo(n).checked; });
      j.el.querySelector("#tb-nota-uso").hidden = f;
      parteEntrega.textContent = f ? "O trabalho" : "O que entregar";
      nome("marca", "Marca ou produção *", "Marca *");
      nome("origem", "Agência ou quem chamou", "De onde veio");
      nome("entregas", "Figurino, o que levar e outros detalhes", "Detalhes da entrega");
      nome("prazo", "Dia do trabalho", "Prazo de entrega");
      nome("uso_ate", "Imagem liberada até", "Pode usar até");
      nome("valor", "Cachê (R$)", "Valor (R$)");
      nome("titulo", "Nome da campanha ou produção (se tiver)", "Nome da campanha (se tiver)");
      if (f) caixa("pr_tipo").after(caixa("prazo")); else caixa("etapa").after(caixa("prazo"));
      campo("pr_tipo").list.innerHTML = (TIPOS_DE[cat] || []).map((x) => `<option value="${x}">`).join("");
      const et = campo("etapa"), v = et.value, op = etapasDe(f, v);
      et.innerHTML = op.map((x) => `<option value="${x}">${nomeEtapa(f, x)}</option>`).join("");
      et.value = v;
    };
    campo("categoria").addEventListener("change", ajustarPresenca);
    ajustarPresenca();
    campo("collab").addEventListener("change", explicarCollab);
    campo("categoria").addEventListener("change", explicarCollab);
    explicarCollab();

    // Repetição: explica quando vem o próximo
    caixa("repete_ate").insertAdjacentHTML("afterend", '<p class="nota inteiro" id="tb-repete" aria-live="polite"></p>');
    let ateQuando = c ? (serieDe(c)[0] || c).repete_ate || "" : "";
    campo("repete_ate").addEventListener("change", () => { ateQuando = campo("repete_ate").value; explicarRepete(); });
    const explicarRepete = () => {
      const liga = campo("repete").checked, nota = j.el.querySelector("#tb-repete"), agora = P.hoje().slice(0, 7);
      if (liga && !campo("repete_dia").value && campo("prazo").value) campo("repete_dia").value = Number(campo("prazo").value.slice(8)) || "";
      caixa("repete_dia").hidden = caixa("repete_ate").hidden = !liga;
      nota.hidden = !liga && !eraRepetido;
      const serie = c ? serieDe(c) : [], ate = serie.length ? ultimoMes(serie) : campo("prazo").value.slice(0, 7);
      // Meses para escolher, contando do primeiro mês do contrato
      const primeiro = serie.length ? serie[serie.length - 1].serie_mes : ate > agora ? ate : agora;
      const opcoes = Array.from({ length: 36 }, (_, i) => andarMes(primeiro, i)).filter((m) => m >= (serie.length ? ate : primeiro) || m === ateQuando);
      if (ateQuando && !opcoes.includes(ateQuando)) opcoes.unshift(ateQuando);
      campo("repete_ate").innerHTML = '<option value="">Sem data para acabar</option>' + opcoes.map((m) => `<option value="${m}">${nomeMes(m)} de ${m.slice(0, 4)} (${P.plural(entreMeses(primeiro, m), "mês", "meses")})</option>`).join("");
      campo("repete_ate").value = ateQuando;
      const seguinte = andarMes(ate > agora ? ate : agora, 1);
      nota.textContent = liga && ateQuando && seguinte > ateQuando ? "Este é o último mês. Depois dele não cria mais nenhum." : liga ? `O próximo entra sozinho no dia 1º de ${nomeMes(seguinte)}, copiando marca, entregas e valor do mês mais recente.${ateQuando ? ` O último é ${nomeMes(ateQuando)}.` : ""}` : "Vai parar de repetir. Os meses que já existem continuam aqui.";
    };
    campo("repete").addEventListener("change", explicarRepete);
    campo("prazo").addEventListener("change", explicarRepete);
    explicarRepete();

    // Mostra só os campos de dinheiro que fazem sentido
    const ajustar = () => {
      const permuta = campo("permuta").checked, recebido = campo("recebido").checked;
      [["valor", !permuta], ["recebido", !permuta], ["pagamento_previsto", !permuta && !recebido], ["pago_em", !permuta && recebido]]
        .forEach(([n, aparece]) => { caixa(n).hidden = !aparece; });
    };
    campo("permuta").addEventListener("change", ajustar);
    campo("recebido").addEventListener("change", ajustar);
    ajustar();
  }
  // O planner usa isto para abrir um trabalho pelo prazo. Carrega antes: a ficha precisa dos roteiros e marcas.
  P.editarCampanha = async (c, depois) => { await carregar(); formTrabalho(trabalhos.find((x) => String(x.id) === String(c.id)) || c, depois); };

  function baixar() {
    const f = filtrados(), l = ver === "historico" ? ordenar(historico(f)) : grupos(f).flatMap((x) => ordenar(x[1]));
    if (!l.length) return P.toast("Não tem nenhum trabalho para baixar.", true);
    P.baixarCsv("trabalhos", ["Marca", "Campanha", "Categoria", "Pacote", "Vídeos ou Reels", "Fotos", "Combos de stories", "Detalhes", "Nicho", "Etapa", "Prazo", "Entregue em", "Permuta", "Valor", "Previsão de pagamento", "Recebido", "Recebido em", "De onde veio", "Contato", "Observação"],
      l.map((c) => [T.marca(c), T.titulo(c), T.categoria(c), P.nomePacote(c.pacote), P.num(c.qtd), P.num(c.qtd_fotos), P.num(c.qtd_stories), T.presenca(c) ? [T.entregas(c), c.entregas].filter(Boolean).join(". ") : c.entregas, c.nicho, nomeEtapa(T.presenca(c), T.etapa(c)), P.dataBR(c.prazo), P.dataBR(c.entregue_em), c.permuta ? "sim" : "",
        P.num(c.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 }), P.dataBR(c.pagamento_previsto), T.pago(c) ? "sim" : "", P.dataBR(c.pago_em), c.origem, c.contato, c.obs]));
  }

  P.registrar("campanhas", {
    titulo: "Trabalhos",
    iniciar: async (aba) => {
      el = aba;
      el.innerHTML = `
        <div class="faixa" id="cp-faixa"></div>
        <div id="cp-fechadas"></div>
        <div class="bloco-topo tb-barra">
          <div class="segmento" role="group" aria-label="Jeito de ver">${VISUAIS.map(([v, r]) => `<button type="button" data-visual="${v}">${r}</button>`).join("")}</div>
          <div class="segmento" role="group" aria-label="Mostrar"><button type="button" data-ver="ativos">Em andamento</button><button type="button" data-ver="historico">Histórico</button></div>
          <div class="segmento" role="group" aria-label="Categoria">${CATEGORIAS.map(([v, r]) => `<button type="button" data-cat="${v}">${r}</button>`).join("")}</div>
          <button type="button" class="btn" id="cp-filtrar" aria-controls="cp-painel"></button>
          <input type="search" class="busca" id="cp-busca" placeholder="Buscar marca ou entrega" aria-label="Buscar trabalho">
          <div class="tb-botoes"><button type="button" class="btn" id="cp-baixar">${ic("baixar")}Baixar CSV</button>
          <button type="button" class="btn principal" id="cp-novo">${ic("mais")}Novo trabalho</button></div>
        </div>
        <div class="bloco tb-painel" id="cp-painel" hidden></div>
        <div id="cp-ligados"></div>
        <div id="cp-lista"><p class="vazio">Carregando...</p></div>`;
      el.querySelectorAll("[data-ver]").forEach((b) => { b.onclick = () => { ver = b.dataset.ver; desenhar(); }; });
      el.querySelectorAll("[data-cat]").forEach((b) => { b.onclick = () => { categoria = b.dataset.cat; desenhar(); }; });
      el.querySelectorAll("[data-visual]").forEach((b) => { b.onclick = () => { visual = b.dataset.visual; if (visual === "colunas") ver = "ativos"; try { localStorage.setItem("trabalhosVisual", visual); } catch (e) {} desenhar(); }; });
      el.querySelector("#cp-fechadas").onclick = (e) => {
        const b = e.target.closest("[data-marca]"), m = b && marcas.find((x) => String(x.id) === b.dataset.marca);
        if (m) formTrabalho(null, null, { marca: m.nome });
      };
      const focar = (b) => { if (b) b.focus({ preventScroll: true }); };
      el.querySelector("#cp-filtrar").onclick = () => { painelAberto = !painelAberto; desenhar(); };
      el.querySelector("#cp-painel").addEventListener("click", (e) => {
        if (e.target.closest("[data-listas]")) return formListas();
        const b = e.target.closest("[data-f]");
        if (!b) return;
        const { f, v } = b.dataset;
        marcados[f] = escolhidos(f).includes(v) ? escolhidos(f).filter((x) => x !== v) : [...escolhidos(f), v];
        desenhar();
        focar([...el.querySelectorAll(`[data-f="${f}"]`)].find((x) => x.dataset.v === v));
      });
      el.querySelector("#cp-painel").addEventListener("change", (e) => {
        const id = e.target.id;
        if (id === "cp-origem") origem = e.target.value; else if (id === "cp-nicho") nicho = e.target.value; else if (id === "cp-ordem") ordem = e.target.value; else return;
        desenhar();
        focar(el.querySelector("#" + id));
      });
      el.querySelector("#cp-ligados").addEventListener("click", (e) => {
        const b = e.target.closest("[data-tirar]");
        if (b) {
          const { tirar, v } = b.dataset;
          if (tirar === "origem") origem = ""; else if (tirar === "nicho") nicho = ""; else marcados[tirar] = escolhidos(tirar).filter((x) => x !== v);
        } else if (e.target.closest("[data-limpar]")) limparFiltros(); else return;
        desenhar();
        focar(el.querySelector("#cp-filtrar"));
      });
      el.querySelector("#cp-busca").addEventListener("input", (e) => { busca = e.target.value.trim(); desenhar(); });
      el.querySelector("#cp-baixar").onclick = baixar;
      el.querySelector("#cp-novo").onclick = () => formTrabalho(null);
      const lista = el.querySelector("#cp-lista");
      const doEvento = (e) => { const li = e.target.closest("[data-id]"); return li && trabalhos.find((x) => String(x.id) === li.dataset.id); };
      lista.addEventListener("click", (e) => {
        const c = doEvento(e);
        if (!c) return;
        if (e.target.closest("[data-abrir]")) return formTrabalho(c);
        const b = e.target.closest("[data-recebi]");
        if (b) { b.disabled = true; return mudar(c, { pagamento: "pago", pago_em: P.hoje() }, "Recebido! Foi para o Histórico."); }
        if (e.target.closest("[data-cobrar]")) return P.mensagem({ marca: { nome: T.marca(c) }, trabalho: c, tipo: "cobranca" });
        if (e.target.closest("[data-uso]")) return T.abrirUso(c, desenhar);
        const ir = e.target.closest("[data-ir]");
        if (ir) { ir.disabled = true; return passar(c, ir.dataset.ir); }
        if (e.target.closest("[data-conteudos]")) return P.abrirConteudos(c, { depois: desenhar, recarregar: carregar, lista: trabalhos });
        if (e.target.closest("[data-contrato]")) return P.contratoParaTrabalho(c);
        if (e.target.closest("[data-escrever]")) return P.roteiroParaTrabalho({ id: c.id, marca: T.marca(c), videos: P.num(c.qtd), stories: P.num(c.qtd_stories) });
        if (e.target.closest("[data-ligar]")) {
          const soltos = roteirosSoltos(T.marca(c));
          // Mais de um: você escolhe na ficha
          if (soltos.length !== 1) return formTrabalho(c);
          mudar(c, { roteiro_id: soltos[0].id }, "Roteiro ligado a este trabalho");
        }
      });
      lista.addEventListener("change", (e) => {
        const c = doEvento(e);
        if (!c || !e.target.matches("[data-etapa]")) return;
        passar(c, e.target.value);
      });
      // Arrastar de uma coluna para outra
      let levando = null;
      const alvo = (col) => lista.querySelectorAll(".tb-coluna").forEach((x) => x.classList.toggle("alvo", x === col));
      lista.addEventListener("dragstart", (e) => {
        const k = e.target.closest && e.target.closest(".tb-cartao[draggable]");
        if (!k) return;
        levando = k.dataset.id;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "");
        k.classList.add("levando");
      });
      lista.addEventListener("dragover", (e) => { const col = levando && e.target.closest(".tb-coluna"); if (col) e.preventDefault(); if (levando) alvo(col); });
      lista.addEventListener("drop", (e) => {
        const col = levando && e.target.closest(".tb-coluna"), c = levando && trabalhos.find((x) => String(x.id) === levando);
        if (!col || !c) return;
        e.preventDefault();
        if (T.etapa(c) !== col.dataset.coluna) passar(c, col.dataset.coluna);
      });
      lista.addEventListener("dragend", (e) => { levando = null; alvo(null); const k = e.target.closest && e.target.closest(".tb-cartao"); if (k) k.classList.remove("levando"); });
      await carregar();
    },
    mostrar: carregar,
    // Endereço #campanhas/id, usado pelo botão "Ver trabalho" dos Roteiros
    abrirItem: (id) => {
      history.replaceState(null, "", "#campanhas");
      if (id === "novo") return formTrabalho(null);
      const c = trabalhos.find((x) => String(x.id) === id);
      if (c) formTrabalho(c); else P.toast("Esse trabalho não existe mais.", true);
    }
  });
})();
