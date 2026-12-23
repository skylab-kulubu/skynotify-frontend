import * as React from "react";
import { Context, Cta, ListHeader, Paragraph, RowItem, Rows, RowsEnd, Shell, Strong, Title, Toned, colors } from "./theme";
import { elseBranch, elseIfEq, end, ifEq, ifSet, rangeOver, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "club.access-review",
  name: "Kulüp · Erişim Gözden Geçirme",
  subject:
    "{{if eq .Notice `summary`}}Erişim gözden geçirme kapandı: dönem özeti{{else if eq .Notice `escalated`}}Yanıtsız erişim kayıtları: son gün {{.ClosesAt}}{{else if eq .Notice `reminder`}}Hatırlatma: erişim gözden geçirme, son gün {{.ClosesAt}}{{else if eq .Notice `closing`}}Son hatırlatma: erişim gözden geçirme {{.ClosesAt}} tarihinde kapanıyor{{else}}Erişim gözden geçirme açıldı: son gün {{.ClosesAt}}{{end}}",
  system: true,
  // Counts, team names and a date; no person, and the link needs a sign-in.
  contentSensitive: false,
  brand: "account",
  trigger:
    "core-backend, erişim gözden geçirme döneminde (Notice): `opened` dönem açılınca, `reminder` arada ve `closing` kapanmadan hemen önce, karar vermediği kaydı olan gözden geçirene; `escalated` yanıtsız kalan kayıtların yedek gözden geçirenine; `summary` dönem kapanınca ADMIN ve YK'ya. Zorunlu bildirim türü, yalnız e-posta, system şeridi. Yalnız sayı ve ekip adı taşır, kişi adı taşımaz. Her değişken her zaman gelir: sayılar JSON sayısıdır (uymayan 0), Items listedir (uymayan boş liste), ClosesAt \"dd.MM.yyyy\" (İstanbul), ReviewUrl boşsa düğme görünmez. PendingCount alıcının karar bekleyen, `summary`'de dönemin yanıtsız kalan kaydı; TeamCount bu kayıtların ekip sayısı; kayıtlardan biri bile ekip dışıysa 0 gelir ve posta yalnız kayıt sayısını yazar. `summary`'de dönemin ekip sayısı. KeptCount, RemovedCount ve NotAppliedCount yalnız `summary`'de okunur. Items öğesi: Name, Pending ve yalnız `summary`'de Kept, Removed, NotApplied (sayı), PendingTwice (boolean: önceki dönemde de yanıtsızdı); `escalated` ve `summary` okur.",
  // Notice: `opened`, `reminder`, `escalated`, `closing` or `summary`.
  // ClosesAt: the last day; in `summary` the day the period closed. Items: one
  // element per team ("KOD · Türkçe ad") or, for records outside the teams,
  // per scope, in the order they are to be read. NotApplied: decided "çıksın"
  // and not carried out.
  variables: ["Notice", "PendingCount", "TeamCount", "ClosesAt", "ReviewUrl", "KeptCount", "RemovedCount", "NotAppliedCount", "Items"],
  requiredVariables: [
    { name: "Notice", reason: "Postanın türü (açılış, hatırlatma, yanıtsızlar, kapanış, özet); kaldırılırsa posta hangisi olduğunu söyleyemez." },
    { name: "PendingCount", reason: "Karar bekleyen kayıt sayısı; kaldırılırsa posta kişiye ne beklediğini söylemez." },
    { name: "ClosesAt", reason: "Dönemin son günü; kaldırılırsa kişi ne zamana kadar karar vereceğini bilemez." },
  ],
  // By e-mail only for now: an inbox text needs the page its item opens.
  notification: { category: null, required: true, defaultChannels: ["email"], lane: "system" },
  sample: {
    Notice: "opened",
    PendingCount: 12,
    TeamCount: 2,
    ClosesAt: "30.06.2027",
    ReviewUrl: "https://admin.example.com/access-reviews",
    KeptCount: 0,
    RemovedCount: 0,
    NotAppliedCount: 0,
    Items: [],
  },
};

const line = { margin: 0, fontSize: "13px", lineHeight: "20px" } as const;

/**
 * A row per element of Items: its name, and under it its counts. On two lines
 * rather than in columns, so a long team name and four counts both fit a
 * phone. The trailing spaces keep the plain text from joining the lines.
 */
function Breakdown({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      {ifSet("Items")}
      <ListHeader title={title} />
      <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" border={0} style={{ width: "100%", borderCollapse: "collapse" }}>
        <tbody>
          {rangeOver("Items")}
          <tr>
            <td className="hair" style={{ borderTop: `1px solid ${colors.hair}`, padding: "10px 0" }}>
              <p className="t-primary" style={{ ...line, fontWeight: 500, color: colors.primary, wordBreak: "break-word", overflowWrap: "break-word" }}>
                {v("Name")}{" "}
              </p>
              <p className="t-muted" style={{ ...line, color: colors.muted }}>
                {children}{" "}
              </p>
            </td>
          </tr>
          {end}
          <tr>
            <td className="hair" style={{ borderTop: `1px solid ${colors.hair}`, fontSize: 0, lineHeight: 0, height: "1px" }}>
              &nbsp;
            </td>
          </tr>
        </tbody>
      </table>
      {end}
    </>
  );
}

/** Counts only: who is reviewed is read in the panel, never in the mail. */
export default function ClubAccessReview() {
  const summary = ifEq("Notice", "summary");
  const escalated = elseIfEq("Notice", "escalated");
  const reminder = elseIfEq("Notice", "reminder");
  const closing = elseIfEq("Notice", "closing");
  const closesAt = <Strong>{v("ClosesAt")}</Strong>;
  // "2 ekipte 12 erişim kaydı", only when every record is a team's: core sends
  // TeamCount 0 as soon as one is not, and the count then stands alone.
  const pending = (
    <>
      {ifSet("TeamCount")}
      {v("TeamCount")} ekipte {end}
      <Strong>{v("PendingCount")} erişim kaydı</Strong>
    </>
  );
  const button = (label: string) => (
    <>
      {ifSet("ReviewUrl")}
      <Cta href={v("ReviewUrl")}>{label}</Cta>
      {end}
    </>
  );
  // What is left to decide, and what the close does with it.
  const ask = (
    <>
      {ifSet("PendingCount")}
      <Paragraph>
        Her biri için {closesAt} tarihine kadar &quot;Kalsın&quot; ya da &quot;Çıksın&quot; seç. Dönem kapanınca &quot;Çıksın&quot; dediklerin
        uygulanır, karar vermediklerin değişmez.
      </Paragraph>
      {end}
    </>
  );
  const nothingLeft = <>{elseBranch}Karar bekleyen erişim kaydın yok.</>;
  return (
    <Shell
      preview={`${summary}Dönemin sayıları ve ekiplere göre dağılımı.${elseBranch}${v("PendingCount")} erişim kaydı karar bekliyor.${end}`}
      brand="account"
      reason={null}
    >
      {summary}
      <Context tone="neutral">Erişim gözden geçirme</Context>
      <Title>Gözden Geçirme Kapandı</Title>
      <Paragraph>
        Erişim gözden geçirmesi {closesAt} tarihinde kapandı.{" "}
        {ifSet("PendingCount")}
        <Strong>{v("PendingCount")} erişim kaydı</Strong> yanıtsız kaldı ve değişmedi.
        {elseBranch}Yanıtsız kayıt kalmadı.{end}
      </Paragraph>
      {ifSet("NotAppliedCount")}
      <Paragraph>
        <Strong>{v("NotAppliedCount")} çıkarma</Strong> uygulanamadı. Panelde bak ve gerekiyorsa elle çıkar.
      </Paragraph>
      {end}
      <Rows>
        {ifSet("TeamCount")}
        <RowItem label="Ekip">{v("TeamCount")}</RowItem>
        {end}
        <RowItem label="Kaldı">{v("KeptCount")}</RowItem>
        <RowItem label="Çıkarıldı">{v("RemovedCount")}</RowItem>
        <RowItem label="Yanıtsız">{v("PendingCount")}</RowItem>
        <RowItem label="Uygulanamadı">{v("NotAppliedCount")}</RowItem>
        <RowsEnd />
      </Rows>
      <Breakdown title="Ekiplere göre">
        {v("Kept")} kaldı · {v("Removed")} çıkarıldı · {v("Pending")} yanıtsız{ifSet("NotApplied")} · {v("NotApplied")} uygulanamadı{end}
        {ifSet("PendingTwice")} · <Toned tone="wait">iki dönemdir yanıtsız</Toned>
        {end}
      </Breakdown>
      {button("Özeti Panelde Aç")}

      {escalated}
      <Context tone="wait">Erişim gözden geçirme</Context>
      <Title>Yanıtsız Erişim Kayıtları Var</Title>
      <Paragraph>
        {ifSet("PendingCount")}
        Erişim gözden geçirmesinde {pending} hâlâ yanıtsız. Bu kayıtlara sen de {closesAt} tarihine kadar karar verebilirsin.
        {nothingLeft}
        {end}
      </Paragraph>
      <Breakdown title="Yanıtsız kayıtlar">{v("Pending")} yanıtsız</Breakdown>
      {button("Gözden Geçirmeyi Aç")}

      {reminder}
      <Context tone="wait">Erişim gözden geçirme</Context>
      <Title>Kararların Bekleniyor</Title>
      <Paragraph>
        {ifSet("PendingCount")}
        Erişim gözden geçirmesinde {pending} hâlâ kararını bekliyor.
        {nothingLeft}
        {end}
      </Paragraph>
      {ask}
      {button("Gözden Geçirmeyi Aç")}

      {closing}
      <Context tone="bad">Erişim gözden geçirme</Context>
      <Title>Gözden Geçirme Kapanıyor</Title>
      <Paragraph>
        Erişim gözden geçirmesi {closesAt} tarihinde kapanıyor.{" "}
        {ifSet("PendingCount")}
        {pending} hâlâ kararını bekliyor.
        {nothingLeft}
        {end}
      </Paragraph>
      {ask}
      {button("Gözden Geçirmeyi Aç")}

      {elseBranch}
      <Context tone="wait">Erişim gözden geçirme</Context>
      <Title>Erişim Gözden Geçirmesi Açıldı</Title>
      <Paragraph>
        Erişim gözden geçirmesi açıldı.{" "}
        {ifSet("PendingCount")}
        {pending} kararını bekliyor.
        {nothingLeft}
        {end}
      </Paragraph>
      {ask}
      {button("Gözden Geçirmeyi Aç")}
      {end}
    </Shell>
  );
}
