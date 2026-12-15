/* Ligação do portfólio com o banco.
   1. carregarVideos: lê a tabela videos. Se o banco não responder, usa a lista fixa da página.
   2. enviarContato e guardarPedido: gravam os pedidos do site na tabela marcas, como "lead".
   3. registrarVisita: grava uma visita na tabela visitas. Sem cookie e sem serviço de fora.
   4. registrarEvento: anota vídeo clicado, chegada ao formulário, mensagem enviada e clique no WhatsApp. */
(function () {
  var db = function () { return window.banco || null; };
  // O banco carrega em paralelo, sem segurar a abertura da página. "pronto" avisa quando ele já pode ser usado.
  var pronto = new Promise(function (ok) {
    if (document.readyState !== "loading") ok();
    else document.addEventListener("DOMContentLoaded", function () { ok(); });
  });
  var ehLocal = function (link) { return /^videos\//.test(link || ""); };
  var ehMp4 = function (link) { return /\.mp4(\?|#|$)/i.test(link || ""); };

  // Transforma uma linha da tabela no formato que o site já usa nos cartões
  function paraCartao(v, nichos) {
    var n = nichos.find(function (x) { return x.id === v.nicho; });
    var link = (v.link || "").trim();
    var capa = (v.capa || "").trim();
    if (!capa && ehLocal(link) && ehMp4(link)) capa = link.replace(/\.mp4$/i, ".jpg");
    var cartao = {
      nicho: v.nicho,
      tipo: n ? n.nome : (v.formato || ""),
      marca: v.marca || "",
      contexto: v.titulo || "",
      destaque: v.destaque || "",
      capa: capa || ""
    };
    if (ehMp4(link)) cartao.video = link;
    else if (link) cartao.link = link;
    return cartao;
  }

  function comTempo(promessa, ms) {
    return Promise.race([
      promessa,
      new Promise(function (_, nao) { setTimeout(function () { nao(new Error("tempo esgotado")); }, ms); })
    ]);
  }

  // Devolve a lista de vídeos do banco ou, se algo der errado, a lista fixa
  window.carregarVideos = function (fixos, nichos) {
    var consulta = pronto.then(function () {
      if (!db()) throw new Error("sem banco");
      return db().from("videos").select("*")
        .eq("visivel", true).eq("exemplo", false)
        .order("ordem", { ascending: true });
    });
    return comTempo(consulta, 6000).then(function (r) {
      if (r.error || !r.data || !r.data.length) return fixos;
      return r.data.map(function (v) { return paraCartao(v, nichos); });
    }).catch(function () { return fixos; });
  };

  // Formulário de contato: vira uma marca com situação "lead"
  window.enviarContato = function (form) {
    if (!db()) return Promise.resolve(false);
    var f = new FormData(form);
    var pega = function (k) { return String(f.get(k) || "").trim().slice(0, 2000); };
    var nome = pega("marca") || pega("nome");
    var partes = [];
    if (pega("nome")) partes.push("Contato: " + pega("nome"));
    if (pega("orcamento")) partes.push("Orçamento: " + pega("orcamento"));
    if (pega("mensagem")) partes.push("Mensagem: " + pega("mensagem"));
    partes.push("Veio pelo formulário do portfólio");
    var hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    return comTempo(db().from("marcas").insert({
      nome: nome.slice(0, 200),
      email: pega("email").slice(0, 200),
      situacao: "lead",
      origem: "site",
      obs: partes.join("\n").slice(0, 5000),
      ultimo_contato: hoje
    }), 10000).then(function (r) {
      if (!r.error) registrarEvento("mensagem");
      return !r.error;
    }).catch(function () { return false; });
  };

  // Janelinha de orçamento e cartão de nome e e-mail: além de abrir o WhatsApp, guardam o pedido como "lead".
  // Não segura nada: o WhatsApp abre na hora, e o pedido é gravado assim que o banco responder.
  window.guardarPedido = function (nome, email, linhas) {
    var corta = function (t, n) { return String(t || "").trim().slice(0, n); };
    if (!corta(nome, 200)) return Promise.resolve(false);
    var hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    return pronto.then(function () {
      if (!db()) return false;
      return comTempo(db().from("marcas").insert({
        nome: corta(nome, 200),
        email: corta(email, 200),
        situacao: "lead",
        origem: "site",
        obs: linhas.join("\n").slice(0, 5000),
        ultimo_contato: hoje
      }), 10000).then(function (r) { return !r.error; });
    }).catch(function () { return false; });
  };

  // De onde a pessoa veio, num nome fácil de ler
  function origemDaVisita() {
    try {
      var p = new URLSearchParams(location.search);
      var utm = p.get("utm_source") || p.get("origem");
      if (utm) return utm.slice(0, 60);
      if (!document.referrer) return "Direto";
      var host = new URL(document.referrer).hostname.replace(/^www\./, "");
      if (host === location.hostname) return "Direto";
      var nomes = [
        [/instagram\.com$/, "Instagram"], [/tiktok\.com$/, "TikTok"], [/(facebook\.com|fb\.com|fb\.me)$/, "Facebook"],
        [/(whatsapp\.com|wa\.me)$/, "WhatsApp"], [/linkedin\.com$|lnkd\.in$/, "LinkedIn"], [/(youtube\.com|youtu\.be)$/, "YouTube"],
        [/(^|\.)google\./, "Google"], [/bing\.com$/, "Bing"], [/(t\.co|twitter\.com|x\.com)$/, "X"],
        [/threads\.(net|com)$/, "Threads"], [/linktr\.ee$/, "Linktree"], [/mail\./, "E-mail"]
      ];
      for (var i = 0; i < nomes.length; i++) if (nomes[i][0].test(host)) return nomes[i][1];
      return host.slice(0, 60);
    } catch (e) { return "Direto"; }
  }

  // Uma visita por aba aberta. Não conta quando é a Sarah (logada no painel neste navegador).
  // Resolve true quando a visita foi contada: só aí os cliques e a rolagem contam também.
  function contarVisita() {
    try {
      if (localStorage.getItem("naoContarVisita") === "1") return Promise.resolve(false);
      if (sessionStorage.getItem("visitaContada") === "1") return Promise.resolve(true);
    } catch (e) {}
    return db().auth.getSession().then(function (s) {
      if (s && s.data && s.data.session) return false;
      var origem = origemDaVisita();
      return db().from("visitas").insert({ pagina: location.pathname.slice(0, 200), origem: origem }).then(function (r) {
        if (r.error) return false;
        try { sessionStorage.setItem("visitaContada", "1"); sessionStorage.setItem("origemVisita", origem); } catch (e) {}
        return true;
      });
    }).catch(function () { return false; });
  }

  var visita = Promise.resolve(false);
  var jaAnotado = {};

  // Cada coisa conta uma vez por visita: dar play de novo no mesmo vídeo não soma
  function registrarEvento(tipo, detalhe, rotulo) {
    var chave = "ev:" + tipo + ":" + (detalhe || "");
    try { if (sessionStorage.getItem(chave) === "1") return; } catch (e) {}
    if (jaAnotado[chave]) return;
    jaAnotado[chave] = true;
    visita.then(function (contada) {
      if (!contada) return;
      // Ao passar do mídia kit para a página de orçamento, continua valendo a origem do começo da visita
      var origem = "";
      try { origem = sessionStorage.getItem("origemVisita") || ""; } catch (e) {}
      var linha = { pagina: location.pathname.slice(0, 200), origem: origem || origemDaVisita(), tipo: tipo };
      if (detalhe) linha.detalhe = detalhe.slice(0, 300);
      if (rotulo) linha.rotulo = rotulo.slice(0, 200);
      return db().from("visitas").insert(linha).then(function (r) {
        if (!r.error) { try { sessionStorage.setItem(chave, "1"); } catch (e) {} }
      });
    }).catch(function () {});
  }

  function nomeDoVideo(el) {
    var com = el.closest("[aria-label]");
    return com ? com.getAttribute("aria-label").replace(/^(Assistir ao vídeo|Ver)\s+/i, "") : "";
  }

  // Qual botão do WhatsApp foi clicado, pelo texto que ele já leva escrito
  function nomeDoWhats(href) {
    var texto = "";
    try { texto = new URL(href).searchParams.get("text") || ""; } catch (e) {}
    if (/fora da tabela/i.test(texto)) return "Pedido fora da tabela, na página de orçamento";
    if (/montei um orçamento/i.test(texto)) return "Resumo da página de orçamento";
    var m = texto.match(/pacote (.+) de (.+?)\.?$/i);
    if (m) return "Pacote " + m[1] + " (" + m[2] + ")";
    m = texto.match(/interesse em (.+?)\.?$/i);
    if (m) return "Serviço: " + m[1];
    if (/modelos em casal/i.test(texto)) return "Modelos em casal";
    if (/como modelo/i.test(texto)) return "Trabalho como modelo";
    if (/fim de ano/i.test(texto)) return "Aviso de fim de ano, no topo";
    if (/vim pelo seu portf/i.test(texto)) return "Número do WhatsApp, no contato";
    return texto ? "Outro botão" : "WhatsApp do rodapé";
  }

  // Para outras páginas do site (a de orçamento): anota um acontecimento, uma vez por visita.
  // Lá usa formulario/orcamento (abriu a página) e mensagem/orcamento ou orcamento-fora (mandou o pedido).
  window.anotarEvento = function (tipo, detalhe) { registrarEvento(tipo, detalhe, ""); };

  // Anota duas coisas: que esta visita clicou no WhatsApp (uma vez só) e em qual botão
  window.anotarWhats = function (botao) {
    registrarEvento("whatsapp");
    registrarEvento("whatsapp", botao, botao);
  };

  window.registrarVisita = function () {
    visita = pronto.then(function () { return db() ? contarVisita() : false; });

    // Vídeo que começou a tocar dentro do site
    document.addEventListener("play", function (e) {
      var v = e.target;
      if (v && v.tagName === "VIDEO" && v.getAttribute("src")) registrarEvento("clique", v.getAttribute("src"), nomeDoVideo(v));
    }, true);
    // Vídeo que abre fora (Instagram, TikTok, YouTube)
    document.addEventListener("click", function (e) {
      if (e.defaultPrevented || !e.target.closest) return;
      var w = e.target.closest('a[href*="wa.me/"]');
      if (w) window.anotarWhats(nomeDoWhats(w.href));
      var a = e.target.closest("#linhas-nichos a[href], a.case-video[href]");
      if (a) registrarEvento("clique", a.getAttribute("href"), nomeDoVideo(a));
    });
    // Chegou até o formulário de contato
    var form = document.getElementById("form-contato");
    if (form && "IntersectionObserver" in window) {
      var olho = new IntersectionObserver(function (itens) {
        if (!itens.some(function (i) { return i.isIntersecting; })) return;
        olho.disconnect();
        registrarEvento("formulario");
      }, { threshold: 0.2 });
      olho.observe(form);
    }
  };
})();
