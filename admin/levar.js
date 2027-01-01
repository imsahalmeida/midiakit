/* LEVAR DADOS PARA FORA: a cópia de segurança de tudo e os prazos no calendário do celular.
   Os dois são arquivos que você baixa. Nada é enviado para ninguém. */
(function () {
  "use strict";
  const { ic } = P;
  function baixarArquivo(nome, texto, tipo) {
    const url = URL.createObjectURL(new Blob([texto], { type: tipo })), a = document.createElement("a");
    a.href = url; a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  /* ---------- Cópia de segurança ---------- */
  // [tabela, nome para você, colunas que não se repetem]
  const TABELAS = [["marcas", "marcas"], ["campanhas", "trabalhos"], ["parcerias", "parcerias"], ["parcerias_meses", "meses das parcerias", ["parceria_id", "mes"]], ["instagram_posts", "posts e ideias"], ["roteiros", "roteiros"], ["roteiros_grupos", "grupos de roteiros"], ["roteiros_eventos", "respostas dos roteiros"],
    ["contratos", "contratos"], ["contratos_config", "dados dos contratos"], ["contratos_modelos", "modelos de contrato"], ["financeiro", "financeiro"], ["calendario", "tarefas"], ["videos", "vídeos do portfólio"], ["marcados", "checklist", ["chave"]], ["painel_config", "suas escolhas do painel"], ["visitas", "visitas do site"]];
  // O banco entrega no máximo 1000 linhas por vez: pede página por página até acabar
  async function lerTudo(tabela, chaves) {
    const linhas = [];
    try {
      for (;;) {
        let q = window.banco.from(tabela).select("*");
        chaves.forEach((c) => { q = q.order(c); });
        const r = await q.range(linhas.length, linhas.length + 499);
        if (r.error) return { erro: P.explicarErro(r.error, tabela) };
        if (!r.data.length) return { linhas };
        linhas.push(...r.data);
      }
    } catch (e) { return { erro: P.explicarErro(e, tabela) }; }
  }
  async function janelaCopia() {
    const cf = await P.ler("painel_config"), ultima = ((cf.dados[0] && cf.dados[0].dados) || {}).copia_em;
    const j = P.janela({
      titulo: "Cópia dos meus dados",
      corpo: `<p style="margin-top:0">Baixa um arquivo com tudo o que está no painel: marcas, trabalhos, roteiros, posts, contratos, financeiro e o resto.</p>
        <p>Guarde num lugar só seu. <b>Ele tem dados pessoais dos contratos</b>, como CPF e endereço, então não mande para ninguém.</p>
        <p class="nota">Fotos e vídeos não vão no arquivo, só o endereço deles. É uma cópia de segurança para recuperar os dados se algo der errado, não uma planilha. Para abrir no Excel, use o "Baixar CSV" de cada aba.</p>
        <p class="nota" id="cp-estado" role="status">${P.dataValida(ultima) ? `Última cópia: ${P.dataBR(ultima)}.` : "Você ainda não baixou nenhuma cópia."}</p>`,
      pe: `<span style="flex:1"></span><button type="button" class="btn principal" data-baixar>${ic("baixar")}Baixar cópia</button>`
    });
    const b = j.el.querySelector("[data-baixar]"), estado = j.el.querySelector("#cp-estado");
    b.onclick = async () => {
      b.disabled = true;
      const dados = {}, faltou = [];
      for (const [t, nome, chaves] of TABELAS) {
        estado.textContent = `Copiando ${nome}...`;
        const r = await lerTudo(t, chaves || ["id"]);
        if (r.erro) faltou.push(nome); else dados[t] = r.linhas;
      }
      b.disabled = false;
      const total = Object.values(dados).reduce((s, l) => s + l.length, 0);
      if (!Object.keys(dados).length) { estado.textContent = "Não consegui copiar nada agora. Confira a internet e tente de novo."; return; }
      baixarArquivo(`copia-do-painel-${P.hoje()}${faltou.length ? "-incompleta" : ""}.json`, JSON.stringify({ feito_em: new Date().toISOString(), completa: !faltou.length, faltou, dados }, null, 1), "application/json");
      if (faltou.length) { estado.textContent = `Atenção, a cópia ficou incompleta. Não consegui copiar: ${faltou.join(", ")}.`; return; }
      const g = await P.guardarConfig({ copia_em: P.hoje() });
      estado.textContent = `Pronto, ${P.plural(total, "registro copiado", "registros copiados")}. O arquivo está nos seus downloads.${g.erro ? " Só não consegui anotar a data desta cópia." : ""}`;
    };
  }
  document.getElementById("copia").onclick = () => { document.body.classList.remove("gaveta-aberta"); janelaCopia(); };

  /* ---------- Prazos no calendário do celular ----------
     Arquivo .ics, que Google Agenda e iPhone entendem. É uma foto do momento: mudou a data, baixe de novo. */
  const GRUPOS = [["prazos", "Prazos e entregas de trabalhos", true], ["posts", "Posts e stories", true], ["tarefas", "Tarefas do planner", true], ["receber", "Pagamentos para cair", true], ["retomar", "Marcas para retomar", false], ["uso", "Fim do uso em anúncios", true]];
  const DE = { stories: "posts", feed: "posts", postar: "tarefas", gravar: "tarefas", editar: "tarefas", entrega: "prazos", prazo: "prazos" };
  const dia = (t) => (P.dataValida(t) ? String(t).slice(0, 10) : "");
  function eventos(base, marcas, ate) {
    const T = P.trabalho, hoje = P.hoje(), l = [], cabe = (d) => d >= hoje && d <= ate;
    P.planner.itens().tudo.filter((x) => !x.feito && cabe(x.data)).forEach((x) => {
      const post = x.k.startsWith("i|") && P.instagram.posts.find((p) => "i|" + p.id === x.k);
      l.push({ g: DE[x.tipo], k: x.k, data: x.data, hora: post && post.hora, titulo: `${x.marca}: ${x.texto}` });
    });
    base.campanhas.filter((c) => !c.exemplo).forEach((c) => {
      const p = dia(c.pagamento_previsto), u = T.uso(c);
      if (p && cabe(p) && !c.permuta && !T.pago(c) && (T.faltaReceber(c) || T.emProducao(c))) l.push({ g: "receber", k: "r|" + c.id, data: p, titulo: `Receber de ${T.marca(c)}: ${P.moeda(c.valor)}` });
      if (u && cabe(u.ate)) l.push({ g: "uso", k: "u|" + c.id, data: u.ate, antes: 7, titulo: `${T.marca(c)}: acaba o uso em anúncios` });
    });
    marcas.forEach((m) => { const d = P.retomar.retomarEm(m); if (!m.exemplo && d && cabe(d)) l.push({ g: "retomar", k: "m|" + m.id, data: d, titulo: `Retomar ${m.nome}${m.retomar_obs ? ": " + m.retomar_obs : ""}` }); });
    return l;
  }
  // Cada linha do arquivo pode ter até 75 bytes. O resto continua na linha de baixo, com um espaço na frente.
  const dobrar = (linha) => {
    const cod = new TextEncoder(), out = [];
    let atual = "", n = 0;
    for (const c of linha) { const t = cod.encode(c).length; if (n + t > 73) { out.push(atual); atual = " "; n = 1; } atual += c; n += t; }
    return [...out, atual].join("\r\n");
  };
  function montarIcs(l) {
    const limpo = (t) => String(t).replace(/\\/g, "\\\\").replace(/\r?\n/g, " ").replace(/[;,]/g, "\\$&"), utc = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, ""), agora = new Date(), so = (iso) => iso.replace(/-/g, "");
    const linhas = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Painel//Prazos//PT-BR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Meu painel"];
    l.forEach((x) => {
      linhas.push("BEGIN:VEVENT", `UID:${encodeURIComponent(x.k)}@painel`, `DTSTAMP:${utc(agora)}`, `SEQUENCE:${Math.floor(agora / 60000)}`, `SUMMARY:${limpo(x.titulo)}`);
      if (x.hora) { const i = new Date(`${x.data}T${x.hora}:00-03:00`); linhas.push(`DTSTART:${utc(i)}`, `DTEND:${utc(new Date(+i + 1800000))}`); }
      else linhas.push(`DTSTART;VALUE=DATE:${so(x.data)}`, `DTEND;VALUE=DATE:${so(P.somarDias(x.data, 1))}`, "TRANSP:TRANSPARENT");
      // Dia inteiro começa à meia-noite: o aviso toca às 9h. Fim do uso: também uma semana antes.
      (x.hora ? ["-PT30M"] : x.antes ? [`-P${x.antes - 1}DT15H`, "PT9H"] : ["PT9H"]).forEach((t) => linhas.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${limpo(x.titulo)}`, `TRIGGER:${t}`, "END:VALARM"));
      linhas.push("END:VEVENT");
    });
    return [...linhas, "END:VCALENDAR"].map(dobrar).join("\r\n") + "\r\n";
  }
  P.levarParaCelular = async () => {
    const [base, m] = await Promise.all([P.planner.buscar(), P.ler("marcas")]);
    const j = P.janela({
      titulo: "Prazos no calendário do celular", classe: "lv-janela",
      corpo: `<p style="margin-top:0">Baixe um arquivo com as suas datas para o calendário do celular te avisar às 9h do dia.</p>
        <div class="campos"><div class="inteiro"><label for="lv-dias">📅 Levar o que tem nos próximos</label><select id="lv-dias"><option value="30">30 dias</option><option value="60">60 dias</option><option value="90">90 dias</option></select></div></div>
        <div class="lv-grupos">${GRUPOS.map(([k, r, sim]) => `<label class="marcar"><input type="checkbox" value="${k}" ${sim ? "checked" : ""}><span>${r}</span><b></b></label>`).join("")}</div>
        <p class="nota"><b>No iPhone:</b> abra o arquivo e toque em adicionar tudo.<br><b>No Google Agenda:</b> no computador, entre em Configurações, Importar, e escolha o arquivo. Aparece no celular também.</p>
        <p class="nota">Se uma data mudar no painel, o celular não fica sabendo sozinho: baixe de novo. Crie um calendário só para isso, assim é fácil apagar e trocar.</p>`,
      pe: `<span class="nota" id="lv-conta" role="status"></span><span style="flex:1"></span><button type="button" class="btn principal" data-baixar>${ic("baixar")}Baixar arquivo</button>`
    });
    const $ = (s) => j.el.querySelector(s);
    let l = [];
    const contar = () => {
      const todos = eventos(base, m.dados, P.somarDias(P.hoje(), Number($("#lv-dias").value))), ligados = [...j.el.querySelectorAll(".lv-grupos input:checked")].map((x) => x.value);
      j.el.querySelectorAll(".lv-grupos input").forEach((x) => { x.closest("label").querySelector("b").textContent = todos.filter((y) => y.g === x.value).length; });
      l = todos.filter((x) => ligados.includes(x.g)).sort((a, b) => a.data.localeCompare(b.data));
      $("#lv-conta").textContent = P.plural(l.length, "data", "datas");
      $("[data-baixar]").disabled = !l.length;
    };
    j.el.querySelector(".janela-corpo").addEventListener("change", contar);
    contar();
    $("[data-baixar]").onclick = () => { baixarArquivo(`prazos-${P.hoje()}.ics`, montarIcs(l), "text/calendar;charset=utf-8"); j.fechar(); P.toast("Arquivo baixado"); };
  };
})();
