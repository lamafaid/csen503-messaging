import { validateMessage } from "./message.js";

export function encode(message){
    return JSON.stringify(message);
}

export function decode(data){
    let parsed;
    try{
        parsed = JSON.parse(data)
    }catch{
        return{
            error: "invalid JSON"
        }
    }
    const problem = validateMessage(parsed);
    if(problem)
        return { error: problem}
    else
        return{
            message: parsed
        }
}