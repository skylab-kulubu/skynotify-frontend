import * as React from "react";
import { Context, Cta, Note, Paragraph, RowItem, Rows, RowsEnd, Shell, Title } from "./theme";
import { cond, end, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

const SECURITY_PAGE = "https://my.yildizskylab.com/security";

export const meta: TemplateMeta = {
  key: "account.primary-email-changed",
  name: "Birincil E-posta Değişti (eski adrese)",
  subject: "SKY LAB hesabının e-posta adresi değişti",
  system: true,
  contentSensitive: true,
  brand: "account",
  trigger:
    "core-backend, birincil e-posta değiştiğinde, ESKİ adrese; adresi kişi de bir yönetici de değiştirmiş olabilir. Kişinin güncel adresine ve kutusuna aynı değişikliği account.security-alert yazar. Bildirim türü kayıtlı (zorunlu, yalnız e-posta, system şeridi).",
  // Hepsi isteğe bağlıdır; bilinmeyen gönderilmez, satırı görünmez.
  // OccurredAt: "dd.MM.yyyy HH:mm" (İstanbul). Yeni adres yazılmaz: eski
  // adres yanlış girilmiş, başkasının adresi olabilir.
  variables: ["OldEmail", "OccurredAt", "SecureAccountUrl"],
  sensitiveVariables: ["SecureAccountUrl"],
  // The mail says what happened without any of them.
  requiredVariables: [],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email"],
    lane: "system",
    // core never sends SecureAccountUrl.
    sample: { OldEmail: "ayse.yilmaz@std.yildiz.edu.tr", OccurredAt: "22.09.2026 16:20" },
  },
  sample: {
    OldEmail: "ayse.yilmaz@std.yildiz.edu.tr",
    OccurredAt: "22.09.2026 16:20",
    SecureAccountUrl: SECURITY_PAGE,
  },
};

/**
 * Sent to the address being replaced, not the new one. If someone else took
 * over the account, this is the last mail the real owner will receive there —
 * so it leads with what changed and how to stop it.
 */
export default function AccountPrimaryEmailChanged() {
  return (
    <Shell preview="SKY LAB hesabının e-posta adresi değişti." brand="account" reason={null}>
      <Context tone="wait">Hesap güvenliği</Context>
      <Title>Hesabının E-posta Adresi Değişti</Title>

      <Paragraph>SKY LAB hesabının birincil e-posta adresi değişti.</Paragraph>

      <Rows>
        {ifSet("OldEmail")}
        <RowItem label="Eski adres">{v("OldEmail")}</RowItem>
        {end}
        {ifSet("OccurredAt")}
        <RowItem label="Tarih">{v("OccurredAt")}</RowItem>
        {end}
        <RowsEnd />
      </Rows>

      <Note tone="alert">
        Bu değişiklikten haberin yoksa hesabını güvene al. Giremiyorsan info@yildizskylab.com adresine yaz.
      </Note>

      <Cta href={cond("SecureAccountUrl", v("SecureAccountUrl"), SECURITY_PAGE)}>Hesabımı Güvene Al</Cta>
    </Shell>
  );
}
