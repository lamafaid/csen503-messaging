export const TYPES = ["msg", "ack", "error", "join"];

export function createMessage({ type, id, sender, receiver, body = ""}){
    return {type, id, sender, receiver, timestamp: Date.now(), body};
}

export function validateMessage(m){
    if(typeof m !== "object" || m === null) return "message must be an object";
    if(!TYPES.includes(m.type)) return "unknown type";
    if(typeof m.id !== "string" || !m.id) return "missing id";
    if(typeof m.sender !== "string" || !m.sender) return "missing sender";
    if(typeof m.receiver !== "string" || !m.receiver) return "missing receiver";
    if(typeof m.timestamp !== "number" || !m.timestamp) return "bad timestamp";
    if(typeof m.body !== "string") return "body must be a string";
    return null;
}