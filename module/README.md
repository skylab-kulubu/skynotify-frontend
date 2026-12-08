# SkyNotify panel modülü (DENEME)

ADR 0108 denemesi (birleştirilmez). SkyNotify'ın kenar çubuğu bölümü ayrı bir Rsbuild derlemesiyle
Module Federation 2.0 uzak modülü olarak çıkar; yönetim paneli onu çalışma anında yükler.

- `react`, `react/jsx-runtime`, `react-dom`, `@skylab-kulubu/skylcn-ui`: `import: false`. Pakette
  React yok; panel kendi kopyasını verir.
- Dosyalar `/_mf/notify/<sürüm>/` altında (panelin kendi kökeni). Rspack `SubresourceIntegrityPlugin`
  parça özetlerini `remoteEntry.js`'e yazar; panel `remoteEntry.js`'in özetini kayıttan alır.

```bash
npm install
npx rsbuild build      # dist/
npx rsbuild preview    # http://localhost:3101/_mf/notify/0.0.0-deneme/remoteEntry.js
openssl dgst -sha384 -binary dist/remoteEntry.js | openssl base64 -A   # kayıttaki özet
```

Panel tarafı: core-frontend `deneme/panel-modulu` dalı (`tests/e2e/panel-modulu-deneme.spec.ts`).
