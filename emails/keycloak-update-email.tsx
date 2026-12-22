import * as React from "react";
import { ActionMail } from "./action-mail";
import type { TemplateMeta } from "./types";

export const meta: TemplateMeta = {
  key: "keycloak.update-email",
  name: "Keycloak · E-posta Değişikliği Doğrulama",
  subject: "Yeni e-posta adresini doğrula",
  system: true,
  contentSensitive: true,
  brand: "account",
  trigger: "Keycloak, kişi hesabının e-posta adresini değiştirdiğinde — doğrulama YENİ adrese gider.",
  variables: ["link", "linkExpirationMinutes", "firstName", "username", "realmDisplayName", "subjectKey"],
  sensitiveVariables: ["link"],
  // The link that confirms the new address; Keycloak's SkyNotify provider always passes it.
  requiredVariables: [{ name: "link", reason: "Yeni e-posta adresini onaylama bağlantısı; kaldırılırsa adres değişikliği tamamlanamaz." }],
  sample: {
    link: "https://e.yildizskylab.com/realms/skylab/login-actions/action-token?key=ornek",
    linkExpirationMinutes: "15",
    firstName: "Ayşe",
    username: "ayse.yilmaz",
    realmDisplayName: "SKY LAB",
    subjectKey: "emailUpdateConfirmationSubject",
  },
};

export default function KeycloakUpdateEmail() {
  return (
    <ActionMail
      preview="SKY LAB hesabının yeni e-posta adresini doğrula."
      heading="Yeni E-posta Adresini Doğrula"
      intro="SKY LAB hesabının yeni e-posta adresi olarak bu adresi doğrula."
      ctaLabel="Adresi Doğrula"
      context="E-posta değişikliği"
    />
  );
}
