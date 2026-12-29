import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { elseBranch, end, ifEq, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.app-role",
  name: "Kulüp · Uygulama Yetkisi Değişti",
  subject: "Uygulama yetkin değişti",
  system: true,
  contentSensitive: false,
  brand: "account",
  trigger:
    "core-backend, bir uygulamanın rolü kişiye doğrudan verilince ya da kişiden kaldırılınca o kişiye; bir grubun rolü değişince üyelerine gitmez, kendi yetkisini değiştirene gitmez. Bildirim türü kayıtlı (zorunlu, kutu + e-posta, system şeridi): POST /v1/notifications ile gider. Her değişken her zaman gelir; ActorName boş olabilir.",
  // Action: `added` ise verildi, değilse kaldırıldı. AppName ve RoleName
  // paneldeki okunur adlardır, kod değil. AppName açıklama taşıyabilir
  // ("Panel: kısa link ve sertifika"), bu yüzden cümle içinde ek almaz.
  // ActorName boş gelebilir.
  variables: ["AppName", "RoleName", "Action", "EffectiveAt", "ActorName"],
  requiredVariables: [
    { name: "AppName", reason: "Yetkinin hangi uygulamada değiştiğini söyleyen tek alan." },
    { name: "RoleName", reason: "Hangi rolün verildiğini ya da kaldırıldığını söyleyen tek alan." },
  ],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    // Who made the change stays in the e-mail.
    inbox: {
      title: "Uygulama yetkin değişti",
      summary: `${v("AppName")} · ${v("RoleName")} rolü ${ifEq("Action", "added")}verildi${elseBranch}kaldırıldı${end}`,
      link: "https://my.yildizskylab.com/permissions",
    },
    sample: {
      AppName: "Panel: kısa link ve sertifika",
      RoleName: "Sertifika verme",
      Action: "added",
    },
  },
  sample: {
    AppName: "Panel: kısa link ve sertifika",
    RoleName: "Sertifika verme",
    Action: "added",
    EffectiveAt: "22.12.2026",
    ActorName: "Ada Lovelace",
  },
};

export default function ClubAppRole() {
  const added = ifEq("Action", "added");

  return (
    <Shell preview={`${v("AppName")} · ${v("RoleName")} rolü ${added}verildi${elseBranch}kaldırıldı${end}`} brand="account" reason={null}>
      {added}
      <Context tone="ok">{v("AppName")}</Context>
      {elseBranch}
      <Context tone="neutral">{v("AppName")}</Context>
      {end}
      <Title>
        {added}Sana Bir Rol Verildi{elseBranch}Bir Rolün Kaldırıldı{end}
      </Title>

      <Paragraph>
        <Strong>{v("RoleName")}</Strong> rolü
        {added} sana verildi.{elseBranch} senden kaldırıldı.{end}
      </Paragraph>

      {added}
      <Paragraph>Yeni yetkilerin en geç 5 dakika içinde gelir; açık sayfaları yenile.</Paragraph>
      {end}

      <Rows>
        <RowItem label="Uygulama">{v("AppName")}</RowItem>
        <RowItem label="Rol">{v("RoleName")}</RowItem>
        <RowItem label="Geçerlilik">{v("EffectiveAt")}</RowItem>
        {ifSet("ActorName")}
        <RowItem label="İşlemi yapan">{v("ActorName")}</RowItem>
        {end}
        <RowsEnd />
      </Rows>

      <Cta href="https://my.yildizskylab.com/permissions">İzinlerimi Gör</Cta>
    </Shell>
  );
}
