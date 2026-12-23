import * as React from "react";
import { Context, Cta, ListHeader, RowItem, Rows, RowsEnd, Shell, Title, colors, teamTaskPreferences } from "./theme";
import { cond, elseBranch, elseIfEq, end, ifEq, ifSet, rangeOver, v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "team.leader.weekly_digest",
  name: "Ekip · Liderin Haftalık Özeti",
  subject: `${v("TeamName")}: haftalık özet`,
  system: true,
  contentSensitive: false,
  brand: "skylab",
  trigger:
    "core-backend, pazartesi 09:00'da (İstanbul), üst ekibin liderlerine, ekip başına bir tane, biten haftanın sayılarıyla; toplantısı, eksik teslimi, dikkat isteyen üyesi ve uyarısı olmayan haftada gitmez. Kişi adı gelmez, ekibin sayfasındadır. Bildirim türü kayıtlı (isteğe bağlı, kutu + e-posta, system şeridi): POST /v1/notifications ile gider, e-posta kişinin o ekipteki tercihine bakar, kutu her zaman yazılır. Her değişken her zaman gelir: sayılar JSON sayısıdır, AttendanceRate metindir ve hesaplanamayan haftada boştur, Alerts listedir ve uyarı yokken boş listedir.",
  // WeekStart, WeekEnd: haftanın pazartesisi ve pazarı, "dd.MM.yyyy".
  // MeetingCount: kapanan toplantı. AttendanceRate: tam sayı yüzde, "82"; metin
  // olmasının nedeni "0"ın da görünmesi. MissingCount: son tarihi o hafta dolan
  // ve teslim edilmeyen atama. AttentionCount: raporun "dikkat isteyen üye"
  // sayısı. Alerts: her uyarı için { Code }; kodlar gövdede, bilinmeyen kod genel
  // bir satır olur.
  variables: ["TeamName", "TeamId", "WeekStart", "WeekEnd", "MeetingCount", "AttendanceRate", "MissingCount", "AttentionCount", "Alerts"],
  requiredVariables: [
    { name: "MeetingCount", reason: "Haftanın toplantı sayısı; kaldırılırsa özet haftayı anlatmaz." },
    { name: "MissingCount", reason: "Haftanın eksik teslim sayısı; kaldırılırsa lider teslim etmeyenler olduğunu görmez." },
    { name: "TeamId", reason: "Ekip sayfasının adresinin parçası; kaldırılırsa lider ayrıntıya ulaşamaz." },
  ],
  notification: {
    category: "team.calisma",
    required: false,
    defaultChannels: ["email", "inbox"],
    lane: "system",
    inbox: {
      title: `${v("TeamName")}: haftalık özet`,
      // Özet yalnız dikkat isteyen üye ya da uyarı için de gider: neden geldiği yazar.
      summary: `${v("MeetingCount")} toplantı${cond("AttendanceRate", ` · Devam %${v("AttendanceRate")}`)} · ${v("MissingCount")} eksik teslim${cond("AttentionCount", ` · ${v("AttentionCount")} dikkat isteyen üye`)}${cond("Alerts", " · Uyarı var")}`,
      link: `https://admin.yildizskylab.com/my-teams/${v("TeamId")}`,
    },
  },
  sample: {
    TeamName: "Web Geliştirme",
    TeamId: "3f0a6c1e-52b7-4d19-8c2d-7a91e4b60f35",
    WeekStart: "04.01.2027",
    WeekEnd: "10.01.2027",
    MeetingCount: 2,
    AttendanceRate: "82",
    MissingCount: 3,
    AttentionCount: 1,
    Alerts: [{ Code: "attendance_drop" }, { Code: "no_status" }],
  },
};

export default function TeamLeaderWeeklyDigest() {
  return (
    <Shell preview={`${v("WeekStart")} – ${v("WeekEnd")}: ${v("MeetingCount")} toplantı, ${v("MissingCount")} eksik teslim`} brand="skylab" reason={null} preferencesQuery={teamTaskPreferences}>
      <Context tone="neutral">{v("TeamName")}</Context>
      <Title>Haftalık Özet</Title>

      <Rows>
        <RowItem label="Hafta">
          {v("WeekStart")} – {v("WeekEnd")}
        </RowItem>
        <RowItem label="Toplantı">{v("MeetingCount")}</RowItem>
        {ifSet("AttendanceRate")}
        <RowItem label="Devam oranı">%{v("AttendanceRate")}</RowItem>
        {end}
        <RowItem label="Eksik teslim">{v("MissingCount")}</RowItem>
        <RowItem label="Dikkat isteyen üye">{v("AttentionCount")}</RowItem>
        <RowsEnd />
      </Rows>

      {ifSet("Alerts")}
      <ListHeader title="Uyarılar" />
      <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" border={0} style={{ width: "100%", borderCollapse: "collapse" }}>
        <tbody>
          {rangeOver("Alerts")}
          <tr>
            <td className="hair" style={{ borderTop: `1px solid ${colors.hair}`, padding: "10px 0" }}>
              <p className="t-primary" style={{ margin: 0, fontSize: "13px", lineHeight: "20px", color: colors.primary }}>
                {ifEq("Code", "no_recent_meeting")}
                Uzun süredir toplantı yok
                {elseIfEq("Code", "low_attendance")}
                Devam oranı düşük
                {elseIfEq("Code", "attendance_drop")}
                Devam oranı düşüyor
                {elseIfEq("Code", "low_on_time")}
                Zamanında teslim oranı düşük
                {elseIfEq("Code", "no_leader")}
                Lider görevi boş ya da süresi dolmuş
                {elseIfEq("Code", "no_status")}
                Ekip durumu uzun süredir yazılmadı
                {elseBranch}
                Ayrıntısı ekibin sayfasında
                {end}{" "}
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

      <Cta href={`https://admin.yildizskylab.com/my-teams/${v("TeamId")}`}>Ekibi Aç</Cta>
    </Shell>
  );
}
