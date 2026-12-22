import * as React from "react";
import { Context, Cta, Note, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { cond, end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

const SECURITY_PAGE = "https://my.yildizskylab.com/security";

export const meta: TemplateMeta = {
  key: "account.security-alert",
  name: "Hesap Güvenlik Bildirimi",
  // EventTitle is the whole point of this template, so the sender always has
  // it; no other variable belongs in the subject.
  subject: `SKY LAB hesabında: ${v("EventTitle")}`,
  system: true,
  contentSensitive: true,
  brand: "account",
  trigger:
    "core-backend, hesabın parolası, geçiş anahtarı, doğrulama uygulaması ya da e-posta adresi değişince ve bir yönetici hesapta değişiklik yapınca, hesabın sahibine; değişikliği kendisi yapsa da gider. Bildirim türü kayıtlı (zorunlu, kutu + e-posta, system şeridi): POST /v1/notifications ile gönderilince kutuya da düşer. Kapatılan hesaba /single ile yalnız e-posta gider.",
  // EventTitle bu listeden biridir, kelimesi kelimesine; kutudaki başlık da odur:
  //   Yeni parola belirlendi (ilk parola da olabilir)
  //   Geçiş anahtarı eklendi / Geçiş anahtarı kaldırıldı
  //   Doğrulama uygulaması eklendi / Doğrulama uygulaması kaldırıldı
  //   Kişisel e-postan eklendi / Kişisel e-postan değişti / Kişisel e-postan kaldırıldı
  //   Birincil e-postan değişti
  //   Bir yönetici hesabını değiştirdi
  // EventDetail: ne olduğu, tek cümle; parola, adres, anahtar adı ya da kişi
  // adı yazılmaz. OccurredAt: "dd.MM.yyyy HH:mm" (İstanbul). EventTitle
  // dışındakiler isteğe bağlıdır; bilinmeyen gönderilmez, satırı görünmez.
  variables: ["EventTitle", "EventDetail", "OccurredAt", "DeviceLabel", "IpAddress", "Location", "SecureAccountUrl"],
  sensitiveVariables: ["SecureAccountUrl"],
  requiredVariables: [{ name: "EventTitle", reason: "Hesapta neyin değiştiğini söyleyen tek alan; kaldırılırsa posta ne olduğunu söylemez." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    // Device, place and IP address stay in the e-mail. "Haberin yoksa" also
    // holds when an administrator made the change; "sen yapmadıysan" would not.
    inbox: {
      title: v("EventTitle"),
      summary: "Haberin yoksa hesabını güvene al",
      link: SECURITY_PAGE,
    },
  },
  sample: {
    EventTitle: "Geçiş anahtarı eklendi",
    EventDetail: "Hesabına yeni bir geçiş anahtarı (passkey) eklendi.",
    OccurredAt: "22.09.2026 16:04",
    DeviceLabel: "macOS · Safari",
    IpAddress: "88.230.14.7",
    Location: "İstanbul, TR",
    SecureAccountUrl: SECURITY_PAGE,
  },
};

/**
 * One template for every security event rather than one per event.
 *
 * The events differ only in a title and a sentence; what has to be identical is
 * the part that matters — the "this was not me" path. Eight near-copies would
 * drift, and the one that drifted would be the one someone needed at 3am.
 */
export default function AccountSecurityAlert() {
  return (
    <Shell preview={`SKY LAB hesabında: ${v("EventTitle")}`} brand="account" reason={null}>
      <Context tone="wait">Hesap güvenliği</Context>
      <Title>{v("EventTitle")}</Title>

      {ifSet("EventDetail")}
      <Paragraph>{v("EventDetail")}</Paragraph>
      {end}

      <Rows>
        {ifSet("OccurredAt")}
        <RowItem label="Tarih">{v("OccurredAt")}</RowItem>
        {end}
        {ifSet("DeviceLabel")}
        <RowItem label="Cihaz">{v("DeviceLabel")}</RowItem>
        {end}
        {ifSet("Location")}
        <RowItem label="Konum">{v("Location")}</RowItem>
        {end}
        {ifSet("IpAddress")}
        <RowItem label="IP adresi">{v("IpAddress")}</RowItem>
        {end}
        <RowsEnd />
      </Rows>

      <Note tone="alert">
        Bu değişiklikten haberin yoksa hesabını güvene al: parolanı değiştir, tanımadığın geçiş anahtarını ve cihazı kaldır.
        Giremiyorsan info@yildizskylab.com adresine yaz.
      </Note>

      <Cta href={cond("SecureAccountUrl", v("SecureAccountUrl"), SECURITY_PAGE)}>Hesabımı Güvene Al</Cta>
    </Shell>
  );
}
