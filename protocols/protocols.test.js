import { test } from "node:test";
import assert from "node:assert";
import { createMessage } from "./message.js";
import * as p1 from "./protocol1.js";
import * as p2 from "./protocol2.js";

test("protocol 1 round trip", () =>{
    const m = createMessage({ type: "msg", id: "1", sender: "hala", receiver: "sara", body: "hi"});
    const result = p1.decode(p1.encode(m));
    assert.deepStrictEqual(result.message, m)
});

test("protocol 2 round trip", () =>{
    const m = createMessage({ type: "msg", id: "1", sender: "hala", receiver: "sara", body: "a|b"});
    const result = p2.decode(p2.encode(m));
    assert.deepStrictEqual(result.message, m)
});

test("protocol 1 rejects bad input", () => {
    const result = p1.decode("not json");
    assert.deepStrictEqual(result.error, "invalid JSON");
});

test("protocol 2 rejects bad input", () => {
    const result = p2.decode("hello");
    assert.deepStrictEqual(result.error, "malformed message");
});