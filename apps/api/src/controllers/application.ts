import express from "express"
import {prisma} from "@repo/database"
import {CreateApplicationSchema} from "@repo/zod"
import {APPLICATION_QUEUE_NAME,ApllicationJobPayload, DEAD_LATTER_QUEUE, DeadLetterJobPayload} from "@repo/common"
import {Queue} from "bullmq"
import {Redis} from "ioredis"
import {getRedisClient} from "@repo/redis"

//used todo
import {createServer} from "http"
import {Server} from "socket.io"
import {createAdapter} from "@socket.io/redis-adapter"

const app=express()
app.use(express.json())

const httpServer=createServer(app)

const io=new Server(httpServer,{
    cors:{
        origin:"http://localhost:5173",
        methods:["GET","POST"]
    }
})

async function setupSocketRedis() {
    const pubClient=await getRedisClient()
    const subClient=pubClient?.duplicate()
    if(pubClient && subClient){
        io.adapter(createAdapter(pubClient,subClient))
        console.log("SOcket.io redis Adaptor connected")
    }
}

setupSocketRedis()

io.on("connection",(socket)=>{
    console.log("Recurieter Dashboard Connected");

    socket.on("disconnect",()=>{
        console.log("Dashboard disconnected")
    })
})



const Applciationqueue=new Queue<ApllicationJobPayload>(APPLICATION_QUEUE_NAME,{
    connection:{
        host:"localhost",
        port:6379
    }
})
export const DeadlatterQueue=new Queue(DEAD_LATTER_QUEUE,{
    connection:{
        host:"localhost",
        port:6379
    }
})

const redis = new Redis({
  host: process.env.REDIS_HOST || "localhost",
  port: Number(process.env.REDIS_PORT) || 6379,
});

//route to apply for the (user)
app.post("/jobs/:id/apply",async(req,res)=>{
    const validationResult=CreateApplicationSchema.safeParse(req.body);

    if(!validationResult.success){
        return res.status(400).send("Bad inputs")
    }

    const {jobId,rawTextPayload,name}=validationResult.data;


    const hashKey=`idempotency:apply:${name}:${jobId}`

    const isFirstRequest=await redis.set(hashKey,"LOCKED","EX" ,10,"NX")

    if(!isFirstRequest){
        return res.status(400).json({message:"Application in progress"})
    }
    
    try{

        //push to the db
        const candidateApp=await  prisma.candidateApplication.create({
            data:{
                name:name,
                jobId:jobId,
                rawTextPayload:rawTextPayload
            }
        })
        //push to the queue
        await Applciationqueue.add("score-candidate",{
            jobId:jobId,
            applicationId:candidateApp.id
        },{
            attempts:3
        })

        return res.status(202).json({message:"Application Received",applicationId:candidateApp.id})
    }catch(err){
        return res.status(400).send("Internal SeverIssue")
    }
})
//route to get the candidtates scored who applcaied for the (Admin)
app.get("/jobs/:id/candidates",async(req,res)=>{
    const jobId=req.params.id
    const client=await getRedisClient()
    const cacheKey=`scored_values:${jobId}`
    const cacheValue= await client?.get(cacheKey)

    if(cacheValue){
        return res.json({source:"Redis",scoredCandidates:JSON.parse(cacheValue)})
    }

        const values=await prisma.candidateApplication.findMany({where:{
            jobId,
            status:"SCORED"
        }})

        if(values.length===0){
            res.status(404).json({ message: "No scored candidates found for this job" })
        }
        await client?.set(cacheKey,JSON.stringify(values),{EX:300})

        return res.json({
            source:"DataBase",
            scoredCandidates:values
        })
})
//route to get all teh failed jobs
app.get("/system/failed-job",async(req,res)=>{
    try{
        const failedJobs=await prisma.failedJob.findMany({orderBy:{FailedAt:"desc"}})
        return res.status(200).json({
            count:failedJobs.length,
            failedJobs:failedJobs
        })


    }catch(e){
        res.send(e);
    }

})
//manual trigger to push(admin)
app.post("/system/retry/:jobId",async(req,res)=>{
  
    try {
    const {jobId}=req.params;
    // 1. Fetch the failed job record from Postgres using its database ID
    const failedJob = await prisma.failedJob.findUnique({
      where: { 
        id: jobId 
      }
    })
     
    if (!failedJob) {
      return res.status(404).json({ error: "Failed job record not found in database." });
    }


    const origincalPayload=failedJob?.payloadSnapshot as unknown as ApllicationJobPayload
    const applicationId=origincalPayload.applicationId
    const failedjobId=origincalPayload.jobId

   
      await Applciationqueue.add("score-candidate",{
            jobId:failedjobId,
            applicationId:applicationId
        },{
            attempts:3
        })
        

        await prisma.failedJob.delete({
      where: { id: jobId },
    })

      res.status(200).json({message:"Added the failed Job"})}
        catch(err){
            res.status(400).send("Internal Server Issue")
    
            }
        }
)


httpServer.listen(3000, () => {
  console.log("🚀 Server & Socket.IO Gateway running on port 3000");
});
