import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chatTrigger } from "../../src/chat/recognize-chat-intent";

describe("chatTrigger", () => {
    const chatWords = "对话模式, 我想问你, 对话一下, ??, let's talk";

    it("the whole message is a phrase", () => {
        assert.equal(chatTrigger(chatWords, "对话模式"), "whole");
        assert.equal(chatTrigger(chatWords, "对话一下吧"), "lead");
        assert.equal(chatTrigger(chatWords, "我想问你！"), "whole");
        assert.equal(chatTrigger(chatWords, "??"), "whole");
    });

    it("a message starting with a phrase", () => {
        assert.equal(chatTrigger(chatWords, "我想问你，明天穿什么"), "lead");
        assert.equal(chatTrigger(chatWords, "我想问你明天穿什么"), "lead");
        assert.equal(chatTrigger(chatWords, "?? 今天怎么样"), "lead");
        assert.equal(chatTrigger(chatWords, "Let's talk about work"), "lead");
    });

    it("moods, greetings and look-alike words do not count", () => {
        assert.equal(chatTrigger(chatWords, "好累"), null);
        assert.equal(chatTrigger(chatWords, "哈哈哈 搞定了"), null);
        assert.equal(chatTrigger(chatWords, "let's talking"), null);
        assert.equal(chatTrigger(chatWords, "今天想问你一件事"), null);
    });
});
