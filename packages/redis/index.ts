import {createClient} from "redis"

const client=createClient({
    url:process.env.redis
})

client.on("error",(err)=>{
    console.log("ERR",err)
})

export async function getRedisClient() {
    if(!client.isOpen){
        await client.connect();
    }else{
        return client;
    }
    
}