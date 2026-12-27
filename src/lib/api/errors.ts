/**
 * What an operator reads when a request to the SkyNotify API fails.
 *
 * The API answers an error with `{ code, message, params? }` (skynotify-backend
 * `internal/apperrors`). The `message` is English and written for developers,
 * so the panel shows a Turkish sentence chosen by `code`, falling back to one
 * chosen by the HTTP status for codes it does not know yet. The server's own
 * message stays on the error for logs and support.
 *
 * The codes below are those a screen can meet of the ones skynotify-backend
 * `origin/main` raises (2026-12-22); the rest are for services and the app
 * alone. A code without a sentence here falls back to its status.
 */

const TEXT = {
  sessionEnded: "Oturumun sona erdi. Devam etmek için yeniden giriş yap.",
  forbidden: "Bu işlem için yetkin yok.",
  notFound: "Aradığın kayıt bulunamadı. Silinmiş ya da arşivlenmiş olabilir.",
  invalid: "Gönderilen bilgiler geçersiz. Alanları kontrol edip tekrar dene.",
  conflict: "Bu kayıt mevcut bir kayıtla çakışıyor.",
  tooMany: "Kısa sürede çok fazla istek gönderildi. Biraz bekleyip tekrar dene.",
  tooLarge: "Gönderilen içerik çok büyük. İçeriği kısaltıp tekrar dene.",
  headersTooLarge: "İstek çok uzun. Arama yaptıysan kısalt; sürerse çıkış yapıp yeniden giriş yap.",
  unavailable: "Notify şu anda yanıt vermiyor. Biraz sonra tekrar dene.",
  serverError: "Sunucuda beklenmeyen bir hata oluştu. Tekrar dene; sürerse yöneticine haber ver.",
  unreachable: "Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.",
} as const;

// A Map, not an object literal: a code is untrusted input, and "constructor"
// or "toString" must not find what every object inherits.
const BY_CODE: ReadonlyMap<string, string> = new Map([
  // Raised by the client itself: no session, or one that could not be refreshed.
  ["session.ended", TEXT.sessionEnded],
  // Raised by the client itself: a success that carried something other than JSON.
  ["response.not_json", "Sunucudan beklenmeyen bir yanıt geldi. Sayfayı yenileyip tekrar dene."],
  // Raised by the client itself: a file whose connection broke before its end.
  ["download.interrupted", "İndirme yarıda kesildi, dosya kaydedilmedi. Tekrar dene."],

  ["csv.download_limit", "Şu an başka bir indirme sürüyor. Biraz sonra tekrar dene."],
  ["server.unauthorized", TEXT.sessionEnded],
  ["server.forbidden", TEXT.forbidden],
  ["server.not_found", TEXT.notFound],
  ["server.method_not_allowed", "Bu işlem desteklenmiyor."],
  ["server.too_many_requests", TEXT.tooMany],
  ["server.service_unavailable", TEXT.unavailable],
  ["server.internal_server_error", TEXT.serverError],
  // server.unknown_error is left out: an older backend raises it for a 400, a
  // 413 and a 431 as well as a 500, so its status says more than the code.
  ["request.id_invalid", "Bağlantı geçersiz. Listeden yeniden aç."],
  ["request.malformed", "Sunucu isteği okuyamadı. Tekrar dene; sürerse sayfayı yenile."],
  ["request.too_large", TEXT.tooLarge],
  ["request.headers_too_large", TEXT.headersTooLarge],
  ["server.conflict", TEXT.conflict],
  ["validation.error", TEXT.invalid],
  [
    "template.system_protected",
    "Sistem şablonu arşivlenemez: bir servis onu şablon kimliğiyle gönderiyor.",
  ],
  ["template.system_key_immutable", "Sistem şablonunun kimliği değiştirilemez."],
  [
    "template.invalid_key",
    "Şablon kimliği geçersiz: 3–64 karakter olmalı; küçük harf, rakam, nokta ve tire içerebilir, harf ya da rakamla başlayıp bitmeli.",
  ],
  ["template.key_taken", "Bu şablon kimliği kullanılıyor; arşivlenmiş bir şablonda da olabilir. Başka bir kimlik yaz."],
  [
    "template.content_sensitive_locked",
    "Bu şablonun postasında kod ya da tek kullanımlık bağlantı var; kayıt kapatılamaz.",
  ],
  ["mail.audience_unavailable", "Liste arşivlenmiş ya da kulüp grubu artık yok; gönderilemez."],
  ["mail.tracking_expired", "Kişi bazında takip kaydı 90 gün sonra silindi."],
  ["mail.template_target_missing", "Gönderim için bir şablon seçmelisin."],
  ["form_source.expired", "Forms alıcı kaynağının süresi doldu. Formun yanıtlarından yeniden hazırla."],
  ["form_source.changed", "Forms alıcı kaynağı artık kullanılamıyor. Formun yanıtlarından yeni bir istek hazırla."],
  ["form_source.consumed", "Bu Forms alıcı kaynağı başka bir gönderim veya onay isteğinde kullanıldı. Yeni bir istek için Forms'tan yeniden hazırla."],
  ["form_source.busy", "Bu Forms kaynağı şu anda kullanılıyor. Biraz sonra aynı içerikle tekrar dene."],
  // Drafts and publishing (ticket 07) and Required variables (ticket 08); the
  // editor spells out the details of the last two from their params.
  [
    "template.stale_base",
    "Bu taslağı başlattıktan sonra başka bir sürüm yayımlandı. İki sürümü karşılaştırıp seç.",
  ],
  ["template.not_a_draft", "Bu sürüm taslak değil, yayımlanmış. Yeniden yayımlamak için geri getirip taslak olarak yayımla."],
  ["template.draft_discarded", "Bu taslak atılmış; yayımlanamaz. Geçmişten geri getirip yeni bir taslak olarak kullanabilirsin."],
  ["template.invalid_base", "Taslağın başladığı sürüm geçerli değil. Sayfayı yenileyip tekrar dene."],
  ["template.main_source_missing", "Gönderilen kaynak olarak seçilen biçimde kaynak yok."],
  ["template.unparseable", "Konu ya da gövde okunamıyor: şablonun söz dizimi bozuk."],
  [
    "template.required_variables_missing",
    "Gövde, bu şablonun zorunlu değişkenlerinden bazılarına artık başvurmuyor.",
  ],
  // Marking and releasing a Required variable (ticket 13).
  ["template.required_variable_in_contract", "Bu değişken gönderen servisin sözleşmesinde; panelden çıkarılamaz."],
  // A Notification type's channels and inbox text (skynotify-backend #249); the
  // type's page says which field from the params (src/lib/notification-type-edit.ts).
  ["notification_type.revision_conflict", "Başka biri bu türü değiştirdi. Yeniden yükleyip tekrar dene."],
  ["notification_type.required_email_locked", "Zorunlu türde e-posta kapatılamaz."],
  ["notification_type.email_template_missing", "Bu türün kullanımda bir posta şablonu yok; e-posta açılamaz."],
  ["notification_type.push_requires_inbox", "Anlık bildirim için uygulama içi kutu da açık olmalı."],
  ["notification_type.inbox_variant_required", "Uygulama içi kutu açıkken kutu metni gerekir."],
  ["notification_type.inbox_variant_invalid", "Kutu metni kaydedilemez."],
  ["notification_type.unknown_variable", "Kutu metni bu türde olmayan bir değişken kullanıyor."],
  // Mail onayı (ticket 19); the approval screens say more from the params
  // and the action (src/lib/mail-approvals/refusals.ts).
  ["mail_approval.template_unavailable", "Şablon arşivlenmiş ya da yayımlanmış bir sürümü yok; gönderilemez."],
  ["mail_approval.audience_unavailable", "Liste arşivlenmiş ya da kulüp grubu artık yok; gönderilemez."],
  ["mail_approval.audience_empty", "Listede ya da grupta posta gönderilebilecek kimse yok (hesap kapalı, e-posta yok ya da doğrulanmamış)."],
  ["mail_approval.required_variables_missing", "Şablonun zorunlu alanlarından biri boş."],
  ["mail_approval.unrenderable", "Şablon bu değerlerle oluşturulamıyor."],
  ["mail_approval.busy", "Şu anda başka biri bu istek üzerinde işlem yapıyor. Yeniden yükleyip tekrar dene."],
  ["mail_approval.changed", "İstek bu işlem hazırlanırken değişti. Yeniden yükleyip tekrar dene."],
  ["mail_approval.expired", "İstek 7 gün içinde karara bağlanmadığı için süresi doldu; artık gönderilmez."],
  ["mail_approval.state_conflict", "Bu istek artık bu işlemin yapılabileceği durumda değil."],
  [
    "mail_approval.template_republished",
    "Bu istek sunulduktan sonra şablonun yeni bir sürümü yayımlandı; sunulan posta gönderilemez.",
  ],
  ["mail_approval.schedule_passed", "İstenen gidiş zamanı geçti."],
  ["mail_approval.not_submitter", "Bu işlemi yalnız isteği sunan yapabilir."],
  ["mail_approval.no_edit", "Düzenleme sunulan değerlerle aynı."],
  // A send's purpose and category (skynotify-backend #99).
  ["mail_task.purpose_not_allowed", "Listeye ve kulüp grubuna yalnız duyuru gönderilir."],
  ["mail_task.transactional_statement_required", "Başvuruyla ilgili bilgi için beyanı işaretle."],
  ["mail_task.commercial_content_not_allowed", "Tanıtım beyanı işaretlenmeden gönderilmez."],
  ["mail_task.category_not_allowed", "Başvuruyla ilgili bilgide kategori seçilmez."],
  ["mail_task.category_required", "Duyuru için kategori seç."],
  ["mail_task.category_invalid", "Kategori geçersiz. Kulüp genelini ya da bir ekip seç."],
  ["mail_task.purpose_required", "Gönderim amacını seç."],
  ["mail_task.purpose_invalid", "Gönderim amacı geçersiz."],
  ["mail_task.category_unknown", "Bu grup bir ekip değil; kulüp genelini ya da bir ekip seç."],
  ["mail_task.preference_unavailable", "İletişim tercihleri şu an okunamıyor. Birkaç dakika sonra yeniden dene."],
  ["mail_task.commercial_statement_required", "Duyuru için tanıtım beyanını işaretle."],
  // Ekip postası (skynotify-backend #128).
  ["team_mail.off", "Ekip postası şu an kapalı."],
  ["team_mail.not_leader", "Seçtiğin ekiplerden bazılarının artık lideri görünmüyorsun."],
  ["team_mail.free_announcement_only", "Ekibine yalnız serbest duyuru gönderebilirsin."],
  ["team_mail.purpose_fixed", "Ekip postası her zaman ekip duyurusudur; amaç ve kategori değiştirilemez."],
  ["team_mail.leadership_unavailable", "Ekip liderliğin şu an doğrulanamadı. Birkaç saniye sonra yeniden dene."],
  ["mail_approval.team_leadership_lost", "Sunan artık seçilen ekiplerin hiçbirinin lideri değil: istek gönderilmeden reddedildi."],
  ["mail_approval.team_mail_off", "Ekip postası şu an kapalı: istek olduğu gibi bekliyor."],
  // The suppression list's unsubscribes (abonelik-cikisi 02/04, skynotify-backend #98).
  ["suppression.reason_required", "Gerekçe tek satır ve 10–500 karakter olmalı."],
  ["suppression.reason_has_address", "Gerekçeye adres yazma."],
  ["suppression.use_delete", "Bu kayıt kalıcı ret; geri alınmaz, kaldırılır."],
  ["suppression.use_reactivate", "Bu kayıt abonelikten çıkış; kaldırılmaz, geri alınır."],
  ["suppression.query_too_long", "Arama çok uzun. Adresin daha kısa bir bölümünü yaz."],
  ["suppression.reason_invalid", "Bu süzgeç tanınmadı. Sayfayı yenileyip tekrar dene."],
  ["suppression.id_invalid", "Bu kayıt tanınmadı. Sayfayı yenileyip tekrar dene."],
  ["suppression.days_invalid", "Gün sayısı 1–90 arasında olmalı. Sayfayı yenileyip tekrar dene."],
  // Haberden gönderim (duyuru-haber 06, 07, 08).
  ["news_send.not_enabled", "Haberden gönderim şu an kapalı."],
  ["news_send.not_found", "Bu adreste yayımlanmış bir haber yok: adres (slug) yanlış ya da kayıt arşivlenmiş."],
  ["news_send.private_record", "Bu kayıt herkese açık değil; şimdilik yalnız herkese açık haber gönderilir."],
  ["news_send.template_missing", "Haber şablonu (club.news) Notify'da yok ya da yayımlanmamış."],
  ["news_send.cms_unavailable", "İçerik sistemine ulaşılamadı. Biraz sonra tekrar dene."],
  ["news_send.audience_unavailable", "Alıcılar okunamadı; hiçbir şey gönderime alınmadı. Biraz sonra tekrar dene."],
  ["news_send.teams_invalid", "Ekip yalnız ekiplere gönderimde seçilir; orada en az bir ekip seç."],
  ["news_send.year_not_set", "Şu an açık bir üyelik yılı yok; yılın üyelerine gönderilemez."],
  ["news_send.year_changed", "Üyelik yılı değişti; eski yılın üyelerine gönderilmez."],
  ["news_send.year_invalid", "Üyelik yılı tanınmadı; hiçbir şey gönderime alınmadı."],
  ["news_send.team_unknown", "Seçilen gruplardan biri bir ekip değil."],
  ["news_send.already_sent", "Bu haber bu kitleye zaten gönderildi."],
  ["news_send.cancel_finishing", "Bu kitleye iptal edilen gönderimin son postaları hâlâ gidiyor. Birkaç dakika sonra yeniden dene; yalnız almamış olanlara gider."],
  ["news_send.no_recipients", "Bu kitlede gönderilecek kimse yok."],
  ["news_send.commercial_statement_required", "Beyan kutusunu işaretle."],
  ["news_send.slug_too_long", "Haber adresi (slug) çok uzun."],
  ["news_send.no_test_address", "Deneme postası yalnız kendi doğrulanmış adresine gider; hesabında böyle bir adres yok."],
  // Eksik kalanlara gönder; news-source.ts says no_recipients and team_unknown in its own words.
  ["news_send.still_sending", "Gönderim daha bitmedi. Bitince yeniden dene."],
  ["news_send.resend_open", "Bu kitleye bir ek gönderim sürüyor."],
  ["news_send.not_a_news_send", "Bu gönderim bir haberden yapılmamış."],
  ["news_send.content_cleared", "Gönderimin içeriği silindi; yeniden gönderilemez."],
  ["news_send.test_rate_limited", "Deneme postası dakikada en çok 3 kez gönderilir. Bir dakika bekle."],
  // A send's controls (duyuru-haber 05 G4).
  ["mail_task.not_bulk", "Tekil posta hemen gider; duraklatılamaz ya da iptal edilemez."],
  ["mail_task.cancelled", "Gönderim iptal edildi; duraklatılamaz ya da sürdürülemez."],
  ["mail_task.finished", "Gönderimin bütün alıcıları bitti; duraklatacak ya da iptal edecek bir şey kalmadı."],
  ["mail_task.not_started", "Gönderim daha başlamadı; duraklatılamaz ya da sürdürülemez."],
  // A draft of a send (skynotify-backend docs/gonderim-taslagi.md); one changed or sent in another tab is send-form/draft-saver.ts's.
  ["mail_task_draft.too_many", "En çok 50 taslak saklanır. Birini sil."],
  ["mail_task_draft.too_large", "Taslak çok büyük."],
  ["mail_task_draft.changed", "Bu taslak başka bir sekmede değişti."],
  ["mail_task_draft.sent", "Bu taslak gönderilmiş."],
  ["mail_task_draft.incomplete", "Şablon ya da kitle seçilmemiş."],
  ["mail_task_draft.template_unavailable", "Şablon arşivlenmiş ya da artık yok."],
  ["mail_task_draft.audience_unavailable", "Liste arşivlenmiş ya da listede, grupta kimse yok."],
  // The in-app inbox among a send's channels; mail-approvals/refusals.ts says which part of the text was refused.
  ["send.inbox_not_enabled", "Uygulama içi kutuya gönderim şu an kapalı."],
  ["send.inbox_needs_accounts", "Uygulama içi kutuya yalnız kulüp grubu, ekip ve form gönderimleri yazılır."],
  ["send.inbox_not_supported", "Bu gönderim uygulama içi kutuya yazılamaz."],
  ["send.inbox_promotional", "Tanıtım içeren gönderim uygulama içi kutuya yazılmaz."],
  ["send.inbox_invalid", "Kutu metni kabul edilmedi."],
  ["send.inbox_unused", "Kutu metni yalnız uygulama içi kutu seçiliyken gönderilir."],
  ["send.inbox_accounts_unavailable", "Yanıtlayanların hesapları şu an okunamadı. Hiçbir şey gönderilmedi; biraz sonra tekrar dene."],
  ["send.inbox_no_recipients", "Uygulama içi kutuya yazılabilecek kimse yok."],
  ["send.channels_invalid", "Gönderim kanalı geçersiz."],
  ["news_send.already_scheduled", "Bu haber bu kitleye zaten zamanlanmış."],
  ["news_send.kind_changed", "Kaydın türü değişmiş; gönderimi iptal edip yeniden zamanla."],
  ["schedule.field_not_allowed", "Bu gönderimin içeriği buradan değiştirilemez."],
  // A scheduled send; send-schedule.ts adds the time or the reason the API names.
  ["schedule.too_soon", "Seçilen saat çok yakın; en az 10 dakika sonrası seçilebilir."],
  ["schedule.too_far", "Seçilen gün çok uzak; en geç 30 gün sonrası seçilebilir."],
  ["schedule.not_allowed", "Zamanlama yetkin yok."],
  ["schedule.not_supported", "Bu gönderim zamanlanamaz."],
  ["schedule.wrong_endpoint", "Zamanlama şu an kullanılamıyor."],
  ["schedule.content_invalid", "Posta bu içerikle oluşturulamıyor."],
  ["schedule.variables_missing", "Eksik alan var."],
  ["schedule.changed", "Bu gönderimi başkası değiştirdi."],
  ["schedule.approved", "Bu gönderim onaylandı; yalnız saati değişir. Metni değiştirmek için iptal edip yeniden kur."],
  ["schedule.not_scheduled", "Gönderim artık zamanlanmış değil."],
  ["schedule.firing_soon", "Gidişine 2 dakikadan az kaldı; artık değiştirilemez."],
  ["schedule.firing", "Şu an gönderiliyor. Biraz sonra yeniden dene."],
  // A test mail; send-form/test-mail.ts adds why it does not render.
  ["mail_test.content_invalid", "Posta bu içerikle oluşturulamıyor."],
  ["mail_test.rate_limited", "Saatte en çok 20 test postası gönderilir. Daha sonra yeniden dene."],
  // Retrying a send's failures (motor 05); send-retry.ts says not_bulk and cancelled in its own words.
  ["mail_task.retry_window_passed", "Gönderimin üzerinden 7 günden çok geçti; yeniden denenemez."],
  ["mail_task.nothing_to_retry", "Yeniden denenecek alıcı kalmadı."],
  ["mail_task.content_cleared", "Gönderimin içeriği silindi; yeniden denenemez."],
  ["mail_task.retry_uncertain_forbidden", "Gitmiş olabilecek postaları yalnız onaycı yeniden dener."],
  [
    "template.invalid_variable_name",
    "Değişken adı geçersiz: harf ya da alt çizgiyle başlamalı; yalnız İngilizce harf, rakam ve alt çizgi içerebilir, en çok 64 karakter.",
  ],
]);

function byStatus(status: number): string {
  if (status === 0) return TEXT.unreachable;
  if (status === 400 || status === 422) return TEXT.invalid;
  if (status === 401) return TEXT.sessionEnded;
  if (status === 403) return TEXT.forbidden;
  if (status === 404) return TEXT.notFound;
  if (status === 409) return TEXT.conflict;
  if (status === 413) return TEXT.tooLarge;
  if (status === 431) return TEXT.headersTooLarge;
  if (status === 429) return TEXT.tooMany;
  if (status === 502 || status === 503 || status === 504) return TEXT.unavailable;
  if (status >= 500) return TEXT.serverError;
  return `İstek tamamlanamadı (HTTP ${status}).`;
}

export class ApiError extends Error {
  override readonly name = "ApiError";

  constructor(
    /** HTTP status, or 0 when no answer arrived. */
    readonly status: number,
    /** The API's error code, or `http.<status>` / `network` when it sent none. */
    readonly code: string,
    /** The API's own (English) message, kept for logs and support. */
    readonly serverMessage?: string,
    readonly params?: Readonly<Record<string, unknown>>,
  ) {
    super(BY_CODE.get(code) ?? byStatus(status));
  }
}

type ErrorBody = { code?: unknown; message?: unknown; params?: unknown };

function readErrorBody(text: string): ErrorBody {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === "object" ? (parsed as ErrorBody) : {};
  } catch {
    return {};
  }
}

/** Builds the error for a non-2xx answer from its status and raw body text. */
export function apiErrorFromResponse(status: number, text: string): ApiError {
  const body = readErrorBody(text);
  const code = typeof body.code === "string" && body.code !== "" ? body.code : `http.${status}`;
  const serverMessage = typeof body.message === "string" ? body.message : undefined;
  const params =
    body.params !== null && typeof body.params === "object"
      ? (body.params as Record<string, unknown>)
      : undefined;
  return new ApiError(status, code, serverMessage, params);
}

export function networkError(cause: unknown): ApiError {
  const error = new ApiError(0, "network");
  (error as { cause?: unknown }).cause = cause;
  return error;
}

/**
 * Whatever a failed request threw, as the ApiError the panel shows. Anything
 * that is not one — a TypeError from fetch, a bug in the page — reads like a
 * request that never reached the server.
 */
export function asApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : networkError(error);
}

/** The id in the page's address is not one: trying again cannot help, the way on is the list. */
export function isBrokenLink(error: ApiError): boolean {
  return error.code === "request.id_invalid";
}

/** The Turkish sentence for a failed action, whatever it threw. */
export function apiErrorMessage(error: unknown): string {
  return asApiError(error).message;
}
