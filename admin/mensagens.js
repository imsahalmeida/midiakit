/* MENSAGENS PRONTAS: textos para mandar às marcas, já com o nome e os dados preenchidos.
   Nada é enviado sozinho: você revisa, copia ou abre a conversa no WhatsApp.
   Os textos que você mudar ficam em painel_config. */
(function () {
  "use strict";
  const { esc, ic } = P;
  const SITE = "https://imsahalmeida.github.io/midiakit/";
  const TIPOS = [
    ["primeiro", "Primeiro contato", "Oi, {marca}! Tudo bem?\n\nEu sou a Sarah Almeida, criadora de conteúdo UGC e influenciadora. Conheci a marca de vocês e pensei em algumas ideias de vídeo que combinam muito com ela.\n\nMeu portfólio e os meus pacotes estão aqui: {site}\n\nPosso te mandar uma ideia de conteúdo?"],
    ["retorno", "Retomar conversa", "Oi, {marca}! Tudo bem?\n\nPassando para retomar a nossa conversa. Conseguiram dar uma olhada no que te mandei?\n\nSe fizer sentido, posso ajustar a proposta para o que vocês precisam agora. Meu portfólio está aqui: {site}"],
    ["cobranca", "Cobrar pagamento", "Oi, {marca}! Tudo bem?\n\nPassando para lembrar do pagamento de {valor}, referente a {entrega}, que estava previsto para {vencimento}.\n\nConsegue verificar para mim, por favor? Se já foi feito, é só me mandar o comprovante. Obrigada!"],
    ["renovacao", "Renovar uso em anúncios", "Oi, {marca}! Tudo bem?\n\nO prazo para usar em anúncios o conteúdo que fiz para vocês ({entrega}) vai até {fim}.\n\nSe quiserem continuar com os anúncios no ar, consigo renovar por mais 30 ou 60 dias. Quer que eu te mande os valores?"]
  ];
  // O que cada palavra entre chaves vira. Sem o dado, aparece entre colchetes para você completar.
  const PALAVRAS = [["marca", "nome da marca"], ["site", "link do seu portfólio"], ["valor", "valor do trabalho"], ["entrega", "o que foi entregue"], ["vencimento", "dia previsto do pagamento"], ["fim", "último dia de uso em anúncios"]];
  const dia = (t) => (P.dataValida(t) ? P.dataBR(t) : "");
  const mesmo = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  let meus = {};
  const textoDe = (tipo) => meus[tipo] || TIPOS.find((x) => x[0] === tipo)[2];

  function preencher(texto, marca, c) {
    const T = P.trabalho, d = {
      marca: marca.nome, site: SITE, valor: c && P.num(c.valor) ? P.moeda(c.valor) : "", entrega: c ? T.titulo(c) || T.entregas(c) : "",
      vencimento: c ? dia(c.pagamento_previsto) : "", fim: c ? dia(c.uso_ate) : ""
    };
    return texto.replace(/\{([a-z]+)\}/g, (tudo, k) => { const p = PALAVRAS.find((x) => x[0] === k); return p ? d[k] || `[${p[1]}]` : tudo; });
  }

  // marca: { nome, telefone, instagram, email }. Sem os contatos, procura na aba Marcas pelo nome.
  async function abrir({ marca, trabalho, tipo }) {
    const [cf, ms] = await Promise.all([P.ler("painel_config"), marca.id ? { dados: [] } : P.ler("marcas")]);
    meus = ((cf.dados[0] && cf.dados[0].dados) || {}).mensagens || {};
    const m = { ...(ms.dados.find((x) => !x.exemplo && mesmo(x.nome, marca.nome)) || {}), ...marca }, L = P.contatoMarca;
    // Cobrança e renovação só fazem sentido com um trabalho
    const tipos = TIPOS.filter((x) => trabalho || !["cobranca", "renovacao"].includes(x[0]));
    let atual = tipos.some((x) => x[0] === tipo) ? tipo : "retorno";
    const zap = L.zap(m.telefone), insta = L.insta(m.instagram);
    const j = P.janela({
      titulo: `Mensagem para ${m.nome || "a marca"}`, larga: true, classe: "ms-janela",
      corpo: `<div class="ms-tipos" role="group" aria-label="Tipo de mensagem">${tipos.map(([k, r]) => `<button type="button" class="chip" data-tipo="${k}">${r}</button>`).join("")}</div>
        <div class="campos ms-campo"><div class="inteiro"><label for="ms-texto">Revise antes de mandar</label><textarea id="ms-texto" maxlength="3000"></textarea></div></div>
        <p class="ms-falta" role="status" hidden></p><button type="button" class="tb-dica" data-modelo>${ic("lapis")}Mudar os textos prontos</button>`,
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
      j.el.querySelectorAll("[data-tipo]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tipo === atual));
      campo.value = preencher(textoDe(atual), m, trabalho);
      campo.dataset.puro = campo.value;
      conferir();
    };
    // Não deixa sair uma mensagem com buraco
    const pronto = () => { if (!campo.value.trim()) { campo.focus(); return false; } if (conferir()) return true; P.toast("Complete o que está entre colchetes antes de mandar.", true); campo.focus(); return false; };
    campo.oninput = conferir;
    j.el.querySelectorAll("[data-tipo]").forEach((b) => { b.onclick = () => {
      if (b.dataset.tipo === atual || (campo.value !== campo.dataset.puro && !confirm("Trocar de mensagem? O que você mudou neste texto se perde."))) return;
      atual = b.dataset.tipo; pintar();
    }; });
    $("[data-copiar]").onclick = () => { if (pronto()) P.copiar(campo.value.trim()); };
    const abrirLink = (url) => window.open(url, "_blank", "noopener");
    if (zap) $("[data-zap]").onclick = () => { if (pronto()) abrirLink(zap + "?text=" + encodeURIComponent(campo.value.trim())); };
    if (insta) $("[data-insta]").onclick = () => { if (pronto()) { P.copiar(campo.value.trim()); abrirLink(insta); } };
    if (m.email) $("[data-email]").onclick = () => { if (pronto()) location.href = `mailto:${encodeURIComponent(m.email).replace(/%40/g, "@")}?body=${encodeURIComponent(campo.value.trim())}`; };
    $("[data-modelo]").onclick = () => formTextos(() => { if (campo.value === campo.dataset.puro) pintar(); });
    pintar();
  }

  function formTextos(depois) {
    const j = P.formulario({
      titulo: "Meus textos prontos",
      valores: Object.fromEntries(TIPOS.map(([k]) => [k, textoDe(k)])),
      campos: TIPOS.map(([k, r]) => ({ nome: k, rotulo: r, tipo: "area" })),
      aoSalvar: async (d) => {
        if (Object.values(d).some((t) => (t || "").length > 3000)) return "Cada texto pode ter até 3.000 letras.";
        // Guarda só o que você mudou. Campo vazio volta para o texto original.
        const novo = Object.fromEntries(TIPOS.filter(([k, , padrao]) => d[k] && d[k] !== padrao).map(([k]) => [k, d[k]]));
        const r = await P.guardarConfig({ mensagens: novo });
        if (r.erro) return r.erro;
        meus = novo;
        depois();
      }
    });
    j.el.querySelector("form").insertAdjacentHTML("afterbegin", `<p class="nota inteiro" style="margin:0">Estas palavras são trocadas sozinhas: ${PALAVRAS.map(([k, r]) => `<b>{${k}}</b> ${r}`).join(", ")}. Para voltar ao texto original, deixe o campo vazio.</p>`);
    j.el.querySelector(".janela").classList.add("larga", "ms-textos");
  }

  P.mensagem = abrir;
})();
