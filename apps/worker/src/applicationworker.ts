import {Job, Worker} from "bullmq"
import { DeadlatterQueue } from "../../api/src/controllers/application"
import {ApllicationJobPayload,APPLICATION_QUEUE_NAME} from "@repo/common"
import {GoogleGenAI,Type} from "@google/genai"
import { buildResumeAnalysisPrompt } from "../prompts/resumeAnalysis.prompt"
import { DEAD_LATTER_QUEUE } from "@repo/common"
import {Prisma, prisma} from "@repo/database"


import {Emitter} from "@socket.io/redis-emitter"
import {getRedisClient} from "@repo/redis"

const ai=new GoogleGenAI({apiKey:process.env.gemini_api_key})

let ioEmitter:Emitter|null=null

async function initEmitter() {
    const redisClient=await getRedisClient()
    if(redisClient){
        ioEmitter=new Emitter(redisClient)
    }
}

initEmitter();


export const ApllicationWorker=new Worker<ApllicationJobPayload>(APPLICATION_QUEUE_NAME,async(job)=>{
    let JobDescription,JobTitle,rawText


        const candidateData=await prisma.candidateApplication.findUnique({where:{id:job.data.applicationId},include:{Job:true}})

        if (!candidateData || !candidateData.Job) {
            throw new Error(`Application or associated Job not found for ID: ${job.data.applicationId}`);}

         JobTitle=candidateData?.Job?.title 
         JobDescription=candidateData?.Job?.description;

         rawText=candidateData?.rawTextPayload;

            const promptText=buildResumeAnalysisPrompt({
             jobDescription:JobDescription,
             resumeText:rawText
            })
        if(process.env.USE_MOCK_AI === 'true'){
            await new Promise((res)=>setTimeout(res,500))
            const mockResult={
                extractedSkills:["Typescript","Node.js","Redis"],
                matchScore:85,
                isFlagged:false
            }
            await prisma.candidateApplication.update({
                where:{
                    id:job.data.applicationId
                },
               data: {
                status: "SCORED",
                extractedSkills: mockResult.extractedSkills,
                matchScore: mockResult.matchScore,
                isFlagged: mockResult.isFlagged,
                },
            })
            return mockResult
        }

        const responce=await ai.models.generateContent({
            model:"gemini-2.5-flash",
            contents:promptText,
            config:{
                responseMimeType:"application/json"
            }
        })
        const parsedairesult=JSON.parse(responce.text||"{}")

        await prisma.candidateApplication.update({
            where:{
                id:job.data.applicationId
            },data:{
                extractedSkills:parsedairesult.extractedSkills ?? [],
                matchScore:parsedairesult.matchScore ?? 0,
                isFlagged:parsedairesult.isFlagged ?? false,
                status:"SCORED"
            }
        })

        if (ioEmitter) {
      ioEmitter.emit("candidate:scored", {
        jobId: job.data.jobId,
        applicationId: job.data.applicationId,
        matchScore: parsedairesult.matchScore,
        extractedSkills: parsedairesult.extractedSkills,
        isFlagged: parsedairesult.isFlagged,
      });
      console.log(`📡 Broadcasted candidate:scored for job ${job.data.jobId}`);
    }

        return parsedairesult;
},{
    connection:{
        host:"localhost",
        port:6379
}})



ApllicationWorker.on("failed",async(job,err)=>{
    if(!job) return;
    const attemptsMade=job?.attemptsMade||1;
    const maxAttemps=job?.opts.attempts||1;

    if(attemptsMade>=maxAttemps){

        const applicationId=job.data.applicationId
       const failedJob= await prisma.failedJob.create({
            data:{
                applicationId:applicationId,
                FailedReason:err.message,
                payloadSnapshot: job.data as unknown as Prisma.InputJsonObject
            }
        })
        if(!failedJob) return console.log("Retry Job Failed")
        
        const update=await prisma.candidateApplication.update({
            where:{id:applicationId},
            data:{status:"FAILED"}
        })
         if(!update) return console.log("Failed to Update")

        await DeadlatterQueue.add(DEAD_LATTER_QUEUE, {
            failedJobId: failedJob.id,
            applicationId: applicationId,
            failedAt: new Date().toISOString(),
            reason: err.message,
        });
        console.log("Application Moved to Failed job succesfully")

    }


})


