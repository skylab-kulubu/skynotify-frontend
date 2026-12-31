import * as React from "react";
import { Context, Cta, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title } from "./theme";
import { cond, elseBranch, elseIfEq, end, ifEq, ifSet, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.management-term",
  name: "Kulüp · Yönetim Üyeliği Süresi",
  subject:
    "{{if eq .Notice `expired-list`}}Süresi dolan yönetim üyelikleri{{else if eq .Notice `weekly-summary`}}Haftalık özet: süresi dolmuş yönetim üyelikleri{{else if eq .Self `yes`}}Yönetim görevinin süresi doluyor{{else}}Bir yönetim üyeliğinin süresi doluyor{{end}}",
  system: true,
  // Names, Groups and dates; no code or link that acts as the recipient.
  contentSensitive: false,
  brand: "account",
  trigger:
    "core-backend, süreli yönetim üyeliğinin günlük işinde (MANAGEMENT_TERMS_MODE=apply; docs/management-membership-terms.md, grup-yonetimi 11): YK, DK ya da ekip liderliği üyeliğinin bitişinden 14 gün ve 1 gün önce kişiye ve üstündekilere uyarı; süre dolunca işaretlenen üyeliklerin listesi ADMIN'e; süresi dolup grubunda duranların haftalık özeti ADMIN'e. Core kuyruğa yazar ve SkyNotify'a anahtarla gönderir. Bildirim türü kayıtlı (zorunlu, kutu + e-posta, system şeridi): POST /v1/notifications ile gönderilince kutuya da düşer, /single ile gönderilince yalnız e-posta gider.",
  // Notice: `warning`, `expired-list` ya da `weekly-summary`; hangi posta
  // olduğunu söyler. Uyarıda: DaysLeft `14` ya da `1`; Self alıcı üyeliğin
  // sahibiyse `yes`, değilse `no`; SubjectName sahibin adı; GroupName grup
  // ("KOD · Türkçe ad"), GroupId panel bağlantısı için kimliği (grup
  // okunamadıysa boş); Role `board`, `audit`, `privileged` ya da
  // `team-leaders`; EndsAt bitiş, "dd.MM.yyyy" (İstanbul). DaysLeft gövdede
  // okunmaz: 14 günlük uyarı bitişe 14 günden az kalınca da gider; tarih
  // yeter. Listelerde: Count
  // ve Items, satırlar "\n" ile; süresi dolanlarda "Ad · Grup · dd.MM.yyyy",
  // haftalık özette "Grup: N". Core her anahtarı her zaman gönderir;
  // uymayanlar boştur (Self `no`).
  variables: ["Notice", "DaysLeft", "Self", "SubjectName", "GroupName", "GroupId", "Role", "EndsAt", "Count", "Items"],
  requiredVariables: [{ name: "Notice", reason: "Postanın türü (uyarı, süresi dolanlar, haftalık özet); kaldırılırsa posta hangisi olduğunu söyleyemez." }],
  notification: {
    category: null,
    required: true,
    defaultChannels: ["email", "inbox", "push"],
    lane: "system",
    // The holder's name stays in the e-mail. The link's host cannot depend on
    // Self (SkyNotify wants it written out), so everyone gets the Group's page
    // in the panel, as in the e-mail; the lists name no Group: the Groups page.
    inbox: {
      title: [
        `${ifEq("Notice", "expired-list")}${v("Count")} yönetim üyeliğinin süresi doldu`,
        `${elseIfEq("Notice", "weekly-summary")}Süresi dolmuş yönetim üyelikleri: ${v("Count")}`,
        `${elseIfEq("Self", "yes")}${v("GroupName")} görevinin süresi ${v("EndsAt")} günü doluyor`,
        `${elseBranch}${v("GroupName")} grubunda bir görevin süresi ${v("EndsAt")} günü doluyor${end}`,
      ].join(""),
      summary: "",
      link: `https://admin.yildizskylab.com/groups${cond("GroupId", `/${v("GroupId")}`)}`,
    },
    sample: {
      Notice: "warning",
      Self: "yes",
      GroupName: "YK · Yönetim Kurulu",
      GroupId: "6f3d2c61-8a1e-4f5b-9f21-2b7c4de90a13",
      EndsAt: "31.05.2027",
      Count: "",
    },
  },
  sample: {
    Notice: "warning",
    DaysLeft: "14",
    Self: "yes",
    SubjectName: "Ada Lovelace",
    GroupName: "YK · Yönetim Kurulu",
    GroupId: "6f3d2c61-8a1e-4f5b-9f21-2b7c4de90a13",
    Role: "board",
    EndsAt: "31.05.2027",
    Count: "",
    Items: "",
  },
};

/** Items keeps core's line breaks: one term, or one Group, per line. */
function Lines() {
  return <Paragraph style={{ whiteSpace: "pre-wrap" }}>{v("Items")}</Paragraph>;
}

/**
 * The end is only marked: core never takes anyone out of
 * a Group. The holder cannot extend their own term; who can is the member
 * add's decision (identity.MembershipWriteDecision): Privileged with write
 * (ADMIN, YK) for any of them, and for a Team's Leader group also a Leader
 * of the Team above.
 */
export default function ClubManagementTerm() {
  const self = ifEq("Self", "yes");
  // core sends no name for someone it cannot read (erased since): a dash,
  // as its expired list does.
  const name = (
    <>
      {ifSet("SubjectName")}
      {v("SubjectName")}
      {elseBranch}—{end}
    </>
  );
  return (
    <Shell preview="SKY LAB yönetim üyeliği süresi." brand="account" reason={null}>
      {ifEq("Notice", "expired-list")}
      <Context tone="bad">Süresi dolan üyelikler</Context>
      <Title>Yönetim Üyeliklerinin Süresi Doldu</Title>
      <Paragraph>
        Şu {v("Count")} yönetim üyeliğinin süresi doldu. Kimse gruptan kendiliğinden çıkarılmadı; yetkileri sürüyor.
      </Paragraph>
      <Lines />
      <Paragraph>Uzatma, devir ya da gruptan çıkarma elle yapılır.</Paragraph>
      {elseIfEq("Notice", "weekly-summary")}
      <Context tone="wait">Haftalık özet</Context>
      <Title>Süresi Dolmuş Yönetim Üyelikleri</Title>
      <Paragraph>Süresi dolduğu hâlde grubunda duran {v("Count")} yönetim üyeliği var. Gruplara göre:</Paragraph>
      <Lines />
      <Paragraph>Uzatma, devir ya da gruptan çıkarma elle yapılır.</Paragraph>
      {elseBranch}
      <Context tone="wait">{v("GroupName")}</Context>
      <Title>
        {self}Yönetim Görevinin Süresi Doluyor{elseBranch}Bir Yönetim Üyeliğinin Süresi Doluyor{end}
      </Title>
      <Paragraph>
        {self}
        <Strong>{v("GroupName")}</Strong> grubundaki üyeliğinin süresi <Strong>{v("EndsAt")}</Strong> tarihinde doluyor.
        {elseBranch}
        <Strong>{name}</Strong> adlı kişinin <Strong>{v("GroupName")}</Strong> grubundaki üyeliğinin süresi{" "}
        <Strong>{v("EndsAt")}</Strong> tarihinde doluyor.
        {end}
      </Paragraph>
      <Paragraph>Süre dolunca üyelik kendiliğinden kalkmaz; süresi dolmuş diye işaretlenir ve yönetici grubuna bildirilir.</Paragraph>
      <Paragraph>
        {self}
        Süreni kendin uzatamazsın. Uzatma ya da devir için{" "}
        {ifEq("Role", "team-leaders")}Yönetim Kurulu&apos;na ya da varsa üst ekibin liderlerine{elseBranch}Yönetim Kurulu&apos;na ya da
        yönetici grubuna (ADMIN){end} başvur.
        {elseBranch}
        Bu grubun üyeliğini değiştirme yetkin varsa süreyi uzatabilir ya da görevi devredebilirsin.
        {end}
      </Paragraph>
      <Rows>
        <RowItem label="Grup">{v("GroupName")}</RowItem>
        {ifEq("Self", "no")}
        <RowItem label="Kişi">{name}</RowItem>
        {end}
        <RowItem label="Bitiş">{v("EndsAt")}</RowItem>
        <RowsEnd />
      </Rows>
      {ifSet("GroupId")}
      <Cta href={`https://admin.yildizskylab.com/groups/${v("GroupId")}`}>Grubu Panelde Aç</Cta>
      {end}
      {end}
    </Shell>
  );
}
