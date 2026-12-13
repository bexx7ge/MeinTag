/**
 * MeinTag – Cloud Functions: push notifications, contact links and flame streaks.
 *
 * Firestore:
 *   users/{uid}                    name, code, settings{push{pages,likes,videos,reminder,streak}, quiet, quietFrom, quietTo, timeZone}, streak{count,lastDay}
 *   users/{uid}/devices/{fid}      one per browser/app install (written by the app when push is turned on)
 *   users/{uid}/contacts/{other}   family and friends (mirrored by onContactAdded)
 *   invites/{code}                 uid, name – the invite code people pass on
 *   pages/{uid_day}                owner, ownerName, day, look, slots, media
 *   pages/{id}/reactions/{uid}     emoji, name, author
 *   pages/{id}/comments/{id}       author, name, text
 *   pages/{id}/videos/{id}         author, name, url, thumb, dur   (video replies up to 23 s)
 *   flames/{uidA_uidB}             count, lastDay, done{uid: day}
 */
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { logger } from "firebase-functions";
import { onDocumentCreated, onDocumentDeleted } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { setGlobalOptions } from "firebase-functions/v2";

initializeApp();
const db = getFirestore();
setGlobalOptions({ region: "europe-west3" });

const TZ = "Europe/Berlin";
const APP_URL = process.env.APP_URL || "/"; // set in functions/.env, e.g. https://<projekt>.web.app/
type Kind = "pages" | "likes" | "videos" | "reminder" | "streak";

const dayIn = (tz: string, d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const hourIn = (tz: string, d = new Date()) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(d));
const prevDay = (day: string) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10); };
const nameOf = async (uid: string) => ((await db.doc(`users/${uid}`).get()).get("name") as string) || "Jemand";
const ownerOf = (pageId: string) => pageId.split("_")[0];

/** Sends a push to every device of a person, honouring their choices and night-time quiet hours. */
async function notify(uid: string, kind: Kind, title: string, body: string, link: string): Promise<void> {
  const user = await db.doc(`users/${uid}`).get();
  const s = (user.get("settings") ?? {}) as Record<string, unknown>;
  const push = (s.push ?? {}) as Record<string, boolean>;
  if (push[kind] === false) return;
  const tz = (s.timeZone as string) || TZ;
  if (s.quiet !== false) {
    const from = (s.quietFrom as number) ?? 21, to = (s.quietTo as number) ?? 8, h = hourIn(tz);
    if (from > to ? h >= from || h < to : h >= from && h < to) return;
  }
  const fids = (await db.collection(`users/${uid}/devices`).get()).docs.map((d) => d.id);
  if (!fids.length) return;
  const url = APP_URL.replace(/\/?$/, "/") + link;
  const res = await getMessaging().sendEachForMulticast({
    fids,
    notification: { title, body },
    data: { kind, link: url },
    webpush: { notification: { icon: APP_URL.replace(/\/?$/, "/") + "icons/icon-192.png", lang: "de" }, fcmOptions: { link: url } },
  });
  const gone = res.responses.map((r, i) => (!r.success && /not-registered|invalid-argument|invalid-registration/.test(r.error?.code ?? "") ? fids[i] : null)).filter((x): x is string => !!x);
  await Promise.all(gone.map((fid) => db.doc(`users/${uid}/devices/${fid}`).delete()));
  logger.info("push", { kind, sent: res.successCount, failed: res.failureCount, removed: gone.length });
}

/** Own flame: one more day for each day with at least one reaction, comment or video reply. */
async function bumpOwn(uid: string) {
  const ref = db.doc(`users/${uid}`);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); const today = dayIn((s.get("settings.timeZone") as string) || TZ);
    const cur = (s.get("streak") ?? { count: 0, lastDay: "" }) as { count: number; lastDay: string };
    if (cur.lastDay === today) return;
    tx.set(ref, { streak: { count: cur.lastDay === prevDay(today) ? cur.count + 1 : 1, lastDay: today } }, { merge: true });
  });
}
/** Flame between two people: the day counts once both reacted to the other's page that day. */
async function bumpPair(from: string, to: string) {
  if (from === to) return;
  const [a, b] = [from, to].sort(); const ref = db.doc(`flames/${a}_${b}`); const today = dayIn(TZ);
  await db.runTransaction(async (tx) => {
    const f = ((await tx.get(ref)).data() ?? { count: 0, lastDay: "", done: {} }) as { count: number; lastDay: string; done: Record<string, string> };
    f.done = { ...f.done, [from]: today };
    if (f.done[a] === today && f.done[b] === today && f.lastDay !== today) { f.count = f.lastDay === prevDay(today) ? f.count + 1 : 1; f.lastDay = today; }
    tx.set(ref, f);
  });
}
async function activity(author: string, pageId: string, kind: Kind, title: string, body: string) {
  const owner = ownerOf(pageId);
  await Promise.all([bumpOwn(author), bumpPair(author, owner)]);
  if (owner !== author) await notify(owner, kind, title, body, "#heute");
}

export const onReaction = onDocumentCreated("pages/{pageId}/reactions/{uid}", async (e) => {
  const r = e.data?.data(); if (!r) return;
  await activity(e.params.uid, e.params.pageId, "likes", `${await nameOf(e.params.uid)} reagiert ${r.emoji ?? "❤️"}`, "auf Ihre Tagesseite");
});
export const onComment = onDocumentCreated("pages/{pageId}/comments/{id}", async (e) => {
  const c = e.data?.data(); if (!c) return;
  await activity(c.author, e.params.pageId, "likes", `${await nameOf(c.author)} schreibt:`, String(c.text ?? "").slice(0, 140));
});
export const onVideoReply = onDocumentCreated("pages/{pageId}/videos/{id}", async (e) => {
  const v = e.data?.data(); if (!v) return;
  await activity(v.author, e.params.pageId, "videos", `Video-Antwort von ${await nameOf(v.author)}`, "Tippen Sie hier, um sie anzusehen.");
});

/** First save of a day page: tell the family. */
export const onNewPage = onDocumentCreated("pages/{pageId}", async (e) => {
  const p = e.data?.data(); if (!p || p.day !== dayIn(TZ)) return;
  const contacts = await db.collection(`users/${p.owner}/contacts`).get();
  const who = p.ownerName || (await nameOf(p.owner));
  await Promise.all(contacts.docs.map((c) => notify(c.id, "pages", `${who} hat eine neue Tagesseite`, "Schauen Sie mal rein!", "#familie")));
});

/** A adds B by B's invite code: B gets A as contact too. Removing works both ways. */
export const onContactAdded = onDocumentCreated("users/{uid}/contacts/{other}", async (e) => {
  const { uid, other } = e.params;
  const back = db.doc(`users/${other}/contacts/${uid}`);
  if ((await back.get()).exists) return;
  const me = await db.doc(`users/${uid}`).get();
  await back.set({ name: me.get("name") || "Familie", rel: "", code: me.get("code") || "", at: FieldValue.serverTimestamp() });
});
export const onContactRemoved = onDocumentDeleted("users/{uid}/contacts/{other}", async (e) => {
  await db.doc(`users/${e.params.other}/contacts/${e.params.uid}`).delete().catch(() => undefined);
});

/** 9:00: gentle reminder for everyone who has not made today's page yet. */
export const morningReminder = onSchedule({ schedule: "0 9 * * *", timeZone: TZ }, async () => {
  const today = dayIn(TZ);
  for (const u of (await db.collection("users").get()).docs) {
    if (u.get("settings.push.reminder") === false) continue;
    if (!(await db.doc(`pages/${u.id}_${today}`).get()).exists) await notify(u.id, "reminder", "Guten Morgen!", "Ihre Tagesseite für heute wartet schon.", "#heute");
  }
});
/** 18:00: warn before the own flame goes out. */
export const streakWarning = onSchedule({ schedule: "0 18 * * *", timeZone: TZ }, async () => {
  const yesterday = prevDay(dayIn(TZ));
  for (const u of (await db.collection("users").where("streak.lastDay", "==", yesterday).get()).docs) {
    const n = (u.get("streak.count") as number) ?? 0;
    if (n >= 2) await notify(u.id, "streak", `Ihre Flamme: ${n} Tage`, "Heute noch auf eine Seite reagieren, dann brennt sie weiter.", "#familie");
  }
});
