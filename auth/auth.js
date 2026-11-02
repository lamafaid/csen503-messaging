import bcrypt from "bcryptjs";

export async function hashPassword(password) {
    return bcrypt.hash(password, 10);
}

export async function verifyPassword(password, hash) {
    return bcrypt.compare(password, hash);
}

export function validateUsername(username){
    if(typeof username !=="string") return "username must be a string";
    if(username.length <3 || username.length>20) return "username must be 3-20 characters";
    if(!/^[a-zA-Z0-9_]+$/.test(username))return "username can only use letters, digits and _";
    return null;
}