import { validateMessage } from "./message.js";

export function encode(message){
    return [message.type.toUpperCase(), message.id, message.sender, message.receiver, message.timestamp, message.body].join("|");
}

export function decode(data){
    const parts = data.split("|");
    const body = parts.slice(5).join("|");

    if(parts.length < 6)
        return{
            error: "malformed message"
        }
    const parsed = {
        type: parts[0].toLowerCase(),
        id: parts[1],
        sender: parts[2],
        receiver: parts[3],
        timestamp: Number(parts[4]),
        body: body
    }

    const problem = validateMessage(parsed);
    if(problem){
        return{
            error: problem
        }
    }
    else{
        return{
            message: parsed
        }
    }
}
