import { test } from "node:test";
import assert from "node:assert";
import { createMessage } from "./message.js";
import * as p1 from "./protocol1.js";
import * as p2 from "./protocol2.js";
import { deriveKey, encrypt, decrypt } from "./crypto.js";
import { validateUsername, hashPassword, verifyPassword, register, login, listUsers } from "../auth/auth.js";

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

const key = deriveKey("test-passphrase");

test("encryption round trip", () =>{
    const result = decrypt(key, encrypt(key, "hello"));
    assert.strictEqual(result, "hello");
})

test("wrong key returns null", () =>{
    const enc = encrypt(key, "hello");
    const result = decrypt(deriveKey("wrong"), enc);
    assert.strictEqual(result, null);
})

test("same text encrypts differently", () => {
    const result1 = encrypt(key, "hello");
    const result2 = encrypt(key, "hello");
    assert.notStrictEqual(result1, result2);
})

test("valid username passes", () =>{
    const result = validateUsername("abcd_1");
    assert.deepEqual(result, null);
})

test("username with | is rejected", () =>{
    const result = validateUsername("ab|cd");
    assert.deepEqual(result, "username can only use letters, digits and _");
})

test("password hash and verify", async () =>{
    const hash = await hashPassword("secret123");
    const t = await verifyPassword("secret123", hash);
    assert.deepEqual(t, true);
    const f = await verifyPassword("wrong", hash)
    assert.deepEqual(f, false);
})

test("register then login works", async() => {
    const regResult = await register("user_a", "secret123");
    assert.deepStrictEqual(regResult, {ok: true});
    const loginResult = await login("user_a", "secret123");
    assert.deepStrictEqual(loginResult, {ok: true});
})

test("duplicate username rejected", async() => {
    const reg1 = await register("user_b", "secret123");
    const reg2 = await register("user_b", "secret123");
    assert.deepStrictEqual((await reg2).error, "username already taken");
})

test("wrong password rejected", async() => {
    const regResult = await register("user_c", "secret123");
    const loginResult = await login("user_c", "nope123");    
    assert.deepStrictEqual(loginResult.error, "invalid username or password");
})

test("unknown user rejected", async() => {
    const loginResult = await login("ghost", "secret123");    
    assert.deepStrictEqual(loginResult.error, "invalid username or password");    
})

test("listUsers includes registered user", async() => {
    await register("user_d", "secret123");
    const names = listUsers();
    assert.ok(names.includes("user_d"));
})

const tricky = [
  "مرحبا",
  'say "hi"',
  "{braces}",
  "a|b|c",
  "back\\slash",
  "literal \\n and \\t",
  "line1\nline2",
];

test("special characters survive both protocols", () => {
    for(const body of tricky){
        const m = createMessage({ type: "msg", id: "1", sender: "lama", receiver: "jana", body });
        const r1 = p1.decode(p1.encode(m));
        const r2 = p2.decode(p2.encode(m));
        assert.strictEqual(r1.message.body, body);
        assert.strictEqual(r2.message.body, body);
    }
})