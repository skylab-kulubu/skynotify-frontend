import * as React from "react";
import { Context, Cta, LinkFallback, Paragraph, Shell, Small, Title } from "./theme";
import { v } from "./go";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "account.place-login-link",
  name: "YıldızPlace · Giriş Bağlantısı",
  subject: "YıldızPlace Giriş Bağlantısı",
  system: true,
  contentSensitive: true,
  // Not "account": Place's mail login needs no e-skylab account.
  brand: "skylab",
  trigger:
    "yildizplace-backend, okul adresiyle giriş istendiğinde (PLACE_MAIL_SENDER=skynotify iken). Bağlantının geçerlilik süresi metinde yazılıdır; Place'te PLACE_LOGIN_LINK_TTL değişirse metin de değişmeli.",
  variables: ["loginLink"],
  sensitiveVariables: ["loginLink"],
  requiredVariables: [{ name: "loginLink", reason: "YıldızPlace giriş bağlantısı; kaldırılırsa kişi giriş yapamaz ve mail işe yaramaz." }],
  sample: {
    loginLink: "https://place.yildizskylab.com/play?token=ornek",
  },
};

export default function AccountPlaceLoginLink() {
  const link = v("loginLink");

  return (
    <Shell preview="YıldızPlace'e girmek için bağlantın." brand="skylab" reason={null}>
      <Context>YıldızPlace</Context>
      <Title>Giriş Bağlantın</Title>

      <Paragraph>YıldızPlace&apos;e katılmak için aşağıdaki bağlantıyı kullan.</Paragraph>

      <Cta href={link}>YıldızPlace&apos;e Gir</Cta>

      <Small>Bu bağlantı 1 saat geçerli. Sana özel, kimseyle paylaşma.</Small>

      <LinkFallback href={link} />
    </Shell>
  );
}
