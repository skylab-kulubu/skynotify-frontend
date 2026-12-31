/**
 * A System template's contract Required variables are declared beside its
 * Template key and written by the Template seed. SkyNotify then refuses every
 * save and publish whose body no longer references one of them — the seed's
 * own included. So the body the repo renders must reference each, counted by
 * the rule the server counts with (see variables.test.ts), or the seed would
 * be refused and the panel would show a contract the mail does not keep.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { templates } from "../../../emails";
import { renderComponent } from ".";

/** skynotify-backend's variable name rule (pkg/validator IsVariableName). */
const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

/** skynotify-backend's limit on a reason (requests.ContractVariable). */
const REASON_LIMIT = 300;

/**
 * The contract of each System template, as checked against the code of the
 * service that sends it (ticket 08's table). A variable belongs here only if
 * the sender always passes it and the mail cannot work without it: the
 * Keycloak provider sends keycloak.generic's link as "" for event mails, so it
 * has none; core's welcome has no action; core's deletion notice always passes its
 * Deadline (core-backend internal/account/deletion_notices.go); the
 * old address's notice says what happened without any variable.
 * Changing a contract is changing this list, deliberately.
 */
const CONTRACTS: Record<string, string[]> = {
  "keycloak.verify-email": ["link"],
  "keycloak.reset-password": ["link"],
  "keycloak.update-email": ["link"],
  "keycloak.idp-link": ["link"],
  "keycloak.personal-email-confirm": ["code"],
  "keycloak.login-code": ["code"],
  "keycloak.login-code-alarm": [],
  "keycloak.generic": [],
  "core.welcome": [],
  "core.certificate": ["VerifyURL"],
  "core.award-certificate": ["VerifyURL"],
  "core.certificate-revoked": ["EventName", "Serial"],
  "core.certificate-auto-finalized": ["EventId"],
  "core.event-cancelled": ["EventName"],
  "core.event-reinstated": ["EventName"],
  // core-backend internal/coorganizermail vars: EventName on every send.
  "core.event-co-organizer-added": ["EventName"],
  "core.event-co-organizer-removed": ["EventName"],
  "core.feedback-request": ["Items"],
  "core.feedback-reminder": ["Items"],
  "core.contact-consent-confirm": ["confirmUrl"],
  "core.team-page-consent-notice": ["HideAt", "SettingsURL"],
  "club.app-role": ["AppName", "RoleName"],
  "club.management-term": ["Notice"],
  "club.team-invitation": ["TeamName", "ExpiresAt", "InvitationsUrl", "DeclineUrl", "NoticeUrl"],
  "club.access-request": ["Notice", "TeamName"],
  "club.access-review": ["Notice", "PendingCount", "ClosesAt"],
  // core-backend internal/membership: every variable on every mail.
  "club.membership-recorded": ["YearLabel"],
  "club.membership-invite": ["YearLabel", "RegisterURL"],
  "club.membership-cancelled": ["YearLabel"],
  "club.membership-renewal": ["YearLabel", "UnsubscribeUrl"],
  "club.news": ["ReadMoreUrl", "UnsubscribeUrl"],
  // core-backend internal/newsnotice; a notice of one News reads without any.
  "news.review-requested": ["Items"],
  "news.approval-requested": ["Items"],
  "news.reminder": [],
  "news.decided": [],
  "news.dropped": [],
  "news.published": [],
  "news.restricted-digest": ["Items"],
  "news.sync-failing": ["Items"],
  "news.sync-drift": ["Items"],
  "news.mail-failed": ["Items"],
  // The task and its page in the panel.
  "team.task.assigned": ["TaskTitle", "TeamId", "TeamTaskId"],
  "team.task.returned": ["TaskTitle", "TeamId", "TeamTaskId"],
  "team.task.reviewed": ["TaskTitle", "TeamId", "TeamTaskId"],
  // core sends none of these yet: what each trigger says always comes.
  "team.task.due-soon": ["TaskTitle", "DueAt", "TeamId", "TeamTaskId"],
  "team.task.changed": ["TaskTitle", "DueAt", "TeamId", "TeamTaskId"],
  "team.meeting.reminder": ["MeetingTitle", "StartsAt", "TeamId", "MeetingId"],
  "team.meeting.changed": ["Change", "MeetingTitle", "StartsAt", "TeamId", "MeetingId"],
  "team.meeting.minutes-published": ["MeetingTitle", "TeamId", "MeetingId"],
  "team.poll.opened": ["PollTitle", "ClosesAt", "TeamId", "PollId"],
  "team.poll.closing": ["PollTitle", "ClosesAt", "TeamId", "PollId"],
  "team.notice.posted": ["TeamId"],
  "team.leader.weekly-digest": ["MeetingCount", "MissingCount", "TeamId"],
  "team.status.reminder": ["TeamId"],
  "competition.entry-added": ["EventName"],
  "competition.entry-removed": ["EventName"],
  // core-backend internal/recordnotice/result.go: CompetitionName on every notice.
  "competition.result-published": ["CompetitionName"],
  // skymail-backend internal/notices: ClubAddress on every notice (ticket 35).
  "skymail.club-address-added": ["ClubAddress"],
  "skymail.club-address-removed": ["ClubAddress"],
  // core-backend internal/mail/problem_report.go refuses to send without either.
  "app.problem-reported": ["AppName", "PanelUrl"],
  // What happened: the one thing every sender knows.
  "account.security-alert": ["EventTitle"],
  "account.primary-email-changed": [],
  "account.deletion-requested": ["Deadline"],
  "account.deletion-completed": [],
  "account.deletion-in-progress": [],
  // yildizplace-backend SkyNotifyManager: the only variable it sends.
  "account.place-login-link": ["loginLink"],
  "forms.status-changed": ["formTitle", "status"],
  "forms.attempt-update": ["formTitle", "formId", "kind"],
  "forms.form-copy": ["formTitle", "answers"],
  "forms.pending-reminder": ["totalPending", "forms"],
  // skymail-backend internal/mailnotify: every variable on every notice
  // (ticket 19).
  "skymail.digest": ["UnreadCount", "MailUrl"],
  "skymail.new": ["NewCount", "MailUrl"],
  "skymail.team-digest": ["OpenCount", "TeamUrl"],
  // skymail-backend internal/mailboxsize (ticket 20).
  "skymail.mailbox-size": ["Percent", "UsedGb"],
  // skynotify-backend internal/handlers/schedule_runner.go tell: all six on every mail.
  "mail.schedule-failed": ["TemplateName", "ReasonText", "SendUrl"],
};

describe("the contract Required variables declared in emails/", () => {
  it("are the contracts checked against the senders' code, one for every System template", () => {
    const declared = Object.fromEntries(
      templates
        .filter(({ meta }) => meta.system)
        .map(({ meta }) => [meta.key, (meta.requiredVariables ?? []).map(({ name }) => name)]),
    );
    assert.deepEqual(declared, CONTRACTS);
  });

  for (const { meta, Component } of templates) {
    const contract = meta.requiredVariables;

    if (meta.system) {
      // A service sends it by key, so whether it has a contract is a decision
      // someone made, not an omission — even when the answer is none.
      it(`${meta.key} states its contract`, () => {
        assert.ok(Array.isArray(contract), `${meta.key}: bir System template requiredVariables tanımlamalı (boş da olabilir)`);
      });
    }

    if (!contract || contract.length === 0) {
      continue;
    }

    it(`${meta.key} names each variable once, as the server accepts it, among those its sender provides, and says why`, () => {
      const names = contract.map(({ name }) => name);
      assert.equal(new Set(names).size, names.length, `${meta.key}: requiredVariables tekrar ediyor`);
      for (const { name, reason } of contract) {
        assert.match(name, VARIABLE_NAME, `${meta.key}: "${name}" bir değişken adı değil`);
        assert.ok(meta.variables.includes(name), `${meta.key}: "${name}" meta.variables içinde yok — gönderen onu göndermiyorsa sözleşme olamaz`);
        assert.ok(reason.trim().length > 0, `${meta.key}: "${name}" neden gerektiğini söylemiyor`);
        assert.ok(reason.length <= REASON_LIMIT, `${meta.key}: "${name}" gerekçesi ${REASON_LIMIT} karakterden uzun`);
      }
    });

    it(`${meta.key}'s body references ${contract.map(({ name }) => name).join(", ")}`, async () => {
      const rendered = await renderComponent(Component);
      assert.equal(rendered.ok, true, rendered.ok ? "" : rendered.message);
      assert.ok(rendered.ok);
      const missing = contract.filter(({ name }) => !rendered.variables.includes(name)).map(({ name }) => name);
      assert.deepEqual(missing, [], `${meta.key}: gövde sözleşme değişkenlerine başvurmuyor — seed reddedilir`);
    });
  }
});
