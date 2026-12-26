/**
 * The app launcher and the photo from core's GET /v1/users/me/shell
 * (shell-apps.ts): where core is, how its answer is read, this console's own
 * row, the plain brand when Notify is alone, the fall back to it on any failure,
 * and one question per person a minute.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CircleUser, ClipboardList, Mail, Send, ShieldCheck } from "lucide-react";
import {
  clubConsoles,
  coreApiUrl,
  fetchShell,
  isSandboxRealm,
  launcherApps,
  profilePictureOrigin,
  SELF_APP,
  shellCache,
  shellFrom,
  type Shell,
  type ShellApp,
} from "./shell-apps";

const CDN = "https://cdn.yildizskylab.com";
const PRODUCTION_REALM = "https://e.yildizskylab.com/realms/e-skylab";
const SANDBOX_REALM = "https://e.yildizskylab.com/realms/e-skylab-sandbox";

const ADMIN = { id: "admin", name: "Yönetim", description: "Kişiler ve etkinlikler", icon: "shield-check", url: "https://admin.yildizskylab.com" };
const FORMS = { id: "forms", name: "Forms", description: "Formlar ve başvurular", icon: "clipboard-list", url: "https://forms.yildizskylab.com/admin" };
const NOTIFY = { id: "notify", name: "Notify", description: "E-posta ve bildirim gönderimi", icon: "send", url: "https://notify.yildizskylab.com" };
const MAIL = { id: "mail", name: "Mail", description: "Kulüp e-postası", icon: "mail", url: "https://mail.yildizskylab.com" };
const ACCOUNT = { id: "account", name: "Hesap merkezi", description: "Profil, giriş ve güvenlik", icon: "circle-user", url: "https://my.yildizskylab.com" };

/** The contract's example answer (sozlesme.md), for a YK member with a photo. */
const ANSWER = {
  apps: [ADMIN, FORMS, NOTIFY, MAIL, ACCOUNT],
  profilePicture: { url: `${CDN}/images/7c1e/card.jpg` },
};

const ids = (apps: readonly ShellApp[]) => apps.map((app) => app.id);

describe("where core and the photos are", () => {
  it("takes CORE_API_URL as given, without a trailing slash", () => {
    assert.equal(coreApiUrl({ CORE_API_URL: "http://core-backend:8080/", KEYCLOAK_ISSUER: SANDBOX_REALM }), "http://core-backend:8080");
  });

  it("without it, tells the environment from the realm", () => {
    assert.equal(coreApiUrl({ KEYCLOAK_ISSUER: SANDBOX_REALM }), "https://sandbox-api.yildizskylab.com");
    assert.equal(coreApiUrl({ KEYCLOAK_ISSUER: `${SANDBOX_REALM}/` }), "https://sandbox-api.yildizskylab.com");
    assert.equal(coreApiUrl({ KEYCLOAK_ISSUER: PRODUCTION_REALM }), "https://api.yildizskylab.com");
    assert.equal(coreApiUrl({}), "https://api.yildizskylab.com");
    // A setting that is not an http(s) address is no setting.
    assert.equal(coreApiUrl({ CORE_API_URL: "core-backend:8080", KEYCLOAK_ISSUER: SANDBOX_REALM }), "https://sandbox-api.yildizskylab.com");
  });

  it("names the sandbox realm alone as the sandbox", () => {
    assert.equal(isSandboxRealm(SANDBOX_REALM), true);
    for (const issuer of [PRODUCTION_REALM, "https://e.yildizskylab.com/realms/e-skylab-sandbox-old", "", undefined]) {
      assert.equal(isSandboxRealm(issuer), false, String(issuer));
    }
  });

  it("loads photos from the environment's media CDN, or PROFILE_PICTURE_ORIGIN's origin", () => {
    assert.equal(profilePictureOrigin({ KEYCLOAK_ISSUER: PRODUCTION_REALM }), CDN);
    assert.equal(profilePictureOrigin({ KEYCLOAK_ISSUER: SANDBOX_REALM }), "https://sandbox-cdn.yildizskylab.com");
    assert.equal(profilePictureOrigin({ PROFILE_PICTURE_ORIGIN: "https://cdn.example.test/p/", KEYCLOAK_ISSUER: SANDBOX_REALM }), "https://cdn.example.test");
    assert.equal(profilePictureOrigin({ PROFILE_PICTURE_ORIGIN: "not a url" }), CDN);
  });
});

describe("core's answer", () => {
  it("is read as the contract writes it", () => {
    assert.deepEqual(shellFrom(ANSWER, CDN), { apps: ANSWER.apps, pictureUrl: `${CDN}/images/7c1e/card.jpg` });
  });

  it("without a photo is initials", () => {
    assert.deepEqual(shellFrom({ apps: [MAIL], profilePicture: null }, CDN), { apps: [MAIL], pictureUrl: null });
    assert.deepEqual(shellFrom({ apps: [MAIL] }, CDN), { apps: [MAIL], pictureUrl: null });
  });

  it("is no answer without an apps list", () => {
    for (const body of [null, undefined, "", "apps", [], {}, { apps: "admin" }, { profilePicture: { url: `${CDN}/x.jpg` } }]) {
      assert.equal(shellFrom(body, CDN), null, JSON.stringify(body));
    }
  });

  it("leaves out an app it could not link safely, and keeps the rest", () => {
    const shell = shellFrom(
      {
        apps: [
          ADMIN,
          { ...FORMS, url: "javascript:alert(1)" },
          { ...NOTIFY, url: "http://notify.yildizskylab.com" },
          { ...MAIL, id: "Mail!" },
          { ...ACCOUNT, name: "  " },
          { ...ADMIN, name: "Yönetim (ikinci)" },
          "account",
          null,
          { id: "place", name: "Place", url: "https://place.yildizskylab.com" },
        ],
      },
      CDN,
    )!;
    assert.deepEqual(ids(shell.apps), ["admin", "place"]);
    // An app with no description or icon carries neither.
    assert.deepEqual(shell.apps[1], { id: "place", name: "Place", url: "https://place.yildizskylab.com" });
  });

  it("shows a photo from the media CDN only", () => {
    for (const url of ["https://elsewhere.example/p.jpg", "http://cdn.yildizskylab.com/p.jpg", "javascript:alert(1)", "/images/p.jpg", 7]) {
      assert.equal(shellFrom({ apps: [], profilePicture: { url } }, CDN)!.pictureUrl, null, String(url));
    }
  });
});

describe("the switcher's rows", () => {
  it("are core's apps, this console among them", () => {
    assert.deepEqual(ids(launcherApps(ANSWER.apps)), ["admin", "forms", "notify", "mail", "account"]);
  });

  it("put this console in its catalog place when core left it out", () => {
    assert.deepEqual(ids(launcherApps([ADMIN, ACCOUNT])), ["admin", "notify", "account"]);
    assert.deepEqual(ids(launcherApps([ADMIN, FORMS])), ["admin", "forms", "notify"]);
    assert.deepEqual(ids(launcherApps([ACCOUNT])), ["notify", "account"]);
    // An app the catalog does not know yet goes after it.
    assert.deepEqual(ids(launcherApps([MAIL, { id: "place", name: "Place", url: "https://place.yildizskylab.com" }])), ["notify", "mail", "place"]);
    assert.deepEqual(launcherApps([ACCOUNT])[0], SELF_APP);
  });

  it("are none when Notify is alone: the brand stays a plain link", () => {
    assert.deepEqual(launcherApps([]), []);
    assert.deepEqual(launcherApps([NOTIFY]), []);
  });

  it("carry lucide icons for core's icon names, and none for a name it does not know", () => {
    const consoles = clubConsoles([...ANSWER.apps, { id: "place", name: "Place", icon: "joystick", url: "https://place.yildizskylab.com" }]);
    assert.deepEqual(
      consoles.map((row) => row.icon),
      [ShieldCheck, ClipboardList, Send, Mail, CircleUser, undefined],
    );
    assert.deepEqual(
      { ...consoles[0], icon: undefined },
      { id: "admin", label: "Yönetim", href: "https://admin.yildizskylab.com", description: "Kişiler ve etkinlikler", icon: undefined },
    );
    assert.ok(!("description" in consoles[5]) && !("icon" in consoles[5]));
  });
});

function answering(status: number, body: unknown, seen?: { url?: string; auth?: string | null; signal?: AbortSignal | null }): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (seen) {
      seen.url = String(input);
      seen.auth = new Headers(init?.headers).get("Authorization");
      seen.signal = init?.signal ?? null;
    }
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as typeof fetch;
}

describe("asking core", () => {
  it("sends the person's token to GET /v1/users/me/shell with a time limit", async () => {
    const seen: { url?: string; auth?: string | null; signal?: AbortSignal | null } = {};
    const shell = await fetchShell("https://api.yildizskylab.com", "token-1", CDN, answering(200, ANSWER, seen));
    assert.deepEqual(shell, { apps: ANSWER.apps, pictureUrl: `${CDN}/images/7c1e/card.jpg` });
    assert.equal(seen.url, "https://api.yildizskylab.com/v1/users/me/shell");
    assert.equal(seen.auth, "Bearer token-1");
    assert.ok(seen.signal, "no time limit");
  });

  it("falls back on a refused token, a refusal, an outage, a timeout and a malformed body", async () => {
    for (const status of [401, 403, 404, 500, 503]) {
      assert.equal(await fetchShell("https://x", "t", CDN, answering(status, ANSWER)), null, String(status));
    }
    assert.equal(await fetchShell("https://x", "t", CDN, answering(200, "not json")), null);
    assert.equal(await fetchShell("https://x", "t", CDN, answering(200, { apps: null })), null);
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    assert.equal(await fetchShell("https://x", "t", CDN, down), null);
  });

  it("gives up when core does not answer in time", async () => {
    // A core that answers only when the request is aborted.
    const hung = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      })) as typeof fetch;
    // AbortSignal.timeout's timer does not hold the process open; this one does, for the test.
    const keepAlive = setTimeout(() => undefined, 5_000);
    const started = Date.now();
    try {
      assert.equal(await fetchShell("https://x", "t", CDN, hung, 50), null);
      assert.ok(Date.now() - started < 1_000);
    } finally {
      clearTimeout(keepAlive);
    }
  });
});

describe("the cache", () => {
  const SHELL: Shell = { apps: [ADMIN, MAIL], pictureUrl: null };
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it("asks core once a minute per person, and once for pages asked at once", async () => {
    let clock = 0;
    let calls = 0;
    const cache = shellCache({ now: () => clock });
    const load = async () => {
      calls += 1;
      return SHELL;
    };
    const [a, b] = await Promise.all([cache.get("sub-1", load), cache.get("sub-1", load)]);
    assert.equal(a, SHELL);
    assert.equal(b, SHELL);
    assert.equal(calls, 1);
    clock = 59_999;
    await cache.get("sub-1", load);
    assert.equal(calls, 1);
    // Another person is asked for on their own.
    await cache.get("sub-2", load);
    assert.equal(calls, 2);
    clock = 60_000;
    await cache.get("sub-1", load);
    assert.equal(calls, 3);
  });

  it("holds a failure for ten seconds only", async () => {
    let clock = 0;
    let answer: Shell | null = null;
    let calls = 0;
    const cache = shellCache({ now: () => clock });
    const load = async () => {
      calls += 1;
      return answer;
    };
    assert.equal(await cache.get("sub-1", load), null);
    await settle();
    clock = 9_999;
    assert.equal(await cache.get("sub-1", load), null);
    assert.equal(calls, 1);
    answer = SHELL;
    clock = 10_000;
    assert.equal(await cache.get("sub-1", load), SHELL);
    assert.equal(calls, 2);
  });

  it("takes a loader that throws for a failure", async () => {
    const cache = shellCache();
    assert.equal(await cache.get("sub-1", () => Promise.reject(new Error("boom"))), null);
  });

  it("holds at most `max` people, dropping the oldest", async () => {
    let calls = 0;
    const cache = shellCache({ max: 2 });
    const load = async () => {
      calls += 1;
      return SHELL;
    };
    await cache.get("a", load);
    await cache.get("b", load);
    await cache.get("c", load);
    assert.equal(calls, 3);
    await cache.get("c", load);
    await cache.get("b", load);
    assert.equal(calls, 3);
    await cache.get("a", load);
    assert.equal(calls, 4);
  });
});
