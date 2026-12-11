/* Conexão com o banco (Supabase).
   Este é o único lugar com o endereço e a chave PÚBLICA do projeto.
   A chave pública pode ficar no site: quem protege os dados são as regras (RLS) do banco.
   Nunca coloque aqui a chave secreta (service_role ou sb_secret). */
(function () {
  var BANCO_URL = "https://pxolvfmroijfwjlmwjkr.supabase.co";
  var BANCO_CHAVE = "sb_publishable_yqtIpN8nkyVQi2Q5aju-Kw_i-Bin0PN";

  window.banco = null;
  try {
    if (window.supabase && window.supabase.createClient) {
      window.banco = window.supabase.createClient(BANCO_URL, BANCO_CHAVE);
    }
  } catch (e) {
    window.banco = null;
  }
})();
