import bcrypt from "bcryptjs";
import { getUser as dbGetUser, createUser, db } from "../server/db.js";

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

// Users are now stored in SQLite (Student 4's server/db.js) so they survive a server restart.
export function getUser(username){
    return dbGetUser(username)?.password_hash;
}

export function saveUser(username, hash){
    createUser(username, hash);
}

export function listUsers(){
        return db.prepare("SELECT username FROM users ORDER BY username").all().map(r => r.username);
}

export async function register(username, password) {
    const problem = validateUsername(username);
    if(problem)
        return{
            error: problem
        };
    if(typeof password !=="string" || password.length < 6)
        return{
            error: "password must be at least 6 characters"
        };

    const hash = await hashPassword(password);

    if(getUser(username))
        return{
            error: "username already taken"
        };
    saveUser(username, hash);
    return{
        ok: true
    };
}

export async function login(username, password) {
    const hash = getUser(username);
    if(!hash || typeof password !== "string" || !await verifyPassword(password, hash))
        return{
            error: "invalid username or password"
        };
    return{
        ok: true
    };
}