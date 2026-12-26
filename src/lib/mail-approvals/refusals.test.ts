/**
 * What an approval action that failed says (ticket 20), for every refusal
 * the API names (ticket 19): in plain Turkish, with what to do next, and
 * whether the request is read again — a refusal that means it changed under
 * the viewer (busy, changed, expired, another state, a template published
 * again) is followed by the request as it is now.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "../api/errors";
import { approvalRefusal, refusalNow, submissionRefusal, withRefusedRows } from "./refusals";

const refusal = (status: number, code: string, params?: Record<string, unknown>) => new ApiError(status, code, "english", params);

describe("a refused approval action", () => {
  it("explains a template published again since the request, to the approver and to the submitter", () => {
    assert.deepEqual(approvalRefusal(refusal(409, "mail_approval.template_republished"), "approve"), {
      text: "Bu istek sunulduktan sonra şablonun yeni sürümü yayımlandı; olduğu gibi gönderilemez. Reddet; isteyen yeni sürümle yeniden sunabilir.",
      reload: true,
    });
    assert.deepEqual(approvalRefusal(refusal(409, "mail_approval.template_republished"), "accept"), {
      text: "Bu istek sunulduktan sonra şablonun yeni sürümü yayımlandı; olduğu gibi gönderilemez. Kabul etme ve yeni sürümle yeniden sun.",
      reload: true,
    });
  });

  it("reads the request again when someone else is acting on it, or it changed", () => {
    assert.deepEqual(approvalRefusal(refusal(409, "mail_approval.busy"), "reject"), {
      text: "Şu anda başka biri bu istek üzerinde işlem yapıyor. İstek yeniden yüklendi; son hâline bakıp tekrar dene.",
      reload: true,
    });
    assert.deepEqual(approvalRefusal(refusal(409, "mail_approval.changed"), "approve"), {
      text: "İstek bu işlem hazırlanırken değişti. İstek yeniden yüklendi; son hâline bakıp tekrar dene.",
      reload: true,
    });
    assert.deepEqual(approvalRefusal(refusal(409, "mail_approval.changed", { revision: 3 }), "approve"), {
      text: "İstek sen açtıktan sonra değişti; kararın uygulanmadı. Şimdi son hâlini görüyorsun, ona bakıp karar ver.",
      reload: true,
    });
  });

  it("says an expired request is final, and what state a request moved to", () => {
    assert.deepEqual(approvalRefusal(refusal(409, "mail_approval.expired", { deadline_at: "2026-09-30T09:00:00Z" }), "approve"), {
      text: "İstek 7 gün içinde karara bağlanmadığı için süresi doldu; artık gönderilmez.",
      reload: true,
    });
    assert.deepEqual(approvalRefusal(refusal(409, "mail_approval.state_conflict", { state: "approved", allowed: ["pending"] }), "reject"), {
      text: "Bu istek artık “Onaylandı” durumunda; bu işlem yapılamaz.",
      reload: true,
    });
  });

  it("names the missing role, or who alone may do it", () => {
    assert.equal(approvalRefusal(refusal(403, "server.forbidden"), "approve").text, "Bu işlem için onaycı yetkin yok.");
    assert.equal(approvalRefusal(refusal(403, "mail_approval.not_submitter"), "accept").text, "Bu işlemi yalnız isteyen yapabilir.");
    assert.equal(approvalRefusal(refusal(404, "server.not_found"), "approve").text, "İstek bulunamadı: yok ya da görme yetkin yok.");
  });

  it("says what is wrong with an edit or a submission", () => {
    assert.equal(
      approvalRefusal(refusal(422, "mail_approval.no_edit"), "return").text,
      "Düzenleme sunulan değerlerle aynı; geri göndermek için en az bir alanı değiştir.",
    );
    assert.equal(
      approvalRefusal(
        refusal(422, "mail_approval.required_variables_missing", {
          missing: [
            { name: "EventName", source: "operator", reason: null },
            { name: "ResetUrl", source: "contract", reason: "sıfırlama bağlantısı" },
          ],
        }),
        "approveEdited",
      ).text,
      "Zorunlu alan boş bırakılamaz: EventName, ResetUrl (sıfırlama bağlantısı).",
    );
    assert.equal(
      approvalRefusal(refusal(422, "mail_approval.unrenderable", { error: "template: x:1: unexpected EOF" }), "submit").text,
      "Şablon bu değerlerle oluşturulamıyor: template: x:1: unexpected EOF",
    );
    assert.equal(
      approvalRefusal(refusal(422, "mail_approval.template_unavailable"), "submit").text,
      "Şablon arşivlenmiş ya da yayımlanmış sürümü yok; gönderilemez.",
    );
    assert.equal(
      approvalRefusal(refusal(409, "mail_approval.audience_unavailable"), "approve").text,
      "Liste arşivlenmiş ya da kulüp grubu artık yok; gönderilemez.",
    );
    assert.equal(approvalRefusal(refusal(409, "mail_approval.audience_empty"), "accept").text, "Listede ya da grupta posta gönderilebilecek kimse yok (hesap kapalı, e-posta yok ya da doğrulanmamış).");
    assert.equal(approvalRefusal(refusal(400, "validation.error"), "reject").text, "Ret gerekçesi boş olamaz.");
    assert.match(
      approvalRefusal(refusal(400, "validation.error", { errors: [{ field: "body", code: "invalid" }] }), "reject").text,
      /^Gönderilen bilgiler geçersiz\./,
    );
  });

  // Approving without an edit is idempotent on the server: approving again
  // sends nothing a second time.
  it("says a send may have opened when no answer came, and reads the request again", () => {
    assert.deepEqual(approvalRefusal(new ApiError(0, "network"), "approve"), {
      text: "Sunucudan yanıt gelmedi. Onay alınmış ve gönderim açılmış olabilir; istek yeniden yüklendi, durumuna bak. Yeniden onaylamak ikinci bir gönderim açmaz.",
      reload: true,
    });
    assert.deepEqual(approvalRefusal(refusal(500, "server.internal_server_error"), "reject"), {
      text: "Sunucu bir hatayla yanıt verdi (HTTP 500). İşlem yapılmış olabilir; istek yeniden yüklendi, durumuna bak.",
      reload: true,
    });
    assert.deepEqual(approvalRefusal(refusal(502, "server.service_unavailable"), "submit"), {
      text: "Sunucu bir hatayla yanıt verdi (HTTP 502). İstek sunulmuş olabilir. Bu sayfadan yeniden sunarsan önce ona bakılır. Sayfadan ayrılırsan yeniden sunmadan önce Onaylar listesine bak.",
      reload: false,
    });
  });

  // core's preferences could not be read at the approval (abonelik-cikisi 09): nothing was sent, the request did not change.
  it("says nothing was sent when core's preferences could not be read", () => {
    for (const action of ["approve", "approveEdited", "accept"] as const) {
      assert.deepEqual(approvalRefusal(refusal(503, "mail_task.preference_unavailable"), action), {
        text: "İletişim tercihleri şu an okunamıyor; gönderim açılmadı. Birkaç dakika sonra yeniden dene.",
        reload: false,
      });
    }
  });

  it("says nothing was sent when whose accounts the respondents' addresses are could not be read", () => {
    for (const action of ["approve", "approveEdited", "accept"] as const) {
      assert.deepEqual(approvalRefusal(refusal(503, "send.inbox_accounts_unavailable"), action), {
        text: "Yanıtlayanların hesapları şu an okunamıyor; gönderim açılmadı. Birkaç dakika sonra yeniden dene.",
        reload: false,
      });
    }
  });

  it("falls back on the API's Turkish sentence for anything else", () => {
    assert.deepEqual(approvalRefusal(refusal(401, "session.ended"), "approve"), {
      text: "Oturumun sona erdi. Devam etmek için yeniden giriş yap.",
      reload: false,
    });
  });
});

describe("a refused submission", () => {
  // The screens already ask for templates:read (and lists:read to pick a list); the API holds the same rule (ticket 21).
  it("says what the missing roles keep from the viewer, in plain words without a role name", () => {
    const forbidden = (roles: string[]) => refusal(403, "server.forbidden", { missing_roles: roles });
    assert.deepEqual(approvalRefusal(forbidden(["skynotify:templates:read"]), "submit"), {
      text: "Bu hesap şablonları okuyamadığı için onaya sunamaz. Erişim için kulüp yönetimine başvur.",
      reload: false,
    });
    assert.equal(
      approvalRefusal(forbidden(["skynotify:templates:read", "skynotify:lists:read"]), "resubmit").text,
      "Bu hesap şablonları okuyamadığı için onaya sunamaz. Erişim için kulüp yönetimine başvur.",
    );
    assert.equal(
      approvalRefusal(forbidden(["skynotify:access"]), "submit").text,
      "Onaya sunma yetkin yok. Erişime ihtiyacın varsa kulüp yönetimine başvur.",
    );
    assert.doesNotMatch(approvalRefusal(forbidden(["skynotify:access"]), "submit").text, /skynotify:/);
    assert.equal(
      approvalRefusal(forbidden(["skynotify:lists:read"]), "submit").text,
      "Bu hesap listeye onaya sunamaz; kişilere onaya sunabilirsin.",
    );
    assert.equal(approvalRefusal(refusal(403, "server.forbidden"), "submit").text, "Bu işlem için yetkin yok.");
  });

  const invalid = (...errors: Array<{ field: string; code: string; params?: Record<string, unknown> }>) =>
    refusal(400, "validation.error", { errors });

  it("says what is wrong with its people", () => {
    assert.equal(approvalRefusal(invalid({ field: "recipients[1].email", code: "invalid_email" }), "submit").text, "Bazı adresler kabul edilmedi.");
    // The form stops more than it takes before asking; a limit the API lowered since is said as it gives it.
    assert.equal(
      approvalRefusal(invalid({ field: "recipients", code: "max_length", params: { limit: "50" } }), "resubmit").text,
      "Onaya en çok 50 kişi sunulur; daha kalabalık bir gönderim bir listeye gider.",
    );
    // Found only by Postgres: its lower() and Go's differ on an unusual address, so the API cannot say which.
    assert.equal(
      approvalRefusal(invalid({ field: "recipients", code: "duplicate" }), "submit").text,
      "Aynı adres iki kez var (büyük-küçük harf fark etmez). Her adresi bir kez yaz.",
    );
    assert.equal(
      approvalRefusal(
        invalid({ field: "mail_list_id", code: "exactly_one_of", params: { fields: ["mail_list_id", "recipients"] } }),
        "submit",
      ).text,
      "Onaya ya bir liste, ya kişiler ya da ekipler sunulur: birini seç.",
    );
    assert.equal(approvalRefusal(invalid({ field: "template_id", code: "required" }), "submit").text, "Gönderilen bilgiler geçersiz. Alanları kontrol edip tekrar dene.");
  });

  const rows = [
    { name: "Ali Can", email: "ali@ornek.com" },
    { name: "", email: "" },
    { name: "Zeynep Kaya", email: "zeynep@ornek" },
    { name: "Mert Demir", email: "ALİ@ornek.com" },
    { name: "Ece Ak", email: "" },
  ];
  const refused = submissionRefusal(
    invalid(
      { field: "recipients[1].email", code: "invalid_email" },
      { field: "recipients[2].email", code: "duplicate", params: { first: "recipients[0].email" } },
      { field: "recipients[3].email", code: "required" },
    ),
    "submit",
    rows,
  );

  // recipients[i] is the ith row that names someone: an empty row is not sent.
  it("puts what the API found on the rows it was about", () => {
    assert.equal(refused.text, "Bazı adresler kabul edilmedi: işaretli kişileri düzelt.");
    assert.deepEqual(refusalNow(refused, rows), {
      text: "Bazı adresler kabul edilmedi: işaretli kişileri düzelt.",
      rows: [
        {},
        {},
        { email: "Bu geçerli bir e-posta adresi değil." },
        { email: "Bu adres 1. satırda da var; herkese bir kez gönderilir." },
        { email: "E-posta adresini yaz." },
      ],
    });
  });

  it("keeps each mark on its address while the rows around it change, and goes once every refused address has", () => {
    const moved = [{ name: "", email: "yeni@ornek.com" }, rows[2], rows[0], { name: "Mert Demir", email: "mert@ornek.com" }, rows[4]];
    assert.deepEqual(refusalNow(refused, moved)?.rows, [
      {},
      { email: "Bu geçerli bir e-posta adresi değil." },
      {},
      {},
      { email: "E-posta adresini yaz." },
    ]);
    // The duplicate points to where its first now is.
    assert.deepEqual(refusalNow(refused, [rows[3], rows[0]])?.rows, [{ email: "Bu adres 2. satırda da var; herkese bir kez gönderilir." }, {}]);
    assert.equal(refusalNow(refused, [rows[0], { name: "Zeynep Kaya", email: "zeynep@ornek.com" }]), null);
  });

  it("is said as it is when it names no row", () => {
    const beyond = submissionRefusal(invalid({ field: "recipients[9].email", code: "invalid_email" }), "submit", rows);
    assert.deepEqual(refusalNow(beyond, rows), { text: "Bazı adresler kabul edilmedi.", rows: null });
    const forbidden = submissionRefusal(refusal(403, "server.forbidden", { missing_roles: ["skynotify:lists:read"] }), "resubmit", rows);
    assert.deepEqual(refusalNow(forbidden, []), {
      text: "Bu hesap listeye onaya sunamaz; kişilere onaya sunabilirsin.",
      rows: null,
    });
    assert.equal(submissionRefusal(new ApiError(0, "network"), "submit", rows).reload, false);
    // The form puts a refused category under the category picker.
    assert.equal(submissionRefusal(refusal(400, "mail_task.category_unknown"), "submit", rows).code, "mail_task.category_unknown");
    assert.equal(beyond.code, "validation.error");
  });

  it("shows the form's own problem on a row first, and what the API found where there is none", () => {
    const found = [{ email: "Bu geçerli bir e-posta adresi değil." }, {}];
    assert.deepEqual(withRefusedRows(null, found), { rows: found, none: false });
    assert.deepEqual(withRefusedRows({ rows: [{}, { email: "Geçerli bir e-posta adresi gir." }], none: false }, found), {
      rows: [{ email: "Bu geçerli bir e-posta adresi değil." }, { email: "Geçerli bir e-posta adresi gir." }],
      none: false,
    });
    const own = { rows: [{}], none: true };
    assert.equal(withRefusedRows(own, null), own);
    assert.equal(withRefusedRows(null, null), null);
  });
});

// Ekip postası (skynotify-backend #128): the Leader's submissions, and the approver's decisions on them.
describe("a refused Team request", () => {
  it("names the Teams the submitter does not lead now, for the form to take them out", () => {
    const refused = submissionRefusal(refusal(403, "team_mail.not_leader", { team_ids: ["a", "b"] }), "submit", []);
    assert.deepEqual(refused.teamIds, ["a", "b"]);
    assert.equal(refused.code, "team_mail.not_leader");
    assert.match(refused.text, /artık lideri görünmüyorsun/);
    assert.equal(submissionRefusal(refusal(403, "server.forbidden", { missing_roles: ["skynotify:access"] }), "submit", []).teamIds, undefined);
  });

  it("says a free announcement only, a fixed purpose, the switch off and core not answering in plain words", () => {
    assert.match(approvalRefusal(refusal(403, "team_mail.free_announcement_only"), "submit").text, /yalnız serbest duyuru/);
    assert.match(approvalRefusal(refusal(400, "team_mail.purpose_fixed"), "resubmit").text, /amaç ve kategori değiştirilemez/);
    assert.match(approvalRefusal(refusal(404, "team_mail.off"), "submit").text, /Ekip postası şu an kapalı/);
    assert.deepEqual(approvalRefusal(refusal(503, "team_mail.leadership_unavailable"), "submit"), {
      text: "Ekip liderliğin şu an doğrulanamadı; istek sunulmadı. Birkaç saniye sonra yeniden dene.",
      reload: false,
    });
    assert.deepEqual(approvalRefusal(refusal(503, "team_mail.leadership_unavailable"), "approve"), {
      text: "İsteyenin ekip liderliği şu an doğrulanamadı; istek olduğu gibi bekliyor, gönderilmedi. Birkaç saniye sonra yeniden dene.",
      reload: false,
    });
  });

  it("reads the request again when the approval found the submitter leads none of its Teams, and says the switch is off", () => {
    assert.deepEqual(approvalRefusal(refusal(409, "mail_approval.team_leadership_lost"), "approve"), {
      text: "İsteyen artık seçilen ekiplerin hiçbirinin lideri değil: istek gönderilmeden reddedildi.",
      reload: true,
    });
    assert.deepEqual(approvalRefusal(refusal(409, "mail_approval.team_mail_off"), "accept"), {
      text: "Ekip postası şu an kapalı: istek olduğu gibi bekliyor, gönderilmedi.",
      reload: false,
    });
  });

  it("says how many Teams a request takes", () => {
    const tooMany = refusal(400, "validation.error", { errors: [{ field: "team_ids", code: "max_length", params: { max: 50 } }] });
    assert.equal(approvalRefusal(tooMany, "submit").text, "Bir istekte en çok 50 ekip olur.");
  });
});

describe("a refusal over the time or the channels", () => {
  it("reads the request again once it no longer waits, and says what is wrong with a time", () => {
    const moved = approvalRefusal(refusal(409, "mail_approval.state_conflict", { state: "approved" }), "cancel");
    assert.equal(moved.reload, true);
    assert.match(moved.text, /artık gidiş saatini beklemiyor/);
    assert.equal(approvalRefusal(refusal(409, "mail_approval.schedule_passed"), "approve").reload, true);
    assert.match(approvalRefusal(refusal(409, "mail_approval.schedule_passed"), "accept").text, /Kabul etme ve yeniden sun/);
    assert.equal(approvalRefusal(refusal(400, "schedule.too_soon"), "reschedule").reload, false);
  });

  it("names the part of the inbox text and what is wrong with it", () => {
    const text = (params: Record<string, unknown>) => approvalRefusal(refusal(400, "send.inbox_invalid", params), "approveEdited").text;
    assert.equal(text({ part: "title", reason: "too_long" }), "Kutu başlığı en çok 200 karakter olur.");
    assert.equal(text({ part: "summary", reason: "contact" }), "Kutu özeti e-posta adresi ya da telefon numarası içeremez.");
    assert.equal(text({ part: "link", reason: "?" }), "Kutu bağlantısı kabul edilmedi.");
  });
});
