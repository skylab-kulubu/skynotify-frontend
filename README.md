<div align="center">
  <a href="https://github.com/skylab-kulubu/skynotify-frontend">
    <img src="https://raw.githubusercontent.com/skylab-kulubu/skylab-assets/main/logos/skylab/skylab-colored.svg" alt="SKY LAB" height="90">
  </a>
  <h1>SKY LAB Notify</h1>
  <p>
    Kulübün bildirim ve posta paneli: şablon, liste, gönderim, onay ve takip<br/>
    <code>skynotify-frontend</code> · <a href="https://notify.yildizskylab.com">notify.yildizskylab.com</a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Next.js-16.4-000000?logo=nextdotjs&logoColor=white" alt="Next.js 16.4">
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.9">
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4">
    <img src="https://img.shields.io/badge/Auth.js-v5-7C3AED" alt="Auth.js v5">
    <img src="https://img.shields.io/badge/Node.js-26-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 26">
    <img src="https://img.shields.io/badge/ghcr.io-skynotify--frontend-2496ED?logo=docker&logoColor=white" alt="GHCR imajı">
    <a href="https://github.com/skylab-kulubu/skynotify-frontend/actions/workflows/checks.yml"><img src="https://github.com/skylab-kulubu/skynotify-frontend/actions/workflows/checks.yml/badge.svg?branch=main" alt="Checks"></a>
    <img src="https://img.shields.io/badge/lisans-MIT-blue.svg" alt="MIT">
  </p>
</div>

Kullanıcıya görünen ad **Notify**'dır ("SKY LAB Notify"); teknik adlar (depo,
imaj, Keycloak istemcisi, roller, ortam değişkenleri) `skynotify` olarak kalır.
24 Kasım 2026'ya kadar adı SkyMail'di ([ADR 0091](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0091-skymail-is-renamed-skynotify-and-the-name-skymail-goes-to-the-club-mailbox.md));
bugünkü SkyMail, kulüp adreslerinin posta kutusu ürünüdür ve bu panelle ilgisi yoktur.

## Hızlı başlangıç

Hazır imaj GHCR'de herkese açıktır, giriş gerekmez:

```bash
docker pull ghcr.io/skylab-kulubu/skynotify-frontend:production
```

| Etiket | Ne |
|---|---|
| `vX.Y.Z` | bir yayın; değişmez (main'de bir kez derlenen imaja eklenir, yeniden derlenmez) |
| `vX.Y`, `vX`, `latest` | o dizideki son yayın / son kararlı yayın |
| `sha-<7>` | tek bir commit'in imajı |
| `sandbox` | `main`'in son hali (her main push'unda); dış kurulum için değil |
| `production` | yayındaki sürüm (`production` dalı; main'de test edilmiş imajın kendisi, yeniden derlenmez) |

İmaj iki platformludur (linux/amd64, linux/arm64). Sürümler SemVer'dir; her yayın bir
`vX.Y.Z` GitHub Release'idir ve değişiklik notu oradadır ([ADR 0103](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0103-products-are-versioned-with-semver-and-a-release-tags-the-image-built-once-on-main.md)).

İmaj sandbox ve production için aynıdır; ayarlar kapsayıcı açılırken ortamdan
okunur. Panel tek başına iş görmez: tarayıcı [Notify API'sine](https://github.com/skylab-kulubu/skynotify-backend)
gider ve giriş Keycloak'la yapılır. En kısa yol, paneli API'yle, PostgreSQL 17 ile
ve ikisini tek kökende sunan bir Caddy ile birlikte açan örnektir
([`examples/docker-compose.yml`](examples/docker-compose.yml),
[`examples/Caddyfile`](examples/Caddyfile)):

```bash
mkdir notify && cd notify
curl -fsSLO https://raw.githubusercontent.com/skylab-kulubu/skynotify-frontend/main/examples/docker-compose.yml
curl -fsSLO https://raw.githubusercontent.com/skylab-kulubu/skynotify-frontend/main/examples/Caddyfile
cat > notify.env <<EOF
AUTH_SECRET=$(openssl rand -base64 33)
POSTGRES_PASSWORD=yerel-bir-parola
SMTP_PASS=kullanilmiyor
KEYCLOAK_ISSUER=https://sso.example.com/realms/e-skylab
KEYCLOAK_SERVICE_CLIENT_SECRET=keycloakta-uretilen-sir
EOF
docker compose -f docker-compose.yml --env-file notify.env up -d
curl -i http://localhost:8080/api/health    # 200 {"status":"ok"}
```

Panel `http://localhost:8080`'de açılır. API aynı kökte,
`http://localhost:8080/api/skynotify/v1` altındadır: Notify API'si CORS başlığı
göndermez (production'da bunu kulübün kenarı yapar), bu yüzden örnek ikisini tek
adreste toplar. API `MAIL_SENDER=paused` ile açılır: posta kuyruğa yazılır,
gönderilmez. API'nin bütün ayarları: [skynotify-backend README](https://github.com/skylab-kulubu/skynotify-backend#readme).

**Panelin ortam değişkenleri** (zorunlular eksikse production sunucusu eksikleri
yazıp kapanır; değerler örnektir):

| Değişken | Zorunlu | Anlamı | Örnek |
|---|---|---|---|
| `AUTH_SECRET` | evet | Auth.js oturum çerezini şifreler; Keycloak'a gitmez (sır) | `openssl rand -base64 33` |
| `KEYCLOAK_ISSUER` | evet | realm adresi; tarayıcı da kapsayıcı da erişebilmeli | `https://sso.example.com/realms/e-skylab` |
| `API_URL` | evet | tarayıcının çağırdığı Notify API'si (`/v1` dahil) | `https://api.yildizskylab.com/api/skynotify/v1` |
| `AUTH_URL` | production'da evet | sitenin dış adresi; Keycloak dönüş adresi bundan kurulur. Yerine `AUTH_TRUST_HOST=true` de olur | `https://notify.yildizskylab.com` |
| `KEYCLOAK_CLIENT_ID` | hayır | public istemci (varsayılan `skynotify`) | `skynotify` |
| `ADMIN_URL`, `FORMS_ADMIN_URL` | hayır | kulüp değiştiricideki diğer konsollar (boşsa `API_URL`'nin ortamınınkiler: sandbox ya da production) | `https://admin.yildizskylab.com` |
| `ACCOUNT_URL` | hayır | kullanıcı menüsündeki Hesap merkezi (boşsa `API_URL`'nin ortamınınki: production'da `my.`; sandbox'ta hesap merkezi yok, menüde Hesap merkezi görünmez) | `https://my.yildizskylab.com` |
| `CSP_MODE` | hayır | `enforce`: Content-Security-Policy engeller; boşsa yalnız raporlar (`Report-Only`) | `enforce` |

**Sağlık ucu:** `GET /api/health` her zaman `200 {"status":"ok"}` döner; yalnız
süreçten yanıt verir (Keycloak'a ve API'ye gitmez), oturum istemez. İmajın
`HEALTHCHECK`'i bunu sorar. Kapsayıcı `node server.js` ile 3000 portunda açılır,
SIGTERM'de süren istekleri bitirip çıkar: durdurma süresini en az 10 saniye verin.

**İlk giriş.** Keycloak'ta şunlar gerekir:

- `skynotify` istemcisi: **public** (sır yok), standart akış açık, PKCE. Geçerli
  dönüş adresi `<AUTH_URL>/api/auth/callback/keycloak`, çıkış dönüşü `<AUTH_URL>`
  (örnekte `http://localhost:8080/api/auth/callback/keycloak` ve
  `http://localhost:8080`). Arka kanal çıkışı için
  `backchannel.logout.url` = `<AUTH_URL>/api/auth/backchannel-logout`, oturum gerekli. Token'ın `aud`'unda `skynotify` olmalıdır; API bunu ister.
- Panelin izinleri bu istemcinin rolleridir (`resource_access.skynotify.roles`).
  Girişin kapısı `skynotify:access`; onsuz hiçbir rol sayılmaz. İşe göre:
  `skynotify:templates:read|write`, `skynotify:lists:read|write`,
  `skynotify:mails:read|write|send|approve`, `skynotify:suppressions:manage`,
  `skynotify:unsubscribes:reactivate`, `skynotify:audit:read` (hangisinin neyi
  açtığı [Sayfalar ve roller](#sayfalar-ve-roller)'de).
- `skynotify-backend` gizli istemcisi API içindir (servis hesabı;
  [skynotify-backend README, "İlk kullanım"](https://github.com/skylab-kulubu/skynotify-backend#readme)).

SKY LAB realm'inde bunları [`e-skylab-keycloak`](https://github.com/skylab-kulubu/e-skylab-keycloak)
kurar. Bütün platformun birlikte kurulumu: [e-skylab](https://github.com/skylab-kulubu/e-skylab).

## Amaç

Notify, SKY LAB'in iletişim servisidir ([ADR 0070](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0070-communication-is-one-service-core-says-what-and-to-whom-the-service-picks-the-channel.md)).
Bu depo onun operatör panelidir: Mail template'lerini yazar ve sürümler, Mailing
list'leri yönetir, bir listeye, Keycloak grubuna, Forms yanıtlayanlarına ya da tek
tek kişilere gönderim başlatır, gönderim yetkisi olmayanın Mail onayına sunduğu
isteği karara bağlar, gönderimlerin teslim ve açılma/tıklama raporunu ve bir
adrese giden her postayı (Kişi geçmişi) gösterir. Ayrıca kulübün sistem postalarının
kaynağı buradadır: `emails/` altındaki React Email şablonları Template seed ile
Notify'a yazılır.

- **Mail template'ler:** kulübün gönderdiği postaların konusu ve gövdesi; JSX, görsel
  düzenleyici ya da HTML ile yazılır, sürümlenir, önizlenir.
- **Mail listeleri:** iç listeler ve Keycloak grupları.
- **Gönderimler:** bir listeye ya da tek tek kişilere posta; haberden gönderim; Leader'ın
  kendi ekibine postası (Team mail).
- **Mail onayı:** gönderim yetkisi olmayan üye gönderimi onaya sunar; onaycı
  (`skynotify:mails:approve`) olduğu gibi onaylar, değişkenleri düzenleyip gönderir
  ya da sunana geri gönderir, ya da gerekçesiyle reddeder. 7 gün içinde karar
  verilmeyen istek gönderilmez.

## Platformdaki yeri

```mermaid
flowchart LR
  U["Operatör<br/>(tarayıcı)"] --> FE["skynotify-frontend<br/>notify.yildizskylab.com"]
  FE -->|"OIDC (PKCE), token yenileme, çıkış"| KC[("Keycloak<br/>skynotify istemcisi")]
  U -->|"/api/skynotify/v1, kişi token'ı"| N["Notify API<br/>skynotify-backend"]
  FORMS["Forms yönetimi"] -.->|"postMessage: alıcılar / kaynak"| FE
  SEED["Seed templates<br/>(GitHub Actions)"] -->|"PUT /v1/templates/by-key/{key}"| N
```

- Sayfalar tarayıcıdan doğrudan Notify API'sine gider; tek HTTP istemcisi
  [`src/lib/api/client.ts`](src/lib/api/client.ts). Next.js sunucusu yalnız oturumu
  tutar (Keycloak'la konuşur), API'yi çağırmaz.
- Kulüp değiştirici diğer konsollara (admin, Forms yönetimi) bağlantı verir; kullanıcı
  menüsü Hesap merkezine (sandbox'ta hesap merkezi yok, öğe görünmez).
- Platformdaki bütün depolar ve sahipleri: [e-skylab `docs/repositories.md`](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/repositories.md),
  mimari: [`docs/architecture.md`](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/architecture.md).

## Teknoloji

| Katman | Teknoloji |
|---|---|
| Çatı | Next.js 16.4 (App Router, `output: "standalone"`), React 19 |
| Dil | TypeScript 5.9 |
| Görünüm | Tailwind CSS 4, kulübün tasarım sistemi `@skylab-kulubu/skylcn-ui` ^0.3.0 (npm) ([ADR 0055](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0055-skylcn-ui-is-the-shared-design-system.md)), lucide-react |
| Kimlik | Auth.js v5 (`next-auth` 5.0.0-beta.32), Keycloak public istemcisi, PKCE + `state` |
| Şablon editörü | Monaco 0.55.1 (panelden sunulur, CDN yok), Tiptap 3 (görsel düzenleyici), `@babel/standalone` + React Email (JSX render, sandbox'lı iframe ve worker) |
| Posta şablonları | React Email (`@react-email/components`, `@react-email/render`) |
| Test | Node test koşucusu (`tsx --test`), Playwright 1.63 (Chromium) |
| Paket yöneticisi | Yarn 4.14.1 (`.yarn/releases`, `nodeLinker: node-modules`) |
| Çalışma | Node.js 26 (`node:26-alpine`, `.nvmrc`, `engines >=26`), GHCR, Dokploy (Docker Swarm) |

## Mimari

```text
.
├── src/
│   ├── app/
│   │   ├── (console)/          # oturum isteyen sayfalar: özet, gönderimler, onaylar, kişi geçmişi,
│   │   │                       #   şablonlar, listeler, engellenen adresler
│   │   ├── api/auth/           # Auth.js uçları (giriş, dönüş, çıkış)
│   │   ├── api/health/         # sağlık ucu
│   │   └── login/              # giriş ekranı
│   ├── auth.ts                 # Auth.js + Keycloak; yapılandırma istek başına kurulur
│   ├── proxy.ts                # oturum kuralı + istek başına nonce'lu CSP
│   ├── instrumentation*.ts     # açılışta eksik ortam değişkeni denetimi
│   ├── components/             # kabuk, tablolar, gönderim formu, onaylar, görsel editör, önizleme
│   ├── lib/
│   │   ├── access.ts           # roller ve hangi rolün hangi sayfayı açtığı
│   │   ├── runtime-config.ts   # ortamdan okunan ayarlar (yalnız sunucu)
│   │   ├── api/                # tek HTTP istemcisi ve hata türleri
│   │   ├── auth/               # oturum token'ı, yenileme, çerez yazımı, çıkış
│   │   ├── mail-render/        # JSX / görsel / HTML render, uyarılar, kaydetme kararı
│   │   ├── template-editor/    # editör durumu, render sandbox köprüsü, örnek veriler
│   │   ├── template-seed/      # Template seed'in mantığı
│   │   └── …                   # gönderim, liste, onay, takip, bastırma modülleri
│   └── render-sandbox/         # opak kökenli iframe'in betiği ve render worker'ı
├── emails/                     # kulübün sistem şablonları (React Email) + CATALOG.md
├── scripts/                    # editör varlıkları, şablon render/denetim, seed
├── tests/e2e/                  # Playwright testleri, taklit API
├── public/                     # favicon, logo, postalardaki logolar (public/mail/)
├── examples/                   # hızlı başlangıç compose örneği
└── docs/previews/              # şablon değişikliklerinin önizleme görselleri
```

- **Ayarlar çalışma zamanında okunur.** Ortama bağlı hiçbir şey imaja gömülmez;
  [`src/lib/runtime-config.ts`](src/lib/runtime-config.ts) istek geldiğinde okur,
  istemci bileşenleri yalnız sır olmayan `PublicConfig`'i alır.
- **Yetki rolden gelir.** [`src/lib/access.ts`](src/lib/access.ts) menüyü ve sayfa
  kapılarını `skynotify` istemci rollerinden kurar; API aynı rolleri kendisi de
  denetler, panel yalnız gösterir.
- **Render sandbox'ta.** Şablon editörü kullanıcı JSX'ini opak kökenli, sandbox'lı
  bir iframe'deki worker'da render eder (`public/render-sandbox/`, kendi
  `Content-Security-Policy: sandbox allow-scripts` başlığıyla).

## Ana kavramlar

Terimler e-skylab [`CONTEXT.md`](https://github.com/skylab-kulubu/e-skylab/blob/main/CONTEXT.md)'dekilerdir.

| Terim | Panelde |
|---|---|
| Mail template, System template, Template key | Şablonlar; sistem şablonu arşivlenemez, anahtarı değişmez |
| Mail template version | her kayıt bir sürüm; geçmiş ve yan yana karşılaştırma |
| Template seed | `emails/`'teki şablonları Notify'a yazar; operatörün değişikliğini sessizce ezmez ([ADR 0047](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0047-repo-and-skymail-both-write-mail-templates-no-silent-overwrite.md)) |
| Mailing list | Listeler: iç liste ya da Keycloak grubu |
| Gönderim (`mail_tasks`) | Gönderimler: teslim satırları, olaylar, başarısızları yeniden deneme |
| Mail onayı | Onaylar; yalnız sunan kişiye "Onaya sunduklarım" |
| Team mail, Leader | `skynotify:access`'i olmayan Leader yalnız gönderim formunu (kendi ekipleri) ve kendi isteklerini görür |
| News send | yayımlanmış haberden gönderim |
| Suppression | Engellenen adresler: geri dönen posta ve çıkış kayıtları |
| Tracked send | gönderimin açılma/tıklama raporu |

## Sayfalar ve roller

Her sayfa `skynotify:access` ister; tablo ondan sonrakini yazar
([`src/lib/access.ts`](src/lib/access.ts)).

| Yol | Sayfa | Gereken rol |
|---|---|---|
| `/` | Özet | yalnız `access`; sayılar ve dikkat isteyenler `mails:read` ile, yoksa gönderim yolu (Onaya sunduklarım) |
| `/mail-tasks/create` | Yeni gönderim | yalnız `access`; şablon seçmek `templates:read` ister, yetkisi olmayanın gönderimi onaya gider |
| `/mail-tasks`, `/mail-tasks/show/{id}` | Gönderimler, gönderim ayrıntısı | `mails:read` |
| `/mail-tasks/show/{id}/recipients/{satır}` | Posta takibi (bir alıcıya giden tek ileti) | `mails:read` |
| `/mail-approvals` (+ `show`, `edit`) | Onaylar | yalnız `access`; onaycı herkesinkini karara bağlar, `mails:read` herkesinkini salt okur, öteki herkes kendi isteklerini görür |
| `/people` | Kişi geçmişi | `mails:read` |
| `/templates` (+ `create`, `edit`, `show`, `history`) | Şablonlar | `templates:read` ya da `mails:read` (yazmak `templates:write`) |
| `/mailing-lists` (+ `create`, `edit`, `show`) | Listeler | `lists:read` ya da `mails:read` (yazmak `lists:write`) |
| `/suppressions` | Engellenen adresler | `suppressions:manage`, `unsubscribes:reactivate` ya da `mails:read` (salt okur) |

Açabildiğin her bölüm menüdedir; yetkin olmayan eylemin düğmesi görünmez.

## API

Panelin kendi API'si yoktur; Notify API'sini (`API_URL`, `/v1`) kişinin access
token'ıyla çağırır. Kullandığı kaynaklar: `/templates` (ve `/templates/by-key`),
`/mailing_lists`, `/mail_tasks` (kuyruk, olaylar, özet, takip, yeniden deneme),
`/mail_approvals`, `/news_sends`, `/form_mail_sources`, `/suppressions`,
`/recipients/history`, `/notification_types`, `/me/team_audiences`. Uçların
sözleşmesi ve OpenAPI belgesi [skynotify-backend](https://github.com/skylab-kulubu/skynotify-backend#readme)'dedir;
API'lerin ortak belge sayfası (Scalar) `api.yildizskylab.com` kökünde hazırlanıyor.

Panelin kendi uçları yalnız Auth.js'in `/api/auth/*` uçları, Keycloak'ın arka kanal çıkışı
(`POST /api/auth/backchannel-logout`) ve `/api/health`'tir.

## Olaylar

Panel RabbitMQ'ya bağlanmaz, olay yayımlamaz ya da tüketmez.

## Yerel geliştirme

Gerekenler: Node.js 26, Corepack (`npm install -g corepack@0.37.0 && corepack enable`; Node 26
Corepack'le gelmez). Yarn 4.14.1 depodadır (`.yarn/releases`).

```sh
cp .env.example .env.local   # AUTH_SECRET'ı doldur: openssl rand -base64 33
yarn install
yarn dev                     # http://localhost:3000
```

Değişkenler yukarıdaki [tablodadır](#hızlı-başlangıç); açıklamalı hali
[`.env.example`](.env.example). `AUTH_SECRET`, `KEYCLOAK_ISSUER` ya da `API_URL`
eksikse production sunucusu eksikleri yazıp kapanır.

**Yerel geliştirme sandbox'a karşıdır.** Tarayıcı Notify API'sine
`API_URL=http://localhost:3000/sandbox-api/api/skynotify/v1` üzerinden gider:
`yarn dev`, `/sandbox-api/*` isteklerini `https://sandbox-api.yildizskylab.com/*`
adresine iletir (`next.config.ts`; yalnız `next dev`, imaj bu yönlendirmeyi
içermez). Kulübün kenarı `http://localhost:3000`'in kulüp adlarına çapraz kökenli
istek atmasına izin vermez; `API_URL` doğrudan bir `yildizskylab.com` adresi
olursa `yarn dev` açılışta uyarır. Port 3000 değilse adresteki portu da değiştir.

**Keycloak:** yerel giriş sandbox realm'ının (`e-skylab-sandbox`) `skynotify`
istemcisiyle yapılır. İstemci `http://localhost:3000/api/auth/callback/keycloak`
dönüş adresini ve `http://localhost:3000` çıkış dönüşünü kabul ediyor
(2026-10-05'te denendi). Production realm'ının `skynotify` istemcisine yerel adres
eklenmez; yerel geliştirme production'a karşı yapılmaz.

Canlıda geri dönüş adresi `<AUTH_URL>/api/auth/callback/keycloak`, çıkış dönüşü
sitenin kök adresidir (eski Refine uygulamasının da kullandığı adres). "Çıkış yap"
önce Keycloak oturumunu sunucudan kapatır (`POST <KEYCLOAK_ISSUER>/protocol/openid-connect/logout`,
`client_id` + refresh token), sonra çerezi siler ve tarayıcıyı Keycloak'ın
end_session'ına gönderir.

Oturum başka bir yerde biterse (başka bir kulüp sitesinde çıkış, yönetici, devre dışı ya da
silinen hesap) Keycloak çıkış token'ını `<AUTH_URL>/api/auth/backchannel-logout`'a gönderir
(OIDC Back-Channel Logout 1.0; istemcide `backchannel.logout.url` ve
`backchannel.logout.session.required`, e-skylab-keycloak'ın uzlaştırıcısı kurar). Token
doğrulanır (imza, `iss`, `aud`, `iat`, `events`, `jti` tekrarı, `sid`/`sub`) ve o oturumun çerezi
bir sonraki okumada düşer (`src/lib/auth/backchannel-logout.ts`). Bellek süreçtedir: birden çok
süreçte diğerleri oturumu en geç erişim token'ı bitince düşürür. Tarayıcının elinde kalmış erişim
token'ı geri alınmaz, süresi (300 sn) dolana kadar çalışır.

`dev` ve `build`, Next.js'ten önce `scripts/build-editor-assets.ts`'i koşar
(`yarn editor:assets`): Mail template editörünün render sandbox'ı
(`public/render-sandbox/`: opak kökenli iframe'in betiği ve render'ın koştuğu
worker) ve Monaco (`public/monaco/<sürüm>/vs`, CDN yerine panelin kendisinden).
İkisi de üretilir, git'e girmez; dosya adları ya da yolları içeriğe/sürüme
bağlı olduğu için kalıcı önbelleklenir.

İmaj: `docker build -t skynotify-frontend .`. İsteğe bağlı tek build argümanı
`SKYNOTIFY_BUILD_ID`'dir (CI commit SHA'sını verir; Next.js'in `deploymentId`'si,
eski ve yeni görev yan yana koşarken iki derlemenin parçaları karışmasın diye);
yerelde boş kalır. Kapsayıcı `node server.js` ile başlar ve ayarlarını ortamdan okur.

## Test

```sh
yarn typecheck        # next typegen && tsc --noEmit
yarn build            # ortam değişkeni gerekmez
yarn lint             # ESLint (TypeScript, hooks, Next.js kuralları)
yarn test             # bütün Node testleri (src/**/*.test.ts): HTTP istemcisi, oturum token'ı, roller, tema ve render modülü (`yarn api:check` aynı komut)
yarn emails:check     # serbest duyuru gövdesi: yalnız sunucunun izin listesindeki etiketler, yazılan metin işaretlemeye dönmez, bağlantı adresleri Go'nun okuduğu gibi
yarn templates:check  # yalnız render modülünün testleri: repo template'leri JSX modunda, Visual belge ve modu (emails:render kontrolleriyle), HTML modu, değişkenler, önizleme, kaydetme kararı
yarn emails:render    # repodaki Mail template'leri render edip denetler, emails/CATALOG.md'yi üretir
yarn test:e2e         # tarayıcı testleri (Playwright): editörün riskli akışları, taklit API ile
```

`yarn test:e2e` paneli production build olarak 3013 portunda (ya da `E2E_PORT`'ta;
iki checkout aynı anda koşarken biri diğerinin sunucusunu kullanmasın) başlatır; Notify
API'si tarayıcıda ağ katmanında taklit edilir (`tests/e2e/fixtures/mock-api.ts`),
oturum atılabilir bir `AUTH_SECRET` ile üretilir, Keycloak'a gidilmez. Chromium
ilk seferde `yarn playwright install chromium` ile indirilir.

## CI

[`checks.yml`](.github/workflows/checks.yml) her PR'da ve main push'unda koşar;
dal korumasının istediği kapı `checks` işidir.

| Mod | Ne zaman | Ne koşar |
|---|---|---|
| `fast` | `main`'e PR | `verify` (typecheck, build, emails:render, emails:check, test, templates:check) ve `e2e`; yalnız `docs/*`, `examples/*`, `*.md`, `LICENSE` değiştiyse hiçbiri |
| `full` | main push'u, elle koşma, `full-ci` etiketli PR, main'in test etmediği ağaçla `production`'a ya da `rewrite-2026-12`'ye PR | hepsi |
| `tested` | `production`'a ya da `rewrite-2026-12`'ye PR ve aynı ağaç main'de yeşil test edilmiş | hiçbiri tekrar koşmaz |

[`seed-templates.yml`](.github/workflows/seed-templates.yml) şablonları elle
yükler (aşağıda); [`ghcr.yml`](.github/workflows/ghcr.yml) imajı yayımlar,
[`surum.yml`](.github/workflows/surum.yml) sürüm etiketlerini ekler, [`pr.yml`](.github/workflows/pr.yml)
PR başlığını (Conventional Commits) denetler, [`tarama.yml`](.github/workflows/tarama.yml) imajı haftada
bir Trivy ile tarar.

## Dağıtım

- **Dal modeli:** iş `main`'e PR ile girer; yayın `main` → `production` tek squash
  commit'tir.
- **İmaj:** `ghcr.yml` e-skylab'ın ortak iş akışını ([ADR 0103](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0103-products-are-versioned-with-semver-and-a-release-tags-the-image-built-once-on-main.md)) çağırır: main
  push'unda imajı iki platform için bir kez derler (`sandbox`, `sha-<7>`; SBOM ve
  provenance, Trivy taraması) ve sandbox'ı Dokploy'a dağıtır. `production`
  push'unda aynı ağacı yeşil test etmiş main imajını yeniden derlemeden
  `production` ve `sha-<7>` olarak etiketler; ağaç main'de var ama test edilmiş
  imaj yoksa iş durur, derlemez; yalnız main'in hiç görmediği ağaç (doğrudan
  production'a hotfix) derlenir. production'ın Dokploy imaj alanı özete sabittir;
  dağıtımı yayın sihirbazı yapar.
- **Sürüm:** yayın sihirbazı production'da koşan özeti doğruladıktan sonra
  `vX.Y.Z` Release'ini açar; `surum.yml` aynı imaja `vX.Y.Z` (ve `vX.Y`, `vX`,
  `latest`) ekler, derlemez. Not ve sürüm Conventional Commits PR başlıklarından
  hesaplanır.
- **Çalışma:** Dokploy (Docker Swarm) start-first günceller: yeni görev
  `/api/health`'e yanıt verince eski durur. Sırlar OpenBao'da durur, Dokploy'da
  yalnız referansları vardır ([ADR 0049](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0049-secrets-live-in-openbao-and-services-hold-references.md)).
- **Adresler:** production `https://notify.yildizskylab.com`, sandbox
  `https://sandbox-notify.yildizskylab.com` ([ADR 0090](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0090-product-hostnames-are-english-proper-names-stay-old-names-are-deleted.md)).

### Şablonları Notify'a yüklemek (Template seed)

`emails/`'teki şablonlar ([katalog](emails/CATALOG.md)) sandbox'a ya da
production'a GitHub'dan bir düğmeyle yüklenir: Actions → **Seed templates** → Run
workflow (`.github/workflows/seed-templates.yml`). Merge'le kendiliğinden koşmaz.

```sh
gh workflow run seed-templates.yml --ref main -f environment=sandbox -f dry_run=true
```

* `environment`: `sandbox` ya da `production`. Production her çalışmada onay bekler.
* `dry_run` (varsayılan açık): hiçbir şablon yazılmaz, ama servis hesabı yine denenir
  (token + Notify'dan 200).
* `force`: operatörün değiştirdiği şablonun üstüne yazmak için: boş, `all`, ya da
  `anahtar[,anahtar]`.

Yalnız `main`'den koşar. Çıktı çalışmanın Summary sayfasındadır. Seed, Keycloak'taki
`skynotify-seed` servis hesabıyla yazar (`skynotify:access` + `skynotify:templates:write`).
Secret'ı yalnız `seed-sandbox` / `seed-production` GitHub ortamlarında durur ve kimse
görmez. Kurulumu ve secret'ın yenilenmesi operatör adımıdır.

Şablonların görünümü `emails/theme.tsx`'tedir (SKY LAB Forms'un mail düzeni). Logolar
Notify'ın kendi sitesinden, `public/mail/` altından (`https://notify.yildizskylab.com/mail/…`)
oturumsuz gelir; bu dosyalara dokunan bir değişiklik, seed'den önce production'a çıkmalıdır.
Eski `iletisim.` ve `mail.` adları yönlendirme olarak tutulmaz, geçişle birlikte silinir
([ADR 0090](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0090-product-hostnames-are-english-proper-names-stay-old-names-are-deleted.md)); daha önce gönderilmiş postalardaki logolar ve konsol bağlantıları açılmaz.
Yeni adla seed, alan adı ve sertifika canlıya çıktıktan **sonra** koşulur.

Elle koşmak için yerelde `corepack yarn emails:seed`: seçenekler (`--dry-run`,
`--force=<anahtar>`, `--force-all`, `--allow-stale`, `--hide-names`) ve ortam
değişkenleri (`SKYNOTIFY_URL`, `SKYNOTIFY_TOKEN` ya da `KEYCLOAK_TOKEN_URL` +
`KEYCLOAK_CLIENT_ID` + `KEYCLOAK_CLIENT_SECRET`) `scripts/seed-templates.ts`'in başında.

## Güvenlik ve kişisel veri ilkeleri

- **Oturum:** Auth.js oturumu `AUTH_SECRET` ile şifreli bir çerezde tutar (JWT
  stratejisi); veritabanı yoktur. Keycloak istemcisi public'tir, kod değişimini
  PKCE ve `state` korur. Token süresi dolmadan yenilenir; yenilenemezse kişi
  giriş ekranına döner. Çıkış Keycloak oturumunu da sunucudan kapatır; başka yerde biten
  oturumu Keycloak arka kanal çıkışıyla bildirir, çerez bir sonraki okumada düşer.
- **Panel yetki vermez:** rolleri yalnız menüyü ve sayfaları göstermek için okur;
  her isteği Notify API'si kendi rolleriyle denetler.
- **Başlıklar:** istek başına nonce'lu Content-Security-Policy (`CSP_MODE=enforce`
  olana dek `Report-Only`), `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`,
  `Cross-Origin-Opener-Policy: same-origin`, `X-Content-Type-Options: nosniff`.
  HSTS'yi kenar gönderir.
- **Kullanıcı JSX'i** yalnız opak kökenli, sandbox'lı iframe'deki worker'da koşar;
  panelin oturumuna ve çerezine erişemez.
- **Forms aktarımı:** Forms yönetiminden gelen alıcı/kaynak mesajı kökeni ve açan
  pencere denetlendikten sonra kabul edilir; bir nonce'a, form kimliğine ve kişinin
  `sub`'ına bağlıdır, en çok 5 dakika geçerlidir.
- **Kişisel veri saklamaz:** panelin veritabanı yoktur, kişi verisi ve IP
  saklamaz; saklama süreleri ve hesap silme Notify API'sinindir
  ([skynotify-backend README, "Güvenlik ve kişisel veri ilkeleri"](https://github.com/skylab-kulubu/skynotify-backend#readme)).
- **Sırlar** yalnız ortamdan gelir (production'da OpenBao referansı); repoda yalnız
  [`.env.example`](.env.example) vardır.
- **Güvenlik açığı bildirimi:** açığı herkese açık issue olarak yazmayın;
  `info@yildizskylab.com` adresine bildirin.

## Yeniden yazım (Aralık 2026)

Panelin arayüzü baştan yazılıyor: sayılar küçük ve karşılaştırmalı, bilgi
tabloda, ayrıntı tek sayfada. İş akışı ve `src/lib/**` iş kuralları korunur.
Spec ve biletler SKY LAB ops deposunda (`.scratch/skynotify-frontend-rewrite/`).

- **Entegrasyon dalı `rewrite-2026-12`**, `main`'den açıldı. Her bilet
  `feat/rw-<konu>` dalında yazılır ve bu dala **squash** PR olarak girer (yeşil
  `checks`, eski|yeni ekran görüntüsü, bağımsız inceleme). Eski `rewrite` dalı
  önceki yeniden yazımdan kalmadır, kullanılmaz.
- **main senkronu merge commit'tir, squash değil.** Squash senkron soy ağacını
  koparır ve geçiş PR'ı her şeyi çakışma diye gösterir (#49 → #53). Depo
  ayarı PR'da merge commit'e izin vermediği için senkron, PR'ın dalını
  `rewrite-2026-12`'ye ileri sararak (fast-forward) girer:

  ```sh
  git fetch origin
  git switch -c sync/main-YYYYMMDD origin/rewrite-2026-12
  git merge --no-ff origin/main          # çakışma varsa burada çözülür
  git push -u origin sync/main-YYYYMMDD
  gh pr create --base rewrite-2026-12 --title "chore: main'i rewrite-2026-12'ye al"
  # checks yeşil olunca, PR düğmesine basmadan:
  git push origin sync/main-YYYYMMDD:rewrite-2026-12   # yalnız ileri sarar; PR "merged" olur
  ```

  Senkron her hafta ve geçişten hemen önce yapılır. `rewrite-2026-12` bu
  arada ilerlediyse push reddedilir: dal yeniden `origin/rewrite-2026-12`'den
  açılıp merge tekrarlanır. Dalda koruma kuralı yok (ileri sarma bu yüzden
  geçer); bilet PR'ları yine yalnız yeşil `checks` ile birleştirilir.
- Geçişte `checks.yml`'deki `rewrite-2026-12` satırı da main'e gelir; geçiş PR'ı (bilet 18)
  birleşince ayrı küçük bir PR'la silinir.
- **Geçiş:** bütün biletler girince eski bileşenler silinir, ardından
  `cutover/rewrite-2026-12-into-main` → `main` tek squash PR'ı açılır.
- **Ortak parçalar** `src/components/common/`: `FigureStrip` (sayı şeridi),
  `Facts` (dar sütunda etiket–değer), `send-columns` (gönderim tablosu ve
  Teslim hücresi), `links.ts` (postanın düğmeleri: `mailButtons`, `linkNames`).
  `FigureStrip` ve `Facts` skylcn-ui'de karşılığı kararlaşınca onunla değişir.
- **Ekran görüntüleri:** `EKRAN_DIR=/yol yarn playwright test tests/e2e/ekran --workers=1`
  (CI'da atlanır), eski|yeni birleştirme `node tests/e2e/ekran/yanyana.cjs <eski> <yeni> <çıktı>`.
- Taklit API'ye (`tests/e2e/fixtures/mock-api.ts`) yalnız ekleme yapılır;
  Posta takibinin `GET /mail_tasks/{id}/queue/{satır}` ve `GET /mail_queue/{satır}`
  uçları skynotify-backend B-1'deki sözleşmeyle aynıdır.

## Katkı

- `main`'den dal açın, PR'ı `main`'e verin; PR'lar squash ile birleştirilir
  (main'deki commit başlıkları `(#PR)` ile biter). Kod sahibi:
  [`.github/CODEOWNERS`](.github/CODEOWNERS).
- Commit ve PR başlıkları Türkçe, kısa ve ne değiştiğini söyler; PR gövdesi neden
  ve nasıl test edildiğini yazar.
- Şablon değişikliklerinin önce/sonra görselleri `docs/previews/<şablon>/` altında durur.
- Kod değişikliği test ister; `yarn typecheck`, `yarn lint` ve `yarn test` temiz
  olmalı. Şablon değiştiyse `yarn emails:render` ile `emails/CATALOG.md`'yi yeniden üretin.

### Katkıda bulunanlar

<a href="https://github.com/skylab-kulubu/skynotify-frontend/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=skylab-kulubu/skynotify-frontend" />
</a>

<sup><sub>[contrib.rocks](https://contrib.rocks) ile yapıldı.</sub></sup>

## Ayrıntılı belgeler

| Belge | Konu |
|---|---|
| [`emails/CATALOG.md`](emails/CATALOG.md) | bütün şablonlar: ad, anahtar, konu, değişkenler, kim gönderir |
| [`.env.example`](.env.example) | ortam değişkenlerinin açıklamalı listesi |
| [`docs/previews/`](docs/previews) | şablon değişikliklerinin önizleme görselleri |
| [`examples/`](examples) | hızlı başlangıç compose örneği ve Caddyfile |
| [skynotify-backend README](https://github.com/skylab-kulubu/skynotify-backend#readme) | API, roller, gönderim motoru, takip, saklama |
| [e-skylab](https://github.com/skylab-kulubu/e-skylab) | tüm platform kurulumu, [ADR'ler](https://github.com/skylab-kulubu/e-skylab/tree/main/docs/adr), [`CONTEXT.md`](https://github.com/skylab-kulubu/e-skylab/blob/main/CONTEXT.md) |

## Lisans

MIT — bkz. [LICENSE](LICENSE).
