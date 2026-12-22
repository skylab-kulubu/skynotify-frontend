/**
 * The one way a screen turns whatever a failed action threw into the words the
 * operator reads.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, apiErrorMessage, asApiError } from "./errors";

describe("what a failed action says", () => {
  it("is the API error's Turkish sentence", () => {
    assert.equal(
      apiErrorMessage(new ApiError(403, "server.forbidden", "You do not have permission")),
      "Bu işlem için yetkin yok.",
    );
  });

  // A TypeError from fetch or a bug in the page is not something the operator
  // can act on; it reads like a request that never reached the server.
  it("is the unreachable-server sentence for anything else", () => {
    assert.equal(apiErrorMessage(new TypeError("Failed to fetch")), "Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.");
    assert.equal(apiErrorMessage("boom"), "Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.");
  });

  it("keeps an API error as it is, so a screen can still read its status", () => {
    const error = new ApiError(404, "server.not_found");
    assert.equal(asApiError(error), error);
    assert.equal(asApiError(new Error("x")).status, 0);
  });

  it("names what was wrong for the codes a screen can meet", () => {
    const sentences: Array<[number, string, RegExp]> = [
      [400, "suppression.query_too_long", /^Arama çok uzun\./],
      [400, "suppression.reason_invalid", /süzgeç/],
      [400, "suppression.id_invalid", /^Bu kayıt tanınmadı\./],
      [400, "suppression.days_invalid", /1–90/],
      [400, "request.id_invalid", /^Bağlantı geçersiz\. Listeden yeniden aç\.$/],
      [400, "request.malformed", /^Sunucu isteği okuyamadı\./],
      [413, "request.too_large", /çok büyük/],
      [431, "request.headers_too_large", /çok uzun/],
      [409, "template.key_taken", /şablon kimliği kullanılıyor/],
      [409, "template.content_sensitive_locked", /kapatılamaz/],
      [422, "mail.audience_unavailable", /^Liste arşivlenmiş/],
      [410, "mail.tracking_expired", /90 gün/],
    ];
    for (const [status, code, said] of sentences) {
      assert.match(apiErrorMessage(new ApiError(status, code)), said, code);
    }
  });

  // Nothing the operator can correct in a field, so the row adds no words of its own.
  it("keeps the general sentence for a body the server could not read", () => {
    const error = new ApiError(400, "validation.error", "x", { errors: [{ field: "body", code: "invalid" }] });
    assert.equal(apiErrorMessage(error), "Gönderilen bilgiler geçersiz. Alanları kontrol edip tekrar dene.");
  });

  // The older backend says server.unknown_error for every one of these: the status tells them apart.
  it("reads an unknown error by its status", () => {
    const said = (status: number, code = "server.unknown_error") => apiErrorMessage(new ApiError(status, code));
    assert.equal(said(400), "Gönderilen bilgiler geçersiz. Alanları kontrol edip tekrar dene.");
    assert.equal(said(413), said(413, "request.too_large"));
    assert.equal(said(431), said(431, "request.headers_too_large"));
    assert.equal(said(500), "Sunucuda beklenmeyen bir hata oluştu. Tekrar dene; sürerse yöneticine haber ver.");
    // A proxy's answer, with no code at all.
    assert.equal(said(413, "http.413"), said(413, "request.too_large"));
  });

  it("keeps the general sentence of its status for a code it does not know", () => {
    assert.equal(apiErrorMessage(new ApiError(409, "server.conflict")), "Bu kayıt mevcut bir kayıtla çakışıyor.");
    assert.equal(apiErrorMessage(new ApiError(409, "something.new")), "Bu kayıt mevcut bir kayıtla çakışıyor.");
    assert.equal(apiErrorMessage(new ApiError(418, "something.new")), "İstek tamamlanamadı (HTTP 418).");
  });
});
