/*
 * Página de download: só mostra o conteúdo para usuários logados.
 * - Sem login (ou sem Firebase funcionando): vai para o login.
 * - Se a pessoa sair da conta (inclusive em outra aba): é expulsa da página.
 * - O link do instalador vem do Firestore (config/download), que só quem
 *   está logado consegue ler.
 *
 * Suporta dois modos via query string:
 *   download.html            → botão de PC (Windows)
 *   download.html?p=mobile   → botão de Android (.apk)
 */
import { onUser, logout, userName, getDownloadUrl } from "./auth.js";

const HOME  = "index.html";
const LOGIN = "login.html?next=download";
const PREFIX = "";

// Arquivos aceitos para PC. O primeiro que existir no servidor é usado.
const ARQUIVOS_PC = [
  "Manmade.rar",
  "ManMade-v1.0.zip.rar",
  "ManMade-v1.0.rar",
  "ManMade-v1.0.zip",
  "ManMade.zip",
];

// Arquivos aceitos para Android. O primeiro que existir no servidor é usado.
const ARQUIVOS_MOBILE = [
  "Manmade-Android.apk",
  "ManMade-Android.apk",
  "ManMade-mobile.apk",
  "Manmade.apk",
];

// Detecta se veio pelo botão mobile (download.html?p=mobile)
const params    = new URLSearchParams(location.search);
// Aceita ?p=mobile e ?plataforma=mobile (o botão da index usa o segundo).
const isMobile  = params.get("p") === "mobile" || params.get("plataforma") === "mobile";

const content = document.getElementById("conteudo");
let shown = false;

// Voltar/avançar do navegador pode mostrar cópia antiga: recarrega.
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});

// Timeout de segurança: não deixa a pessoa travada.
setTimeout(() => {
  if (shown) return;
  const status = document.getElementById("status");
  if (status) {
    status.textContent = "Não foi possível verificar seu acesso. ";
    const a = document.createElement("a");
    a.href = LOGIN;
    a.textContent = "Ir para o login";
    status.appendChild(a);
  }
}, 10000);

// Confere se a URL é mesmo um arquivo (não a página 404 do site).
async function existe(url) {
  const tentativas = [
    { method: "HEAD" },
    { method: "GET", headers: { Range: "bytes=0-0" } },
  ];
  for (const opts of tentativas) {
    try {
      const res = await fetch(url, { ...opts, cache: "no-store" });
      const tipo = res.headers.get("content-type") || "";
      if (res.body) res.body.cancel().catch(() => {});
      if (res.ok && !tipo.includes("text/html")) return true;
      if (res.status === 404) return false;
    } catch {
      /* tenta o próximo método */
    }
  }
  return false;
}

// Procura qual dos nomes existe. O primeiro encontrado é usado.
async function acharArquivo(lista) {
  for (const nome of lista) {
    const url = PREFIX + nome;
    if (await existe(url)) return url;
  }
  console.warn("Arquivo não encontrado. Nomes procurados:", lista.map((n) => PREFIX + n));
  return null;
}

function render(user) {
  const tplId = isMobile ? "tpl-download-mobile" : "tpl-download-pc";
  const node  = document.getElementById(tplId).content.cloneNode(true);

  node.querySelector("[data-nome]").textContent = userName(user).split(" ")[0];

  const info  = node.querySelector("[data-mensagem]");
  const btn   = node.querySelector("[data-baixar]");

  btn.addEventListener("click", async (e) => {
    e.preventDefault();
    btn.disabled = true;
    btn.textContent = "Preparando download…";
    info.hidden = true;

    const lista = isMobile ? ARQUIVOS_MOBILE : ARQUIVOS_PC;

    // 1º: link do Firestore (config/download ou config/download_mobile);
    // 2º: arquivo hospedado no próprio site
    const url = (await getDownloadUrl(isMobile ? "download_mobile" : "download"))
             || (await acharArquivo(lista));

    if (!url) {
      info.textContent = isMobile
        ? "O arquivo Android não foi encontrado ainda. Volte em breve!"
        : "O arquivo do jogo não foi encontrado no site. Volte em breve!";
      info.hidden = false;
      btn.disabled = false;
      btn.textContent = isMobile ? "Baixar para Android" : "Baixar para PC";
      return;
    }

    const a = document.createElement("a");
    a.href     = url;
    a.download = "";
    a.rel      = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();

    btn.disabled = false;
    btn.textContent = isMobile ? "Baixar para Android" : "Baixar para PC";
  });

  node.querySelector("[data-sair]").addEventListener("click", async (e) => {
    e.preventDefault();
    await logout();
    location.assign(HOME);
  });

  content.replaceChildren(node);
}

// Ouve o login o tempo todo: sem usuário → login.
onUser((user) => {
  if (!user) {
    location.replace(LOGIN);
    return;
  }
  if (shown) return;
  shown = true;
  render(user);
});
