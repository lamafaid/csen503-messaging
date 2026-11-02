import { pbkdf2 } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { gcm } from "@noble/ciphers/aes.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

export function deriveKey(passphrase){
    return pbkdf2(sha256, passphrase, "csen503-chat-salt", { c: 100000, dkLen: 32})
}

export function encrypt(key, text){
    const nonce = crypto.getRandomValues( new Uint8Array(12));
    const bytes = new TextEncoder().encode(text)
    const cipherText = gcm(key, nonce).encrypt(bytes)
    return bytesToHex(nonce) + bytesToHex(cipherText)
}

export function decrypt(key, body){
    try{
        const nonce = body.slice(0,24)
        const cipherText = body.slice(24)
        const nonceBytes = hexToBytes(nonce)
        const cipherTextBytes = hexToBytes(cipherText)
        const bytes = gcm(key, nonceBytes).decrypt(cipherTextBytes)
        return new TextDecoder().decode(bytes)   
    }catch{
        return null;
    }

}