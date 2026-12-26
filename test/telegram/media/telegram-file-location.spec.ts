import assert from "node:assert/strict";
import { test, describe } from "node:test";
import { getFileUrl, getExt } from "../../../src/telegram/media/telegram-file-location";
import type { File } from "grammy/types";
describe("getExt", () => {
    test("extracts jpg extension", () => {
        assert.strictEqual(getExt("photos/file_123.jpg"), "jpg");
    });

    test("extracts png extension", () => {
        assert.strictEqual(getExt("images/picture.png"), "png");
    });

    test("extracts mp4 extension", () => {
        assert.strictEqual(getExt("videos/movie.mp4"), "mp4");
    });

    test("extracts pdf extension", () => {
        assert.strictEqual(getExt("documents/file.pdf"), "pdf");
    });

    test("handles files without extension", () => {
        assert.strictEqual(getExt("path/to/file"), "path/to/file");
    });

    test("handles empty path", () => {
        assert.strictEqual(getExt(""), "");
    });

    test("handles path with multiple dots", () => {
        assert.strictEqual(getExt("path/to/file.name.with.dots.txt"), "txt");
    });

    test("handles uppercase extensions", () => {
        assert.strictEqual(getExt("photos/file.JPG"), "JPG");
    });

    test("handles file starting with dot", () => {
        assert.strictEqual(getExt(".gitignore"), "gitignore");
    });

    test("handles complex paths", () => {
        assert.strictEqual(getExt("/very/long/path/to/the/file/document.docx"), "docx");
    });

    test("handles filename with only extension", () => {
        assert.strictEqual(getExt(".env"), "env");
    });
});

describe("getFileUrl", () => {
    test("generates correct file URL", () => {
        const file: File = {
            file_id: "test123",
            file_unique_id: "unique456",
            file_path: "photos/file_123.jpg",
            file_size: 1024,
        };
        const token = "bot_token_123";
        const result = getFileUrl(file, token);
        assert.strictEqual(
            result,
            "https://api.telegram.org/file/botbot_token_123/photos/file_123.jpg",
        );
    });

    test("handles different file paths", () => {
        const file: File = {
            file_id: "test456",
            file_unique_id: "unique789",
            file_path: "documents/report.pdf",
            file_size: 2048,
        };
        const token = "my_bot_token";
        const result = getFileUrl(file, token);
        assert.strictEqual(
            result,
            "https://api.telegram.org/file/botmy_bot_token/documents/report.pdf",
        );
    });

    test("handles videos", () => {
        const file: File = {
            file_id: "video123",
            file_unique_id: "video456",
            file_path: "videos/movie.mp4",
            file_size: 10485760,
        };
        const token = "video_bot";
        const result = getFileUrl(file, token);
        assert.strictEqual(result, "https://api.telegram.org/file/botvideo_bot/videos/movie.mp4");
    });

    test("handles empty file path", () => {
        const file: File = {
            file_id: "empty",
            file_unique_id: "empty_unique",
            file_path: "",
            file_size: 0,
        };
        const token = "test_token";
        const result = getFileUrl(file, token);
        assert.strictEqual(result, "https://api.telegram.org/file/bottest_token/");
    });
});
