import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { LocalProvider, bodyToBuffer, contentDisposition, parseByteRange, untrustedContentHeaders } from "./storage";

async function withStorage(run: (storage: LocalProvider, directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(tmpdir(), "serika-multipart-"));
  try {
    await run(new LocalProvider(directory), directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("local multipart reassembles out-of-order parts and uses retried content", async () => {
  await withStorage(async (storage, directory) => {
    const key = "users/test-user/example.txt";
    const uploadId = await storage.createMultipartUpload(key, "text/plain");
    await storage.uploadPart(key, uploadId, 2, Buffer.from("world"), 5);
    await storage.uploadPart(key, uploadId, 1, Readable.from(["Wrong "]), 6);
    await storage.uploadPart(key, uploadId, 1, new Response("Hello ").body!, 6);
    const parts = await storage.listParts(key, uploadId);
    assert.deepEqual(parts.map((part) => [part.partNumber, part.size]), [[1, 6], [2, 5]]);
    await assert.rejects(stat(path.join(directory, key)), { code: "ENOENT" });

    await storage.completeMultipartUpload(key, uploadId, [...parts].reverse(), "text/plain");
    assert.equal(await readFile(path.join(directory, key), "utf8"), "Hello world");
    assert.deepEqual(await storage.getFileHead(key), { contentLength: 11 });
    assert.deepEqual(await readdir(path.join(directory, ".uploads")), []);
    assert.deepEqual(await readdir(path.dirname(path.join(directory, key))), ["example.txt"]);

    await storage.abortMultipartUpload(key, uploadId);
    await storage.deleteFile(key);
    await assert.rejects(stat(path.join(directory, key)), { code: "ENOENT" });
  });
});

test("local multipart rejects short and oversized bodies without replacing a good part", async () => {
  await withStorage(async (storage, directory) => {
    const key = "users/test-user/complete.txt";
    const uploadId = await storage.createMultipartUpload(key, "text/plain");
    const original = await storage.uploadPart(key, uploadId, 1, Readable.from(["good"]), 4);
    await assert.rejects(storage.uploadPart(key, uploadId, 1, Readable.from(["short"]), 6), /shorter/);
    await assert.rejects(storage.uploadPart(key, uploadId, 2, Readable.from(["oversized"]), 3), /exceeds/);
    assert.deepEqual(await storage.listParts(key, uploadId), [original]);
    const staging = await readdir(path.join(directory, ".uploads", uploadId));
    assert.equal(staging.filter((entry) => entry.endsWith(".part")).length, 1);
    assert.equal(staging.some((entry) => entry.endsWith(".tmp")), false);

    await storage.abortMultipartUpload(key, uploadId);
    assert.deepEqual(await readdir(path.join(directory, ".uploads")), []);
    await assert.rejects(stat(path.join(directory, key)), { code: "ENOENT" });
  });
});

test("local multipart refuses missing or changed parts and preserves existing files", async () => {
  await withStorage(async (storage, directory) => {
    const key = "users/test-user/file.txt";
    await storage.uploadFile(key, Buffer.from("previous"), "text/plain", 8);
    const uploadId = await storage.createMultipartUpload(key, "text/plain");
    const second = await storage.uploadPart(key, uploadId, 2, Readable.from(["world"]), 5);
    await assert.rejects(storage.completeMultipartUpload(key, uploadId, [second], "text/plain"), /incomplete/);
    await storage.uploadPart(key, uploadId, 1, Readable.from(["Hello "]), 6);
    const beforeRetry = await storage.listParts(key, uploadId);
    await storage.uploadPart(key, uploadId, 1, Readable.from(["Other "]), 6);
    await assert.rejects(storage.completeMultipartUpload(key, uploadId, beforeRetry, "text/plain"), /changed/);
    assert.equal(await readFile(path.join(directory, key), "utf8"), "previous");
    await storage.abortMultipartUpload(key, uploadId);
  });
});

test("local multipart validates upload ownership, paths, and part numbers", async () => {
  await withStorage(async (storage) => {
    const key = "users/test-user/file.txt";
    const uploadId = await storage.createMultipartUpload(key, "text/plain");
    await assert.rejects(storage.listParts("users/another-user/file.txt", uploadId), /does not belong/);
    await assert.rejects(storage.abortMultipartUpload("users/another-user/file.txt", uploadId), /does not belong/);
    await assert.rejects(storage.listParts(key, "../../outside"), /Invalid multipart upload ID/);
    await assert.rejects(storage.createMultipartUpload("../outside", "text/plain"), /Invalid multipart storage key/);
    await assert.rejects(storage.createMultipartUpload(".uploads/metadata", "text/plain"), /Invalid multipart storage key/);
    await assert.rejects(storage.uploadPart(key, uploadId, 0, Readable.from([]), 0), /part number/);
    await assert.rejects(storage.uploadPart(key, uploadId, 10001, Readable.from([]), 0), /part number/);
    await storage.abortMultipartUpload(key, uploadId);
  });
});

test("local multipart supports empty files", async () => {
  await withStorage(async (storage, directory) => {
    const key = "users/test-user/empty.txt";
    const uploadId = await storage.createMultipartUpload(key, "text/plain");
    const part = await storage.uploadPart(key, uploadId, 1, Readable.from([]), 0);
    await storage.completeMultipartUpload(key, uploadId, [part], "text/plain");
    assert.equal((await readFile(path.join(directory, key))).length, 0);
    assert.deepEqual(await readdir(path.join(directory, ".uploads")), []);
  });
});

test("local storage rejects keys that resolve outside the storage folder", async () => {
  await withStorage(async (storage, directory) => {
    for (const key of ["../outside.txt", "users/../../outside.txt", "/etc/passwd", ""]) {
      await assert.rejects(storage.uploadFile(key, Buffer.from("x"), "text/plain", 1), /Invalid storage key/);
    }
    // Stripping "../" used to turn "....//" into "../"; it is now a literal name.
    await storage.uploadFile("....//....//outside.txt", Buffer.from("x"), "text/plain", 1);
    assert.equal(await readFile(path.join(directory, "....", "....", "outside.txt"), "utf8"), "x");
    await assert.rejects(stat(path.join(directory, "..", "outside.txt")), { code: "ENOENT" });
    await storage.uploadFile("users/u/ok.txt", Buffer.from("ok"), "text/plain", 2);
    assert.equal(await readFile(path.join(directory, "users/u/ok.txt"), "utf8"), "ok");
  });
});

test("local stream uploads remove the partial file when the source fails", async () => {
  await withStorage(async (storage, directory) => {
    const source = Readable.from((async function* () {
      yield Buffer.from("partial");
      throw new Error("source failed");
    })());
    await assert.rejects(storage.uploadStream("users/u/broken.bin", source, "application/octet-stream"), /source failed/);
    await assert.rejects(stat(path.join(directory, "users/u/broken.bin")), { code: "ENOENT" });
  });
});

test("local range reads honour suffix, open and out-of-bounds ranges", async () => {
  await withStorage(async (storage) => {
    const key = "users/u/range.txt";
    await storage.uploadFile(key, Buffer.from("0123456789"), "text/plain", 10);
    const read = async (range?: string) => {
      const result = await storage.getFile(key, range);
      return { text: (await bodyToBuffer(result.body)).toString(), contentRange: result.contentRange, length: result.contentLength };
    };
    assert.deepEqual(await read("bytes=2-4"), { text: "234", contentRange: "bytes 2-4/10", length: 3 });
    assert.deepEqual(await read("bytes=7-"), { text: "789", contentRange: "bytes 7-9/10", length: 3 });
    assert.deepEqual(await read("bytes=-3"), { text: "789", contentRange: "bytes 7-9/10", length: 3 });
    assert.deepEqual(await read("bytes=8-100"), { text: "89", contentRange: "bytes 8-9/10", length: 2 });
    // Malformed and multi-range headers are ignored: the whole file is returned.
    assert.deepEqual(await read("bytes=0-1,4-5"), { text: "0123456789", contentRange: undefined, length: 10 });
    assert.deepEqual(await read("items=0-1"), { text: "0123456789", contentRange: undefined, length: 10 });
    await assert.rejects(storage.getFile(key, "bytes=10-"), { name: "InvalidRange" });
  });
});

test("parseByteRange rejects unsatisfiable ranges", () => {
  assert.equal(parseByteRange("bytes=5-2", 10), null);
  assert.throws(() => parseByteRange("bytes=0-", 0), { name: "InvalidRange" });
  assert.throws(() => parseByteRange("bytes=-0", 10), { name: "InvalidRange" });
  assert.deepEqual(parseByteRange("bytes=-50", 10), { start: 0, end: 9 });
});

test("bodyToBuffer keeps the bytes of web streams", async () => {
  const body = new Response("hello web stream").body!;
  assert.equal((await bodyToBuffer(body)).toString(), "hello web stream");
});

test("contentDisposition cannot be broken out of by quotes or non-ASCII names", () => {
  const header = contentDisposition("inline", 'evil".html\r\nSet-Cookie: x=1; Ü.txt');
  assert.equal(/[\r\n]/.test(header), false);
  assert.match(header, /^inline; filename="[^"]*"; filename\*=UTF-8''[^\s"';]+$/);
  assert.equal(decodeURIComponent(header.split("''")[1]), 'evil".html\r\nSet-Cookie: x=1; Ü.txt');
  assert.equal(contentDisposition("attachment", "a'(b).txt"), `attachment; filename="a'(b).txt"; filename*=UTF-8''a%27%28b%29.txt`);
});

test("active content is sandboxed when served inline", () => {
  assert.equal(untrustedContentHeaders("text/html; charset=utf-8")["Content-Security-Policy"], "sandbox");
  assert.equal(untrustedContentHeaders("image/svg+xml")["Content-Security-Policy"], "sandbox");
  assert.equal(untrustedContentHeaders("image/png")["Content-Security-Policy"], undefined);
  assert.equal(untrustedContentHeaders("image/png")["X-Content-Type-Options"], "nosniff");
});
