import express from "express"
import {prisma} from "@repo/database"
import {CreateApplicationSchema} from "@repo/zod"
import {APPLICATION_QUEUE_NAME,ApllicationJobPayload} from "@repo/common"
import {Queue} from "bullmq"
import {getRedisClient} from "@repo/redis"




const app=express()
app.use(express.json())

const Applciationqueue=new Queue<ApllicationJobPayload>(APPLICATION_QUEUE_NAME,{
    connection:{
        host:"localhost",
        port:5379
    }
})

//route to apply for the (user)
app.post("/jobs/:id/apply",async(req,res)=>{
    const validationResult=CreateApplicationSchema.safeParse(req.body);

    if(!validationResult.success){
        return res.status(400).send("Bad inputs")
    }

    const validData=validationResult.data;
    try{
        //push to the db
        const candidateApp=await  prisma.candidateApplication.create({
            data:{
                name:validData.name,
                jobId:validData.jobId,
                rawTextPayload:validData.rawTextPayload
            }
        })
        //push to the queue
        await Applciationqueue.add("score-candidate",{
            jobId:validData.jobId,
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
//



app.listen(3000,()=>{
    console.log("Server is running 3000")
})
