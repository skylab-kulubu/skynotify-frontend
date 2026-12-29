/**
 * Every template SkyNotify seeds, in one list.
 *
 * An explicit registry rather than a glob: the folder also holds shared pieces
 * (theme, action-mail) that are not templates, and an accidental export should
 * not become a live e-mail. The order here is the order they are seeded and the
 * order the catalogue reads in.
 */
import type { ComponentType } from "react";
import type { TemplateMeta } from "./types";

import FreeBasic, { meta as freeBasic } from "./free-basic";

import KeycloakVerifyEmail, { meta as keycloakVerifyEmail } from "./keycloak-verify-email";
import KeycloakResetPassword, { meta as keycloakResetPassword } from "./keycloak-reset-password";
import KeycloakUpdateEmail, { meta as keycloakUpdateEmail } from "./keycloak-update-email";
import KeycloakIdpLink, { meta as keycloakIdpLink } from "./keycloak-idp-link";
import KeycloakPersonalEmailConfirm, { meta as keycloakPersonalEmailConfirm } from "./keycloak-personal-email-confirm";
import KeycloakLoginCode, { meta as keycloakLoginCode } from "./keycloak-login-code";
import KeycloakLoginCodeAlarm, { meta as keycloakLoginCodeAlarm } from "./keycloak-login-code-alarm";
import KeycloakGeneric, { meta as keycloakGeneric } from "./keycloak-generic";

import CoreWelcome, { meta as coreWelcome } from "./core-welcome";
import CoreCertificate, { meta as coreCertificate } from "./core-certificate";
import CoreAwardCertificate, { meta as coreAwardCertificate } from "./core-award-certificate";
import CoreCertificateRevoked, { meta as coreCertificateRevoked } from "./core-certificate-revoked";
import CoreCertificateAutoFinalized, { meta as coreCertificateAutoFinalized } from "./core-certificate-auto-finalized";
import CoreEventCancelled, { meta as coreEventCancelled } from "./core-event-cancelled";
import CoreEventReinstated, { meta as coreEventReinstated } from "./core-event-reinstated";
import CoreEventCoOrganizerAdded, { meta as coreEventCoOrganizerAdded } from "./core-event-co-organizer-added";
import CoreEventCoOrganizerRemoved, { meta as coreEventCoOrganizerRemoved } from "./core-event-co-organizer-removed";
import CoreFeedbackRequest, { meta as coreFeedbackRequest } from "./core-feedback-request";
import CoreFeedbackReminder, { meta as coreFeedbackReminder } from "./core-feedback-reminder";
import CoreContactConsentConfirm, { meta as coreContactConsentConfirm } from "./core-contact-consent-confirm";
import CoreTeamPageConsentNotice, { meta as coreTeamPageConsentNotice } from "./core-team-page-consent-notice";

import AppProblemReported, { meta as appProblemReported } from "./app-problem-reported";

import AccountSecurityAlert, { meta as accountSecurityAlert } from "./account-security-alert";
import AccountPrimaryEmailChanged, { meta as accountPrimaryEmailChanged } from "./account-primary-email-changed";
import AccountDeletionRequested, { meta as accountDeletionRequested } from "./account-deletion-requested";
import AccountDeletionCompleted, { meta as accountDeletionCompleted } from "./account-deletion-completed";
import AccountDeletionInProgress, { meta as accountDeletionInProgress } from "./account-deletion-in-progress";
import AccountPlaceLoginLink, { meta as accountPlaceLoginLink } from "./account-place-login-link";

import EventTicketCreated, { meta as eventTicketCreated } from "./event-ticket-created";
import EventReminder, { meta as eventReminder } from "./event-reminder";
import EventUpdated, { meta as eventUpdated } from "./event-updated";
import EventChanged, { meta as eventChanged } from "./event-changed";
import EventTicketCancelled, { meta as eventTicketCancelled } from "./event-ticket-cancelled";
import EventWaitlistJoined, { meta as eventWaitlistJoined } from "./event-waitlist-joined";
import EventWaitlistPromoted, { meta as eventWaitlistPromoted } from "./event-waitlist-promoted";
import EventRegistrationFull, { meta as eventRegistrationFull } from "./event-registration-full";
import EventAttendanceWelcome, { meta as eventAttendanceWelcome } from "./event-attendance-welcome";
import EventAttendanceRecorded, { meta as eventAttendanceRecorded } from "./event-attendance-recorded";
import EventAttendanceDaySummary, { meta as eventAttendanceDaySummary } from "./event-attendance-day-summary";
import EventDoorStaffAdded, { meta as eventDoorStaffAdded } from "./event-door-staff-added";

import MailApprovalRequested, { meta as mailApprovalRequested } from "./mail-approval-requested";
import MailApprovalResolved, { meta as mailApprovalResolved } from "./mail-approval-resolved";
import MailScheduleFailed, { meta as mailScheduleFailed } from "./mail-schedule-failed";
import OpsSendFailed, { meta as opsSendFailed } from "./ops-send-failed";
import ClubTeamMembership, { meta as clubTeamMembership } from "./club-team-membership";
import ClubRoleMembership, { meta as clubRoleMembership } from "./club-role-membership";
import ClubGroupMembership, { meta as clubGroupMembership } from "./club-group-membership";
import ClubAppRole, { meta as clubAppRole } from "./club-app-role";
import ClubPrivilegeChange, { meta as clubPrivilegeChange } from "./club-privilege-change";
import ClubManagementTerm, { meta as clubManagementTerm } from "./club-management-term";
import ClubTeamInvitation, { meta as clubTeamInvitation } from "./club-team-invitation";
import ClubAccessRequest, { meta as clubAccessRequest } from "./club-access-request";
import ClubAccessReview, { meta as clubAccessReview } from "./club-access-review";
import ClubMembershipRecorded, { meta as clubMembershipRecorded } from "./club-membership-recorded";
import ClubMembershipInvite, { meta as clubMembershipInvite } from "./club-membership-invite";
import ClubMembershipCancelled, { meta as clubMembershipCancelled } from "./club-membership-cancelled";
import ClubMembershipRenewal, { meta as clubMembershipRenewal } from "./club-membership-renewal";
import ClubNews, { meta as clubNews } from "./club-news";

import NewsReviewRequested, { meta as newsReviewRequested } from "./news-review-requested";
import NewsApprovalRequested, { meta as newsApprovalRequested } from "./news-approval-requested";
import NewsReminder, { meta as newsReminder } from "./news-reminder";
import NewsDecided, { meta as newsDecided } from "./news-decided";
import NewsDropped, { meta as newsDropped } from "./news-dropped";
import NewsPublished, { meta as newsPublished } from "./news-published";
import NewsRestrictedDigest, { meta as newsRestrictedDigest } from "./news-restricted-digest";
import NewsSyncFailing, { meta as newsSyncFailing } from "./news-sync-failing";
import NewsSyncDrift, { meta as newsSyncDrift } from "./news-sync-drift";
import NewsMailFailed, { meta as newsMailFailed } from "./news-mail-failed";

import TeamTaskAssigned, { meta as teamTaskAssigned } from "./team-task-assigned";
import TeamTaskReturned, { meta as teamTaskReturned } from "./team-task-returned";
import TeamTaskReviewed, { meta as teamTaskReviewed } from "./team-task-reviewed";
import TeamTaskDueSoon, { meta as teamTaskDueSoon } from "./team-task-due-soon";
import TeamTaskChanged, { meta as teamTaskChanged } from "./team-task-changed";
import TeamMeetingReminder, { meta as teamMeetingReminder } from "./team-meeting-reminder";
import TeamMeetingChanged, { meta as teamMeetingChanged } from "./team-meeting-changed";
import TeamMeetingMinutesPublished, { meta as teamMeetingMinutesPublished } from "./team-meeting-minutes-published";
import TeamPollOpened, { meta as teamPollOpened } from "./team-poll-opened";
import TeamPollClosing, { meta as teamPollClosing } from "./team-poll-closing";
import TeamNoticePosted, { meta as teamNoticePosted } from "./team-notice-posted";
import TeamLeaderWeeklyDigest, { meta as teamLeaderWeeklyDigest } from "./team-leader-weekly-digest";
import TeamStatusReminder, { meta as teamStatusReminder } from "./team-status-reminder";

import CompetitionEntryAdded, { meta as competitionEntryAdded } from "./competition-entry-added";
import CompetitionEntryRemoved, { meta as competitionEntryRemoved } from "./competition-entry-removed";
import CompetitionResultPublished, { meta as competitionResultPublished } from "./competition-result-published";

import SkymailClubAddressAdded, { meta as skymailClubAddressAdded } from "./skymail-club-address-added";
import SkymailClubAddressRemoved, { meta as skymailClubAddressRemoved } from "./skymail-club-address-removed";

import FormsStatusChanged, { meta as formsStatusChanged } from "./forms-status-changed";
import FormsAttemptUpdate, { meta as formsAttemptUpdate } from "./forms-attempt-update";
import FormsFormCopy, { meta as formsFormCopy } from "./forms-form-copy";
import FormsPendingReminder, { meta as formsPendingReminder } from "./forms-pending-reminder";

import SkymailDigest, { meta as skymailDigest } from "./skymail-digest";
import SkymailNew, { meta as skymailNew } from "./skymail-new";
import SkymailTeamDigest, { meta as skymailTeamDigest } from "./skymail-team-digest";
import SkymailMailboxSize, { meta as skymailMailboxSize } from "./skymail-mailbox-size";

export interface EmailTemplate {
  meta: TemplateMeta;
  Component: ComponentType;
}

export const templates: EmailTemplate[] = [
  { meta: freeBasic, Component: FreeBasic },

  { meta: keycloakVerifyEmail, Component: KeycloakVerifyEmail },
  { meta: keycloakResetPassword, Component: KeycloakResetPassword },
  { meta: keycloakUpdateEmail, Component: KeycloakUpdateEmail },
  { meta: keycloakIdpLink, Component: KeycloakIdpLink },
  { meta: keycloakPersonalEmailConfirm, Component: KeycloakPersonalEmailConfirm },
  { meta: keycloakLoginCode, Component: KeycloakLoginCode },
  { meta: keycloakLoginCodeAlarm, Component: KeycloakLoginCodeAlarm },
  { meta: keycloakGeneric, Component: KeycloakGeneric },

  { meta: coreWelcome, Component: CoreWelcome },
  { meta: coreCertificate, Component: CoreCertificate },
  { meta: coreAwardCertificate, Component: CoreAwardCertificate },
  { meta: coreCertificateRevoked, Component: CoreCertificateRevoked },
  { meta: coreCertificateAutoFinalized, Component: CoreCertificateAutoFinalized },
  { meta: coreEventCancelled, Component: CoreEventCancelled },
  { meta: coreEventReinstated, Component: CoreEventReinstated },
  { meta: coreEventCoOrganizerAdded, Component: CoreEventCoOrganizerAdded },
  { meta: coreEventCoOrganizerRemoved, Component: CoreEventCoOrganizerRemoved },
  { meta: coreFeedbackRequest, Component: CoreFeedbackRequest },
  { meta: coreFeedbackReminder, Component: CoreFeedbackReminder },
  { meta: coreContactConsentConfirm, Component: CoreContactConsentConfirm },
  { meta: coreTeamPageConsentNotice, Component: CoreTeamPageConsentNotice },

  { meta: appProblemReported, Component: AppProblemReported },

  { meta: accountSecurityAlert, Component: AccountSecurityAlert },
  { meta: accountPrimaryEmailChanged, Component: AccountPrimaryEmailChanged },
  { meta: accountDeletionRequested, Component: AccountDeletionRequested },
  { meta: accountDeletionCompleted, Component: AccountDeletionCompleted },
  { meta: accountDeletionInProgress, Component: AccountDeletionInProgress },
  { meta: accountPlaceLoginLink, Component: AccountPlaceLoginLink },

  { meta: eventTicketCreated, Component: EventTicketCreated },
  { meta: eventReminder, Component: EventReminder },
  { meta: eventUpdated, Component: EventUpdated },
  { meta: eventChanged, Component: EventChanged },
  { meta: eventTicketCancelled, Component: EventTicketCancelled },
  { meta: eventWaitlistJoined, Component: EventWaitlistJoined },
  { meta: eventWaitlistPromoted, Component: EventWaitlistPromoted },
  { meta: eventRegistrationFull, Component: EventRegistrationFull },
  { meta: eventAttendanceWelcome, Component: EventAttendanceWelcome },
  { meta: eventAttendanceRecorded, Component: EventAttendanceRecorded },
  { meta: eventAttendanceDaySummary, Component: EventAttendanceDaySummary },
  { meta: eventDoorStaffAdded, Component: EventDoorStaffAdded },

  { meta: mailApprovalRequested, Component: MailApprovalRequested },
  { meta: mailApprovalResolved, Component: MailApprovalResolved },
  { meta: mailScheduleFailed, Component: MailScheduleFailed },
  { meta: opsSendFailed, Component: OpsSendFailed },
  { meta: clubTeamMembership, Component: ClubTeamMembership },
  { meta: clubRoleMembership, Component: ClubRoleMembership },
  { meta: clubGroupMembership, Component: ClubGroupMembership },
  { meta: clubAppRole, Component: ClubAppRole },
  { meta: clubPrivilegeChange, Component: ClubPrivilegeChange },
  { meta: clubManagementTerm, Component: ClubManagementTerm },
  { meta: clubTeamInvitation, Component: ClubTeamInvitation },
  { meta: clubAccessRequest, Component: ClubAccessRequest },
  { meta: clubAccessReview, Component: ClubAccessReview },
  { meta: clubMembershipRecorded, Component: ClubMembershipRecorded },
  { meta: clubMembershipInvite, Component: ClubMembershipInvite },
  { meta: clubMembershipCancelled, Component: ClubMembershipCancelled },
  { meta: clubMembershipRenewal, Component: ClubMembershipRenewal },
  { meta: clubNews, Component: ClubNews },

  { meta: newsReviewRequested, Component: NewsReviewRequested },
  { meta: newsApprovalRequested, Component: NewsApprovalRequested },
  { meta: newsReminder, Component: NewsReminder },
  { meta: newsDecided, Component: NewsDecided },
  { meta: newsDropped, Component: NewsDropped },
  { meta: newsPublished, Component: NewsPublished },
  { meta: newsRestrictedDigest, Component: NewsRestrictedDigest },
  { meta: newsSyncFailing, Component: NewsSyncFailing },
  { meta: newsSyncDrift, Component: NewsSyncDrift },
  { meta: newsMailFailed, Component: NewsMailFailed },

  { meta: teamTaskAssigned, Component: TeamTaskAssigned },
  { meta: teamTaskReturned, Component: TeamTaskReturned },
  { meta: teamTaskReviewed, Component: TeamTaskReviewed },
  { meta: teamTaskDueSoon, Component: TeamTaskDueSoon },
  { meta: teamTaskChanged, Component: TeamTaskChanged },
  { meta: teamMeetingReminder, Component: TeamMeetingReminder },
  { meta: teamMeetingChanged, Component: TeamMeetingChanged },
  { meta: teamMeetingMinutesPublished, Component: TeamMeetingMinutesPublished },
  { meta: teamPollOpened, Component: TeamPollOpened },
  { meta: teamPollClosing, Component: TeamPollClosing },
  { meta: teamNoticePosted, Component: TeamNoticePosted },
  { meta: teamLeaderWeeklyDigest, Component: TeamLeaderWeeklyDigest },
  { meta: teamStatusReminder, Component: TeamStatusReminder },

  { meta: competitionEntryAdded, Component: CompetitionEntryAdded },
  { meta: competitionEntryRemoved, Component: CompetitionEntryRemoved },
  { meta: competitionResultPublished, Component: CompetitionResultPublished },

  { meta: skymailClubAddressAdded, Component: SkymailClubAddressAdded },
  { meta: skymailClubAddressRemoved, Component: SkymailClubAddressRemoved },

  { meta: formsStatusChanged, Component: FormsStatusChanged },
  { meta: formsAttemptUpdate, Component: FormsAttemptUpdate },
  { meta: formsFormCopy, Component: FormsFormCopy },
  { meta: formsPendingReminder, Component: FormsPendingReminder },

  { meta: skymailDigest, Component: SkymailDigest },
  { meta: skymailNew, Component: SkymailNew },
  { meta: skymailTeamDigest, Component: SkymailTeamDigest },
  { meta: skymailMailboxSize, Component: SkymailMailboxSize },
];

export function findTemplate(key: string): EmailTemplate | undefined {
  return templates.find((template) => template.meta.key === key);
}
