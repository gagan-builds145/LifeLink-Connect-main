import { describe, expect, test } from "bun:test";
import { convexTest, type TestConvex } from "convex-test";
import schema from "../src/convex/schema";
import { api } from "../src/convex/_generated/api";

const modules = {
  "./_generated/api.js": () => import("../src/convex/_generated/api"),
  "./_generated/server.js": () => import("../src/convex/_generated/server"),
  "./profiles.ts": () => import("../src/convex/profiles"),
};

type TestApp = TestConvex<typeof schema>;
const NOW = Date.now();
const TINY_PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=",
  ),
  (char) => char.charCodeAt(0),
);

async function seedUsers(t: TestApp) {
  return await t.run(async (ctx) => {
    const memberA = await ctx.db.insert("users", {
      name: "Photo Member A",
      email: "photo-a@test.example",
      role: "community",
      roles: ["community"],
      profileCompleted: true,
      createdAt: NOW,
    });
    const memberB = await ctx.db.insert("users", {
      name: "Photo Member B",
      email: "photo-b@test.example",
      role: "community",
      roles: ["community"],
      profileCompleted: true,
      createdAt: NOW,
    });
    return { memberA, memberB };
  });
}

async function storePng(t: TestApp) {
  return await t.run(async (ctx) =>
    ctx.storage.store(new Blob([TINY_PNG], { type: "image/png" })),
  );
}

describe("member profile picture", () => {
  test("upload, update and clear a profile picture", async () => {
    const t = convexTest(schema, modules);
    const { memberA } = await seedUsers(t);
    const asA = t.withIdentity({ subject: memberA });
    const firstStorageId = await storePng(t);
    const secondStorageId = await storePng(t);

    const uploaded = await asA.mutation(api.profiles.setAvatar, { storageId: firstStorageId });
    expect(uploaded.ok).toBe(true);
    expect(uploaded.url).toBeTruthy();
    const afterUpload = await t.run(async (ctx) => await ctx.db.get(memberA));
    expect(afterUpload?.avatarStorageId).toBe(firstStorageId);
    expect(await asA.query(api.profiles.myAvatar, {})).toBe(uploaded.url);

    const updated = await asA.mutation(api.profiles.setAvatar, { storageId: secondStorageId });
    expect(updated.ok).toBe(true);
    const afterUpdate = await t.run(async (ctx) => await ctx.db.get(memberA));
    expect(afterUpdate?.avatarStorageId).toBe(secondStorageId);
    expect(await asA.query(api.profiles.myAvatar, {})).toBe(updated.url);

    const cleared = await asA.mutation(api.profiles.clearAvatar, {});
    expect(cleared.ok).toBe(true);
    const afterClear = await t.run(async (ctx) => await ctx.db.get(memberA));
    expect(afterClear?.avatarStorageId).toBeUndefined();
    expect(await asA.query(api.profiles.myAvatar, {})).toBeNull();
  });

  test("invalid file types, invalid content and oversized files are rejected", async () => {
    const t = convexTest(schema, modules);
    const { memberA } = await seedUsers(t);
    const asA = t.withIdentity({ subject: memberA });

    const textFile = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["not an image"], { type: "text/plain" })),
    );
    await expect(
      asA.mutation(api.profiles.setAvatar, { storageId: textFile }),
    ).rejects.toThrow(/JPEG, PNG or WebP/);

    const fakePng = await t.run(async (ctx) =>
      ctx.storage.store(new Blob(["not really a png"], { type: "image/png" })),
    );
    await expect(
      asA.mutation(api.profiles.setAvatar, { storageId: fakePng }),
    ).rejects.toThrow(/not a valid image/);

    const oversized = new Uint8Array(2 * 1024 * 1024 + 1);
    oversized.set(TINY_PNG.slice(0, 12));
    const bigFile = await t.run(async (ctx) =>
      ctx.storage.store(new Blob([oversized], { type: "image/png" })),
    );
    await expect(
      asA.mutation(api.profiles.setAvatar, { storageId: bigFile }),
    ).rejects.toThrow(/under 2 MB/);

    const unchanged = await t.run(async (ctx) => await ctx.db.get(memberA));
    expect(unchanged?.avatarStorageId).toBeUndefined();
  });

  test("one member cannot modify another member's profile picture", async () => {
    const t = convexTest(schema, modules);
    const { memberA, memberB } = await seedUsers(t);
    const asA = t.withIdentity({ subject: memberA });
    const asB = t.withIdentity({ subject: memberB });
    const photoA = await storePng(t);
    const photoB = await storePng(t);

    await asA.mutation(api.profiles.setAvatar, { storageId: photoA });
    await asB.mutation(api.profiles.setAvatar, { storageId: photoB });
    await asB.mutation(api.profiles.clearAvatar, {});

    const storedA = await t.run(async (ctx) => await ctx.db.get(memberA));
    const storedB = await t.run(async (ctx) => await ctx.db.get(memberB));
    expect(storedA?.avatarStorageId).toBe(photoA);
    expect(storedB?.avatarStorageId).toBeUndefined();
    // No mutation accepts a target user id, so an extra argument cannot retarget it.
    await expect(
      asB.mutation(api.profiles.setAvatar, { storageId: photoB, userId: memberA } as never),
    ).rejects.toThrow();
    const stillA = await t.run(async (ctx) => await ctx.db.get(memberA));
    expect(stillA?.avatarStorageId).toBe(photoA);

    await expect(
      t.mutation(api.profiles.setAvatar, { storageId: photoA }),
    ).rejects.toThrow(/signed in/);
  });
});
