import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { elseBranch, end, ifEq, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.group-membership",
  name: "Kulüp · Grup Üyeliği Değişti",
  subject: "SKY LAB grup üyeliğinde değişiklik",
  system: false,
  contentSensitive: false,
  brand: "account",
  trigger:
    "core-backend, admin panelinde bir kişi takım ya da yönetim grubu olmayan bir gruba (kulüp, alan grupları ör. /UYELER/ARGE, alanın LIDERLER'i, teknik gruplar) eklendiğinde veya oradan çıkarıldığında; değişikliği kuyruğa yazar ve SkyNotify'a anahtarla gönderir (docs/team-membership-mail.md). Bildirim türü kayıtlı (zorunlu, kutu + e-posta, system şeridi): POST /v1/notifications ile gönderilince kutuya da düşer, /single ile gönderilince yalnız e-posta gider.",
  // Action: `added` ise eklendi, değilse çıkarıldı. GroupName: değişen grubun
  // "KOD · Türkçe ad"ı (ARGE · Ar-Ge), Türkçe adı yoksa kodu
  // (ESKI-EDITORLER). ActorName boş gelebilir.
  variables: ["GroupName", "Action", "EffectiveAt", "ActorName"],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    // Who made the change stays in the e-mail.
    inbox: {
      title: `${v("GroupName")} ${ifEq("Action", "added")}grubuna eklendin${elseBranch}grubundan çıkarıldın${end}`,
      summary: "",
      link: "https://my.yildizskylab.com/permissions",
    },
    sample: {
      GroupName: "ARGE · Ar-Ge",
      Action: "added",
    },
  },
  sample: {
    GroupName: "ARGE · Ar-Ge",
    Action: "added",
    EffectiveAt: "12.10.2026",
    ActorName: "Elif Kaya",
  },
};

export default function ClubGroupMembership() {
  const added = ifEq("Action", "added");

  return (
    <Shell preview="SKY LAB grup üyeliğinde değişiklik." brand="account" reason={null}>
      {added}
      <Context tone="ok">{v("GroupName")}</Context>
      {elseBranch}
      <Context tone="neutral">{v("GroupName")}</Context>
      {end}
      <Title>
        {added}Bir Gruba Eklendin{elseBranch}Bir Gruptan Çıkarıldın{end}
      </Title>

      <Paragraph>
        {added}
        <Strong>{v("GroupName")}</Strong> grubuna eklendin. Bu gruba bağlı izinler varsa hesabına tanımlandı.
        {elseBranch}
        <Strong>{v("GroupName")}</Strong> grubundan çıkarıldın. Bu gruba bağlı izinler varsa hesabından kaldırıldı.
        {end}
      </Paragraph>

      {added}
      <Paragraph>Yeni yetkilerin en geç 5 dakika içinde gelir; açık sayfaları yenile.</Paragraph>
      {end}

      <Rows>
        <RowItem label="Grup">{v("GroupName")}</RowItem>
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
