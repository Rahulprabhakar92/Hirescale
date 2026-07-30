import {Job, Worker} from "bullmq"
import {Prisma, prisma} from "@repo/database"
import {GoogleGenAI,Type} from "@google/genai"
import {ApllicationJobPayload,APPLICATION_QUEUE_NAME} from "@repo/common"
import { buildResumeAnalysisPrompt } from "../prompts/resumeAnalysis.prompt"


const ai=new GoogleGenAI({apiKey:process.env.gemini_api_key})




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
        return parsedairesult
},{
    connection:{
        host:"localhost",
        port:6379
}})

ApllicationWorker.on("failed",async(job,err)=>{
    if(!job) return;
    const attemptsMade=job?.attemptsMade||1;
    const maxAttemps=job?.opts.attempts||1;

    if(attemptsMade>maxAttemps){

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
        console.log("Application Moved to Failed job succesfully")

    }


})


