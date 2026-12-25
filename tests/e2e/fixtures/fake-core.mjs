// core's GET /v1/users/me/shell for the browser tests (src/lib/shell-apps.ts):
// the panel's server asks it with the session's access token, so the browser's
// mock (mock-api.ts) cannot answer it. By the token's subject (session.ts):
//  - VIEWER: every app of the catalog and a photo on the test CDN;
//  - MEMBER: 401, as from core while the skynotify client's token lacks core's
//    audience (the shell stays as before: no switcher, initials);
//  - APPROVER: 503 (core down), the same.
// GET /healthz answers 204. Nothing else exists.
import { createServer } from "node:http";

const port = Number(process.argv[2]);
const pictureOrigin = process.argv[3];

const VIEWER = "8d0f5c2e-6b1a-4c3e-9f27-5a1d3b7e9c41";
const MEMBER = "4c2a9e17-5b3d-4f60-8a21-7e9d0c3b5f12";
const APPROVER = "6f3b8d21-9a4c-4e7f-b2d0-3c8e5a1f7b64";

// core config/shell-apps.json's rows, with production's addresses.
const APPS = [
  { id: "admin", name: "Yönetim", description: "Kişiler ve etkinlikler", icon: "shield-check", url: "https://admin.yildizskylab.com" },
  { id: "forms", name: "Forms", description: "Formlar ve başvurular", icon: "clipboard-list", url: "https://forms.yildizskylab.com/admin" },
  { id: "notify", name: "Notify", description: "E-posta ve bildirim gönderimi", icon: "send", url: "https://notify.yildizskylab.com" },
  { id: "mail", name: "Mail", description: "Kulüp e-postası", icon: "mail", url: "https://mail.yildizskylab.com" },
  { id: "account", name: "Hesap merkezi", description: "Profil, giriş ve güvenlik", icon: "circle-user", url: "https://my.yildizskylab.com" },
];

function subjectOf(header) {
  const token = /^Bearer (.+)$/.exec(header ?? "")?.[1];
  if (!token) return null;
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")).sub ?? null;
  } catch {
    return null;
  }
}

createServer((request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${port}`);
  if (url.pathname === "/healthz") return response.writeHead(204).end();
  if (request.method !== "GET" || url.pathname !== "/v1/users/me/shell") return response.writeHead(404).end();
  const sub = subjectOf(request.headers.authorization);
  if (sub === APPROVER) return response.writeHead(503).end();
  if (!sub || sub === MEMBER) return response.writeHead(401).end();
  const body = { apps: APPS, profilePicture: sub === VIEWER ? { url: `${pictureOrigin}/images/operator/card.png` } : null };
  response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "private, max-age=60" }).end(JSON.stringify(body));
}).listen(port, "127.0.0.1");
