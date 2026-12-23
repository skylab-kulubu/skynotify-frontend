# Notify'ın panel modülü

Yönetim paneli Notify'ın ekranlarını kendi sayfasında, çalışırken yükler. Bu klasör o ekranların derlemesidir: kendi paketleri ve kilit dosyası vardır, kökteki Next.js uygulamasını değiştirmez. Panelle arasındaki sözleşme [`@skylab-kulubu/panel-modul`](https://github.com/skylab-kulubu/core-frontend/tree/main/packages/panel-modul) paketindedir. Karar: [ADR 0108](https://github.com/skylab-kulubu/e-skylab/blob/main/docs/adr/0108-the-admin-panel-is-a-shell-that-loads-product-admin-modules-at-runtime-with-module-federation.md).

Ekranlar burada yazılmaz. `notify.` sitesinin ekranları (`src/`) burada da derlenir; modül yalnız çevrelerini verir:

- [`src/console.tsx`](src/console.tsx): kişi ve adresler panelden, yetkiler SkyNotify'dan (`GET /v1/me/access`), API panelin sunucusundan. Sitede aynı işi oturum yapar (`src/components/layout/SessionConsole.tsx`). Yetkiler iki yerde de aynı kuralla tazelenir (`src/components/layout/use-live.ts`): pencereye dönünce, sayfa değişince ve açık duran sayfada beş dakikada bir. Panelde iki fark vardır:
  - Rolü değişen kişi bunu sitedekinden birkaç dakika geç görür. Site sorarken token'ını yeniler; panelin sunucusu aldığı token'ı beş dakikaya kadar kullanır ve modül onu yeniletemez.
  - Değişen yetki panelin menüsünü de yeniler, ama yalnız modülün bir sayfası açıkken. Panelin başka bir sayfasında duran kişinin menüsü, modülün bir sayfası açılınca ya da panel yeniden yüklenince değişir.
- [`src/pages.tsx`](src/pages.tsx): adres ile ekranın eşlemesi; sitede `src/app/(console)`'daki `page.tsx` dosyaları.
- [`src/menu.ts`](src/menu.ts): panelin menüsündeki bağlantılar.

Bir ekran oturumu, rolleri, sunucu eylemlerini ve sitenin kabuğunu içe aktaramaz; ESLint kuralı durdurur. Gerekeni `useConsole()`'dan alır.

Modülde sitenin bütün bölümleri vardır. Sitede üst çubukta duran "Yeni gönderim" düğmesi panelde menünün ilk satırıdır, çünkü üst çubuk panelindir. Forms'tan alıcı aktarımı sitede kalır: Forms o adresi açar.

## Komutlar

```bash
yarn install && yarn editor:assets   # kökte, bir kez: şablonun render edildiği sayfa (public/render-sandbox)
cd module
yarn install
yarn dev         # panel yerine geçen sayfada, kaynaktan: http://localhost:3101/mailing-lists
yarn dev:panel   # panelin geliştirme sunucusu için: dosyaları 3105'te verir
yarn typecheck
yarn test        # derlemenin denetimleri
yarn build       # dist/
yarn test:e2e    # derlenmiş modül, tarayıcıda (önce yarn build)
```

`yarn dev` sayfasında API'nin cevaplarını adres seçer: `?api=full`, `closed`, `flaky` ([test/panel/api.ts](test/panel/api.ts)).

Ekranların davranışını sitenin tarayıcı testleri denetler (`tests/e2e`). Aynı dosyalar derlenmiş modülde de koşar:

```bash
cd module && yarn build && yarn build:panel && cd ..
yarn test:e2e:panel
```

Modüle yeni bir ekran girince testinin adı [`playwright.panel.config.ts`](../playwright.panel.config.ts)'teki listeye eklenir.

## Derleme

`dist/public/_mf/notify/sha-<7>/` sunulan dosyalardır. Sürüm, derlenen commit'in ilk yedi karakteridir ve imajın etiketiyle aynıdır. `dist/modul.json` core'un modül kaydına yazılan satırdır:

```json
{"id":"notify","version":"sha-1a2b3c4","entry":"/_mf/notify/sha-1a2b3c4/remoteEntry.js","integrity":"sha384-…"}
```

Panel `remoteEntry.js`'i bu özetle, öteki betik ve stil dosyalarını da `remoteEntry.js`'in içindeki özetlerle yükler.

Derleme şu durumlarda durur:

- **Panelin verdiği bir paket çıktıya girerse** (React, react-dom, skylcn-ui, sözleşme paketi, Next.js). Panelin paylaşmadığı bir alt yol (`@skylab-kulubu/skylcn-ui/charts` gibi) sessizce ikinci bir kopya getirir. Panel o yolu paylaşıyorsa [`scripts/panel.ts`](scripts/panel.ts)'teki listeye eklenir.
- **Özeti `remoteEntry.js`'te olmayan bir dosya çıkarsa.**
- **Bir stil modülün dışına taşarsa** ([Stil](#stil)).
- **Ekranların kullandığı bir Tailwind sınıfının kuralı modülün stil dosyasında yoksa.** Sınıflar derlemeye giren dosyalardan ölçülür; panel yalnız kendi kullandığı sınıfları üretir, eksik sınıf stilsiz kalırdı.
- **Bir ortamın adresi çıktıya girerse.** Aynı derleme sandbox'tan production'a geçer; adresleri panel verir (`ctx.bff`, `ctx.productUrl`). Tek istisna postalardaki resimlerin adresidir; o her ortamda aynıdır.
- **Bir ortam değişkeni okunuyorsa** (`process.env.X`, `process.env[ad]` ya da `process.env`'in kendisi). Tarayıcıda yoktur; sitede Next.js'in yerine koyduğu değer modülde sayfayı düşürür.

Ekranlar kökteki `src/`'dedir (`@/…`); `src/lib` de `emails/`'ten birkaç yardımcı okur. Başka bir klasör gerekirse `rsbuild.config.ts` ve `tsconfig.json`'daki takma ad, [`checks.yml`](../.github/workflows/checks.yml)'deki seçim ve [`module-ghcr.yml`](../.github/workflows/module-ghcr.yml)'deki yollar birlikte genişler.

Bir ekranın kullandığı npm paketi `module/package.json`'a da yazılır: modül kendi `node_modules`'undan derlenir. Yazılmazsa kökteki kopya bulunur ve derleme yerelde geçer; imajın derlemesinde kök paketler yoktur, orada durur. Panelin vermediği paket (ör. `lucide-react`) kökteki sürümle aynı olur.

## Stil

Modül kendi stil dosyasını getirir: [`src/styles.css`](src/styles.css), sitenin `globals.css`'i gibi Tailwind ve skylcn-ui'den. Stil dosyası bütün sayfaya işlediği için [`scripts/own-styles.ts`](scripts/own-styles.ts) derlemede onu modüle bağlar:

- Kurallar yalnız modülün sayfasında ve sayfanın sonunda açılan pencerelerde (`body > [data-base-ui-portal]`) geçerlidir. Özgüllük değişmez.
- Renkler, tema ve temel stiller (`:root`, `[data-theme]`, `@layer base`) dosyaya girmez; sayfada panelin olanlar vardır. Koyu ve açık tema panelinkidir.
- Panelin kendi açtığı pencereler (hesap menüsü, arama) de aynı yerdedir. Onlar bozulmasın diye dosyada skylcn-ui'nin bütün bileşenleri vardır, yalnız ekranların kullandıkları değil.

Ekranlar panelin çerçevesinde de sitedeki gibi durur:

- Panel sayfalarına daha büyük alanlar verir (`ControlSizeProvider`). Modül skylcn-ui'nin kendi boyuna döner; ekranlar o boyla dizilmiştir.
- Sayfaya sığan listeler (`AppShellFill`) modülün yerinin yüksekliğini kullanır. Panel o yere yükseklik vermezse liste kendi içinde değil, sayfayla birlikte kayar.

Panel, modülden çıkılınca dosyayı kapatır. Modülün derlendiği skylcn-ui ile panelinki aynı sürüm olmalıdır: bileşenleri panel verir, sınıflarını bu dosya. `yarn panel:diff` fark varsa söyler.

## Posta önizlemesi

Bir posta kendi stilleri ve uzaktaki resimleriyle gösterilir; panelin içerik güvenliği politikası ikisini de engeller ve sayfa içine yazılan bir çerçeve (`srcdoc`) o politikayı devralır. Bu yüzden önizleme modülün dosyalarının yanındaki [`public/mail-frame.html`](public/mail-frame.html) sayfasında çizilir. Sayfanın kendi politikası vardır, yalnız kendi betiği çalışır ve kökeni yoktur: panelin oturumuna ulaşamaz. Postayı kendi içinde, hiçbir izni olmayan bir çerçevede gösterir (`sandbox=""`), sitedeki gibi: postanın betiği çalışmaz, formu gönderilmez, bağlantısı pencere açmaz, `<meta http-equiv="refresh">` onu başka bir sayfaya götürmez.

Kenar yönlendiricisi `/_mf/` yanıtlarına çerçevelemeyi yasaklayan bir başlık (`X-Frame-Options: DENY`) eklememelidir.

## Şablon düzenleyicisi

- **Kod düzenleyicisi (Monaco)** sitede kendi yükleyicisiyle dosya dosya gelir. Panel yalnız özeti bilinen dosyayı çalıştırdığı için modülde derlemenin parçasıdır ([`src/monaco.ts`](src/monaco.ts)): işçileri (worker) de modülün dosyalarının içinden başlar, eklediği `<style>`'lar sayfanın nonce'unu alır ([`scripts/monaco-nonce.ts`](scripts/monaco-nonce.ts)). İşçi dosyalarının adı sürüme bağlıdır; `monaco-editor` yükselince `src/monaco.ts`'teki adlar değişir ve kökteki sürümle aynı kalır.
- **Şablonun render edildiği sayfa** (`render-sandbox/`) sitedekinin aynısıdır: kökteki `yarn editor:assets` üretir, derleme kopyalar. Kendi React'i vardır ve özeti yoktur; kökeni olmayan bir çerçevede çalışır, panele ulaşamaz. O çerçeveye bu sunucu başka bir kökendir, bu yüzden klasörün cevapları `Cross-Origin-Resource-Policy: cross-origin` taşır.

## İmaj

`ghcr.io/skylab-kulubu/skynotify-panel-modul:sha-<7>`, main'de modülün kaynağı değişince bir kez derlenir. İçinde yalnız dosyalar ve [static-web-server](https://static-web-server.net) vardır: kabuk yoktur, root olmayan kullanıcıyla ve salt okunur dosya sistemiyle çalışır.

- 8080'de yalnız kendi sürümünün klasörünü sunar: `Cache-Control: public, max-age=31536000, immutable`. Başka sürüm 404 ve `no-cache`'tir.
- Bütün cevaplarda `X-Content-Type-Options: nosniff`, `render-sandbox/` dışındakilerde `Cross-Origin-Resource-Policy: same-origin` vardır.
- Sağlık adresi `GET /health`. İmajda çalıştırılacak program olmadığı için Docker `HEALTHCHECK`'i yoktur.
- Kayıt satırı sunulmaz; iş akışının özetinde yazar ya da imajdan okunur:

```bash
id=$(docker create ghcr.io/skylab-kulubu/skynotify-panel-modul:sha-1a2b3c4)
docker cp "$id":/modul.json - | tar -xO; docker rm "$id"
```

## Paketler

Sürümler tamdır. React, react-dom ve skylcn-ui çıktıya girmez; panelin sürümüyle denemek için kuruludur. `yarn panel:diff` panelin sürümü değiştiyse söyler, CI'da uyarıdır.

`vendor/` sözleşme paketini taşır, paket npm'de olmadığı için buradadır. Dosyanın adında paketin sürümü ve alındığı core-frontend commit'i yazar: aynı ad her zaman aynı içeriktir. Paketin içeriği değiştiyse sürümü de önce core-frontend'de artar. Yenilemek için core-frontend'in temiz bir kopyasında:

```bash
pnpm install --filter @skylab-kulubu/panel-modul --frozen-lockfile
pnpm --filter @skylab-kulubu/panel-modul build
pnpm --filter @skylab-kulubu/panel-modul pack --pack-destination <bu depo>/module/vendor
```

Çıkan dosyanın adına commit'in ilk yedi karakteri eklenir (`…-1.0.0-dfcc15c.tgz`), `package.json`'daki satır onu gösterir ve `yarn install` kilidi yeniler.

Paket npm'e çıkınca `package.json`'daki `file:` satırı sürüm numarası olur (`"1.0.0"`), `vendor/` ve Dockerfile'daki `COPY module/vendor` satırı silinir, [`scripts/panel-diff.ts`](scripts/panel-diff.ts) sürümü doğrudan okur.

`render-sandbox/` dışındaki dosyalara giren paketlerin lisansları derlemede toplanır ve dosyaların yanında `LICENSES.txt` olarak sunulur.
